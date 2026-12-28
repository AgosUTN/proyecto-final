import { permisosDeRol } from '../../shared/auth/permisos';
import type { Usuario } from '../usuarios/usuario.entity';
import { enmascararCorreo, MINUTOS_DE_VIGENCIA } from '../verificacion/verificacion.service';
import type {
  ClaveAutenticadorDto,
  CodigoEnviadoDto,
  InicioSesionDto,
  PerfilDto,
  UsuarioSesionDto,
} from './auth.dto';

/** Requiere `rol` cargado. */
export const AuthMapper = {
  sesion: (usuario: Usuario): UsuarioSesionDto => ({
    id: usuario.id,
    nombre: usuario.nombreUsuario,
    rol: usuario.rol.nombre,
    permisos: permisosDeRol(usuario.rol),
  }),
  /** Sin `usuario`, el inicio de sesión espera el segundo paso. */
  inicio: (usuario: Usuario | null): InicioSesionDto => ({
    usuario: usuario ? AuthMapper.sesion(usuario) : null,
    segundoFactor: usuario === null,
  }),
  perfil: (usuario: Usuario): PerfilDto => ({
    id: usuario.id,
    nombreUsuario: usuario.nombreUsuario,
    email: usuario.email,
    rol: usuario.rol.nombre,
    ultimoAcceso: usuario.ultimoAcceso ? usuario.ultimoAcceso.toISOString() : null,
    autenticadorActivo: usuario.autenticadorActivoDesde != null,
    autenticadorActivoDesde: usuario.autenticadorActivoDesde ? usuario.autenticadorActivoDesde.toISOString() : null,
  }),
  codigoEnviado: (usuario: Usuario): CodigoEnviadoDto => ({
    destino: enmascararCorreo(usuario.email),
    minutosDeVigencia: MINUTOS_DE_VIGENCIA,
  }),
  claveAutenticador: (qr: string, clave: string): ClaveAutenticadorDto => ({ qr, clave }),
};
