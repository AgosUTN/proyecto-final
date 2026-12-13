import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { diaDeHoy, sumarDias } from '@core/formatters/dia';
import { ApiError } from '@core/http/api-error';
import {
  DescuentoCreadoDto,
  LiquidacionAltaDto,
  SinRotacionFilaDto,
} from '../data-access/models/sin-rotacion.dto';
import { CrearLiquidacion, DatosLiquidacion, nombreDeLiquidacion } from './crear-liquidacion';

function variante(cambios: Partial<SinRotacionFilaDto> = {}): SinRotacionFilaDto {
  return {
    varianteId: 3,
    productoId: 1,
    producto: 'Copa de vino Rigolleau',
    codigoSku: 'CRI-077-AMB-350',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    categoria: 'Cristalería',
    disponible: 10,
    ultimaVenta: null,
    diasSinVenta: 54,
    costoVigente: 2100,
    valorInmovilizado: 21000,
    descuentoVigente: null,
    ...cambios,
  };
}

const VARIANTES = [
  variante(),
  variante({
    varianteId: 4,
    codigoSku: 'CRI-077-TRA-350',
    color: 'Transparente',
    valorInmovilizado: 6300,
    descuentoVigente: { nombre: 'Semana de la cristalería', porcentaje: 10 },
  }),
];

async function crear(respuesta: () => Observable<DescuentoCreadoDto[]>) {
  const ref = { close: vi.fn() };
  const crearEnApi = vi.fn((_dto: LiquidacionAltaDto) => respuesta());
  const datos: DatosLiquidacion = { variantes: VARIANTES, crear: crearEnApi };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(CrearLiquidacion);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;
  const control = (nombre: string) =>
    raiz.querySelector(`input[formControlName="${nombre}"]`) as HTMLInputElement;
  const escribir = async (nombre: string, valor: string) => {
    control(nombre).value = valor;
    control(nombre).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const confirmar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { ref, raiz, crearEnApi, control, escribir, confirmar, texto };
}

describe('Promoción de liquidación (CUU8.2)', () => {
  it('propone el nombre, la vigencia de 30 días y resume las variantes elegidas', async () => {
    const d = await crear(() => of([]));
    const hoy = diaDeHoy();
    expect(d.control('nombre').value).toBe(nombreDeLiquidacion(hoy));
    expect(d.control('fechaInicio').value).toBe(hoy);
    expect(d.control('fechaFin').value).toBe(sumarDias(hoy, 30));
    expect(d.texto()).toContain(
      '2 variantes de 1 producto, con un valor inmovilizado de $27.300 al costo vigente.',
    );
    expect(d.texto()).toContain('10 % vigente');
    expect(d.texto()).toContain('Una de las variantes ya tiene una promoción vigente.');
  });

  it('exige el porcentaje y cierra con los descuentos creados', async () => {
    const creados = [{ id: 1 }, { id: 2 }] as DescuentoCreadoDto[];
    const d = await crear(() => of(creados));
    await d.confirmar();
    expect(d.crearEnApi).not.toHaveBeenCalled();
    expect(d.raiz.querySelector('.campo__error')).not.toBeNull();

    await d.escribir('porcentaje', '35');
    await d.confirmar();
    expect(d.crearEnApi).toHaveBeenCalledWith({
      nombre: nombreDeLiquidacion(diaDeHoy()),
      porcentaje: 35,
      fechaInicio: diaDeHoy(),
      fechaFin: sumarDias(diaDeHoy(), 30),
      varianteIds: [3, 4],
    });
    expect(d.ref.close).toHaveBeenCalledWith(creados);
  });

  it('muestra el error de la API y no cierra', async () => {
    const error = new ApiError({
      status: 409,
      code: 'DESCUENTO_SERVICIO',
      mensaje: 'Servicio.',
      campos: { varianteIds: 'DESCUENTO_SERVICIO' },
    });
    const d = await crear(() => throwError(() => error));
    await d.escribir('porcentaje', '20');
    await d.confirmar();
    expect(d.ref.close).not.toHaveBeenCalled();
    expect(d.raiz.querySelector('app-alerta[tono="error"]')).not.toBeNull();
  });
});
