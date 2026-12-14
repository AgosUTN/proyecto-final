import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { em } from '../../shared/db/orm';
import { montoACentavos } from '../../shared/dinero';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { logger } from '../../shared/logger';
import { pagosService } from '../pagos/pagos.service';
import { TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { ERRORES as ERRORES_STOCK } from '../stock/stock.errors';
import { stockService } from '../stock/stock.service';
import { Usuario } from '../usuarios/usuario.entity';
import { numeroDeVenta } from '../ventas/numero-venta';
import { EstadoVenta, Venta } from '../ventas/venta.entity';
import { saldoPendienteDe, ventasDevolucionService } from '../ventas/ventas-devolucion.service';
import { cargarImpedimentos } from '../ventas/ventas-edicion.externos';
import { devueltasConfirmadas, ocupadoDeVenta, type OcupadoDeVenta } from '../ventas/ventas-devueltas';
import { bloquear, TIPO_MOVIMIENTO } from '../ventas/ventas.service';
import { Comprobante } from './comprobante.entity';
import { ERRORES } from './comprobantes.errors';
import type { NotaCreditoAltaDto, ReintegroDto } from './comprobantes.schemas';
import { comprobantesService } from './comprobantes.service';
import {
  ClaseNotaCredito,
  FormaReintegro,
  LineaNotaCredito,
  NotaCredito,
  tieneReintegroPendiente,
} from './nota-credito.entity';
import {
  componentesDeDevolucion,
  importeDeEnvio,
  importeDevuelto,
  lineasAcreditables,
  type ComponentesDeNota,
  type LineaAcreditable,
} from './notas-credito.calculo';
import { notasDeVenta } from './notas-credito.consultas';
import {
  cobroDelProcesador,
  comprobanteOriginalDe,
  ERROR_SIN_NOTA,
  formasDeReintegro,
  motivoSinNota,
  MotivoSinNota,
  saldoDe,
} from './notas-credito.reglas';
import { denominacionDeComprobante } from './numero-comprobante';

/** Relaciones de la venta que necesita la emisión de una nota. */
const POBLAR_VENTA = [
  'canal',
  'clienteMayorista',
  'lineas',
  'lineas.variante',
  'lineas.variante.producto',
  'cuotas',
  'comprobantes',
] as const;

/** Lo que resta acreditar de una venta. Los importes, en centavos. */
export interface Acreditacion {
  venta: Venta;
  /** Por qué la venta no admite una nota; `null` si la admite. */
  motivo: MotivoSinNota | null;
  original: Comprobante | null;
  saldo: number;
  lineas: LineaAcreditable[];
  envio: { importe: number; acreditado: number };
  formasReintegro: FormaReintegro[];
  /** Lo que el procesador de pagos todavía puede reintegrar; `null` si no cobró la venta. */
  reintegrable: number | null;
  /** Lo devuelto por los dos caminos (decisiones de implementación, DEVOLUCIÓN). */
  ocupado: OcupadoDeVenta;
}

async function acreditacionDe(venta: Venta): Promise<Acreditacion> {
  const comprobantes = venta.comprobantes.getItems();
  const notas = await notasDeVenta(venta.id);
  const ocupado = await ocupadoDeVenta(venta.id);
  const original = comprobanteOriginalDe(comprobantes);
  // Lo que las devoluciones sin nota ya comprometieron no puede acreditarse, ni con un ajuste
  const saldo = original ? Math.max(saldoDe(original, comprobantes) - ocupado.comprometido, 0) : 0;
  return {
    venta,
    motivo: motivoSinNota(venta) ?? (saldo > 0 ? null : MotivoSinNota.SIN_SALDO),
    original,
    saldo,
    lineas: lineasAcreditables(venta, ocupado),
    envio: {
      importe: importeDeEnvio(venta),
      // El envío se devuelve una sola vez, por cualquiera de los dos caminos
      acreditado: ocupado.envio.notas + ocupado.envio.devoluciones,
    },
    formasReintegro: formasDeReintegro(venta),
    reintegrable: cobroDelProcesador(venta, notas)?.disponible ?? null,
    ocupado,
  };
}

interface LineaDevuelta {
  acreditable: LineaAcreditable;
  cantidad: number;
  cantidadAlStock: number;
  importe: number;
}

interface ImportesDeNota {
  lineas: LineaDevuelta[];
  importeEnvio: number;
  /** Componentes de una devolución; `null` si son proporcionales a los del comprobante original. */
  componentes: ComponentesDeNota | null;
  total: number;
}

/** Unidades, importes y componentes de lo que se acredita, con sus controles. */
function importesDeNota(dto: NotaCreditoAltaDto, acreditacion: Acreditacion): ImportesDeNota {
  if (dto.clase === 'AJUSTE') {
    const total = montoACentavos(dto.importe);
    if (total > acreditacion.saldo) throw new ApiError(ERRORES.NOTA_EXCEDE_ORIGINAL, { campo: 'importe' });
    return { lineas: [], importeEnvio: 0, componentes: null, total };
  }

  const lineas = dto.lineas.map((devuelta, indice): LineaDevuelta => {
    const acreditable = acreditacion.lineas.find((l) => l.linea.id === devuelta.lineaVentaId);
    if (!acreditable || acreditable.devueltas + devuelta.cantidad > acreditable.linea.cantidad) {
      // RNS-DEV-01 y RNS-DEV-03: las devoluciones de una línea no superan la cantidad vendida
      throw new ApiError(ERRORES.NOTA_CANTIDAD_INVALIDA, { campo: `lineas.${indice}.cantidad` });
    }
    const { cantidad, cantidadAlStock } = devuelta;
    return { acreditable, cantidad, cantidadAlStock, importe: importeDevuelto(acreditable, cantidad) };
  });

  const { envio } = acreditacion;
  if (dto.acreditaEnvio && (envio.importe === 0 || envio.acreditado > 0)) {
    throw new ApiError(ERRORES.NOTA_ENVIO_NO_CORRESPONDE, { campo: 'acreditaEnvio' });
  }
  const importeEnvio = dto.acreditaEnvio ? envio.importe : 0;
  const componentes = componentesDeDevolucion(
    acreditacion.venta,
    lineas.map(({ acreditable, importe }) => ({ importe, alicuota: acreditable.linea.alicuotaIva })),
    importeEnvio,
  );
  // Un ajuste anterior ya acreditó parte de lo que se pagó por los productos: la nota no supera el saldo
  const total = Math.min(componentes.importeTotal, acreditacion.saldo);
  if (total === 0) throw new ApiError(ERRORES.NOTA_SIN_IMPORTE);
  return { lineas, importeEnvio, componentes: total === componentes.importeTotal ? componentes : null, total };
}

/** Controla la forma de reintegro de un importe. Devuelve la que corresponde registrar. */
function formaPara(importe: number, forma: FormaReintegro | null, acreditacion: Acreditacion): FormaReintegro | null {
  if (importe === 0) return null;
  if (!forma) throw new ApiError(ERRORES.REINTEGRO_REQUERIDO, { campo: 'formaReintegro' });
  if (!acreditacion.formasReintegro.includes(forma)) {
    throw new ApiError(ERRORES.REINTEGRO_NO_ADMITIDO, { campo: 'formaReintegro' });
  }
  if (forma === FormaReintegro.REINTEGRO_PROCESADOR && importe > (acreditacion.reintegrable ?? 0)) {
    throw new ApiError(ERRORES.REINTEGRO_SUPERA_COBRO, { campo: 'formaReintegro' });
  }
  return forma;
}

/**
 * Registra el ingreso de las unidades que vuelven al stock: las que no pueden venderse de nuevo no lo modifican. En
 * orden de variante, como las ventas, para que dos operaciones bloqueen el stock en el mismo orden.
 */
async function devolverAlStock(venta: Venta, lineas: readonly LineaDevuelta[]): Promise<void> {
  const alStock = lineas.filter((linea) => linea.cantidadAlStock > 0);
  alStock.sort((a, b) => a.acreditable.linea.variante.id - b.acreditable.linea.variante.id);
  for (const { acreditable, cantidadAlStock } of alStock) {
    await stockService.registrarMovimiento({
      variante: acreditable.linea.variante,
      tipo: TipoMovimientoStock.DEVOLUCION,
      cantidad: cantidadAlStock,
      motivo: `Devolución de la venta ${numeroDeVenta(venta.id)}`,
      lineaVenta: acreditable.linea,
    });
  }
}

/** Emite la nota dentro de su transacción y devuelve el id de su comprobante. */
async function aplicar(dto: NotaCreditoAltaDto): Promise<number> {
  const usuarioId = contextoSesion.usuarioId();
  if (usuarioId === null) throw new Error('La emisión de una nota de crédito requiere una sesión.');
  const venta = await bloquear(dto.ventaId);
  await em().populate(venta, [...POBLAR_VENTA], { refresh: true });
  const acreditacion = await acreditacionDe(venta);
  if (acreditacion.motivo) throw new ApiError(ERROR_SIN_NOTA[acreditacion.motivo]);

  const { lineas, importeEnvio, componentes, total } = importesDeNota(dto, acreditacion);
  // La nota cancela primero lo que el cliente adeuda, desde la última cuota; se le devuelve lo que excede
  const aDescontar = Math.min(total, saldoPendienteDe(venta));
  const importeReintegro = total - aDescontar;
  const formaReintegro = formaPara(importeReintegro, dto.formaReintegro, acreditacion);

  const cuotas = aDescontar > 0 ? await ventasDevolucionService.descontarDeCuotas(venta, aDescontar) : [];
  if (lineas.length > 0) {
    // Las de las notas y las de las devoluciones procesadas, más las de esta nota
    const devueltas = devueltasConfirmadas(acreditacion.ocupado);
    for (const { acreditable, cantidad } of lineas) {
      devueltas.set(acreditable.linea.id, (devueltas.get(acreditable.linea.id) ?? 0) + cantidad);
    }
    await ventasDevolucionService.actualizarEstados(venta, devueltas);
    await devolverAlStock(venta, lineas);
  }

  const nota = await comprobantesService.emitirNotaParcial(venta, total, componentes, async (comprobante) => {
    const detalle = em().create(NotaCredito, {
      comprobante,
      usuario: em().getReference(Usuario, usuarioId),
      clase: dto.clase as ClaseNotaCredito,
      motivo: dto.motivo,
      detalle: dto.detalle,
      importeEnvio,
      cuotas,
      importeReintegro,
      formaReintegro,
      // El procesador reintegra después de que ARCA autoriza la nota: hasta entonces, el reintegro está pendiente
      fechaReintegro: formaReintegro && formaReintegro !== FormaReintegro.REINTEGRO_PROCESADOR ? new Date() : null,
    });
    for (const { acreditable, cantidad, cantidadAlStock, importe } of lineas) {
      em().create(LineaNotaCredito, { nota: detalle, lineaVenta: acreditable.linea, cantidad, cantidadAlStock, importe });
    }
    await em().flush();
  });
  return nota.id;
}

/** Nota parcial de un comprobante, con su venta bloqueada. */
async function notaBloqueada(comprobanteId: number): Promise<{ nota: NotaCredito; venta: Venta }> {
  const nota = await em().findOneOrFail(
    NotaCredito,
    { comprobante: comprobanteId },
    { populate: ['comprobante', 'lineas', 'lineas.lineaVenta', 'lineas.lineaVenta.variante'] },
  );
  const venta = await bloquear(nota.comprobante.venta.id);
  await em().refresh(nota);
  return { nota, venta };
}

/** Notas de crédito parciales de una venta (decisiones de implementación, COMPROBANTE). */
export const notasCreditoService = {
  /** Lo que resta acreditar de una venta: sus productos, su envío y el saldo de su comprobante. */
  async acreditacion(ventaId: number): Promise<Acreditacion> {
    const venta = await buscarOFallar(Venta, ventaId, { populate: [...POBLAR_VENTA], refresh: true });
    // El plazo de arrepentimiento corre desde la entrega del pedido
    await cargarImpedimentos(venta);
    return acreditacionDe(venta);
  },

  /**
   * Emite una nota de crédito por los productos que devuelve el cliente o por un importe. Devuelve al stock las unidades
   * indicadas, actualiza el estado de la venta, descuenta las cuotas sin cobrar de una venta mayorista y registra el
   * reintegro. Si ARCA la rechaza, nada cambia; si no responde, la nota queda pendiente de autorización.
   */
  async emitir(dto: NotaCreditoAltaDto): Promise<Comprobante> {
    const id = await em().transactional(() => aplicar(dto));
    if (dto.formaReintegro === FormaReintegro.REINTEGRO_PROCESADOR) {
      try {
        await notasCreditoService.reintegrar(id, { formaReintegro: FormaReintegro.REINTEGRO_PROCESADOR });
      } catch (error) {
        // La nota ya está emitida: el reintegro queda pendiente y se resuelve desde el detalle de la venta
        if (!(error instanceof ApiError && error.code === ERRORES.SIN_REINTEGRO_PENDIENTE.code)) {
          logger.warn({ error, comprobante: id }, 'El reintegro de la nota de crédito quedó pendiente.');
        }
      }
    }
    return comprobantesService.obtenerFila(id);
  },

  /**
   * Resuelve el reintegro pendiente de una nota: lo solicita de nuevo al procesador de pagos o registra que se hizo por
   * otra forma.
   */
  async reintegrar(comprobanteId: number, dto: ReintegroDto): Promise<Comprobante> {
    await em().transactional(async () => {
      const { nota, venta } = await notaBloqueada(comprobanteId);
      if (!tieneReintegroPendiente(nota)) throw new ApiError(ERRORES.SIN_REINTEGRO_PENDIENTE);
      await em().populate(venta, [...POBLAR_VENTA], { refresh: true });
      const forma = formaPara(nota.importeReintegro, dto.formaReintegro, await acreditacionDe(venta));
      if (forma === FormaReintegro.REINTEGRO_PROCESADOR) {
        const cobro = cobroDelProcesador(venta, []);
        const reintegro = cobro && (await pagosService.reintegrar(cobro.referencia, nota.importeReintegro));
        if (!reintegro) throw new ApiError(ERRORES.REINTEGRO_RECHAZADO);
        nota.referenciaReintegro = reintegro.referencia;
      }
      nota.formaReintegro = forma;
      nota.fechaReintegro = new Date();
      await em().flush();
    });
    return comprobantesService.obtenerFila(comprobanteId);
  },

  /**
   * Deja sin efecto lo que acreditó una nota que se anula antes de que ARCA la autorice: retira del stock las unidades
   * que había devuelto, restituye las cuotas y el estado de la venta, y elimina su detalle. Lo que el procesador de pagos
   * ya reintegró no puede revertirse: esa nota no se anula. Se ejecuta dentro de la transacción de la anulación.
   */
  async deshacer(comprobante: Comprobante): Promise<void> {
    if (!(await em().count(NotaCredito, { comprobante }))) return;
    const { nota, venta } = await notaBloqueada(comprobante.id);
    if (nota.formaReintegro === FormaReintegro.REINTEGRO_PROCESADOR && nota.fechaReintegro) {
      throw new ApiError(ERRORES.NOTA_REINTEGRADA);
    }
    // Una venta que se canceló después ya no vuelve atrás: solo se elimina el detalle
    if (venta.estado !== EstadoVenta.CANCELADA) {
      for (const { lineaVenta, cantidadAlStock } of nota.lineas) {
        if (cantidadAlStock === 0) continue;
        try {
          await stockService.registrarMovimiento({
            variante: lineaVenta.variante,
            tipo: TIPO_MOVIMIENTO[venta.canal.nombre],
            cantidad: -cantidadAlStock,
            motivo: `Anulación de la ${denominacionDeComprobante(comprobante)}`.replace('Nota', 'nota'),
            lineaVenta,
          });
        } catch (error) {
          if (error instanceof ApiError && error.code === ERRORES_STOCK.NEGATIVO.code) {
            throw new ApiError(ERRORES.NOTA_SIN_STOCK);
          }
          throw error;
        }
      }
      await ventasDevolucionService.restituirCuotas(venta, nota.cuotas);
      if (nota.lineas.count() > 0) {
        // Lo devuelto por los dos caminos, sin las unidades de esta nota
        const devueltas = devueltasConfirmadas(await ocupadoDeVenta(venta.id));
        for (const { lineaVenta, cantidad } of nota.lineas) {
          devueltas.set(lineaVenta.id, (devueltas.get(lineaVenta.id) ?? 0) - cantidad);
        }
        await ventasDevolucionService.actualizarEstados(venta, devueltas);
      }
    }
    for (const linea of nota.lineas.getItems()) em().remove(linea);
    comprobante.notaCredito = null;
    em().remove(nota);
    await em().flush();
  },
};
