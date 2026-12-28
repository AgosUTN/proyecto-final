import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { diaDeHoy, sumarDias } from '@core/formatters/dia';
import { IncidenciaDto } from '../data-access/models/recepcion.dto';
import { ResolverIncidencia } from './resolver-incidencia';

/** Dos copas dañadas de un remito de 48. */
const DANADA: IncidenciaDto = {
  lineaId: 31,
  recepcionId: 9,
  numeroRemito: '0001-00004521',
  fechaRecepcion: '2026-12-10',
  proveedorId: 4,
  proveedor: 'Cristalería del Sur S.A.',
  orden: {
    id: 77,
    numeroOrden: 'OC-2026-0014',
    estado: 'PARCIALMENTE_RECIBIDA',
    cerrable: true,
  },
  varianteId: 10,
  codigoSku: 'CRI-077-AMB-350',
  productoId: 1,
  producto: 'Copa de vino',
  color: 'Ámbar',
  material: null,
  tamanio: '350 ml',
  estadoProducto: 'DANADO',
  cantidadRemito: 0,
  cantidadRecibida: 2,
  noConformes: 2,
  faltante: 0,
  observacion: 'Pie astillado.',
  resolucionesPermitidas: [
    'ACEPTADO',
    'NOTA_CREDITO_PROVEEDOR',
    'DEVOLUCION_AL_PROVEEDOR',
    'ESPERAR_REPOSICION',
  ],
};

/** Una copa que figura en el remito y no llegó. */
const FALTANTE: IncidenciaDto = {
  ...DANADA,
  lineaId: 30,
  estadoProducto: 'CONFORME',
  cantidadRemito: 48,
  cantidadRecibida: 45,
  noConformes: 0,
  faltante: 1,
  observacion: null,
  resolucionesPermitidas: ['ACEPTADO', 'NOTA_CREDITO_PROVEEDOR', 'ESPERAR_REPOSICION'],
};

async function crear(datos: IncidenciaDto) {
  const ref = { close: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(ResolverIncidencia);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const opciones = () =>
    [...raiz.querySelectorAll<HTMLOptionElement>('select option:not([disabled])')].map((o) =>
      o.textContent?.trim(),
    );
  const elegir = async (etiqueta: string) => {
    const select = raiz.querySelector('select') as HTMLSelectElement;
    select.value = [...select.options].find((o) => o.textContent?.trim() === etiqueta)!.value;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  const fecha = () => raiz.querySelector<HTMLInputElement>('input[type="date"]');
  const escribir = async (campo: HTMLInputElement | HTMLTextAreaElement, valor: string) => {
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const observacion = (valor: string) =>
    escribir(raiz.querySelector('textarea') as HTMLTextAreaElement, valor);
  const confirmar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { ref, raiz, texto, opciones, elegir, fecha, escribir, observacion, confirmar };
}

describe('Resolver una incidencia de recepción (CUU4.4)', () => {
  it('una línea dañada admite aceptar, acreditar, devolver o esperar la reposición', async () => {
    const d = await crear(DANADA);
    expect(d.texto()).toContain('Copa de vino · Ámbar · 350 ml, SKU CRI-077-AMB-350');
    expect(d.texto()).toContain('OC-2026-0014');
    expect(d.texto()).toContain('2 unidades');
    expect(d.texto()).toContain('Pie astillado.');
    expect(d.opciones()).toEqual([
      'Aceptar las unidades',
      'Nota de crédito del proveedor',
      'Devolver al proveedor',
      'Esperar la reposición',
    ]);

    await d.elegir('Devolver al proveedor');
    expect(d.texto()).toContain('vuelven al proveedor');
    expect(d.fecha()).toBeNull();
    await d.observacion('  Se retiran el lunes.  ');
    await d.confirmar();
    expect(d.ref.close).toHaveBeenCalledWith({
      resolucion: 'DEVOLUCION_AL_PROVEEDOR',
      fechaEntregaComprometida: null,
      observacion: 'Se retiran el lunes.',
    });
  });

  it('un faltante no ofrece la devolución al proveedor', async () => {
    const d = await crear(FALTANTE);
    expect(d.texto()).toContain('Faltante según el remito');
    expect(d.opciones()).toEqual([
      'Aceptar la diferencia',
      'Nota de crédito del proveedor',
      'Esperar la reposición',
    ]);
  });

  it('esperar la reposición exige una fecha comprometida que no sea anterior a hoy', async () => {
    const d = await crear(FALTANTE);
    await d.elegir('Esperar la reposición');
    expect(d.fecha()).not.toBeNull();
    await d.confirmar();
    expect(d.texto()).toContain('Campo obligatorio.');

    await d.escribir(d.fecha()!, sumarDias(diaDeHoy(), -1));
    await d.confirmar();
    expect(d.raiz.querySelector('.campo__error')).not.toBeNull();
    expect(d.ref.close).not.toHaveBeenCalled();

    const comprometida = sumarDias(diaDeHoy(), 5);
    await d.escribir(d.fecha()!, comprometida);
    await d.confirmar();
    expect(d.ref.close).toHaveBeenCalledWith({
      resolucion: 'ESPERAR_REPOSICION',
      fechaEntregaComprometida: comprometida,
      observacion: null,
    });
  });

  it('al pasar a otra resolución, la fecha comprometida no se envía', async () => {
    const d = await crear(DANADA);
    await d.elegir('Esperar la reposición');
    await d.escribir(d.fecha()!, sumarDias(diaDeHoy(), 5));
    await d.elegir('Nota de crédito del proveedor');
    await d.confirmar();
    expect(d.ref.close).toHaveBeenCalledWith({
      resolucion: 'NOTA_CREDITO_PROVEEDOR',
      fechaEntregaComprometida: null,
      observacion: null,
    });
  });

  it('sin una resolución elegida no se confirma', async () => {
    const d = await crear(DANADA);
    await d.confirmar();
    expect(d.ref.close).not.toHaveBeenCalled();
    expect(d.texto()).toContain('Campo obligatorio.');
  });
});
