import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { DialogoService } from '@shared/ui';
import { abrirPrecioTienda } from './precio-tienda';

const esperar = () => new Promise((r) => setTimeout(r, 0));

/** Abre el drawer del precio en la tienda y devuelve lo que se guardó y el resultado al cerrarlo. */
async function abrir(precioTienda: number | null) {
  TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  const guardados: (number | null)[] = [];
  let resultado: boolean | undefined;
  abrirPrecioTienda(TestBed.inject(DialogoService), {
    nombre: 'Copa de vino cristal',
    codigoInterno: 'BAZ-101',
    precioVenta: { valor: 14900, desde: '2026-12-01T12:00:00.000Z' },
    precioTienda,
    guardar: (precio): Observable<void> => {
      guardados.push(precio);
      return of(undefined);
    },
  }).subscribe((r) => (resultado = r));
  await esperar();
  const drawer = () => document.querySelector('app-drawer') as HTMLElement;
  const texto = () => drawer()?.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (etiqueta: string) =>
    [...drawer().querySelectorAll('button')].find((b) => b.textContent?.trim() === etiqueta)!;
  return { guardados, resultado: () => resultado, drawer, texto, boton };
}

describe('Precio en la tienda', () => {
  afterEach(() =>
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')),
  );

  it('con un precio propio muestra la diferencia con el precio de venta y lo guarda', async () => {
    const f = await abrir(16400);
    expect(f.texto()).toContain('Copa de vino cristal');
    expect(f.texto()).toContain('10,07 %');
    f.boton('Guardar precio').click();
    await esperar();
    expect(f.guardados).toEqual([16400]);
    expect(f.resultado()).toBe(true);
  });

  it('volver al precio de venta guarda el precio vacío', async () => {
    const f = await abrir(16400);
    const opcion = [...f.drawer().querySelectorAll<HTMLButtonElement>('.segmentado__opcion')].find(
      (b) => b.textContent?.includes('Precio de venta'),
    )!;
    opcion.click();
    await esperar();
    f.boton('Guardar precio').click();
    await esperar();
    expect(f.guardados).toEqual([null]);
  });
});
