import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToastService } from '@shared/ui';
import { comprobanteDePrueba } from '../data-access/comprobante.fixture';
import { ComprobanteDetalleDto } from '../data-access/models/comprobante.dto';
import ComprobanteFichaPage from './comprobante-ficha-page';

const esperar = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
};

async function crear(datos: ComprobanteDetalleDto) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          {
            path: 'compras/facturas/:id/ver',
            component: ComprobanteFichaPage,
            data: { modo: 'lectura' },
          },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: () => true, autenticado: () => true, limpiar: () => undefined },
      },
      { provide: ToastService, useValue: { exito: vi.fn(), error: vi.fn() } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/compras/facturas/50/ver');
  await esperar();
  backend.expectOne('comprobantes-proveedor/50').flush({ datos });
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string, contenedor: ParentNode = raiz) =>
    [...contenedor.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
  return { backend, raiz, texto, boton };
}

describe('Ficha de una factura de proveedor', () => {
  it('observada, informa las unidades de más y ofrece la nota de crédito', async () => {
    const f = await crear(comprobanteDePrueba());
    expect(f.texto()).toContain('La línea 1 factura 2 unidades más de las que corresponden.');
    const nota = [...f.raiz.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === 'Registrar nota de crédito',
    );
    expect(nota?.getAttribute('href')).toBe('/compras/facturas/nueva?factura=50');
  });

  it('se anula con confirmación y muestra el estado nuevo', async () => {
    const f = await crear(comprobanteDePrueba());
    f.boton('Anular factura')!.click();
    await esperar();
    const dialogo = document.querySelector('.cdk-overlay-container') as HTMLElement;
    expect(dialogo.textContent).toContain('FA-A 0001-00001234');
    f.boton('Anular factura', dialogo)!.click();
    await esperar();
    f.backend
      .expectOne((r) => r.method === 'POST' && r.url === 'comprobantes-proveedor/50/anular')
      .flush({ datos: comprobanteDePrueba({ estado: 'ANULADO', anulable: false }) });
    await esperar();
    expect(f.texto()).toContain('Anulad');
    expect(f.boton('Anular factura')).toBeUndefined();
  });

  it('con compromisos pagados, explica por qué no puede anularse', async () => {
    const f = await crear(
      comprobanteDePrueba({
        estado: 'IMPUTADO',
        anulable: false,
        impedimentoAnulacion: 'CON_PAGOS',
      }),
    );
    expect(f.boton('Anular factura')).toBeUndefined();
    expect(f.texto()).toContain('tiene compromisos pagados');
  });
});
