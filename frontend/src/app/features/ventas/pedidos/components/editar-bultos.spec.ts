import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { DatosEditarBultos, EditarBultos } from './editar-bultos';

const PROPUESTO = { pesoKg: 4, largoCm: 80, anchoCm: 80, altoCm: 80, valorDeclarado: 160000 };

async function crear(datos: Partial<DatosEditarBultos> = {}) {
  const close = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: DIALOG_DATA,
        useValue: {
          venta: 'V-00001',
          bultos: [],
          propuesto: PROPUESTO,
          valorLineas: 160000,
          ...datos,
        },
      },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EditarBultos);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;
  /** Envía el formulario como lo hace el botón del pie; devuelve si se evitó el envío nativo. */
  const enviar = async () => {
    const evento = new Event('submit', { cancelable: true });
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(evento);
    await fixture.whenStable();
    return evento.defaultPrevented;
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { close, enviar, texto, raiz, fixture };
}

describe('EditarBultos', () => {
  it('guarda el bulto propuesto sin recargar la página', async () => {
    const { enviar, close, texto } = await crear();
    expect(texto()).toContain('Valor declarado: $160.000 de $160.000.');

    expect(await enviar()).toBe(true);
    expect(close).toHaveBeenCalledWith([PROPUESTO]);
  });

  it('RNS-ENV-09: no guarda un valor declarado mayor que el de las líneas', async () => {
    const { enviar, close } = await crear({ valorLineas: 100000 });
    await enviar();
    expect(close).not.toHaveBeenCalled();
  });

  it('sin datos del catálogo, exige el peso y las medidas', async () => {
    const { enviar, close, texto } = await crear({ propuesto: null });
    await enviar();
    expect(close).not.toHaveBeenCalled();
    expect(texto()).toContain('Campo obligatorio.');
  });
});
