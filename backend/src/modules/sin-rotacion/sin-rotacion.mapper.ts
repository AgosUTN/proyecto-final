import { centavosAMonto } from '../../shared/dinero';
import type { SinRotacionFilaDto } from './sin-rotacion.dto';
import type { VarianteSinRotacion } from './sin-rotacion.service';

export const SinRotacionMapper = {
  fila: (v: VarianteSinRotacion): SinRotacionFilaDto => ({
    varianteId: v.varianteId,
    productoId: v.productoId,
    producto: v.producto,
    codigoSku: v.codigoSku,
    color: v.color,
    material: v.material,
    tamanio: v.tamanio,
    categoria: v.categoria,
    disponible: v.disponible,
    ultimaVenta: v.ultimaVenta?.toISOString() ?? null,
    diasSinVenta: v.diasSinVenta,
    costoVigente: v.costoVigente === null ? null : centavosAMonto(v.costoVigente),
    valorInmovilizado: centavosAMonto(v.valorInmovilizado),
    descuentoVigente: v.descuentoVigente,
  }),
};
