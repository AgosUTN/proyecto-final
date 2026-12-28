import { Pipe, PipeTransform } from '@angular/core';

const ONCE_DIGITOS = /^(\d{2})(\d{8})(\d)$/;

/**
 * CUIT con guiones: `20123456786` → `20-12345678-6`. La API guarda y devuelve los 11 dígitos sin guiones; un valor
 * con otro formato se devuelve sin cambios.
 */
export function formatearCuit(cuit: string): string {
  const partes = ONCE_DIGITOS.exec(cuit);
  return partes ? `${partes[1]}-${partes[2]}-${partes[3]}` : cuit;
}

/** {{ proveedor.cuit | cuit }} → `20-12345678-6`. Sin valor, devuelve una cadena vacía. */
@Pipe({ name: 'cuit' })
export class CuitPipe implements PipeTransform {
  transform(valor: string | null | undefined): string {
    return valor ? formatearCuit(valor) : '';
  }
}
