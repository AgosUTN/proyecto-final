import { cantidad } from '@core/formatters/texto';
import {
  EstadoProducto,
  IncidenciaDto,
  LineaPorRecibirDto,
  LineaRecepcionDto,
  Resolucion,
  VarianteDeLinea,
} from './models/recepcion.dto';

/** Límites de las decisiones de implementación (RECEPCIÓN_MERCADERÍA), los mismos que valida el backend. */
export const LINEAS_MAXIMAS = 200;
export const ORDENES_MAXIMAS = 20;
export const CANTIDAD_MAXIMA = 100_000;
export const NUMERO_REMITO_MAXIMO = 50;
export const OBSERVACIONES_MAXIMAS = 1000;
export const OBSERVACION_LINEA_MAXIMA = 500;
/** Motivo de la aprobación y observación de una resolución. */
export const MOTIVO_MAXIMO = 500;

/** Formatos del remito escaneado, igual que valida el backend por su contenido. */
export const TIPOS_REMITO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const REMITO_TAMANIO_MAXIMO = 10 * 1024 * 1024;

/** Por qué un archivo no puede adjuntarse como remito; `null` si se admite. */
export function errorDeRemito(archivo: Pick<File, 'type' | 'size'>): string | null {
  if (!TIPOS_REMITO.includes(archivo.type)) {
    return 'El archivo debe ser un PDF o una imagen JPG, PNG o WebP.';
  }
  return archivo.size > REMITO_TAMANIO_MAXIMO ? 'El archivo supera el máximo de 10 MB.' : null;
}

/** Estados de una línea, en el orden en que se ofrecen al dividir un ítem. */
export const ESTADOS_PRODUCTO: readonly EstadoProducto[] = ['CONFORME', 'DANADO', 'INCORRECTO'];

/** Cantidades y estado de una línea que se está cargando: sin valor mientras el campo está vacío. */
export interface LineaCargada {
  /** Ítem del remito al que pertenece: una línea de orden o una variante. */
  item: number;
  cantidadRemito: number | null;
  cantidadRecibida: number | null;
  estadoProducto: EstadoProducto;
}

/** Lo que se conoce de un ítem: su variante y, si figura en una orden, lo que esta espera y admite. */
export interface DatosItem {
  ordenId: number | null;
  lineaOrdenId: number | null;
  variante: VarianteDeLinea | null;
  /** Lo que falta recibir sin contar la tolerancia; 0 sin línea de orden. */
  pendiente: number;
  /** Lo que admite la orden según la tolerancia de cantidad; 0 sin línea de orden. */
  maximo: number;
  toleranciaPorcentaje: number;
}

export const ITEM_SIN_ORDEN: DatosItem = {
  ordenId: null,
  lineaOrdenId: null,
  variante: null,
  pendiente: 0,
  maximo: 0,
  toleranciaPorcentaje: 0,
};

export function datosDeLineaDeOrden(ordenId: number, linea: LineaPorRecibirDto): DatosItem {
  return {
    ordenId,
    lineaOrdenId: linea.lineaOrdenId,
    variante: linea,
    pendiente: linea.pendiente,
    maximo: linea.maximo,
    toleranciaPorcentaje: linea.toleranciaPorcentaje,
  };
}

/** Línea del ítem que lleva la cantidad del remito: la conforme o, sin ella, la primera (RNS-REC-08). */
export function principalDe<L>(
  lineas: readonly L[],
  estado: (linea: L) => EstadoProducto,
): L | undefined {
  return lineas.find((l) => estado(l) === 'CONFORME') ?? lineas[0];
}

/** Ítem del remito con sus cantidades, según las decisiones de implementación (RECEPCIÓN_MERCADERÍA). */
export interface ItemCargado<L extends LineaCargada = LineaCargada> {
  item: number;
  lineas: L[];
  principal: L;
  /** Todas sus cantidades son enteros: sin eso, sus diferencias todavía no se informan. */
  completo: boolean;
  remito: number;
  /** Suma de lo recibido en todos los estados. */
  recibida: number;
  faltante: number;
  sobrante: number;
  /** Lo que toma de la orden: la mayor de la cantidad del remito y la recibida. */
  consumo: number;
}

const esCantidad = (valor: number | null): valor is number =>
  valor !== null && Number.isInteger(valor) && valor >= 0;
const numero = (valor: number | null) => (esCantidad(valor) ? valor : 0);

/** Agrupa las líneas en sus ítems, con la misma cuenta que hace la API. */
export function agruparItems<L extends LineaCargada>(lineas: readonly L[]): ItemCargado<L>[] {
  const grupos = new Map<number, L[]>();
  for (const linea of lineas) grupos.set(linea.item, [...(grupos.get(linea.item) ?? []), linea]);
  return [...grupos].map(([item, propias]) => {
    const remito = propias.reduce((s, l) => s + numero(l.cantidadRemito), 0);
    const recibida = propias.reduce((s, l) => s + numero(l.cantidadRecibida), 0);
    return {
      item,
      lineas: propias,
      principal: principalDe(propias, (l) => l.estadoProducto)!,
      completo: propias.every(
        (l) => esCantidad(l.cantidadRemito) && esCantidad(l.cantidadRecibida),
      ),
      remito,
      recibida,
      faltante: Math.max(remito - recibida, 0),
      sobrante: Math.max(recibida - remito, 0),
      consumo: Math.max(remito, recibida),
    };
  });
}

/**
 * Si la cantidad del remito supera la tolerancia: lo que admite la línea de orden o, en una variante que no figura en
 * las órdenes, cualquier cantidad. Una recepción sin órdenes no la controla.
 */
export function superaTolerancia(
  item: Pick<ItemCargado, 'remito'>,
  datos: Pick<DatosItem, 'lineaOrdenId' | 'maximo'>,
  conOrdenes: boolean,
): boolean {
  if (!conOrdenes) return false;
  return item.remito > (datos.lineaOrdenId === null ? 0 : datos.maximo);
}

/**
 * Si se recibió más de lo que dice el remito y no puede registrarse: en una línea de orden se admite hasta su máximo; en
 * una variante sin orden, nunca.
 */
export function sobranteNoAdmitido(
  item: Pick<ItemCargado, 'sobrante' | 'recibida'>,
  datos: Pick<DatosItem, 'lineaOrdenId' | 'maximo'>,
): boolean {
  return item.sobrante > 0 && (datos.lineaOrdenId === null || item.recibida > datos.maximo);
}

const NUMERO = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** «Supera la tolerancia de cantidad: la orden admite hasta 50 (5 %)» (mockup 42). */
export function textoDeTolerancia(
  datos: Pick<DatosItem, 'lineaOrdenId' | 'maximo' | 'toleranciaPorcentaje' | 'pendiente'>,
): string {
  if (datos.lineaOrdenId === null) {
    return 'Supera la tolerancia de cantidad: la variante no figura en las órdenes';
  }
  if (datos.maximo === 0) {
    return 'Supera la tolerancia de cantidad: la orden no admite más unidades';
  }
  return `Supera la tolerancia de cantidad: la orden admite hasta ${NUMERO.format(datos.maximo)} (${NUMERO.format(datos.toleranciaPorcentaje)} %)`;
}

/** Resumen del pie de las líneas (mockup 41). */
export interface ResumenRecepcion {
  /** Unidades conformes, que entran al stock al registrar la recepción. */
  entran: number;
  danadas: number;
  incorrectas: number;
  /** Unidades que dice el remito y no llegaron. */
  faltantes: number;
  /** Unidades que declara el remito. */
  remito: number;
}

export function resumenDe(items: readonly ItemCargado[]): ResumenRecepcion {
  const recibidas = (estado: EstadoProducto) =>
    items
      .flatMap((i) => i.lineas)
      .filter((l) => l.estadoProducto === estado)
      .reduce((s, l) => s + numero(l.cantidadRecibida), 0);
  return {
    entran: recibidas('CONFORME'),
    danadas: recibidas('DANADO'),
    incorrectas: recibidas('INCORRECTO'),
    faltantes: items.reduce((s, i) => s + i.faltante, 0),
    remito: items.reduce((s, i) => s + i.remito, 0),
  };
}

/** «2 dañadas; 1 faltante según el remito»; `null` si nada queda para resolver. */
export function textoParaResolver(
  resumen: Pick<ResumenRecepcion, 'danadas' | 'incorrectas' | 'faltantes'>,
): string | null {
  const partes = [
    resumen.danadas ? cantidad(resumen.danadas, 'dañada', 'dañadas') : null,
    resumen.incorrectas ? cantidad(resumen.incorrectas, 'incorrecta', 'incorrectas') : null,
    resumen.faltantes
      ? `${cantidad(resumen.faltantes, 'faltante', 'faltantes')} según el remito`
      : null,
  ].filter((p): p is string => p !== null);
  return partes.length ? partes.join('; ') : null;
}

/** Unidades que deja para resolver una línea: «2 dañadas», «1 faltante», «2 incorrectas; 1 faltante». */
export function textoDeIncidencia(
  linea: Pick<
    LineaRecepcionDto | IncidenciaDto,
    'estadoProducto' | 'cantidadRecibida' | 'faltante'
  >,
): string {
  const partes: string[] = [];
  if (linea.estadoProducto === 'DANADO' && linea.cantidadRecibida > 0) {
    partes.push(cantidad(linea.cantidadRecibida, 'dañada', 'dañadas'));
  }
  if (linea.estadoProducto === 'INCORRECTO' && linea.cantidadRecibida > 0) {
    partes.push(cantidad(linea.cantidadRecibida, 'incorrecta', 'incorrectas'));
  }
  if (linea.faltante > 0) partes.push(cantidad(linea.faltante, 'faltante', 'faltantes'));
  return partes.join('; ');
}

/** Opción del drawer «Resolver», con su efecto sobre el stock y la orden (RNS-REC-06). */
export interface OpcionResolucion {
  valor: Resolucion;
  etiqueta: string;
  efecto: string;
}

/**
 * Resoluciones que la API admite para la incidencia, con el efecto que tienen en ella: aceptar unidades no conformes
 * las ingresa al stock; aceptar un faltante solo acepta la diferencia con el remito.
 */
export function opcionesDeResolucion(
  incidencia: Pick<IncidenciaDto, 'resolucionesPermitidas' | 'noConformes' | 'orden'>,
): OpcionResolucion[] {
  const conUnidades = incidencia.noConformes > 0;
  const enOrden = incidencia.orden !== null;
  const textos: Record<Resolucion, Omit<OpcionResolucion, 'valor'>> = {
    ACEPTADO: conUnidades
      ? {
          etiqueta: 'Aceptar las unidades',
          efecto: enOrden
            ? 'Las unidades ingresan al stock y se suman a lo recibido en la orden.'
            : 'Las unidades ingresan al stock.',
        }
      : {
          etiqueta: 'Aceptar la diferencia',
          efecto: 'Se acepta la diferencia con el remito. No ingresan unidades al stock.',
        },
    NOTA_CREDITO_PROVEEDOR: {
      etiqueta: 'Nota de crédito del proveedor',
      efecto: 'Las unidades no ingresan al stock y el proveedor las acredita.',
    },
    DEVOLUCION_AL_PROVEEDOR: {
      etiqueta: 'Devolver al proveedor',
      efecto: 'Las unidades no ingresan al stock y vuelven al proveedor.',
    },
    ESPERAR_REPOSICION: {
      etiqueta: 'Esperar la reposición',
      efecto: enOrden
        ? 'Las unidades no ingresan al stock y la orden vuelve a admitirlas en otro remito.'
        : 'Las unidades no ingresan al stock. La reposición se registra con otro remito.',
    },
  };
  return incidencia.resolucionesPermitidas.map((valor) => ({ valor, ...textos[valor] }));
}
