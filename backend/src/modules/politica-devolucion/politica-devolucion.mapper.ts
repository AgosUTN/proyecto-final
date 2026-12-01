import type { PoliticaDevolucionDetalleDto } from './politica-devolucion.dto';
import type { PoliticaDevolucion } from './politica-devolucion.entity';

export const PoliticaDevolucionMapper = {
  detalle: (p: PoliticaDevolucion): PoliticaDevolucionDetalleDto => ({
    diasHastaSinMotivo: p.diasHastaSinMotivo,
    fechaUltimaModificacion: p.fechaUltimaModificacion.toISOString(),
  }),
};
