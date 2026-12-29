import { centavosAMonto, ivaContenidoEnCentavos, porcentajeDeCentavos } from '../../shared/dinero';
import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { CanalVenta, NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import type { DatosFiscales } from '../datos-fiscales/datos-fiscales.entity';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { MedioPago, type NombreMedioPago } from '../medios-pago/medio-pago.entity';
import { Cuota } from './cuota.entity';
import { EdicionVenta } from './edicion-venta.entity';
import { EstadoFacturacion, EstadoVenta, type Venta } from './venta.entity';
import { llevaPedido } from './ventas.entrega';
import type { EntregaDto, ReceptorDto } from './ventas.schemas';
import {
  anular,
  bloquear,
  calcularImportes,
  completar,
  crearVenta,
  prepararLineas,
  ventasService,
  type LineaPreparada,
} from './ventas.service';

/** Línea de una compra de la tienda online: la variante del sistema, la cantidad y el precio cobrado, en centavos. */
export interface LineaCompraTienda {
  varianteId: number;
  cantidad: number;
  /** Precio por unidad que cobró la tienda, con el IVA incluido. */
  precioUnitario: number;
}

/** Compra de la tienda online que se registra como venta. Los importes, en centavos y con el IVA incluido. */
export interface CompraTiendaAlta {
  fecha: Date;
  lineas: LineaCompraTienda[];
  /** Envío que pagó el comprador. */
  totalEnvio: number;
  /** Total que cobró la tienda: productos con sus descuentos más el envío. */
  totalCobrado: number;
  medioPago: NombreMedioPago;
  receptor: ReceptorDto | null;
  /** Datos de entrega; `null` si la compra se retira en el local. */
  entrega: EntregaDto | null;
}

export interface VentaTiendaRegistrada {
  venta: Venta;
  /** Total cobrado por la tienda menos el total de la venta, en centavos: la diferencia por redondeo de los descuentos. */
  diferencia: number;
}

/** Importe sin el IVA que contiene, en centavos. */
function sinIva(centavos: number, alicuota: number): number {
  return centavos - ivaContenidoEnCentavos(centavos, alicuota);
}

/** Centésimas de porcentaje (de 0 a 10.000) que descuentan de `bruto` lo más cerca posible de `objetivo`. */
function centesimasPara(bruto: number, objetivo: number): number {
  if (bruto <= 0 || objetivo <= 0) return 0;
  return Math.min(10_000, Math.max(0, Math.round((objetivo * 10_000) / bruto)));
}

/**
 * Porcentaje de descuento de cada línea para que la suma de los descuentos sea `descuento` (decisiones de
 * implementación, VENTA): el descuento se reparte en proporción al importe de cada línea y el redondeo de los
 * porcentajes, que llevan dos decimales, se corrige en las líneas de menor importe, donde cada centésima vale menos.
 * Puede quedar una diferencia de centavos que ningún porcentaje alcanza.
 */
export function repartirDescuento(brutos: readonly number[], descuento: number): number[] {
  const total = brutos.reduce((suma, bruto) => suma + bruto, 0);
  if (descuento <= 0 || total <= 0) return brutos.map(() => 0);
  const objetivo = Math.min(descuento, total);

  // Reparto proporcional al centavo, con el resto para las líneas de mayor fracción
  const partes = brutos.map((bruto) => (objetivo * bruto) / total);
  const asignados = partes.map(Math.floor);
  let resto = objetivo - asignados.reduce((suma, valor) => suma + valor, 0);
  const porFraccion = partes.map((parte, indice) => ({ indice, fraccion: parte - Math.floor(parte) }));
  porFraccion.sort((a, b) => b.fraccion - a.fraccion);
  for (const { indice } of porFraccion) {
    if (resto <= 0) break;
    asignados[indice]! += 1;
    resto -= 1;
  }

  const centesimas = brutos.map((bruto, indice) => centesimasPara(bruto, asignados[indice]!));
  const descontado = (indice: number) => porcentajeDeCentavos(brutos[indice]!, centesimas[indice]! / 100);
  let diferencia = objetivo - brutos.reduce((suma, _bruto, indice) => suma + descontado(indice), 0);
  const ascendentes = brutos.map((_bruto, indice) => indice).sort((a, b) => brutos[a]! - brutos[b]!);
  for (const indice of ascendentes) {
    if (diferencia === 0) break;
    const actual = descontado(indice);
    centesimas[indice] = centesimasPara(brutos[indice]!, actual + diferencia);
    diferencia -= descontado(indice) - actual;
  }
  return centesimas.map((valor) => valor / 100);
}

/**
 * Ventas que ingresan desde la tienda online en Tiendanube (decisiones de implementación, VENTA y
 * `COMPRA_TIENDANUBE`). Las usa el módulo de Tiendanube al importar las compras: ninguna requiere una sesión.
 */
export const ventasTiendaService = {
  /**
   * Registra una compra de la tienda como venta PENDIENTE del canal ECOMMERCE_PROPIO, sin vendedor (RNS-VENTA-06) y
   * sin reservar stock. Cada línea lleva el precio que cobró la tienda (RNS-VENTA-10) y el descuento que reproduce el
   * total cobrado. La venta queda PENDIENTE_FACTURACION: se factura desde Facturación.
   */
  async registrar(compra: CompraTiendaAlta): Promise<VentaTiendaRegistrada> {
    const resultado = await em().transactional(async () => {
      // No se registran ventas sin los datos fiscales del negocio (decisiones de implementación, DATOS_FISCALES)
      const fiscales = await datosFiscalesService.obtenerCompletos();
      const canal = await em().findOneOrFail(CanalVenta, { nombre: NombreCanalVenta.ECOMMERCE_PROPIO });
      const medioPago = await em().findOneOrFail(MedioPago, { nombre: compra.medioPago });

      const neto = (centavos: number) => (fiscales.preciosIncluyenIva ? centavos : sinIva(centavos, fiscales.alicuotaIvaGeneral));
      const lineas = await prepararLineas(
        compra.lineas.map((linea) => ({
          varianteId: linea.varianteId,
          cantidad: linea.cantidad,
          precioUnitario: centavosAMonto(neto(linea.precioUnitario)),
          descuentoAplicado: 0,
        })),
        fiscales,
      );
      const totalEnvio = neto(compra.totalEnvio);
      aplicarDescuentos(lineas, objetivoDeProductos(compra, fiscales));
      const calculo = calcularImportes(lineas, totalEnvio, fiscales);

      const venta = await crearVenta(
        {
          lineas,
          calculo,
          canal,
          medioPago,
          estadoFacturacion: EstadoFacturacion.PENDIENTE_FACTURACION,
          receptor: compra.receptor,
          entrega: compra.entrega,
        },
        { automatica: true },
      );
      venta.fechaVenta = compra.fecha;
      // RNS-CUO-01 y RNS-CUO-06: una única cuota por el total, con vencimiento el día de la compra
      em().create(Cuota, {
        venta,
        numeroCuota: 1,
        importe: calculo.totalNeto,
        fechaVencimiento: diaEnArgentina(compra.fecha),
      });
      await em().flush();
      return { id: venta.id, diferencia: compra.totalCobrado - calculo.totalNeto };
    });
    return { venta: await ventasService.obtener(resultado.id), diferencia: resultado.diferencia };
  },

  /**
   * Registra el pago de la compra, cobrado por Tiendanube: la venta se completa (RNS-VENTA-05) y, si se retira en el
   * local, queda COMPLETADA hasta el retiro; descuenta el stock con el movimiento VENTA_ECOMMERCE (RNS-VMO-01/03) y su cuota queda pagada en la
   * fecha que informa la tienda. El procesador de pagos no interviene. Si el stock no alcanza, la venta sigue pendiente
   * y responde `VENTA_STOCK_INSUFICIENTE`. Una venta que ya no está pendiente queda como está.
   */
  async registrarPago(ventaId: number, pago: { fecha: Date; medioPago: NombreMedioPago }): Promise<Venta> {
    await em().transactional(async () => {
      const venta = await bloquear(ventaId);
      if (venta.canal.nombre !== NombreCanalVenta.ECOMMERCE_PROPIO || venta.estado !== EstadoVenta.PENDIENTE) return;
      if (venta.medioPago.nombre !== pago.medioPago) {
        venta.medioPago = await em().findOneOrFail(MedioPago, { nombre: pago.medioPago });
      }
      // La tienda cobró el importe con el que se registró la venta, aunque después se haya editado
      const primera = await em().findOne(EdicionVenta, { venta: ventaId }, { orderBy: { id: 'asc' } });
      for (const cuota of venta.cuotas) {
        cuota.fechaPago = pago.fecha;
        if (primera) cuota.importeCobrado = primera.totalAnterior;
      }
      await completar(venta);
    });
    return ventasService.obtener(ventaId);
  },

  /**
   * Registra el retiro en el local de la compra (decisiones de implementación, VENTA): la venta COMPLETADA pasa a
   * ENTREGADA (RNS-VENTA-05). Resuelve con `false` si la venta ya no estaba completada. Lo usa el módulo de Tiendanube,
   * que antes controla que la compra se retire en el local.
   */
  async registrarRetiro(ventaId: number): Promise<boolean> {
    return em().transactional(async () => {
      const venta = await bloquear(ventaId);
      if (venta.canal.nombre !== NombreCanalVenta.ECOMMERCE_PROPIO || llevaPedido(venta)) {
        throw new Error(`La venta ${ventaId} no es una compra de la tienda online que se retira en el local.`);
      }
      if (venta.estado !== EstadoVenta.COMPLETADA) return false;
      await ventasService.marcarEntregada(venta);
      return true;
    });
  },

  /**
   * Cancela la venta de una compra que se canceló o se anuló en Tiendanube, o que se descartó en Integraciones
   * (RNS-VENTA-05 y RNS-VENTA-16): reversa el stock si estaba cobrada (RNS-VMO-04) y emite la nota de crédito de sus
   * comprobantes. No hay reintegro: el pago lo devuelve Tiendanube. Una venta ya cancelada queda como está.
   */
  async cancelar(ventaId: number): Promise<Venta> {
    await em().transactional(async () => {
      const venta = await bloquear(ventaId);
      if (venta.canal.nombre !== NombreCanalVenta.ECOMMERCE_PROPIO || venta.estado === EstadoVenta.CANCELADA) return;
      await anular(venta);
    });
    return ventasService.obtener(ventaId);
  },
};

/**
 * Lo que la venta debe sumar por sus productos, sin el envío, en los términos en que se cargan los precios: con el IVA
 * incluido o sin él (decisiones de implementación, VENTA).
 */
function objetivoDeProductos(compra: CompraTiendaAlta, fiscales: DatosFiscales): number {
  const productos = compra.totalCobrado - compra.totalEnvio;
  return fiscales.preciosIncluyenIva ? productos : sinIva(productos, fiscales.alicuotaIvaGeneral);
}

/** Asigna a cada línea el descuento que lleva la suma de sus subtotales a `objetivo`. */
function aplicarDescuentos(lineas: LineaPreparada[], objetivo: number): void {
  const brutos = lineas.map((linea) => linea.precioUnitario * linea.cantidad);
  const descuento = brutos.reduce((suma, bruto) => suma + bruto, 0) - objetivo;
  repartirDescuento(brutos, descuento).forEach((porcentaje, indice) => {
    lineas[indice]!.descuentoAplicado = porcentaje;
  });
}
