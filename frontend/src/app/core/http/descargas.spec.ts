import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { Descargas, nombreDeArchivo } from './descargas';

describe('nombreDeArchivo', () => {
  it('lee filename con y sin comillas', () => {
    expect(nombreDeArchivo('attachment; filename="oc-2026-0001.pdf"')).toBe('oc-2026-0001.pdf');
    expect(nombreDeArchivo('attachment; filename=oc-2026-0001.pdf')).toBe('oc-2026-0001.pdf');
  });

  it('prefiere filename* codificado', () => {
    expect(
      nombreDeArchivo(`attachment; filename="orden.pdf"; filename*=UTF-8''orden%20n%C2%BA%201.pdf`),
    ).toBe('orden nº 1.pdf');
  });

  it('sin cabecera o sin nombre devuelve null', () => {
    expect(nombreDeArchivo(null)).toBeNull();
    expect(nombreDeArchivo('attachment')).toBeNull();
  });
});

describe('Descargas', () => {
  let descargas: Descargas;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    descargas = TestBed.inject(Descargas);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
    vi.restoreAllMocks();
  });

  it('pide el archivo como Blob y toma el nombre de Content-Disposition', async () => {
    const respuesta = firstValueFrom(descargas.obtener('ordenes-compra/7/archivo'));
    const req = backend.expectOne('ordenes-compra/7/archivo');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    const pdf = new Blob(['%PDF'], { type: 'application/pdf' });
    req.flush(pdf, {
      headers: new HttpHeaders({
        'Content-Disposition': 'attachment; filename="oc-2026-0007.pdf"',
      }),
    });
    const archivo = await respuesta;
    expect(archivo.nombre).toBe('oc-2026-0007.pdf');
    expect(archivo.contenido).toBe(pdf);
  });

  it('sin Content-Disposition, el archivo no trae nombre', async () => {
    const respuesta = firstValueFrom(descargas.obtener('ordenes-compra/7/archivo'));
    backend.expectOne('ordenes-compra/7/archivo').flush(new Blob(['%PDF']));
    expect((await respuesta).nombre).toBeNull();
  });

  it('guarda el archivo con su nombre, o con el nombre por defecto, y libera la URL temporal', () => {
    vi.useFakeTimers();
    const crear = vi.fn(() => 'blob:archivo');
    const revocar = vi.fn();
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar });
    const nombres: string[] = [];
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      nombres.push(this.download);
      expect(this.href).toBe('blob:archivo');
    });

    const contenido = new Blob(['%PDF']);
    descargas.guardar({ contenido, nombre: 'oc-2026-0007.pdf' }, 'orden.pdf');
    descargas.guardar({ contenido, nombre: null }, 'orden.pdf');
    vi.runAllTimers();

    expect(clic).toHaveBeenCalledTimes(2);
    expect(nombres).toEqual(['oc-2026-0007.pdf', 'orden.pdf']);
    expect(crear).toHaveBeenCalledWith(contenido);
    expect(revocar).toHaveBeenCalledWith('blob:archivo');
    expect(document.querySelector('a[download]')).toBeNull();
    vi.useRealTimers();
  });
});
