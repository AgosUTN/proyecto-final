import { Pipe, PipeTransform } from '@angular/core';

/**
 * CUIT con guiones: {{ proveedor.cuit | cuit }} → `30-71234567-1`. El backend lo guarda y lo envía sin guiones. Un valor
 * que no tiene 11 dígitos se muestra tal como llega.
 */
@Pipe({ name: 'cuit' })
export class CuitPipe implements PipeTransform {
  transform(valor: string | null | undefined): string {
    if (!valor) return '';
    const digitos = valor.replace(/\D/g, '');
    return digitos.length === 11
      ? `${digitos.slice(0, 2)}-${digitos.slice(2, 10)}-${digitos.slice(10)}`
      : valor;
  }
}
