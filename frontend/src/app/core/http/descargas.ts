import { HttpClient, HttpHeaders } from '@angular/common/http';
import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

/** Archivo que devolvió la API, con el nombre que informó en `Content-Disposition`, si lo informó. */
export interface ArchivoDescargado {
  contenido: Blob;
  nombre: string | null;
}

/**
 * Nombre de archivo de una cabecera `Content-Disposition`: `filename*` (RFC 5987, codificado) si está, y si no
 * `filename`, con o sin comillas. `null` si la cabecera no informa ninguno.
 */
export function nombreDeArchivo(cabecera: string | null): string | null {
  if (!cabecera) return null;
  const codificado = /filename\*\s*=\s*(?:[\w-]+)?'[^']*'([^;]+)/i.exec(cabecera);
  if (codificado?.[1]) {
    try {
      return decodeURIComponent(codificado[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // Codificación inválida: se usa `filename`
    }
  }
  const simple = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(cabecera);
  const nombre = (simple?.[1] ?? simple?.[2])?.trim();
  return nombre || null;
}

/**
 * Descarga de archivos que genera la API (el PDF de una orden de compra). `obtener` los pide como `Blob`, con la
 * sesión, de modo que los errores llegan como `ApiError` igual que en el resto de las solicitudes (el interceptor de
 * errores lee el cuerpo del `Blob`); `guardar` los entrega al navegador con el nombre que informó la API.
 */
@Injectable({ providedIn: 'root' })
export class Descargas {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);

  /** Pide el archivo de una URL lógica de la API (`ordenes-compra/7/archivo`). */
  obtener(url: string): Observable<ArchivoDescargado> {
    return this.http.get(url, { responseType: 'blob', observe: 'response' }).pipe(
      map((respuesta) => ({
        contenido: respuesta.body ?? new Blob(),
        nombre: nombreDeArchivo(
          (respuesta.headers ?? new HttpHeaders()).get('Content-Disposition'),
        ),
      })),
    );
  }

  /** Entrega el archivo al navegador para guardarlo, con su nombre o, si la API no lo informó, `porDefecto`. */
  guardar(archivo: ArchivoDescargado, porDefecto: string): void {
    const url = URL.createObjectURL(archivo.contenido);
    const enlace = this.document.createElement('a');
    enlace.href = url;
    enlace.download = archivo.nombre ?? porDefecto;
    enlace.rel = 'noopener';
    enlace.style.display = 'none';
    this.document.body.appendChild(enlace);
    try {
      enlace.click();
    } finally {
      enlace.remove();
      // El navegador ya tomó el archivo al hacer clic: la URL temporal se libera después
      setTimeout(() => URL.revokeObjectURL(url));
    }
  }
}
