import type { ZodObject, ZodType } from 'zod';
import type { Permiso } from '../auth/permisos';
import type { DefinicionError } from '../http/api-error';

export type MetodoHttp = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Documentación de una ruta. Cada `*.routes.ts` exporta la lista de las suyas junto con su router. */
export interface DocRuta {
  metodo: MetodoHttp;
  /** Ruta relativa al módulo, con la sintaxis de Express: `/`, `/:id`. */
  ruta: string;
  resumen: string;
  descripcion?: string;
  /**
   * Permiso que exige la ruta o, con una lista, permisos de los que alcanza uno. Sin permiso, la ruta solo exige sesión,
   * salvo que sea `publica`.
   */
  permiso?: Permiso | [Permiso, ...Permiso[]];
  publica?: boolean;
  params?: ZodObject;
  query?: ZodObject;
  body?: ZodType;
  /** Cuerpo binario (por ejemplo, una imagen) con los tipos MIME que acepta, en lugar de `body` JSON. */
  cuerpoBinario?: string[];
  respuesta: {
    status: number;
    descripcion: string;
    esquema?: ZodType;
    /** Respuesta binaria con estos tipos MIME (por ejemplo, el archivo de una foto), en lugar de `esquema` JSON. */
    binaria?: string[];
  };
  /** Errores de negocio que puede devolver la ruta. Los comunes (400, 401, 403, 404, 500) se agregan solos. */
  errores?: DefinicionError[];
}

/** Conjunto de rutas documentadas bajo un mismo prefijo (un módulo o las rutas propias de la app). */
export interface GrupoDocumentado {
  prefijo: string;
  etiqueta: string;
  rutas: DocRuta[];
}
