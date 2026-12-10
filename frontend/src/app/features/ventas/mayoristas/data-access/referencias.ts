import { formatearArs } from '@core/formatters/ars.pipe';
import { atributosDe } from '@core/ventas/ticket';
import { FuenteReferencia } from '@shared/ui';
import { VarianteDto } from './models/ventas-mayoristas.dto';
import { VentasMayoristasApi } from './ventas-mayoristas.api';

/** Producto y variante de una fila de la búsqueda: «Copa Bordeaux · Transparente». */
export function nombreVariante(v: VarianteDto): string {
  const atributos = atributosDe(v);
  return atributos ? `${v.producto} · ${atributos}` : v.producto;
}

/**
 * Variantes activas que se agregan a la venta (selector de referencia, design-system.md): el buscador de la tabla con su
 * lista completa.
 */
export function fuenteVariantes(api: VentasMayoristasApi): FuenteReferencia<VarianteDto> {
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (v) => v.varianteId,
    etiqueta: nombreVariante,
    // En las sugerencias, junto al SKU, el precio y el stock disponible para vender sin abrir la lista completa
    codigo: (v) =>
      `${v.codigoSku} · ${v.precioVigente === null ? 'Sin precio' : formatearArs(v.precioVigente)} · ${v.disponible} ${v.disponible === 1 ? 'disponible' : 'disponibles'}`,
    columnas: [
      { clave: 'producto', encabezado: 'Producto', principal: true, valor: nombreVariante },
      { clave: 'codigoSku', encabezado: 'SKU', valor: (v) => v.codigoSku },
      { clave: 'disponible', encabezado: 'Disponible', alinear: 'fin', valor: (v) => v.disponible },
      {
        clave: 'precioVigente',
        encabezado: 'Precio',
        alinear: 'fin',
        valor: (v) => (v.precioVigente === null ? null : formatearArs(v.precioVigente)),
      },
    ],
    buscar: (consulta) => api.buscarVariantes(consulta),
    paginada: true,
    amplia: true,
    descripcion: 'Variantes activas, con su stock disponible y su precio vigente.',
  };
}
