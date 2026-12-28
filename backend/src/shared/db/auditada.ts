/**
 * Entidades auditadas (convenciones, sección 7.4; decisiones de implementación, OBJETO_AUDITORIA). El nombre es el que se guarda
 * en `OBJETO_AUDITORIA.entidad` y el que acepta el filtro del listado de auditoría. Cada maestro nuevo suma aquí su
 * nombre y se marca con `@Auditada` en su entidad.
 */
export const ENTIDADES_AUDITADAS = [
  'CATEGORIA',
  'CLIENTE_MAYORISTA',
  'COMPROMISO_PAGO',
  'CONDICION_PAGO',
  'CUOTA',
  'DESCUENTO',
  'LINEA_VENTA',
  'ORDEN_COMPRA',
  'PEDIDO',
  'PRODUCTO',
  'PRODUCTO_VARIANTE',
  'PROVEEDOR',
  'ROL',
  'TOLERANCIA_COMPRA',
  'USUARIO',
  'VENTA',
] as const;
export type EntidadAuditada = (typeof ENTIDADES_AUDITADAS)[number];

export interface OpcionesAuditoria {
  /** Propiedades cuyo cambio se registra sin sus valores, como el hash de una contraseña. */
  sinValores?: string[];
  /** Propiedades que no se auditan, como datos técnicos que el sistema actualiza solo. */
  ignorar?: string[];
  /** Condición para auditar un cambio. Sin ella, se auditan todos: una venta solo audita lo que modifica su edición. */
  cuando?: () => boolean;
}

export interface DefinicionAuditoria extends Required<Omit<OpcionesAuditoria, 'cuando'>>, Pick<OpcionesAuditoria, 'cuando'> {
  nombre: EntidadAuditada;
}

const registro = new Map<Function, DefinicionAuditoria>();

/** Marca una entidad como auditada: el subscriber de auditoría registra sus altas, modificaciones y bajas. */
export function Auditada(nombre: EntidadAuditada, opciones: OpcionesAuditoria = {}): ClassDecorator {
  return (clase) => {
    registro.set(clase, { nombre, sinValores: opciones.sinValores ?? [], ignorar: opciones.ignorar ?? [], cuando: opciones.cuando });
  };
}

/** Definición de auditoría de una entidad, o `undefined` si no se audita. */
export function definicionAuditoria(clase: Function): DefinicionAuditoria | undefined {
  return registro.get(clase);
}
