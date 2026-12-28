import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import { ComprobanteDto, ReceptorDto } from '../data-access/models/ventas.dto';
import { DatosFactura, EmitirFactura } from './emitir-factura';

const SIN_DATOS: ReceptorDto = {
  cuit: null,
  razonSocial: null,
  condicionIva: null,
  tipoDocumento: null,
  numeroDocumento: null,
  domicilio: null,
};
const FACTURA = { id: 9 } as ComprobanteDto;

function rechazo(code: string, campos?: Record<string, string>): Observable<never> {
  return throwError(
    () => new ApiError({ status: 409, code, mensaje: 'x', ...(campos ? { campos } : {}) }),
  );
}

async function crear(cambios: Partial<DatosFactura> = {}) {
  const close = vi.fn();
  const facturar = vi.fn((_receptor: ReceptorDto): Observable<ComprobanteDto> => of(FACTURA));
  const datos: DatosFactura = {
    numero: 'V-00412',
    total: 16200,
    receptor: SIN_DATOS,
    montoIdentificacion: 10_000_000,
    facturar,
    ...cambios,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EmitirFactura);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const control = (nombre: string) =>
    raiz.querySelector(`[formcontrolname="${nombre}"]`) as
      HTMLInputElement | HTMLSelectElement | null;
  const poner = async (nombre: string, valor: string) => {
    const elemento = control(nombre)!;
    elemento.value = valor;
    elemento.dispatchEvent(new Event(elemento.tagName === 'SELECT' ? 'change' : 'input'));
    await fixture.whenStable();
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const opciones = (nombre: string) =>
    [...(control(nombre) as HTMLSelectElement).options].map((o) => o.textContent?.trim());
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { raiz, close, facturar: datos.facturar, control, poner, enviar, opciones, texto };
}

describe('EmitirFactura', () => {
  it('factura a consumidor final sin identificar una venta registrada sin datos del comprador', async () => {
    const { texto, control, enviar, facturar, close } = await crear();

    expect(texto()).toContain('Factura de la venta V-00412 por $16.200.');
    expect(control('condicionIva')!.value).toBe('CONSUMIDOR_FINAL');
    expect(control('identificacion')!.value).toBe('NINGUNA');
    expect(control('numero')).toBeNull();

    await enviar();
    expect(facturar).toHaveBeenCalledWith(SIN_DATOS);
    expect(close).toHaveBeenCalledWith(FACTURA);
  });

  it('RNS-CMP-05: la factura A se emite con el CUIT y la razón social que se completan', async () => {
    const { poner, opciones, enviar, facturar, close, texto } = await crear();

    await poner('condicionIva', 'RESPONSABLE_INSCRIPTO');
    // La condición que lleva factura A solo admite el CUIT
    expect(opciones('identificacion')).toEqual(['CUIT']);
    await enviar();
    expect(facturar).not.toHaveBeenCalled();
    expect(texto()).toContain('Campo obligatorio.');

    await poner('numero', '30-71234567-9');
    await poner('razonSocial', 'Hotel Plaza SA');
    await poner('domicilio', 'Corrientes 1250, Santa Fe');
    await enviar();
    expect(texto()).toContain('dígito verificador');
    expect(facturar).not.toHaveBeenCalled();

    await poner('numero', '30-71234567-1');
    await enviar();
    expect(facturar).toHaveBeenCalledWith({
      cuit: '30712345671',
      razonSocial: 'Hotel Plaza SA',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      tipoDocumento: null,
      numeroDocumento: null,
      domicilio: 'Corrientes 1250, Santa Fe',
    });
    expect(close).toHaveBeenCalledWith(FACTURA);
  });

  it('muestra los datos del comprador que la venta ya tiene registrados', async () => {
    const { control } = await crear({
      receptor: {
        ...SIN_DATOS,
        razonSocial: 'Ana Ruiz',
        tipoDocumento: 'DNI',
        numeroDocumento: '28456789',
        domicilio: null,
      },
    });

    expect(control('identificacion')!.value).toBe('DNI');
    expect(control('numero')!.value).toBe('28456789');
    expect(control('razonSocial')!.value).toBe('Ana Ruiz');
  });

  it('desde el importe que fija ARCA, exige identificar al comprador antes de emitir', async () => {
    const { enviar, poner, facturar, texto } = await crear({ montoIdentificacion: 10_000 });

    expect(texto()).toContain('El importe de la venta exige el CUIT o el documento del comprador.');
    await enviar();
    expect(facturar).not.toHaveBeenCalled();
    expect(texto()).toContain('exige identificar al comprador');

    await poner('identificacion', 'DNI');
    await poner('numero', '28456789');
    await enviar();
    expect(facturar).toHaveBeenCalledWith({
      cuit: null,
      razonSocial: null,
      condicionIva: 'CONSUMIDOR_FINAL',
      tipoDocumento: 'DNI',
      numeroDocumento: '28456789',
      domicilio: null,
    });
  });

  it('informa en el drawer el rechazo de la API, sin cerrarlo', async () => {
    const facturar = vi
      .fn()
      .mockReturnValueOnce(rechazo('COMPROBANTE_RECEPTOR_SIN_IDENTIFICAR'))
      .mockReturnValueOnce(rechazo('VALIDACION', { 'receptor.cuit': 'FORMATO_INVALIDO' }))
      .mockReturnValueOnce(rechazo('COMPROBANTE_VENTA_YA_FACTURADA'));
    // Sin el importe de identificación, ese control lo hace solo la API
    const { enviar, poner, close, texto, raiz } = await crear({
      montoIdentificacion: null,
      facturar,
    });

    await enviar();
    expect(texto()).toContain('exige identificar al comprador');
    expect(raiz.querySelector('app-alerta')).toBeNull();

    await poner('identificacion', 'CUIT');
    await poner('numero', '30-71234567-1');
    await enviar();
    expect(texto()).toContain('El valor no tiene un formato válido.');

    await poner('numero', '30712345671');
    await enviar();
    expect(raiz.querySelector('app-alerta')?.textContent).toContain('La factura no se emitió.');
    expect(raiz.querySelector('app-alerta')?.textContent).toContain('ya tiene una factura emitida');
    expect(close).not.toHaveBeenCalled();
  });
});
