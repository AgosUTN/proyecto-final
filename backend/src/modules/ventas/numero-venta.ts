/** Número con el que se muestra una venta: su identificador con al menos cinco dígitos, `V-00412`. */
export function numeroDeVenta(id: number): string {
  return `V-${String(id).padStart(5, '0')}`;
}
