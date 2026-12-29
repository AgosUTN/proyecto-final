import { LockMode } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { notificarEventoDeVenta } from '../../shared/db/eventos-venta';
import { em } from '../../shared/db/orm';
import { montoACentavos } from '../../shared/dinero';
import { Direccion } from '../../shared/direccion';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { ClienteMayorista } from '../clientes-mayoristas/cliente-mayorista.entity';
import { preciosIncluyenIva } from '../comprobantes/comprobantes.alicuotas';
import type { DatosFiscales } from '../datos-fiscales/datos-fiscales.entity';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { MedioPago } from '../medios-pago/medio-pago.entity';
import { TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { ERRORES as ERRORES_STOCK } from '../stock/stock.errors';
import { stockService } from '../stock/stock.service';
import { Usuario } from '../usuarios/usuario.entity';
import { cobradoDeCuota, Cuota, saldoDeCuota } from './cuota.entity';
import { contextoEdicion } from './edicion.contexto';
import { EdicionVenta } from './edicion-venta.entity';
import { EstadoLineaVenta, LineaVenta } from './linea-venta.entity';
import { numeroDeVenta } from './numero-venta';
import { EstadoFacturacion, EstadoVenta, lineasDe, type Venta } from './venta.entity';
import { cambiosEntre, fotografiar } from './ventas-edicion.cambios';
import { cargarImpedimentos } from './ventas-edicion.externos';
import { ERROR_DE_EDICION, situacionDeEdicion } from './ventas-edicion.reglas';
import { situacionDeCredito, type SituacionDeCredito } from './ventas-mayoristas.service';
import { seEntregaAlCompletarse } from './ventas.entrega';
import { ERRORES } from './ventas.errors';
import type { EntregaDto, ReceptorDto, VentaEdicionDto } from './ventas.schemas';
import {
  bloquear,
  calcularImportes,
  prepararLineas,
  proponerFacturacion,
  TIPO_MOVIMIENTO,
  ventasService,
  type LineaPreparada,
} from './ventas.service';

/** Relaciones que necesita la edición, además de las de toda operación sobre una venta. */
const POBLAR_EDICION = ['lineas.variante.producto', 'comprobantes', 'ediciones', 'clienteMayorista'] as const;

/** Unidades de una variante que la edición agrega (positivas) o quita (negativas) de una venta. */
interface DiferenciaDeStock {
  linea: LineaVenta;
  unidades: number;
  /** Posición de la línea en la edición, para informar el error; `null` en una que se quita. */
  indice: number | null;
}

/**
 * Aplica las líneas de la edición a la venta: modifica las que se conservan, agrega las nuevas y quita las que no
 * figuran. La que se quita de una venta cobrada queda CANCELADA, para conservar sus movimientos (decisiones de
 * implementación, LINEA_VENTA).
 */
function aplicarLineas(
  venta: Venta,
  registradas: ReadonlyMap<number, LineaVenta>,
  nuevas: readonly LineaPreparada[],
  subtotales: readonly number[],
): DiferenciaDeStock[] {
  const diferencias: DiferenciaDeStock[] = [];
  const conservadas = new Set<number>();
  nuevas.forEach((nueva, indice) => {
    const subtotal = subtotales[indice]!;
    const registrada = registradas.get(nueva.variante.id);
    if (registrada) {
      conservadas.add(nueva.variante.id);
      diferencias.push({ linea: registrada, unidades: nueva.cantidad - registrada.cantidad, indice });
      registrada.cantidad = nueva.cantidad;
      registrada.precioUnitarioVendido = nueva.precioUnitario;
      registrada.descuentoAplicado = nueva.descuentoAplicado;
      registrada.subtotal = subtotal;
      return;
    }
    const linea = em().create(LineaVenta, {
      venta,
      variante: nueva.variante,
      cantidad: nueva.cantidad,
      precioUnitarioVendido: nueva.precioUnitario,
      descuentoAplicado: nueva.descuentoAplicado,
      subtotal,
      alicuotaIva: nueva.alicuotaIva,
      estado: EstadoLineaVenta.VIGENTE,
    });
    diferencias.push({ linea, unidades: nueva.cantidad, indice });
  });

  for (const [varianteId, linea] of registradas) {
    if (conservadas.has(varianteId)) continue;
    if (venta.estado === EstadoVenta.PENDIENTE) {
      venta.lineas.remove(linea);
      em().remove(linea);
      continue;
    }
    diferencias.push({ linea, unidades: -linea.cantidad, indice: null });
    linea.estado = EstadoLineaVenta.CANCELADA;
    linea.quitada = true;
  }
  return diferencias;
}

/**
 * Registra los movimientos de stock de la diferencia (decisiones de implementación, MOVIMIENTO_STOCK): lo que se agrega,
 * con el tipo del canal; lo que se quita, como reversión. En orden de variante, como al completar una venta, para que dos
 * operaciones simultáneas bloqueen el stock en el mismo orden.
 */
async function moverStock(venta: Venta, diferencias: readonly DiferenciaDeStock[]): Promise<void> {
  const motivo = `Edición de la venta ${numeroDeVenta(venta.id)}`;
  const conCambio = diferencias.filter((diferencia) => diferencia.unidades !== 0);
  conCambio.sort((a, b) => a.linea.variante.id - b.linea.variante.id);
  for (const { linea, unidades, indice } of conCambio) {
    try {
      await stockService.registrarMovimiento({
        variante: linea.variante,
        tipo: unidades > 0 ? TIPO_MOVIMIENTO[venta.canal.nombre] : TipoMovimientoStock.REVERSION_VENTA,
        cantidad: -unidades,
        motivo,
        lineaVenta: linea,
      });
    } catch (error) {
      // RNS-VMO-03
      if (error instanceof ApiError && error.code === ERRORES_STOCK.NEGATIVO.code) {
        throw new ApiError(ERRORES.STOCK_INSUFICIENTE, { campo: `lineas.${indice ?? 0}.cantidad` });
      }
      throw error;
    }
  }
}

/** Reemplaza los datos de entrega de una venta no mayorista. El canal sin envío no admite agregarlos (RNS-CAN-01). */
function aplicarEntrega(venta: Venta, entrega: EntregaDto | null, totalEnvio: number): void {
  const llevaba = !!venta.nombreDestinatario;
  if (entrega && !llevaba && !venta.canal.requiereEnvio) {
    throw new ApiError(ERRORES.ENVIO_NO_CORRESPONDE, { campo: 'entrega' });
  }
  // RNS-VENTA-12. La compra de la tienda con un retiro que se cobró conserva su importe
  const conservaElEnvio = !llevaba && totalEnvio === venta.totalEnvio;
  if (!entrega && totalEnvio > 0 && !conservaElEnvio) throw new ApiError(ERRORES.ENVIO_SIN_ENTREGA, { campo: 'entrega' });

  venta.nombreDestinatario = entrega?.nombreDestinatario ?? null;
  venta.telefonoContacto = entrega?.telefonoContacto ?? null;
  venta.emailDestinatario = entrega?.emailDestinatario ?? null;
  venta.tipoDocumentoDestinatario = entrega?.tipoDocumento ?? null;
  venta.numeroDocumentoDestinatario = entrega?.numeroDocumento ?? null;
  if (!entrega) venta.direccionDestino = null;
  else if (venta.direccionDestino) Object.assign(venta.direccionDestino, entrega.direccion);
  else venta.direccionDestino = Object.assign(new Direccion(), entrega.direccion);

  // RNS-VENTA-05: una venta cobrada que pasa a llevar pedido vuelve a COMPLETADA; sin él, está entregada, salvo la compra
  // de la tienda online, que queda COMPLETADA hasta su retiro en el local
  if (venta.estado !== EstadoVenta.PENDIENTE && llevaba !== !!entrega) {
    venta.estado = seEntregaAlCompletarse(venta) ? EstadoVenta.ENTREGADA : EstadoVenta.COMPLETADA;
  }
}

/** Reemplaza el comprador y actualiza la situación de la factura: la venta que debe facturarse no deja de estarlo. */
function aplicarReceptor(venta: Venta, receptor: ReceptorDto | null, fiscales: DatosFiscales): void {
  venta.cuitReceptor = receptor?.cuit ?? null;
  venta.razonSocialReceptor = receptor?.razonSocial ?? null;
  venta.condicionIvaReceptor = receptor?.condicionIva ?? null;
  venta.tipoDocumentoReceptor = receptor?.tipoDocumento ?? null;
  venta.numeroDocumentoReceptor = receptor?.numeroDocumento ?? null;
  venta.domicilioReceptor = receptor?.domicilio ?? null;

  const propuesta = proponerFacturacion(venta.totalNeto, venta.cuitReceptor, fiscales);
  if (propuesta === EstadoFacturacion.PENDIENTE_FACTURACION) venta.estadoFacturacion = propuesta;
  // Como al registrarla, salvo en la de la tienda, cuyo comprador informa sus datos en Tiendanube
  if (
    venta.canal.nombre !== NombreCanalVenta.ECOMMERCE_PROPIO &&
    venta.estadoFacturacion !== EstadoFacturacion.SIN_FACTURAR &&
    venta.totalNeto >= fiscales.montoIdentificacionConsumidorFinal &&
    !venta.cuitReceptor &&
    !venta.numeroDocumentoReceptor
  ) {
    throw new ApiError(ERRORES.RECEPTOR_SIN_IDENTIFICAR, { campo: 'receptor.numeroDocumento' });
  }
}

/** Corrige el medio de pago que confirmó el negocio (decisiones de implementación, VENTA). */
async function aplicarMedioDePago(venta: Venta, dto: VentaEdicionDto): Promise<void> {
  if (dto.medioPago === venta.medioPago.nombre) return;
  const cobradoPorTerceros =
    venta.canal.nombre === NombreCanalVenta.ECOMMERCE_PROPIO ||
    venta.cuotas.getItems().some((cuota) => cuota.referenciaPagoExterna);
  if (cobradoPorTerceros) throw new ApiError(ERRORES.MEDIO_DE_PAGO_FIJO, { campo: 'medioPago' });
  const medio = await em().findOneOrFail(MedioPago, { nombre: dto.medioPago });
  if (medio.requiereProcesamiento) {
    if (venta.clienteMayorista) throw new ApiError(ERRORES.MEDIO_DE_PAGO_NO_ADMITIDO, { campo: 'medioPago' });
    if (venta.estado !== EstadoVenta.PENDIENTE) throw new ApiError(ERRORES.MEDIO_REQUIERE_COBRO, { campo: 'medioPago' });
  }
  venta.medioPago = medio;
}

/**
 * Cuotas de una venta mayorista editada (decisiones de implementación, CUOTA). Las pagadas no cambian y las impagas se
 * pactan de nuevo: la suma de todas es el total (RNS-CUO-02). Si el total es menor que lo cobrado, no quedan impagas y
 * el total se reparte entre las cobradas, que conservan lo cobrado.
 */
function aplicarCuotasPactadas(venta: Venta, credito: SituacionDeCredito, dto: VentaEdicionDto): void {
  const enOrden = venta.cuotas.getItems().sort((a, b) => a.numeroCuota - b.numeroCuota);
  const cobrado = enOrden.reduce((total, cuota) => total + cobradoDeCuota(cuota), 0);
  const aCreditoAntes = enOrden.reduce((total, cuota) => total + saldoDeCuota(cuota), 0);
  const quitar = (cuota: Cuota) => {
    venta.cuotas.remove(cuota);
    em().remove(cuota);
  };

  if (venta.totalNeto < cobrado) {
    let resto = venta.totalNeto;
    for (const cuota of enOrden) {
      const cobradoDeEsta = cobradoDeCuota(cuota);
      if (cobradoDeEsta === 0) {
        quitar(cuota);
        continue;
      }
      cuota.importeCobrado = cobradoDeEsta;
      cuota.importe = Math.min(cobradoDeEsta, resto);
      cuota.fechaPago ??= new Date();
      resto -= cuota.importe;
    }
    return;
  }

  // Una edición anterior pudo reducir el importe de una cuota pagada: lo que vale de ella es lo que se cobró
  const pagadas = enOrden.filter((cuota) => cuota.fechaPago);
  for (const cuota of pagadas) {
    cuota.importeCobrado = cobradoDeCuota(cuota);
    cuota.importe = cuota.importeCobrado;
  }
  const impagas = enOrden.filter((cuota) => !cuota.fechaPago);
  const pactadas =
    dto.cuotas?.map((cuota) => ({ importe: montoACentavos(cuota.importe), fechaVencimiento: cuota.fechaVencimiento })) ??
    impagas.map((cuota) => ({ importe: cuota.importe, fechaVencimiento: cuota.fechaVencimiento }));

  const suma = [...pagadas, ...pactadas].reduce((total, cuota) => total + cuota.importe, 0);
  if (suma !== venta.totalNeto) throw new ApiError(ERRORES.CUOTAS_NO_COINCIDEN, { campo: 'cuotas' });

  let anterior = diaEnArgentina(venta.fechaVenta);
  let numero = Math.max(0, ...enOrden.map((cuota) => cuota.numeroCuota));
  pactadas.forEach((pactada, indice) => {
    if (pactada.fechaVencimiento < anterior) {
      throw new ApiError(ERRORES.VENCIMIENTO_INVALIDO, { campo: `cuotas.${indice}.fechaVencimiento` });
    }
    anterior = pactada.fechaVencimiento;
    const impaga = impagas[indice];
    if (!impaga) {
      em().create(Cuota, { venta, numeroCuota: ++numero, ...pactada });
      return;
    }
    if (pactada.importe < impaga.importeCobrado) {
      throw new ApiError(ERRORES.CUOTA_MENOR_A_LO_COBRADO, { campo: `cuotas.${indice}.importe` });
    }
    Object.assign(impaga, pactada);
    if (impaga.importe === impaga.importeCobrado) impaga.fechaPago = new Date();
  });
  for (const sobrante of impagas.slice(pactadas.length)) {
    if (sobrante.importeCobrado > 0) throw new ApiError(ERRORES.CUOTA_MENOR_A_LO_COBRADO, { campo: 'cuotas' });
    quitar(sobrante);
  }

  // RNS-CLI-03 y RNS-CLI-05: solo se controla el crédito que la edición agrega
  const aumento = venta.totalNeto - cobrado - aCreditoAntes;
  if (aumento <= 0) return;
  if (credito.suspendido) throw new ApiError(ERRORES.CLIENTE_SUSPENDIDO);
  if (credito.deuda + aumento > credito.cliente.limiteCredito && !dto.autorizaExcesoCredito) {
    throw new ApiError(ERRORES.LIMITE_DE_CREDITO_SUPERADO);
  }
}

/** Edición dentro de su transacción. El contexto de edición hace que sus cambios se auditen. */
async function aplicar(id: number, dto: VentaEdicionDto, permisos: { administraMayoristas: boolean }): Promise<void> {
  const usuarioId = contextoSesion.usuarioId();
  if (usuarioId === null) throw new Error('La edición de una venta requiere una sesión.');
  const venta = await bloquear(id);
  await em().populate(venta, [...POBLAR_EDICION], { refresh: true });

  if (venta.clienteMayorista && !permisos.administraMayoristas) throw new ApiError(ERRORES_GENERALES.SIN_PERMISO);
  const situacion = situacionDeEdicion(venta, new Date(), await cargarImpedimentos(venta));
  if (situacion.motivo) throw new ApiError(ERROR_DE_EDICION[situacion.motivo]);
  if (dto.version !== venta.ediciones.count()) throw new ApiError(ERRORES.MODIFICADA);

  // El cliente queda bloqueado, como al venderle: dos operaciones simultáneas no consumen el mismo crédito
  const credito = venta.clienteMayorista
    ? await situacionDeCredito(
        await em().findOneOrFail(
          ClienteMayorista,
          { id: venta.clienteMayorista.id },
          { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
        ),
      )
    : null;

  const antes = fotografiar(venta);
  const totalAnterior = venta.totalNeto;
  const fiscales = await datosFiscalesService.obtenerCompletos();
  const registradas = new Map(lineasDe(venta).map((linea) => [linea.variante.id, linea]));
  const lineas = await prepararLineas(dto.lineas, fiscales, {
    registradas,
    // Como al registrarlas: la mayorista y la de la tienda no llevan descuentos vigentes
    conDescuentos: !venta.clienteMayorista && venta.canal.nombre !== NombreCanalVenta.ECOMMERCE_PROPIO,
  });
  const totalEnvio = montoACentavos(dto.totalEnvio);
  const calculo = calcularImportes(lineas, totalEnvio, {
    alicuotaIvaGeneral: fiscales.alicuotaIvaGeneral,
    // La venta conserva la forma en que se calculó su IVA, aunque los datos fiscales hayan cambiado
    preciosIncluyenIva: venta.totalImpuestos > 0 ? preciosIncluyenIva(venta) : fiscales.preciosIncluyenIva,
  });

  await aplicarMedioDePago(venta, dto);
  if (!credito) aplicarEntrega(venta, dto.entrega, totalEnvio);
  venta.totalBruto = calculo.totalBruto;
  venta.totalDescuentos = calculo.totalDescuentos;
  venta.totalImpuestos = calculo.totalImpuestos;
  venta.totalEnvio = calculo.totalEnvio;
  venta.totalNeto = calculo.totalNeto;
  const diferencias = aplicarLineas(
    venta,
    registradas,
    lineas,
    calculo.lineas.map((linea) => linea.subtotal),
  );
  if (credito) {
    aplicarCuotasPactadas(venta, credito, dto);
  } else {
    aplicarReceptor(venta, dto.receptor, fiscales);
    // RNS-CUO-01 y RNS-CUO-02: una única cuota por el total, que conserva lo cobrado
    for (const cuota of venta.cuotas) {
      cuota.importeCobrado = cobradoDeCuota(cuota);
      cuota.importe = venta.totalNeto;
    }
  }

  const cambios = cambiosEntre(antes, fotografiar(venta));
  if (cambios.length === 0) throw new ApiError(ERRORES.EDICION_SIN_CAMBIOS);
  em().create(EdicionVenta, {
    venta,
    usuario: em().getReference(Usuario, usuarioId),
    motivo: dto.motivo,
    totalAnterior,
    totalNuevo: venta.totalNeto,
    cambios,
  });
  await em().flush();

  if (venta.estado !== EstadoVenta.PENDIENTE) await moverStock(venta, diferencias);
  await notificarEventoDeVenta('EDITADA', venta.id);
}

/** Edición de ventas registradas que no se facturaron (decisiones de implementación, VENTA). */
export const ventasEdicionService = {
  /**
   * Reemplaza los datos de una venta por los de la edición: recalcula sus importes, mueve el stock por la diferencia,
   * actualiza sus cuotas y guarda el historial. Avisa a los módulos que reaccionan a la edición (ticket, pedido,
   * devoluciones), que pueden impedirla. Lo que modifica queda auditado.
   */
  async editar(id: number, dto: VentaEdicionDto, permisos: { administraMayoristas: boolean }): Promise<Venta> {
    await contextoEdicion.ejecutar(() => em().transactional(() => aplicar(id, dto, permisos)));
    return ventasService.obtener(id);
  },
};
