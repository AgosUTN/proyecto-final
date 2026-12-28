import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { compromisoDePrueba } from '../data-access/compromiso.fixture';
import VencimientosPage from './vencimientos-page';

const esperar = () => new Promise((r) => setTimeout(r, 0));

describe('Agenda de vencimientos', () => {
  it('agrupa las cuotas por día, con el total de cada uno', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'compras/compromisos/vencimientos', component: VencimientosPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/compras/compromisos/vencimientos');
    await esperar();
    backend.match((r) => r.url === 'proveedores').forEach((r) => r.flush({ datos: [], total: 0 }));
    backend
      .expectOne((r) => r.url === 'compromisos-pago/vencimientos')
      .flush({
        datos: {
          diasAnticipacion: 7,
          dias: [
            {
              fecha: '2026-11-30',
              vencido: true,
              montoPendiente: 2000,
              interesMora: 25,
              compromisos: [
                compromisoDePrueba(),
                compromisoDePrueba({ id: 8, identificador: 'FA-A 0001-00009999 · 1/1' }),
              ],
            },
          ],
        },
      });
    await esperar();
    await esperar();
    const texto = harness.routeNativeElement?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(texto).toContain('2 cuotas vencidas');
    expect(texto).toContain('30/11/2026');
    expect(texto).toContain('$2.000');
    expect(texto).toContain('FA-A 0001-00009999 · 1/1');
  });
});
