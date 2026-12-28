import { IsolationLevel, type FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar, type Pagina } from '../../shared/http/paginacion';
import type { ComprobanteProveedor } from '../comprobantes-proveedor/comprobante-proveedor.entity';
import { condicionDeBusqueda } from '../comprobantes-proveedor/comprobantes-proveedor.busqueda';
import { saldoAFavorDisponible } from '../comprobantes-proveedor/comprobantes-proveedor.saldo';
import { configuracionVencimientosService } from '../configuracion-vencimientos/configuracion-vencimientos.service';
import { proveedoresService } from '../proveedores/proveedores.service';
import { CompromisoPago, EstadoCompromisoPago } from './compromiso-pago.entity';
import { cuotasDe, diasDeAtraso, interesPorMora } from './compromisos-pago.cuotas';
import { ERRORES } from './compromisos-pago.errors';
import { historialDe, type MovimientoDeCompromiso } from './compromisos-pago.historial';
import { controlarFechaDePago, moraAl, registrarPago, type MoraDeCompromiso } from './compromisos-pago.pago';
import {
  FiltroEstadoCompromiso,
  type CompromisoPagoPaginaDto,
  type PagoAltaDto,
  type ReclamoAltaDto,
} from './compromisos-pago.schemas';
import { PagoProveedor } from './pago-proveedor.entity';

/** Un compromiso con lo que se calcula al consultarlo. Importes en centavos. */
export interface CompromisoConSituacion {
  compromiso: CompromisoPago;
  pendiente: number;
  interes: number;
  vencido: boolean;
  porVencer: boolean;
  diasAtraso: number;
}

export interface DetalleCompromiso extends CompromisoConSituacion {
  /** Nulo mientras no está PAGADO. Con quien lo registró. */
  pago: PagoProveedor | null;
  /** Saldo a favor disponible del proveedor, en centavos. */
  saldoAFavor: number;
  historial: MovimientoDeCompromiso[];
}

const POBLAR = ['factura.proveedor'] as const;
/** Cada lectura ve lo último confirmado después de esperar el bloqueo del proveedor. */
const TRANSACCION = { isolationLevel: IsolationLevel.READ_COMMITTED };

/** Compromisos sin pago: los PENDIENTES y los que están EN_RECLAMO, cuya mora sigue corriendo. */
export const SIN_PAGO = { estado: { $ne: EstadoCompromisoPago.PAGADO } } as const;

/** Último día de vencimiento que cuenta como «por vencer» (decisiones de implementación, COMPROMISO_PAGO). */
export async function limitePorVencer(hoy: string): Promise<string> {
  return sumarDias(hoy, await configuracionVencimientosService.diasAnticipacion());
}

/** Situación de un compromiso a la fecha: lo que no se guarda. El interés de uno pagado es el de su pago. */
function situacionDe(compromiso: CompromisoPago, hoy: string, limite: string, interesPagado: number): CompromisoConSituacion {
  const sinPago = compromiso.estado !== EstadoCompromisoPago.PAGADO;
  const diasAtraso = sinPago ? diasDeAtraso(compromiso.fechaVencimiento, hoy) : 0;
  return {
    compromiso,
    pendiente: sinPago ? compromiso.montoTotal : 0,
    interes: sinPago ? interesPorMora(compromiso, hoy) : interesPagado,
    vencido: diasAtraso > 0,
    porVencer: sinPago && diasAtraso === 0 && compromiso.fechaVencimiento <= limite,
    diasAtraso,
  };
}

/** Situación de una lista de compromisos a la fecha actual. */
export async function conSituacion(compromisos: readonly CompromisoPago[]): Promise<CompromisoConSituacion[]> {
  const hoy = diaEnArgentina();
  const limite = await limitePorVencer(hoy);
  const pagados = compromisos.filter(({ estado }) => estado === EstadoCompromisoPago.PAGADO);
  const pagos = pagados.length
    ? await em().find(PagoProveedor, { compromiso: { $in: pagados.map(({ id }) => id) } })
    : [];
  const intereses = new Map(pagos.map((pago) => [pago.compromiso.id, pago.montoInteresMora]));
  return compromisos.map((compromiso) => situacionDe(compromiso, hoy, limite, intereses.get(compromiso.id) ?? 0));
}

/** Condición del filtro por estado; los inferidos dependen de la fecha y de los días de anticipación. */
async function condicionDeEstado(estado: FiltroEstadoCompromiso): Promise<FilterQuery<CompromisoPago>> {
  const hoy = diaEnArgentina();
  if (estado === FiltroEstadoCompromiso.VENCIDO) return { ...SIN_PAGO, fechaVencimiento: { $lt: hoy } };
  if (estado === FiltroEstadoCompromiso.POR_VENCER) {
    return { ...SIN_PAGO, fechaVencimiento: { $gte: hoy, $lte: await limitePorVencer(hoy) } };
  }
  return { estado: EstadoCompromisoPago[estado] };
}

/**
 * Compromiso para cambiar su estado, con su proveedor bloqueado: los documentos y los pagos de un proveedor se registran
 * de a uno (convenciones, sección 7.3).
 */
async function bloquearCompromiso(id: number): Promise<CompromisoPago> {
  const { factura } = await buscarOFallar(CompromisoPago, id, { populate: [...POBLAR] });
  await proveedoresService.bloquear(factura.proveedor.id);
  return (await buscarOFallar(CompromisoPago, id, { populate: [...POBLAR], refresh: true })) as CompromisoPago;
}

/** Compromisos de pago: las cuotas de las facturas imputadas (CUU5.3 y CUU6.1). */
export const compromisosPagoService = {
  async listar(query: CompromisoPagoPaginaDto): Promise<Pagina<CompromisoConSituacion>> {
    const condiciones: FilterQuery<CompromisoPago>[] = [];
    if (query.proveedorId !== undefined) condiciones.push({ factura: { proveedor: query.proveedorId } });
    if (query.facturaId !== undefined) condiciones.push({ factura: query.facturaId });
    if (query.estado) condiciones.push(await condicionDeEstado(query.estado));
    if (query.desde) condiciones.push({ fechaVencimiento: { $gte: query.desde } });
    if (query.hasta) condiciones.push({ fechaVencimiento: { $lte: query.hasta } });
    if (query.q) condiciones.push({ factura: condicionDeBusqueda(query.q) } as FilterQuery<CompromisoPago>);
    const pagina = await paginar(em(), CompromisoPago, query, {
      where: { $and: condiciones } as FilterQuery<CompromisoPago>,
      populate: [...POBLAR],
      ordenes: {
        vencimiento: (direccion) => ({ fechaVencimiento: direccion }),
        proveedor: (direccion) => ({ factura: { proveedor: { razonSocial: direccion } } }),
        monto: (direccion) => ({ montoTotal: direccion }),
      },
    });
    return { ...pagina, datos: await conSituacion(pagina.datos) };
  },

  async obtener(id: number): Promise<DetalleCompromiso> {
    const compromiso = (await buscarOFallar(CompromisoPago, id, {
      populate: [...POBLAR],
      refresh: true,
    })) as CompromisoPago;
    const [situacion] = await conSituacion([compromiso]);
    return {
      ...situacion!,
      pago: (await em().findOne(
        PagoProveedor,
        { compromiso: id },
        { populate: ['usuarioRegistro'] },
      )) as PagoProveedor | null,
      saldoAFavor: await saldoAFavorDisponible(compromiso.factura.proveedor.id),
      historial: await historialDe(id),
    };
  },

  /** Interés y total de un compromiso sin pago si se paga ese día, para el formulario del pago. */
  async mora(id: number, fecha = diaEnArgentina()): Promise<MoraDeCompromiso> {
    const compromiso = (await buscarOFallar(CompromisoPago, id, { populate: ['factura'] })) as CompromisoPago;
    if (compromiso.estado === EstadoCompromisoPago.PAGADO) throw new ApiError(ERRORES.YA_PAGADO);
    controlarFechaDePago(compromiso, fecha, 'fecha');
    return moraAl(compromiso, fecha);
  },

  /**
   * Paga un compromiso PENDIENTE por su total, con el interés hasta la fecha del pago (reemplaza RNS-CPG-02 y RNS-CPG-07).
   */
  async pagar(id: number, dto: PagoAltaDto): Promise<DetalleCompromiso> {
    await em().transactional(async () => registrarPago(await bloquearCompromiso(id), dto), TRANSACCION);
    return compromisosPagoService.obtener(id);
  },

  /** Compromisos de una factura, por cuota. */
  async deFactura(facturaId: number): Promise<CompromisoConSituacion[]> {
    const compromisos = (await em().find(
      CompromisoPago,
      { factura: facturaId },
      { populate: [...POBLAR], orderBy: { numeroCuota: 'asc' }, refresh: true },
    )) as CompromisoPago[];
    return conSituacion(compromisos);
  },

  /**
   * Genera los compromisos de una factura que se imputa: uno por cada cuota de su condición de pago (reemplaza
   * RNS-CPG-01). Dentro de la transacción de la imputación.
   */
  generar(factura: ComprobanteProveedor): void {
    const cuotas = cuotasDe({
      importeTotal: factura.importeTotal,
      fechaEmision: factura.fechaEmision,
      cantidadCuotas: factura.cantidadCuotas!,
      diasPrimeraCuota: factura.diasPrimeraCuota!,
      diasEntreCuotas: factura.diasEntreCuotas!,
    });
    for (const cuota of cuotas) {
      em().create(CompromisoPago, {
        ...cuota,
        factura,
        tasaInteresMoraAnual: Number(factura.tasaInteresMoraAnual ?? 0),
        estado: EstadoCompromisoPago.PENDIENTE,
      });
    }
  },

  /** Si alguna cuota de la factura está pagada: la factura ya no se anula. */
  async tienePagos(facturaId: number): Promise<boolean> {
    return (await em().count(CompromisoPago, { factura: facturaId, estado: EstadoCompromisoPago.PAGADO })) > 0;
  },

  /** Elimina los compromisos de una factura que se anula. Dentro de su transacción y con el proveedor bloqueado. */
  async eliminarDeFactura(facturaId: number): Promise<void> {
    for (const compromiso of await em().find(CompromisoPago, { factura: facturaId })) em().remove(compromiso);
  },

  /** RNS-CPG-06: abre un reclamo sobre un compromiso PENDIENTE, que no se paga hasta resolverlo. La mora sigue corriendo. */
  async abrirReclamo(id: number, dto: ReclamoAltaDto): Promise<DetalleCompromiso> {
    await em().transactional(async () => {
      const compromiso = await bloquearCompromiso(id);
      if (compromiso.estado !== EstadoCompromisoPago.PENDIENTE) throw new ApiError(ERRORES.NO_RECLAMABLE);
      compromiso.estado = EstadoCompromisoPago.EN_RECLAMO;
      compromiso.motivoReclamo = dto.motivo;
    }, TRANSACCION);
    return compromisosPagoService.obtener(id);
  },

  /** RNS-CPG-06: resuelve el reclamo. El compromiso vuelve a PENDIENTE y el motivo queda en su auditoría. */
  async resolverReclamo(id: number): Promise<DetalleCompromiso> {
    await em().transactional(async () => {
      const compromiso = await bloquearCompromiso(id);
      if (compromiso.estado !== EstadoCompromisoPago.EN_RECLAMO) throw new ApiError(ERRORES.SIN_RECLAMO);
      compromiso.estado = EstadoCompromisoPago.PENDIENTE;
      compromiso.motivoReclamo = null;
    }, TRANSACCION);
    return compromisosPagoService.obtener(id);
  },
};
