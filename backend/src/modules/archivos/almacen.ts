/** Archivo leído del almacenamiento. */
export interface ArchivoLeido {
  contenido: Buffer;
  /** Tipo MIME con el que se sirve: `image/jpeg`, `image/png`… */
  tipo: string;
}

/** Resultado de guardar un archivo. */
export interface ArchivoGuardado {
  /** Identifica el archivo dentro del almacenamiento; lo conserva quien lo guardó para leerlo o eliminarlo. */
  clave: string;
  /**
   * Dirección pública desde la que el navegador puede descargarlo directamente (por ejemplo, la de un almacenamiento en
   * la nube). `null` si el archivo se sirve a través de la API.
   */
  urlPublica: string | null;
}

/**
 * Almacenamiento de archivos (convenciones, sección 7.6). Cada implementación guarda los bytes en un lugar distinto; la
 * que se usa la elige `ALMACENAMIENTO_ARCHIVOS`. Quien guarda un archivo no conoce dónde queda.
 */
export interface Almacen {
  guardar(contenido: Buffer, tipo: string): Promise<ArchivoGuardado>;
  /** `null` si la clave no existe. */
  obtener(clave: string): Promise<ArchivoLeido | null>;
  /** No falla si la clave ya no existe. Participa de la transacción en curso cuando el almacenamiento lo permite. */
  eliminar(clave: string): Promise<void>;
}
