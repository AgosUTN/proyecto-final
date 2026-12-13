import { describe, expect, it } from 'vitest';
import { PropuestaEnvio, ayudaDeEnvio } from './envio';

const propuesta = (cambios: Partial<PropuestaEnvio> = {}): PropuestaEnvio => ({
  provincia: 'CORDOBA',
  importe: 3200,
  envioGratis: false,
  diasEntrega: 5,
  fechaEntregaEstimada: '2026-12-18',
  ...cambios,
});

describe('ayudaDeEnvio', () => {
  it('sin propuesta, pide la provincia', () => {
    expect(ayudaDeEnvio(null, false)).toContain('Seleccionar la provincia');
  });

  it('informa la tarifa de la provincia y si se informó otro costo', () => {
    expect(ayudaDeEnvio(propuesta(), false)).toContain('Tarifa de Córdoba: $3.200.');
    expect(ayudaDeEnvio(propuesta(), true)).toContain('Se informó otro costo.');
  });

  it('RNS-VENTA-15: informa el envío gratuito', () => {
    const gratis = propuesta({ importe: 0, envioGratis: true });
    expect(ayudaDeEnvio(gratis, false)).toContain('Envío gratuito');
    expect(ayudaDeEnvio(gratis, true)).toContain('se informó otro costo');
  });

  it('una tarifa sin importe pide informar el costo', () => {
    expect(ayudaDeEnvio(propuesta({ importe: null }), false)).toBe(
      'La tarifa de Córdoba no tiene importe. Informar el costo.',
    );
  });
});
