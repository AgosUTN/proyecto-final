import { Observable } from 'rxjs';
import { formatearArs } from '@core/formatters/ars.pipe';
import { atributosDe, textoDeStock } from '@core/ventas/ticket';
import { Paginado } from '@shared/data-access/api.types';
import { ConsultaReferencia, FuenteReferencia } from '@shared/ui';
import { VarianteDto } from './models/ventas.dto';

/** Producto y variante de una fila de la búsqueda: «Copa Bordeaux · Transparente». */
export function nombreVariante(
  v: Pick<VarianteDto, 'producto' | 'color' | 'material' | 'tamanio'>,
): string {
  const atributos = atributosDe(v);
  return atributos ? `${v.producto} · ${atributos}` : v.producto;
}

/** Variantes activas que se agregan a una venta o que se asignan a un producto de la compra (selector de referencia). */
export function fuenteVariantes(
  buscar: (consulta: ConsultaReferencia) => Observable<Paginado<VarianteDto>>,
): FuenteReferencia<VarianteDto> {
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (v) => v.varianteId,
    etiqueta: nombreVariante,
    codigo: (v) =>
      `${v.codigoSku} · ${v.precioVigente === null ? 'Sin precio' : formatearArs(v.precioVigente)} · ${textoDeStock(v)}`,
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
    buscar,
    paginada: true,
    amplia: true,
    descripcion: 'Variantes activas, con su stock disponible y su precio vigente.',
  };
}
