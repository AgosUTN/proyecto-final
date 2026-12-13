import type { ConfiguracionVencimientosDetalleDto } from './configuracion-vencimientos.dto';
import type { ConfiguracionVencimientos } from './configuracion-vencimientos.entity';

export const ConfiguracionVencimientosMapper = {
  detalle: (c: ConfiguracionVencimientos): ConfiguracionVencimientosDetalleDto => ({
    diasAnticipacionVencimientos: c.diasAnticipacionVencimientos,
    fechaUltimaModificacion: c.fechaUltimaModificacion.toISOString(),
  }),
};
