import type { PoliticaDevolucionDetalleDto } from './politica-devolucion.dto';
import type { PoliticaDevolucion } from './politica-devolucion.entity';

export const PoliticaDevolucionMapper = {
  detalle: (p: PoliticaDevolucion): PoliticaDevolucionDetalleDto => ({
    diasHastaSinMotivo: p.diasHastaSinMotivo,
    diasHastaSinMotivoDistancia: p.diasHastaSinMotivoDistancia,
    fechaUltimaModificacion: p.fechaUltimaModificacion.toISOString(),
  }),
};
