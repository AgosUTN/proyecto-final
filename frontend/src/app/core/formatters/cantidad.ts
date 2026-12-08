/** Cantidad de un movimiento de stock con su signo: `+12`, `−2` (signo menos tipográfico). */
export function cantidadConSigno(cantidad: number): string {
  const valor = Math.abs(cantidad).toLocaleString('es-AR');
  if (cantidad > 0) return `+${valor}`;
  return cantidad < 0 ? `−${valor}` : '0';
}
