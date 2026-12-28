import { LockMode } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { montoACentavos } from '../../shared/dinero';
import { direccionEnUnaLinea } from '../../shared/direccion';
import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { CanalVenta, NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { ClienteMayorista } from '../clientes-mayoristas/cliente-mayorista.entity';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { MedioPago } from '../medios-pago/medio-pago.entity';
import type { Recibo } from '../recibos/recibo.entity';
import { recibosService } from '../recibos/recibos.service';
import { Cuota, saldoDeCuota } from './cuota.entity';
import { EstadoVenta, type Venta } from './venta.entity';
import { ERRORES } from './ventas.errors';
import type { CobroCuotaDto, VentaMayoristaAltaDto } from './ventas.schemas';
import {
  bloquear,
  calcularImportes,
  completar,
  crearVenta,
  prepararLineas,
  proponerFacturacion,
  ventasService,
} from './ventas.service';

/** Situación de un cliente mayorista frente a su crédito. Los importes, en centavos. */
export interface SituacionDeCredito {
  cliente: ClienteMayorista;
  /** RNS-CLI-07: saldo de las cuotas impagas de sus ventas no canceladas. */
  deuda: number;
  /** Límite menos deuda; 0 si la deuda lo alcanza o lo supera. */
  creditoDisponible: number;
  /** RNS-CLI-05: tiene al menos una cuota vencida sin pagar. */
  suspendido: boolean;
  /** Cuotas impagas, de la que vence primero a la que vence última, con su venta y las cuotas de esa venta. */
  cuotasPendientes: Cuota[];
}

/**
 * Calcula la deuda, el crédito disponible y la suspensión de un cliente a partir de sus cuotas (RNS-CLI-05 y
 * RNS-CLI-07). Nada de eso se guarda. `refresh`: se consulta dentro de la transacción que registra una venta.
 */
export async function situacionDeCredito(cliente: ClienteMayorista): Promise<SituacionDeCredito> {
  const cuotasPendientes = await em().find(
    Cuota,
    { fechaPago: null, venta: { clienteMayorista: cliente.id, estado: { $ne: EstadoVenta.CANCELADA } } },
    { populate: ['venta', 'venta.cuotas'], orderBy: { fechaVencimiento: 'asc', id: 'asc' }, refresh: true },
  );
  const hoy = diaEnArgentina();
  const deuda = cuotasPendientes.reduce((total, cuota) => total + saldoDeCuota(cuota), 0);
  return {
    cliente,
    deuda,
    creditoDisponible: Math.max(0, cliente.limiteCredito - deuda),
    // RNS-CUO-04: vencida si no tiene fecha de pago y su vencimiento es anterior al día de hoy
    suspendido: cuotasPendientes.some((cuota) => cuota.fechaVencimiento < hoy),
    cuotasPendientes,
  };
}

/** Cuota pactada de una venta que se registra, con su importe en centavos. */
interface CuotaPactada {
  importe: number;
  fechaVencimiento: string;
  pagada: boolean;
}

/**
 * Ventas a clientes mayoristas (CUU7.2 a 7.5): crédito del cliente, registro de la venta con sus cuotas pactadas y cobro
 * de cuotas. Forma parte del módulo de ventas, que es el dueño de las cuotas.
 */
export const ventasMayoristasService = {
  /** Cuenta corriente de un cliente (CUU7.2 y CUU7.3): límite, deuda, crédito disponible, suspensión y cuotas impagas. */
  async cuentaCorriente(clienteMayoristaId: number): Promise<SituacionDeCredito> {
    return situacionDeCredito(await buscarOFallar(ClienteMayorista, clienteMayoristaId));
  },

  /**
   * Registra una venta a un cliente mayorista (CUU7.4; RNS-VENTA-09). La venta se completa al registrarla: descuenta el
   * stock y queda con sus cuotas pactadas, cuyo pago no cambia su estado (RNS-VENTA-05).
   */
  async registrar(dto: VentaMayoristaAltaDto): Promise<Venta> {
    const id = await em().transactional(async () => {
      // No se registran ventas sin los datos fiscales del negocio (decisiones de implementación, DATOS_FISCALES)
      const fiscales = await datosFiscalesService.obtenerCompletos();

      // El cliente queda bloqueado: dos ventas simultáneas no consumen el mismo crédito
      const cliente = await em().findOne(
        ClienteMayorista,
        { id: dto.clienteMayoristaId },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      // RNS-CLI-05: solo compra un cliente activo
      if (!cliente?.activo) throw new ApiError(ERRORES.CLIENTE_NO_DISPONIBLE, { campo: 'clienteMayoristaId' });
      // La condición frente al IVA define la letra de la factura (decisiones de implementación, CLIENTE_MAYORISTA)
      if (!cliente.condicionIva) {
        throw new ApiError(ERRORES.CLIENTE_SIN_CONDICION_IVA, { campo: 'clienteMayoristaId' });
      }
      const credito = await situacionDeCredito(cliente);
      // RNS-CLI-05 y CUU7.2: el cliente suspendido por mora no compra hasta regularizar su situación
      if (credito.suspendido) throw new ApiError(ERRORES.CLIENTE_SUSPENDIDO, { campo: 'clienteMayoristaId' });

      // RNS-VENTA-02 y RNS-VENTA-03
      const canal = await em().findOneOrFail(CanalVenta, { nombre: NombreCanalVenta.VENTA_MANUAL_MAYORISTA });
      const medioPago = await em().findOneOrFail(MedioPago, { nombre: dto.medioPago });
      // Las cuotas pactadas las cobra el empleado: el procesador de pagos no interviene (decisiones, VENTA)
      if (medioPago.requiereProcesamiento) throw new ApiError(ERRORES.MEDIO_DE_PAGO_NO_ADMITIDO, { campo: 'medioPago' });

      // RNS-VENTA-09: precios específicos, sin restricción a la lista de precios. RNS-VENTA-15: el envío lo define quien registra
      const lineas = await prepararLineas(dto.lineas, fiscales);
      const calculo = calcularImportes(lineas, montoACentavos(dto.totalEnvio), fiscales);

      const hoy = diaEnArgentina();
      // RNS-CUO-08: las cuotas pactadas o, a falta de pacto, una sola con el plazo de pago del cliente (RNS-CLI-04)
      const cuotas: CuotaPactada[] = dto.cuotas?.map((cuota) => ({ ...cuota, importe: montoACentavos(cuota.importe) })) ?? [
        {
          importe: calculo.totalNeto,
          fechaVencimiento: sumarDias(hoy, cliente.plazoPagoDefault),
          // Plazo de pago en cero: venta de contado, que se cobra al registrarla (RNS-CUO-06)
          pagada: cliente.plazoPagoDefault === 0,
        },
      ];
      // RNS-CUO-02 y CUU7.4, camino 3.a
      if (cuotas.reduce((total, cuota) => total + cuota.importe, 0) !== calculo.totalNeto) {
        throw new ApiError(ERRORES.CUOTAS_NO_COINCIDEN, { campo: 'cuotas' });
      }
      let anterior = hoy;
      cuotas.forEach((cuota, indice) => {
        if (cuota.fechaVencimiento < anterior) {
          throw new ApiError(ERRORES.VENCIMIENTO_INVALIDO, { campo: `cuotas.${indice}.fechaVencimiento` });
        }
        anterior = cuota.fechaVencimiento;
      });

      // RNS-CLI-03 y RNS-VENTA-09: lo que queda a crédito no supera el disponible, salvo autorización expresa
      const aCredito = cuotas.reduce((total, cuota) => total + (cuota.pagada ? 0 : cuota.importe), 0);
      if (aCredito > 0 && credito.deuda + aCredito > cliente.limiteCredito && !dto.autorizaExcesoCredito) {
        throw new ApiError(ERRORES.LIMITE_DE_CREDITO_SUPERADO);
      }

      // RNS-VENTA-06: vendedor y cliente mayorista obligatorios. El receptor de la factura es el cliente
      const venta = await crearVenta({
        lineas,
        calculo,
        canal,
        medioPago,
        estadoFacturacion: proponerFacturacion(calculo.totalNeto, cliente.cuit, fiscales),
        receptor: {
          cuit: cliente.cuit,
          razonSocial: cliente.razonSocial,
          condicionIva: cliente.condicionIva,
          tipoDocumento: null,
          numeroDocumento: null,
          domicilio: cliente.direccionFiscal ? direccionEnUnaLinea(cliente.direccionFiscal).slice(0, 255) : null,
        },
        clienteMayorista: cliente,
      });
      const ahora = new Date();
      cuotas.forEach((cuota, indice) => {
        em().create(Cuota, {
          venta,
          numeroCuota: indice + 1,
          importe: cuota.importe,
          importeCobrado: cuota.pagada ? cuota.importe : 0,
          fechaVencimiento: cuota.fechaVencimiento,
          fechaPago: cuota.pagada ? ahora : null,
        });
      });
      await em().flush();

      await completar(venta, { cuotasPactadas: true });
      return venta.id;
    });
    return ventasService.obtener(id);
  },

  /**
   * Registra el cobro de una cuota de una venta mayorista (CUU7.5). Un monto menor que el saldo es un cobro parcial: se
   * acumula y la cuota sigue impaga (camino 1.a). Al completar el importe, la cuota queda pagada (RNS-CUO-04).
   */
  async cobrarCuota(ventaId: number, cuotaId: number, dto: CobroCuotaDto): Promise<{ venta: Venta; recibo: Recibo }> {
    const recibo = await em().transactional(async () => {
      const venta = await bloquear(ventaId);
      const cuota = venta.cuotas.getItems().find((c) => c.id === cuotaId);
      if (!cuota) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
      // Las cuotas de las demás ventas se pagan al confirmarse su cobro (RNS-CUO-06)
      if (!venta.clienteMayorista || venta.estado === EstadoVenta.CANCELADA) {
        throw new ApiError(ERRORES.CUOTA_NO_COBRABLE);
      }
      if (cuota.fechaPago) throw new ApiError(ERRORES.CUOTA_PAGADA);

      const monto = montoACentavos(dto.monto);
      if (monto > saldoDeCuota(cuota)) throw new ApiError(ERRORES.COBRO_SUPERA_SALDO, { campo: 'monto' });
      const emitido = await recibosService.emitir(venta, cuota, {
        importe: monto,
        medioPago: dto.medioPago,
        referencia: dto.referencia,
      });
      cuota.importeCobrado += monto;
      if (saldoDeCuota(cuota) === 0) cuota.fechaPago = new Date();
      await em().flush();
      return emitido;
    });
    return { venta: await ventasService.obtener(ventaId), recibo };
  },
};
