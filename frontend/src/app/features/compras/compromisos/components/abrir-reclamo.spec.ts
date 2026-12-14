import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { compromisoDePrueba } from '../data-access/compromiso.fixture';
import { AbrirReclamo } from './abrir-reclamo';

const esperar = () => new Promise((r) => setTimeout(r, 0));

describe('Abrir un reclamo', () => {
  it('exige el motivo y cierra con el compromiso en reclamo', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DIALOG_DATA, useValue: compromisoDePrueba() },
        { provide: DialogRef, useValue: { close } },
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const raiz = TestBed.createComponent(AbrirReclamo).nativeElement as HTMLElement;
    await esperar();
    const enviar = () => raiz.querySelector('form')!.dispatchEvent(new Event('submit'));
    enviar();
    await esperar();
    expect(raiz.textContent).toContain('Campo obligatorio.');
    backend.expectNone('compromisos-pago/7/reclamo');

    const motivo = raiz.querySelector('textarea')!;
    motivo.value = '  Importe mayor que el pactado.  ';
    motivo.dispatchEvent(new Event('input'));
    enviar();
    const solicitud = backend.expectOne('compromisos-pago/7/reclamo');
    expect(solicitud.request.body).toEqual({ motivo: 'Importe mayor que el pactado.' });
    const actualizado = compromisoDePrueba({ estado: 'EN_RECLAMO' });
    solicitud.flush({ datos: actualizado });
    expect(close).toHaveBeenCalledWith(actualizado);
  });
});
