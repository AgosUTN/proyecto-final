import { Paginado } from '@shared/data-access/api.types';
import { FuenteReferencia } from '@shared/ui';
import { Observable, delay, of } from 'rxjs';

/** Registro genérico de la guía: no representa datos del negocio. */
export interface RegistroEjemplo {
  id: number;
  codigo: string;
  nombre: string;
  grupo: string;
}

const NOMBRES = ['Primer', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto'];
const GRUPOS = ['Primer grupo', 'Segundo grupo'];

const REGISTROS: RegistroEjemplo[] = GRUPOS.flatMap((grupo, g) =>
  NOMBRES.map((nombre, n) => {
    const id = g * NOMBRES.length + n + 1;
    return {
      id,
      codigo: `EJ-${String(id).padStart(3, '0')}`,
      nombre: `${nombre} registro`,
      grupo,
    };
  }),
);

/** Simula la búsqueda de la API: por código, nombre o grupo, paginada. */
function buscar(q: string, pagina: number, tamanio: number): Observable<Paginado<RegistroEjemplo>> {
  const texto = q.toLowerCase();
  const filtrados = REGISTROS.filter((r) =>
    [r.codigo, r.nombre, r.grupo].some((v) => v.toLowerCase().includes(texto)),
  );
  const datos = filtrados.slice((pagina - 1) * tamanio, pagina * tamanio);
  return of({ datos, total: filtrados.length, pagina, tamanio }).pipe(delay(150));
}

/** Fuente de ejemplo del selector de referencia, con la ficha del formulario de ejemplo. */
export function fuenteEjemplo(
  opciones: Partial<FuenteReferencia<RegistroEjemplo>> = {},
): FuenteReferencia<RegistroEjemplo> {
  return {
    nombre: { singular: 'registro', plural: 'registros' },
    clave: (r) => r.id,
    etiqueta: (r) => `${r.grupo} › ${r.nombre}`,
    codigo: (r) => r.codigo,
    columnas: [
      { clave: 'nombre', encabezado: 'Registro', principal: true, valor: (r) => r.nombre },
      { clave: 'grupo', encabezado: 'Grupo', valor: (r) => r.grupo },
      { clave: 'codigo', encabezado: 'Código', valor: (r) => r.codigo },
    ],
    buscar: ({ q, pagina, tamanio }) => buscar(q, pagina, tamanio),
    ficha: 'ejemplo',
    ...opciones,
  };
}

/** Registro de ejemplo por id, para informar el valor actual de un selector. */
export function registroEjemplo(id: number): RegistroEjemplo {
  return REGISTROS[id - 1];
}
