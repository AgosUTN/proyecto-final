import type { Usuario } from './usuario.entity';
import type { UsuarioDetalleDto, UsuarioFilaDto } from './usuarios.dto';

/** Requiere `rol` cargado. */
export const UsuarioMapper = {
  fila: (u: Usuario): UsuarioFilaDto => ({
    id: u.id,
    nombreUsuario: u.nombreUsuario,
    email: u.email,
    rolId: u.rol.id,
    rol: u.rol.nombre,
    activo: u.activo,
    ultimoAcceso: u.ultimoAcceso ? u.ultimoAcceso.toISOString() : null,
    autenticadorActivo: u.autenticadorActivoDesde != null,
  }),
  detalle: (u: Usuario): UsuarioDetalleDto => ({
    ...UsuarioMapper.fila(u),
    rolActivo: u.rol.activo,
    fechaCreacion: u.fechaCreacion.toISOString(),
  }),
};
