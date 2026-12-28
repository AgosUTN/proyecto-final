import {
  ReferenceKind,
  wrap,
  type ChangeSet,
  type EntityManager,
  type EntityProperty,
  type EventArgs,
  type EventSubscriber,
  type TransactionEventArgs,
} from '@mikro-orm/core';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { definicionAuditoria, type DefinicionAuditoria } from '../../shared/db/auditada';
import { AccionAuditoria, ObjetoAuditoria } from './objeto-auditoria.entity';

/** Propiedades de `BaseEntity` que el sistema mantiene solo: no se auditan. */
const PROPIEDADES_TECNICAS = new Set(['id', 'fechaCreacion', 'fechaUltimaModificacion']);

interface FilaAuditoria {
  fechaHora: Date;
  motivoSistema: string;
  entidad: string;
  idEntidad: number;
  accion: AccionAuditoria;
  usuario: number;
  fechaCreacion: Date;
  fechaUltimaModificacion: Date;
}

/** Registros pendientes de cada EntityManager hasta que su transacción se confirma. */
const pendientes = new WeakMap<EntityManager, FilaAuditoria[]>();

/** Valores guardados de cada entidad que se elimina: la baja física los registra como valores anteriores. */
const eliminadas = new WeakMap<object, Record<string, unknown>>();

/** Valor de un campo en el texto del motivo (RNS-AUD-04). */
function formatear(valor: unknown): string {
  if (valor == null) return 'NULL';
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor);
}

/** Propiedades guardadas en la tabla de la entidad: escalares y referencias a otra entidad, sin fórmulas. */
function esAuditable(propiedad: EntityProperty | undefined, definicion: DefinicionAuditoria): propiedad is EntityProperty {
  if (!propiedad || propiedad.primary || propiedad.formula || propiedad.persist === false) return false;
  if (PROPIEDADES_TECNICAS.has(propiedad.name) || definicion.ignorar.includes(propiedad.name)) return false;
  return (
    propiedad.kind === ReferenceKind.SCALAR ||
    propiedad.kind === ReferenceKind.MANY_TO_ONE ||
    (propiedad.kind === ReferenceKind.ONE_TO_ONE && !!propiedad.owner)
  );
}

function accionDeModificacion(propiedad: string, anterior: unknown, nuevo: unknown): AccionAuditoria {
  const desactiva = propiedad === 'activo' && !!anterior && !nuevo;
  return desactiva ? AccionAuditoria.BAJA_LOGICA : AccionAuditoria.MODIFICACION;
}

/**
 * Auditoría de los maestros (convenciones, sección 7.4): registra un objeto de auditoría por cada campo dado de alta,
 * modificado o eliminado en una entidad marcada con `@Auditada`, con el usuario de la sesión (RNS-AUD-01 a 04). Los
 * registros se escriben en la misma transacción que el cambio, justo antes de confirmarla. Un cambio sin sesión (el
 * administrador inicial al arrancar) no se audita, porque el objeto de auditoría exige un usuario.
 */
export class AuditoriaSubscriber implements EventSubscriber {
  afterCreate(args: EventArgs<object>): void {
    this.registrar(args, AccionAuditoria.ALTA);
  }

  afterUpdate(args: EventArgs<object>): void {
    this.registrar(args, AccionAuditoria.MODIFICACION);
  }

  beforeDelete(args: EventArgs<object>): void {
    const guardados = wrap(args.entity, true).__originalEntityData;
    if (definicionAuditoria(args.meta.class) && guardados) eliminadas.set(args.entity, { ...guardados });
  }

  afterDelete(args: EventArgs<object>): void {
    this.registrar(args, AccionAuditoria.BAJA_FISICA);
  }

  async beforeTransactionCommit(args: TransactionEventArgs): Promise<void> {
    const filas = pendientes.get(args.em);
    if (!filas?.length) return;
    pendientes.delete(args.em);
    await args.em.getDriver().nativeInsertMany(ObjetoAuditoria, filas as never[], { ctx: args.transaction });
  }

  afterTransactionRollback(args: TransactionEventArgs): void {
    pendientes.delete(args.em);
  }

  private registrar(args: EventArgs<object>, tipo: AccionAuditoria): void {
    const definicion = definicionAuditoria(args.meta.class);
    const usuario = contextoSesion.usuarioId();
    if (!definicion || usuario === null || !args.changeSet) return;
    if (definicion.cuando && !definicion.cuando()) return;

    const cambios = this.cambios(args.changeSet, tipo, eliminadas.get(args.entity));
    if (cambios.length === 0) return;

    const ahora = new Date();
    const idEntidad = Number(wrap(args.entity, true).getPrimaryKey());
    const filas = pendientes.get(args.em) ?? [];
    for (const { propiedad, anterior, nuevo } of cambios) {
      const accion = tipo === AccionAuditoria.MODIFICACION ? accionDeModificacion(propiedad.name, anterior, nuevo) : tipo;
      const campo = propiedad.fieldNames?.[0] ?? propiedad.name;
      // Nunca se registra el valor de un dato sensible, como el hash de una contraseña (convenciones, sección 7.4)
      const motivoSistema = definicion.sinValores.includes(propiedad.name)
        ? `${accion}_${campo}`
        : `${accion}_${campo}_FROM_${formatear(anterior)}_TO_${formatear(nuevo)}`;
      filas.push({
        fechaHora: ahora,
        motivoSistema,
        entidad: definicion.nombre,
        idEntidad,
        accion,
        usuario,
        fechaCreacion: ahora,
        fechaUltimaModificacion: ahora,
      });
    }
    pendientes.set(args.em, filas);
  }

  /** RNS-AUD-03 y RNS-AUD-04: un cambio por campo, con su valor anterior y su valor nuevo. */
  private cambios(changeSet: ChangeSet<object>, tipo: AccionAuditoria, eliminada?: Record<string, unknown>) {
    const definicion = definicionAuditoria(changeSet.meta.class)!;
    const original = (eliminada ?? changeSet.originalEntity ?? {}) as Record<string, unknown>;
    const payload = changeSet.payload as Record<string, unknown>;
    const fuente = tipo === AccionAuditoria.BAJA_FISICA ? original : payload;

    return Object.keys(fuente)
      .map((nombre) => changeSet.meta.properties[nombre as never] as EntityProperty | undefined)
      .filter((propiedad) => esAuditable(propiedad, definicion))
      .map((propiedad) => ({
        propiedad,
        anterior: tipo === AccionAuditoria.ALTA ? null : original[propiedad.name],
        nuevo: tipo === AccionAuditoria.BAJA_FISICA ? null : payload[propiedad.name],
      }))
      .filter(({ anterior, nuevo }) => tipo !== AccionAuditoria.MODIFICACION || formatear(anterior) !== formatear(nuevo));
  }
}
