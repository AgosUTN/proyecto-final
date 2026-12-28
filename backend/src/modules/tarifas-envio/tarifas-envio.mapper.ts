import { centavosAMonto } from '../../shared/dinero';
import type { ConfiguracionEnvio } from './configuracion-envio.entity';
import type { TarifaEnvio } from './tarifa-envio.entity';
import type { ConfiguracionEnvioDto, TarifaEnvioDetalleDto, TarifaEnvioFilaDto } from './tarifas-envio.dto';

const monto = (centavos: number | null | undefined) => (centavos == null ? null : centavosAMonto(centavos));

export const TarifaEnvioMapper = {
  fila: (t: TarifaEnvio): TarifaEnvioFilaDto => ({
    id: t.id,
    provincia: t.provincia,
    importe: monto(t.importe),
    diasEntrega: t.diasEntrega,
  }),
  detalle: (t: TarifaEnvio): TarifaEnvioDetalleDto => ({
    ...TarifaEnvioMapper.fila(t),
    fechaUltimaModificacion: t.fechaUltimaModificacion.toISOString(),
  }),
  configuracion: (c: ConfiguracionEnvio): ConfiguracionEnvioDto => ({
    montoMinimoEnvioGratis: monto(c.montoMinimoEnvioGratis),
    fechaUltimaModificacion: c.fechaUltimaModificacion.toISOString(),
  }),
};
