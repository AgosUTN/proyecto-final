import { firstValueFrom } from 'rxjs';
import { signal } from '@angular/core';
import { ProveedorConSugerenciasDto, SugerenciaReposicionDto } from './models/orden-compra.dto';
import {
  CLAVE_PRECARGA,
  fuenteProveedoresConSugerencias,
  leerCantidad,
  precargaDesde,
  proveedorDeSugerencia,
  textoDePlazo,
  varianteDeSugerencia,
} from './sugerencias';

const SUGERENCIA: SugerenciaReposicionDto = {
  varianteId: 10,
  codigoSku: 'CRI-077-AMB-350',
  productoId: 1,
  producto: 'Copa de vino',
  color: 'Ámbar',
  material: null,
  tamanio: '350 ml',
  disponible: 2,
  pendiente: 0,
  stockMinimo: 12,
  vendidas: 45,
  cantidadSugerida: 28,
  costoVigente: 4950,
  bajaConfianza: false,
};

const PROVEEDOR: ProveedorConSugerenciasDto = {
  proveedorId: 4,
  razonSocial: 'Cristalería del Sur S.A.',
  cuit: '30500529446',
  plazoEntregaDias: 7,
  variantes: 3,
};

describe('Sugerencia de reposición', () => {
  it('lee cantidades enteras de 1 a 100.000', () => {
    expect(leerCantidad('28')).toBe(28);
    expect(leerCantidad(' 1.500 ')).toBe(1500);
    expect(leerCantidad('0')).toBeNull();
    expect(leerCantidad('2,5')).toBeNull();
    expect(leerCantidad('abc')).toBeNull();
    expect(leerCantidad('100001')).toBeNull();
  });

  it('convierte la sugerencia y su proveedor en los datos del alta', () => {
    expect(varianteDeSugerencia(SUGERENCIA)).toEqual({
      varianteId: 10,
      codigoSku: 'CRI-077-AMB-350',
      productoId: 1,
      producto: 'Copa de vino',
      tipo: 'BIEN',
      color: 'Ámbar',
      material: null,
      tamanio: '350 ml',
      costoVigente: 4950,
      disponible: 2,
      pendiente: 0,
      stockMinimo: 12,
    });
    expect(proveedorDeSugerencia(PROVEEDOR)).toEqual({
      id: 4,
      razonSocial: 'Cristalería del Sur S.A.',
      cuit: '30500529446',
      plazoEntregaDias: 7,
    });
    expect(textoDePlazo(0)).toBe('Inmediata');
  });

  it('lee la precarga del estado de la navegación y descarta lo que no tiene la forma esperada', () => {
    const lineas = [{ variante: varianteDeSugerencia(SUGERENCIA), cantidad: 28 }];
    const precarga = { proveedor: proveedorDeSugerencia(PROVEEDOR), lineas };
    expect(precargaDesde({ navigationId: 3, [CLAVE_PRECARGA]: precarga })).toEqual(precarga);
    expect(precargaDesde(undefined)).toBeNull();
    expect(precargaDesde({ [CLAVE_PRECARGA]: { proveedor: { id: 4 }, lineas } })).toBeNull();
    expect(precargaDesde({ [CLAVE_PRECARGA]: { ...precarga, lineas: [] } })).toBeNull();
    const muchas = Array.from({ length: 120 }, (_, i) => ({
      variante: { ...varianteDeSugerencia(SUGERENCIA), varianteId: i + 1 },
      cantidad: 1,
    }));
    expect(
      precargaDesde({ [CLAVE_PRECARGA]: { ...precarga, lineas: muchas } })?.lineas,
    ).toHaveLength(100);
  });

  it('el selector busca los proveedores con sugerencias por razón social o CUIT', async () => {
    const otro = {
      ...PROVEEDOR,
      proveedorId: 5,
      razonSocial: 'Vidriería Norte S.R.L.',
      cuit: '30712345671',
    };
    const fuente = fuenteProveedoresConSugerencias(signal([PROVEEDOR, otro]));
    const buscar = (q: string) => firstValueFrom(fuente.buscar({ q, pagina: 1, tamanio: 5 }));
    expect((await buscar('')).total).toBe(2);
    expect((await buscar('vidr')).datos).toEqual([otro]);
    expect((await buscar('30-50052944')).datos).toEqual([PROVEEDOR]);
    expect(fuente.columnas.find((c) => c.clave === 'variantes')?.valor?.(PROVEEDOR)).toBe('3');
  });
});
