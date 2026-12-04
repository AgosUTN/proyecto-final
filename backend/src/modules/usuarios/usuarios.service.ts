import type { FilterQuery } from '@mikro-orm/mysql';
import bcrypt from 'bcrypt';
import { COSTO_BCRYPT } from '../../shared/auth/sesion';
import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import type { Rol } from '../roles/rol.entity';
import { otorgaAdministracion, rolesService } from '../roles/roles.service';
import { Usuario } from './usuario.entity';
import { ERRORES } from './usuarios.errors';
import type {
  RestablecerContrasenaDto,
  UsuarioAltaDto,
  UsuarioEdicionDto,
  UsuarioPaginaDto,
} from './usuarios.schemas';

export interface DatosAdministradorInicial {
  nombreUsuario: string;
  email: string;
  contrasena: string;
}

export type ResultadoAdministradorInicial = 'creado' | 'existente' | 'sin-datos';

export type TipoBaja = 'fisica' | 'logica';

/** RNS-USU-03: el nombre de usuario y el email son únicos (sin distinguir mayúsculas ni tildes). */
async function validarUnicidad(dto: { nombreUsuario: string; email: string }, exceptoId?: number): Promise<void> {
  const excepto: FilterQuery<Usuario> = exceptoId === undefined ? {} : { id: { $ne: exceptoId } };
  if ((await em().count(Usuario, { ...excepto, nombreUsuario: dto.nombreUsuario })) > 0) {
    throw new ApiError(ERRORES.NOMBRE_USUARIO_DUPLICADO, { campo: 'nombreUsuario' });
  }
  if ((await em().count(Usuario, { ...excepto, email: dto.email })) > 0) {
    throw new ApiError(ERRORES.EMAIL_DUPLICADO, { campo: 'email' });
  }
}

/** Decisiones de implementación, ROL y USUARIO: solo se asignan roles activos. Un rol inexistente responde 404. */
async function rolAsignable(rolId: number): Promise<Rol> {
  const rol = await rolesService.obtener(rolId);
  if (!rol.activo) throw new ApiError(ERRORES.ROL_INACTIVO, { campo: 'rolId' });
  return rol;
}

/** Si el usuario, tal como está guardado, puede administrar usuarios. */
function administra(usuario: Usuario): boolean {
  return usuario.activo && otorgaAdministracion(usuario.rol);
}

/**
 * El sistema nunca queda sin al menos un usuario activo cuyo rol activo otorgue `usuarios:administrar` (modelo de
 * dominio, USUARIO). Se llama antes de que el usuario deje de administrar: al desactivarlo o al cambiarle el rol.
 */
async function validarQuedaOtroAdministrador(usuario: Usuario): Promise<void> {
  const roles = await rolesService.idsDeRolesAdministradores();
  const otros = roles.length
    ? await em().count(Usuario, { id: { $ne: usuario.id }, activo: true, rol: { $in: roles } })
    : 0;
  if (otros === 0) throw new ApiError(ERRORES.ULTIMO_ADMINISTRADOR);
}

/**
 * Usuario utilizado (decisiones de implementación, USUARIO, «Baja»): inició sesión al menos una vez, de modo que sus acciones
 * pueden estar referenciadas en otros registros. Cubre la auditoría: solo un usuario que inició sesión puede figurar
 * como autor de un cambio auditado. Punto de control: cuando existan ventas, evaluaciones o pedidos, sumar aquí la
 * consulta a sus servicios.
 */
function estaUtilizado(usuario: Usuario): boolean {
  return usuario.ultimoAcceso != null;
}

/** CRUD de usuarios y operaciones que necesitan otros módulos (auth) y el arranque. */
export const usuariosService = {
  listar(query: UsuarioPaginaDto) {
    const where: FilterQuery<Usuario> = {};
    if (query.rolId !== undefined) where.rol = query.rolId;
    return paginar(em(), Usuario, query, { buscarEn: ['nombreUsuario', 'email'], where, populate: ['rol'] });
  },

  obtener(id: number): Promise<Usuario> {
    return buscarOFallar(Usuario, id, { populate: ['rol'] });
  },

  /** RNS-USU-03: alta de un empleado con la contraseña que define el administrador. */
  async crear(dto: UsuarioAltaDto): Promise<Usuario> {
    await validarUnicidad(dto);
    const rol = await rolAsignable(dto.rolId);
    const hashContrasena = await bcrypt.hash(dto.contrasena, COSTO_BCRYPT);
    const usuario = em().create(Usuario, { nombreUsuario: dto.nombreUsuario, email: dto.email, hashContrasena, rol });
    await em().flush();
    return usuario;
  },

  async actualizar(id: number, dto: UsuarioEdicionDto): Promise<Usuario> {
    const usuario = await this.obtener(id);
    await validarUnicidad(dto, usuario.id);
    if (dto.rolId !== usuario.rol.id) {
      const rol = await rolAsignable(dto.rolId);
      if (administra(usuario) && !otorgaAdministracion(rol)) await validarQuedaOtroAdministrador(usuario);
      usuario.rol = rol;
    }
    usuario.nombreUsuario = dto.nombreUsuario;
    usuario.email = dto.email;
    await em().flush();
    return usuario;
  },

  /**
   * Baja según la sección 7.2 de las convenciones, con el criterio de utilizado de las decisiones de implementación: baja lógica si
   * el usuario inició sesión alguna vez; si no, baja física. Nadie elimina su propia cuenta ni al último administrador.
   */
  async eliminar(id: number, idSesion: number): Promise<TipoBaja> {
    const usuario = await this.obtener(id);
    if (usuario.id === idSesion) throw new ApiError(ERRORES.PROPIO);
    if (administra(usuario)) await validarQuedaOtroAdministrador(usuario);
    if (estaUtilizado(usuario)) {
      usuario.activo = false;
      await em().flush();
      return 'logica';
    }
    em().remove(usuario);
    await em().flush();
    return 'fisica';
  },

  /** Vuelve a activar un usuario dado de baja lógica. Su rol tiene que estar activo. */
  async reactivar(id: number): Promise<Usuario> {
    const usuario = await this.obtener(id);
    if (!usuario.activo) {
      if (!usuario.rol.activo) throw new ApiError(ERRORES.ROL_INACTIVO);
      usuario.activo = true;
      await em().flush();
    }
    return usuario;
  },

  /** RNS-USU-03: el administrador define una nueva contraseña para el usuario. */
  async restablecerContrasena(id: number, dto: RestablecerContrasenaDto): Promise<Usuario> {
    const usuario = await this.obtener(id);
    usuario.hashContrasena = await bcrypt.hash(dto.contrasena, COSTO_BCRYPT);
    await em().flush();
    return usuario;
  },

  /** Usuario con su rol y el hash de la contraseña, para verificar el inicio de sesión. */
  buscarParaInicioDeSesion(nombreUsuario: string) {
    return em().findOne(Usuario, { nombreUsuario }, { populate: ['rol', 'hashContrasena'] });
  },

  /** Usuario activo con su rol, para la sesión en curso. `null` si no existe o está inactivo. */
  obtenerSesion(id: number) {
    return em().findOne(Usuario, { id, activo: true }, { populate: ['rol'] });
  },

  /** RNS-USU-01: el inicio de sesión actualiza el último acceso. */
  async registrarAcceso(usuario: Usuario): Promise<void> {
    usuario.ultimoAcceso = new Date();
    await em().flush();
  },

  /**
   * Administrador inicial (convenciones, sección 7.5): si la tabla de usuarios está vacía, crea el rol
   * «Administrador» con todos los permisos y el usuario indicado. Si ya hay usuarios, no modifica nada.
   */
  async asegurarAdministradorInicial(datos: DatosAdministradorInicial | null): Promise<ResultadoAdministradorInicial> {
    if ((await em().count(Usuario, {})) > 0) return 'existente';
    if (!datos) return 'sin-datos';

    const hashContrasena = await bcrypt.hash(datos.contrasena, COSTO_BCRYPT);
    await em().transactional(async () => {
      const rol = rolesService.crearAdministrador();
      em().create(Usuario, {
        nombreUsuario: datos.nombreUsuario,
        email: datos.email.toLowerCase(),
        hashContrasena,
        rol,
      });
    });
    return 'creado';
  },
};
