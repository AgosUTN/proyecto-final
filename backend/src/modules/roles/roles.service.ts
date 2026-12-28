import type { FilterQuery } from '@mikro-orm/mysql';
import { PERMISOS, permisosVigentes, type Permiso } from '../../shared/auth/permisos';
import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { Usuario } from '../usuarios/usuario.entity';
import { Rol } from './rol.entity';
import { ERRORES } from './roles.errors';
import type { RolAltaDto, RolEdicionDto, RolPaginaDto } from './roles.schemas';

export type TipoBaja = 'fisica' | 'logica';

/**
 * Roles iniciales de referencia, según los perfiles de empleados de RNS-ROL-01 (decisiones de implementación, ROL). Se
 * crean una sola vez, junto con el administrador inicial; después se editan o se dan de baja como cualquier rol.
 */
export const ROLES_DE_REFERENCIA: readonly { nombre: string; descripcion: string; permisos: readonly Permiso[] }[] = [
  {
    nombre: 'Gerente',
    descripcion: 'Acceso total: autoriza operaciones especiales y consulta reportes.',
    permisos: PERMISOS,
  },
  {
    nombre: 'Vendedor',
    descripcion: 'Registra ventas y devoluciones y modifica precios puntuales, sin acceso a finanzas.',
    permisos: [
      'panel:leer',
      'ventas:registrar',
      'ventas:leer',
      'devoluciones:registrar',
      'devoluciones:verificar',
      'stock:leer',
      'productos:leer',
    ],
  },
  {
    nombre: 'Operario de depósito',
    descripcion: 'Stock, recepción de mercadería, movimientos y preparación y despacho de pedidos.',
    permisos: [
      'panel:leer',
      'devoluciones:registrar',
      'devoluciones:verificar',
      'pedidos:gestionar',
      'stock:leer',
      'stock:ajustar',
      'productos:leer',
      'recepciones:registrar',
    ],
  },
  {
    nombre: 'Administrativo',
    descripcion: 'Compras, pagos a proveedores, documentos y reportes operacionales.',
    permisos: [
      'panel:leer',
      'ventas:leer',
      'stock:leer',
      'productos:leer',
      'recepciones:resolver',
      'compras:gestionar',
      'proveedores:gestionar',
      'analisis:leer',
    ],
  },
];

/** Permiso que el sistema nunca puede quedar sin otorgar a algún usuario activo (decisiones de implementación, ROL, «Baja»). */
export const PERMISO_ADMINISTRAR_USUARIOS: Permiso = 'usuarios:administrar';

/** Si el rol, tal como está guardado, otorga el permiso de administrar usuarios. */
export function otorgaAdministracion(rol: Pick<Rol, 'activo' | 'permisos'>): boolean {
  return rol.activo && rol.permisos.includes(PERMISO_ADMINISTRAR_USUARIOS);
}

/** Nombre único entre los roles, sin distinguir mayúsculas ni tildes (intercalación de la base). */
async function validarNombreUnico(nombre: string, exceptoId?: number): Promise<void> {
  const where: FilterQuery<Rol> = { nombre };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if ((await em().count(Rol, where)) > 0) throw new ApiError(ERRORES.NOMBRE_DUPLICADO, { campo: 'nombre' });
}

/**
 * Decisiones de implementación, ROL («Baja»): el último rol activo con `usuarios:administrar` que tenga usuarios activos no
 * pierde ese permiso, para que el sistema no quede sin administrador.
 */
async function validarConservaAdministracion(rol: Rol, permisosNuevos: Permiso[]): Promise<void> {
  const pierdePermiso = otorgaAdministracion(rol) && !permisosNuevos.includes(PERMISO_ADMINISTRAR_USUARIOS);
  if (!pierdePermiso || Number(rol.usuariosActivos ?? 0) === 0) return;
  const otros = (await rolesService.idsDeRolesAdministradores()).filter((id) => id !== rol.id);
  if (otros.length === 0 || (await em().count(Usuario, { rol: { $in: otros }, activo: true })) === 0) {
    throw new ApiError(ERRORES.ULTIMO_ADMINISTRADOR, { campo: 'permisos' });
  }
}

/** Vuelve a leer el rol para que `usuariosActivos` refleje la base. */
async function releer(rol: Rol): Promise<Rol> {
  await em().refresh(rol);
  return rol;
}

/** CRUD de roles y operaciones que necesitan otros módulos (usuarios, arranque). */
export const rolesService = {
  listar(query: RolPaginaDto) {
    return paginar(em(), Rol, query, { buscarEn: ['nombre'] });
  },

  obtener(id: number): Promise<Rol> {
    return buscarOFallar(Rol, id);
  },

  async crear(dto: RolAltaDto): Promise<Rol> {
    await validarNombreUnico(dto.nombre);
    const rol = em().create(Rol, {
      nombre: dto.nombre,
      descripcion: dto.descripcion,
      permisos: permisosVigentes(dto.permisos),
    });
    await em().flush();
    return releer(rol);
  },

  async actualizar(id: number, dto: RolEdicionDto): Promise<Rol> {
    const rol = await this.obtener(id);
    const permisos = permisosVigentes(dto.permisos);
    await validarNombreUnico(dto.nombre, rol.id);
    await validarConservaAdministracion(rol, permisos);
    rol.nombre = dto.nombre;
    rol.descripcion = dto.descripcion;
    rol.permisos = permisos;
    await em().flush();
    return releer(rol);
  },

  /**
   * Baja según las decisiones de implementación (ROL, «Baja»), que reemplaza a la regla general de la sección 7.2: con usuarios
   * activos se rechaza; solo con usuarios inactivos, baja lógica; sin usuarios, baja física.
   */
  async eliminar(id: number): Promise<TipoBaja> {
    const rol = await this.obtener(id);
    if (Number(rol.usuariosActivos ?? 0) > 0) throw new ApiError(ERRORES.CON_USUARIOS_ACTIVOS);
    if ((await em().count(Usuario, { rol })) > 0) {
      rol.activo = false;
      await em().flush();
      return 'logica';
    }
    em().remove(rol);
    await em().flush();
    return 'fisica';
  },

  /** Vuelve a activar un rol dado de baja lógica. Si ya está activo, no cambia nada. */
  async reactivar(id: number): Promise<Rol> {
    const rol = await this.obtener(id);
    rol.activo = true;
    await em().flush();
    return releer(rol);
  },

  /** Ids de los roles activos que otorgan `usuarios:administrar`. Los permisos se guardan en JSON: se filtran acá. */
  async idsDeRolesAdministradores(): Promise<number[]> {
    const activos = await em().find(Rol, { activo: true });
    return activos.filter(otorgaAdministracion).map((rol) => rol.id);
  },

  /**
   * Rol «Administrador» con todos los permisos del catálogo, para el administrador inicial (convenciones, sección
   * 7.5). Queda registrado en el EntityManager en uso; lo guarda el flush de la transacción que lo llama.
   */
  crearAdministrador(): Rol {
    return em().create(Rol, {
      nombre: 'Administrador',
      descripcion: 'Rol inicial con todos los permisos del sistema.',
      permisos: [...PERMISOS],
    });
  },

  /**
   * Roles de referencia (`ROLES_DE_REFERENCIA`) cuyo nombre no existe todavía. Quedan registrados en el EntityManager
   * en uso, como el rol «Administrador». Devuelve la cantidad de roles creados.
   */
  async crearRolesDeReferencia(): Promise<number> {
    const existentes = new Set((await em().find(Rol, {})).map((rol) => rol.nombre.toLocaleLowerCase('es')));
    const nuevos = ROLES_DE_REFERENCIA.filter((rol) => !existentes.has(rol.nombre.toLocaleLowerCase('es')));
    for (const rol of nuevos) em().create(Rol, { ...rol, permisos: [...rol.permisos] });
    return nuevos.length;
  },
};
