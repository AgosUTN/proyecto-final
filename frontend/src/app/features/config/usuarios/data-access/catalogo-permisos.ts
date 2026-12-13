import { Permiso } from '@core/auth/permisos';
import { GRUPOS_NAV, GrupoNav } from '@core/navigation/feature.types';

/** Módulo al que pertenece un permiso: el grupo del menú de las pantallas que habilita, o el panel. */
export type GrupoPermiso = 'Panel' | GrupoNav;

/** Grupos en el orden en que se muestran: el panel y luego los grupos del menú lateral. */
export const GRUPOS_PERMISO: readonly GrupoPermiso[] = ['Panel', ...GRUPOS_NAV];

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
    grupo: 'Panel',
    etiqueta: 'Consultar el panel del día',
    descripcion: 'Acceso al panel. Cada sección se muestra según los demás permisos del rol.',
  },
  'ventas:registrar': {
    grupo: 'Ventas',
    etiqueta: 'Registrar ventas',
    descripcion: 'Venta en mostrador y venta manual por redes sociales.',
  },
  'ventas:leer': {
    grupo: 'Ventas',
    etiqueta: 'Consultar ventas',
    descripcion: 'Historial de ventas, comprobantes y facturación.',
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
      'Modificación de ventas no facturadas y registro de las compras de la tienda online que tienen un problema.',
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
    grupo: 'Ventas',
    etiqueta: 'Gestionar pedidos',
    descripcion: 'Preparación, despacho y entrega de pedidos.',
  },
  'stock:leer': {
    grupo: 'Inventario',
    etiqueta: 'Consultar stock',
    descripcion: 'Stock disponible por variante y movimientos registrados.',
  },
  'stock:ajustar': {
    grupo: 'Inventario',
    etiqueta: 'Ajustar stock',
    descripcion: 'Registro de ajustes manuales de stock, con su motivo.',
  },
  'productos:leer': {
    grupo: 'Inventario',
    etiqueta: 'Consultar productos',
    descripcion: 'Catálogo de productos con sus variantes.',
  },
  'productos:editar': {
    grupo: 'Inventario',
    etiqueta: 'Editar productos',
    descripcion: 'Alta, modificación y baja de productos, variantes y fotos.',
  },
  'precios:editar': {
    grupo: 'Inventario',
    etiqueta: 'Editar precios',
    descripcion: 'Registro de precios y costos con su fecha de vigencia.',
  },
  'descuentos:editar': {
    grupo: 'Configuración',
    etiqueta: 'Administrar descuentos',
    descripcion: 'Promociones y descuentos del catálogo.',
  },
  'recepciones:registrar': {
    grupo: 'Inventario',
    etiqueta: 'Registrar recepciones',
    descripcion: 'Recepción de mercadería contra la orden de compra.',
  },
  'recepciones:resolver': {
    grupo: 'Inventario',
    etiqueta: 'Resolver incidencias de recepción',
    descripcion: 'Resolución de faltantes, daños y diferencias detectados en una recepción.',
  },
  'compras:gestionar': {
    grupo: 'Compras',
    etiqueta: 'Gestionar órdenes de compra',
    descripcion: 'Sugerencias de reposición, órdenes de compra y su seguimiento.',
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
    descripcion: 'Proveedores, compromisos de pago, pagos y cuenta corriente.',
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
      'Categorías, canales de venta, medios de pago, política de devolución, datos fiscales y tolerancias de compra.',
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
