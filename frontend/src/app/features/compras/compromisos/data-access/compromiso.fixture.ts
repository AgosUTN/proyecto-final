import { CompromisoDetalleDto } from './models/compromiso.dto';

/** Cuota vencida de $1.000 con $12,50 de interés y $300 de saldo a favor del proveedor, para los tests. */
export function compromisoDePrueba(
  cambios: Partial<CompromisoDetalleDto> = {},
): CompromisoDetalleDto {
  return {
    id: 7,
    identificador: 'FA-A 0001-00001234 · 2/3',
    numeroCuota: 2,
    cantidadCuotas: 3,
    facturaId: 50,
    factura: 'FA-A 0001-00001234',
    proveedorId: 4,
    proveedor: 'Cristalería del Sur S.A.',
    fechaVencimiento: '2026-11-30',
    montoTotal: 1000,
    montoPendiente: 1000,
    interesMora: 12.5,
    estado: 'PENDIENTE',
    vencido: true,
    porVencer: false,
    diasAtraso: 13,
    cuitProveedor: '30500529446',
    facturaOrigen: {
      id: 50,
      tipo: 'FACTURA',
      denominacion: 'FA-A 0001-00001234',
      fechaEmision: '2026-10-01',
      estado: 'IMPUTADO',
      importeTotal: 3000,
    },
    plazoPagoDias: 60,
    tasaInteresMoraAnual: 35,
    motivoReclamo: null,
    metodosPago: ['TRANSFERENCIA', 'EFECTIVO'],
    saldoAFavor: 300,
    pago: null,
    historial: [
      {
        hecho: 'GENERADO',
        fechaHora: '2026-10-01T12:00:00.000Z',
        usuario: 'jperez',
        motivo: null,
      },
    ],
    ...cambios,
  };
}
