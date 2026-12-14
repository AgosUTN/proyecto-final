import { CuotaImpaga, ajustarImpagas, impagasDe, sumaDeImpagas } from './cuotas-edicion';
import { disponibleParaLinea, lineasDeEdicion, lineasParaEditar } from './edicion';
import { CuotaDto, VarianteDto, VentaDetalleDto } from './models/ventas.dto';

const linea = {
  varianteId: 3,
  producto: 'Copa de vino',
  codigoSku: 'CRI-077-AMB-350',
  color: 'Ámbar',
  material: null,
  tamanio: '350 ml',
  cantidad: 3,
  precioUnitarioVendido: 6000,
  descuentoAplicado: 10,
};
const venta = (estado: VentaDetalleDto['estado'] = 'ENTREGADA') =>
  ({ estado, lineas: [linea] }) as unknown as VentaDetalleDto;
const stock = [
  { varianteId: 3, disponible: 4, pendientePago: 5, precioVigente: 7000 },
] as unknown as VarianteDto[];

describe('lineasParaEditar', () => {
  it('conserva el precio y el descuento registrados, con el stock actual de la variante', () => {
    const [editada] = lineasParaEditar(venta(), stock);
    expect(editada).toMatchObject({
      cantidad: 3,
      precioUnitario: 6000,
      descuento: 10,
      precioLista: 7000,
      disponible: 4,
      pendientePago: 5,
      registrada: { cantidad: 3, precioUnitario: 6000, descuento: 10 },
    });
  });

  it('en una venta pendiente no cuenta sus propias unidades como pendientes de pago', () => {
    expect(lineasParaEditar(venta('PENDIENTE'), stock)[0].pendientePago).toBe(2);
  });

  it('una venta cobrada cuenta con las unidades que la línea ya descontó', () => {
    const [editada] = lineasParaEditar(venta(), stock);
    expect(disponibleParaLinea(editada, true)).toBe(7);
    expect(disponibleParaLinea(editada, false)).toBe(4);
  });
});

describe('lineasDeEdicion', () => {
  it('envía el precio y el descuento de la línea registrada; en la nueva, solo los indicados', () => {
    const [registrada] = lineasParaEditar(venta(), stock);
    const nueva = {
      ...registrada,
      varianteId: 8,
      registrada: undefined,
      precioUnitario: 7000,
      descuento: 0,
      descuentoIndicado: false,
    };
    expect(lineasDeEdicion([registrada, nueva])).toEqual([
      { varianteId: 3, cantidad: 3, precioUnitario: 6000, descuentoAplicado: 10 },
      { varianteId: 8, cantidad: 3, precioUnitario: null, descuentoAplicado: null },
    ]);
  });
});

describe('ajustarImpagas', () => {
  const cuota = (importe: number, cobrado = 0, dia = '2027-01-11'): CuotaImpaga => ({
    importe,
    cobrado,
    fechaVencimiento: dia,
  });

  it('agrega el aumento a la última cuota', () => {
    const cuotas = ajustarImpagas([cuota(100), cuota(100)], 250.5, '2027-03-01');
    expect(cuotas.map((c) => c.importe)).toEqual([100, 150.5]);
    expect(sumaDeImpagas(cuotas)).toBe(250.5);
  });

  it('descuenta la disminución desde la última, sin bajar de lo ya cobrado de una cuota', () => {
    const cuotas = ajustarImpagas([cuota(100), cuota(100, 40)], 90, '2027-03-01');
    expect(cuotas.map((c) => c.importe)).toEqual([50, 40]);
  });

  it('quita la cuota que queda sin importe', () => {
    expect(ajustarImpagas([cuota(100), cuota(80)], 100, '2027-03-01')).toEqual([cuota(100)]);
  });

  it('sin cuotas impagas, el aumento forma una nueva con el vencimiento indicado', () => {
    expect(ajustarImpagas([], 120, '2027-03-01')).toEqual([cuota(120, 0, '2027-03-01')]);
  });

  it('toma de la venta solo las cuotas sin cobrar', () => {
    const cuotas = [
      { importe: 70, importeCobrado: 70, fechaVencimiento: '2026-12-12', fechaPago: '2026-12-12' },
      { importe: 80, importeCobrado: 30, fechaVencimiento: '2027-01-11', fechaPago: null },
    ] as unknown as CuotaDto[];
    expect(impagasDe(cuotas)).toEqual([cuota(80, 30)]);
  });
});
