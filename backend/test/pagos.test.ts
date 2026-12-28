import { describe, expect, it } from 'vitest';
import { NombreMedioPago } from '../src/modules/medios-pago/medio-pago.entity';
import { pagosService } from '../src/modules/pagos/pagos.service';
import { EstadoCobro } from '../src/modules/pagos/procesador-pagos';
import { procesadorSimulado, rechazaElSimulador } from '../src/modules/pagos/procesador-simulado';

const solicitud = (importe: number) => ({ importe, medio: NombreMedioPago.DEBITO, descripcion: 'Venta V-00001' });

describe('Procesador de pagos simulado', () => {
  it('es el procesador configurado por defecto', () => {
    expect(pagosService).toBe(procesadorSimulado);
  });

  it('crea el cobro pendiente, con una referencia que entra en CUOTA.referencia_pago_externa (RNS-CUO-05)', async () => {
    const cobro = await pagosService.crearCobro(solicitud(999_999_999_999));
    expect(cobro).toMatchObject({ estado: EstadoCobro.PENDIENTE, importe: 999_999_999_999 });
    expect(cobro.referencia.length).toBeLessThanOrEqual(100);
    expect((await pagosService.crearCobro(solicitud(1500))).referencia).not.toBe(cobro.referencia);
  });

  it('el cobro creado trae un código QR de prueba y su vencimiento', async () => {
    const cobro = await pagosService.crearCobro(solicitud(1500));
    expect(cobro.qr).toContain(cobro.referencia);
    expect(cobro.vencimiento!.getTime()).toBeGreaterThan(Date.now());
  });

  it('cancela un cobro propio', async () => {
    const { referencia } = await pagosService.crearCobro(solicitud(1500));
    expect(await pagosService.cancelarCobro(referencia)).toBe(true);
    expect(await pagosService.cancelarCobro('MP-123456')).toBe(false);
  });

  it('aprueba el cobro al consultarlo', async () => {
    const { referencia } = await pagosService.crearCobro(solicitud(900000));
    expect(await pagosService.consultarEstado(referencia)).toEqual({
      referencia,
      estado: EstadoCobro.APROBADO,
      importe: 900000,
    });
  });

  it('decisiones (MEDIO_PAGO): rechaza los cobros cuyo importe termina en ,99', async () => {
    const { referencia } = await pagosService.crearCobro(solicitud(1999));
    expect((await pagosService.consultarEstado(referencia))?.estado).toBe(EstadoCobro.RECHAZADO);
    expect(rechazaElSimulador(99)).toBe(true);
    expect(rechazaElSimulador(9900)).toBe(false);
    expect(rechazaElSimulador(1998)).toBe(false);
  });

  it('no conoce una referencia con otro formato', async () => {
    expect(await pagosService.consultarEstado('MP-123456')).toBeNull();
    expect(await pagosService.reintegrar('MP-123456', 100)).toBeNull();
  });

  it('rechaza un cobro sin importe', async () => {
    await expect(pagosService.crearCobro(solicitud(0))).rejects.toThrow(RangeError);
    await expect(pagosService.crearCobro(solicitud(10.5))).rejects.toThrow(RangeError);
  });

  it('reintegra un cobro aprobado, total o parcialmente, y nunca por más de lo cobrado', async () => {
    const { referencia } = await pagosService.crearCobro(solicitud(900000));
    expect(await pagosService.reintegrar(referencia, 900000)).toMatchObject({ importe: 900000 });
    expect(await pagosService.reintegrar(referencia, 450000)).toMatchObject({ importe: 450000 });
    expect(await pagosService.reintegrar(referencia, 900001)).toBeNull();
    expect(await pagosService.reintegrar(referencia, 0)).toBeNull();
  });

  it('no reintegra un cobro rechazado', async () => {
    const { referencia } = await pagosService.crearCobro(solicitud(1999));
    expect(await pagosService.reintegrar(referencia, 1999)).toBeNull();
  });
});
