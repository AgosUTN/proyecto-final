import { Permiso } from '@core/auth/permisos';
import { GRUPOS_NAV, GrupoNav } from '@core/navigation/feature.types';

/** Módulo al que pertenece un permiso: el grupo del menú de las pantallas que habilita, o el inicio. */
export type GrupoPermiso = 'Inicio' | GrupoNav;

/** Grupos en el orden en que se muestran: el inicio y luego los grupos del menú lateral. */
export const GRUPOS_PERMISO: readonly GrupoPermiso[] = ['Inicio', ...GRUPOS_NAV];

export interface TextoPermiso {
  grupo: GrupoPermiso;
  /** Nombre legible del permiso. */
  etiqueta: string;
  /** Qué habilita, en una oración. */
  descripcion: string;
}

/**
 * Textos de los permisos del catálogo del sistema. El contrato da el tipo `Permiso`, no los textos: con este
 * `Record`, un permiso nuevo del backend no compila hasta tener su texto acá. El orden de las claves es el del
 * catálogo del backend.
 */
export const TEXTOS_PERMISO: Record<Permiso, TextoPermiso> = {
  'panel:leer': {
    grupo: 'Inicio',
    etiqueta: 'Consultar el panel del día',
    descripcion: 'Acceso al panel. Cada sección se muestra según los demás permisos del rol.',
  },
  'ventas:registrar': {
    grupo: 'Ventas',
    etiqueta: 'Registrar ventas',
    descripcion: 'Ventas en el mostrador y ventas por redes sociales.',
  },
  'ventas:leer': {
    grupo: 'Ventas',
    etiqueta: 'Consultar ventas',
    descripcion: 'Historial de ventas, ventas de la tienda online, comprobantes emitidos y facturación.',
  },
  'ventas:cancelar': {
    grupo: 'Ventas',
    etiqueta: 'Cancelar ventas',
    descripcion: 'Cancelación de ventas ya registradas.',
  },
  'ventas:editar': {
    grupo: 'Ventas',
    etiqueta: 'Editar ventas',
    descripcion:
      'Modificación de ventas no facturadas y registro de las ventas de la tienda online que tienen un problema.',
  },
  'mayoristas:administrar': {
    grupo: 'Ventas',
    etiqueta: 'Administrar clientes mayoristas',
    descripcion: 'Clientes mayoristas, ventas mayoristas, cuotas y cobros.',
  },
  'devoluciones:registrar': {
    grupo: 'Ventas',
    etiqueta: 'Registrar devoluciones',
    descripcion: 'Carga de solicitudes de devolución.',
  },
  'devoluciones:verificar': {
    grupo: 'Ventas',
    etiqueta: 'Verificar devoluciones',
    descripcion: 'Control del estado de los productos devueltos.',
  },
  'devoluciones:evaluar': {
    grupo: 'Ventas',
    etiqueta: 'Evaluar devoluciones',
    descripcion: 'Aprobación o rechazo de solicitudes y emisión de la nota de crédito.',
  },
  'pedidos:gestionar': {
    grupo: 'Depósito',
    etiqueta: 'Gestionar pedidos y envíos',
    descripcion: 'Preparación, despacho y entrega de pedidos.',
  },
  'stock:leer': {
    grupo: 'Depósito',
    etiqueta: 'Consultar stock',
    descripcion: 'Stock disponible por variante y movimientos registrados.',
  },
  'stock:ajustar': {
    grupo: 'Depósito',
    etiqueta: 'Ajustar stock',
    descripcion: 'Registro de ajustes manuales de stock, con su motivo.',
  },
  'productos:leer': {
    grupo: 'Catálogo',
    etiqueta: 'Consultar productos',
    descripcion: 'Catálogo de productos con sus variantes.',
  },
  'productos:editar': {
    grupo: 'Catálogo',
    etiqueta: 'Editar productos',
    descripcion: 'Alta, modificación y baja de productos, variantes y fotos, y su publicación en la tienda online.',
  },
  'precios:editar': {
    grupo: 'Catálogo',
    etiqueta: 'Editar precios',
    descripcion: 'Registro de precios y costos con su fecha de vigencia.',
  },
  'descuentos:editar': {
    grupo: 'Catálogo',
    etiqueta: 'Administrar promociones',
    descripcion: 'Promociones del catálogo y liquidación de productos sin rotación.',
  },
  'recepciones:registrar': {
    grupo: 'Depósito',
    etiqueta: 'Registrar recepciones',
    descripcion: 'Recepción de mercadería contra la orden de compra.',
  },
  'recepciones:resolver': {
    grupo: 'Depósito',
    etiqueta: 'Resolver incidencias de recepción',
    descripcion: 'Resolución de faltantes, daños y diferencias detectados en una recepción.',
  },
  'compras:gestionar': {
    grupo: 'Compras',
    etiqueta: 'Gestionar órdenes de compra',
    descripcion:
      'Sugerencias de reposición, órdenes de compra, facturas, pagos y cuenta corriente de proveedores, y condiciones de pago.',
  },
  'compras:aprobar-tolerancia': {
    grupo: 'Compras',
    etiqueta: 'Aprobar diferencias de tolerancia',
    descripcion:
      'Registro de remitos y facturas que superan una tolerancia de compra, con un motivo.',
  },
  'compras:registrar-sin-orden': {
    grupo: 'Compras',
    etiqueta: 'Registrar compras sin orden',
    descripcion: 'Registro de remitos y facturas que no tienen orden de compra.',
  },
  'proveedores:gestionar': {
    grupo: 'Compras',
    etiqueta: 'Gestionar proveedores',
    descripcion: 'Alta, modificación y baja de proveedores.',
  },
  'analisis:leer': {
    grupo: 'Análisis',
    etiqueta: 'Consultar análisis',
    descripcion: 'Pronóstico de demanda, productos sin rotación y reportes.',
  },
  'auditoria:leer': {
    grupo: 'Configuración',
    etiqueta: 'Consultar la auditoría',
    descripcion: 'Registro de los cambios realizados sobre los datos maestros.',
  },
  'usuarios:administrar': {
    grupo: 'Configuración',
    etiqueta: 'Administrar usuarios y roles',
    descripcion:
      'Alta y modificación de usuarios, restablecimiento de contraseñas y permisos de cada rol.',
  },
  'parametros:editar': {
    grupo: 'Configuración',
    etiqueta: 'Editar parámetros',
    descripcion:
      'Categorías, parámetros del sistema e integraciones con servicios externos.',
  },
};

export interface PermisoConTexto extends TextoPermiso {
  permiso: Permiso;
}

export interface GrupoDePermisos {
  grupo: GrupoPermiso;
  permisos: PermisoConTexto[];
}

/** Todos los permisos del catálogo, agrupados por módulo y en el orden de los grupos. Omite los grupos vacíos. */
export function permisosPorGrupo(): GrupoDePermisos[] {
  const todos = (Object.keys(TEXTOS_PERMISO) as Permiso[]).map((permiso) => ({
    permiso,
    ...TEXTOS_PERMISO[permiso],
  }));
  return GRUPOS_PERMISO.map((grupo) => ({
    grupo,
    permisos: todos.filter((p) => p.grupo === grupo),
  })).filter((g) => g.permisos.length > 0);
}
