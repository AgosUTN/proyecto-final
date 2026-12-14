import { cifrasDeCuenta, detalleDeMovimiento } from './cuenta-corriente';
import { MovimientoCuentaDto } from './models/cuenta-corriente.dto';

describe('Cuenta corriente de un proveedor', () => {
  it('resume los saldos y destaca los comprobantes vencidos', () => {
    const cifras = cifrasDeCuenta({
      proveedorId: 4,
      proveedor: 'Cristalería del Sur S.A.',
      cuitProveedor: '30500529446',
      saldoDeudor: 2000,
      saldoAFavor: 300,
      interesAcumuladoMora: 12.5,
      antiguedadDeudaDias: 13,
      cantidadComprobantesVencidos: 1,
      facturas: [],
      movimientos: [],
    });
    expect(cifras[0].nota).toBe('Antigüedad de 13 días');
    expect(cifras[3]).toMatchObject({ valor: '1', tonoNota: 'error' });
  });

  it('informa el saldo a favor y el interés de un pago', () => {
    const movimiento: MovimientoCuentaDto = {
      tipo: 'PAGO',
      fecha: '2026-12-10',
      descripcion: 'Pago de FA-A 0001-00001234 · 2/3',
      importe: 1012.5,
      comprobante: null,
      compromisoId: 7,
      montoSaldoAFavor: 300,
      montoInteresMora: 12.5,
    };
    expect(detalleDeMovimiento(movimiento)).toContain('con saldo a favor y');
    expect(
      detalleDeMovimiento({ ...movimiento, montoSaldoAFavor: 0, montoInteresMora: 0 }),
    ).toBeNull();
  });
});
