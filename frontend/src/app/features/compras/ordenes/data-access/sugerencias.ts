import { Signal } from '@angular/core';
import { of } from 'rxjs';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { textoDeDias } from '@shared/data-access/vencimientos';
import { FuenteReferencia } from '@shared/ui';
import {
  ProveedorConSugerenciasDto,
  ProveedorReferencia,
  SugerenciaReposicionDto,
  VarianteElegibleDto,
} from './models/orden-compra.dto';
import { CANTIDAD_MAXIMA, LINEAS_MAXIMAS } from './orden-compra';

/**
 * Sugerencia de reposición por reglas (CUU5.1; decisiones de implementación, ORDEN_COMPRA). No se guarda: precarga el
 * formulario de una orden nueva, que recibe los datos por el estado de la navegación, no por la URL.
 */

/** Clave del estado de la navegación con la que el alta recibe la precarga. */
export const CLAVE_PRECARGA = 'precargaOrden';

/** Aviso de una sugerencia de baja confianza. */
export const AVISO_BAJA_CONFIANZA =
  'Sin ventas en los últimos 90 días: la cantidad solo repone el stock mínimo.';

/** Línea precargada: la variante, con su costo vigente como precio, y la cantidad elegida. */
export interface LineaPrecargada {
  variante: VarianteElegibleDto;
  cantidad: number;
}

/** Datos con los que la sugerencia precarga el alta de una orden. */
export interface PrecargaOrden {
  proveedor: ProveedorReferencia;
  lineas: LineaPrecargada[];
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

/**
 * Precarga incluida en el estado de una navegación, o `null` si no la trae o no tiene la forma esperada. Las líneas que
 * excedan el máximo de una orden no se precargan.
 */
export function precargaDesde(estado: unknown): PrecargaOrden | null {
  const precarga = esObjeto(estado) ? estado[CLAVE_PRECARGA] : null;
  if (
    !esObjeto(precarga) ||
    !esObjeto(precarga['proveedor']) ||
    !Array.isArray(precarga['lineas'])
  ) {
    return null;
  }
  const proveedor = precarga['proveedor'];
  if (typeof proveedor['id'] !== 'number' || typeof proveedor['razonSocial'] !== 'string')
    return null;
  const lineas = (precarga['lineas'] as unknown[]).filter(
    (l): l is LineaPrecargada =>
      esObjeto(l) &&
      esObjeto(l['variante']) &&
      typeof l['variante']['varianteId'] === 'number' &&
      typeof l['cantidad'] === 'number',
  );
  if (lineas.length === 0) return null;
  return { proveedor: proveedor as ProveedorReferencia, lineas: lineas.slice(0, LINEAS_MAXIMAS) };
}

/** La variante de una sugerencia como variante elegible del alta: siempre es un bien. */
export function varianteDeSugerencia(s: SugerenciaReposicionDto): VarianteElegibleDto {
  return {
    varianteId: s.varianteId,
    codigoSku: s.codigoSku,
    productoId: s.productoId,
    producto: s.producto,
    tipo: 'BIEN',
    color: s.color,
    material: s.material,
    tamanio: s.tamanio,
    costoVigente: s.costoVigente,
    disponible: s.disponible,
    pendiente: s.pendiente,
    stockMinimo: s.stockMinimo,
  };
}

/** Proveedor de la sugerencia como proveedor del alta. */
export function proveedorDeSugerencia(p: ProveedorConSugerenciasDto): ProveedorReferencia {
  return {
    id: p.proveedorId,
    razonSocial: p.razonSocial,
    cuit: p.cuit,
    plazoEntregaDias: p.plazoEntregaDias,
  };
}

/** Cantidad escrita en la tabla: un entero de 1 a 100.000, o `null` si no lo es. */
export function leerCantidad(texto: string): number | null {
  const limpio = texto.trim().replace(/\./g, '');
  if (!/^\d+$/.test(limpio)) return null;
  const valor = Number(limpio);
  return valor >= 1 && valor <= CANTIDAD_MAXIMA ? valor : null;
}

/** «Inmediata», «7 días». */
export function textoDePlazo(dias: number): string {
  return dias === 0 ? 'Inmediata' : textoDeDias(dias);
}

/**
 * Proveedores con sugerencias, para el selector de la pantalla: la lista ya cargada, filtrada por razón social o CUIT.
 * Muestra cuántas variantes se sugiere pedir a cada uno, para elegir por dónde empezar.
 */
export function fuenteProveedoresConSugerencias(
  lista: Signal<readonly ProveedorConSugerenciasDto[]>,
): FuenteReferencia<ProveedorConSugerenciasDto> {
  const cuit = (p: ProveedorConSugerenciasDto) => formatearCuit(p.cuit);
  return {
    nombre: { singular: 'proveedor', plural: 'proveedores' },
    clave: (p) => p.proveedorId,
    etiqueta: (p) => p.razonSocial,
    codigo: cuit,
    columnas: [
      {
        clave: 'razonSocial',
        encabezado: 'Razón social',
        principal: true,
        valor: (p) => p.razonSocial,
      },
      { clave: 'cuit', encabezado: 'CUIT', valor: cuit },
      {
        clave: 'plazoEntregaDias',
        encabezado: 'Plazo de entrega',
        alinear: 'fin',
        secundaria: true,
        valor: (p) => textoDePlazo(p.plazoEntregaDias),
      },
      {
        clave: 'variantes',
        encabezado: 'Variantes sugeridas',
        alinear: 'fin',
        valor: (p) => p.variantes.toLocaleString('es-AR'),
      },
    ],
    buscar: ({ q, pagina, tamanio }) => {
      const texto = q.trim().toLowerCase();
      const digitos = texto.replace(/\D/g, '');
      const datos = lista().filter(
        (p) =>
          !texto ||
          p.razonSocial.toLowerCase().includes(texto) ||
          (digitos.length > 0 && p.cuit.includes(digitos)),
      );
      const desde = (pagina - 1) * tamanio;
      return of({
        datos: datos.slice(desde, desde + tamanio),
        total: datos.length,
        pagina,
        tamanio,
      });
    },
    descripcion:
      'Proveedores activos con variantes bajo el stock mínimo, contando lo pendiente de recibir.',
    ficha: 'proveedor',
  };
}
