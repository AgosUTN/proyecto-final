import { permisosVigentes } from '../../shared/auth/permisos';
import type { Rol } from './rol.entity';
import type { RolDetalleDto, RolFilaDto } from './roles.dto';

/** Requiere `usuariosActivos` cargado (se calcula al leer el rol). */
export const RolMapper = {
  fila: (r: Rol): RolFilaDto => ({
    id: r.id,
    nombre: r.nombre,
    cantidadPermisos: permisosVigentes(r.permisos).length,
    usuariosActivos: Number(r.usuariosActivos ?? 0),
    activo: r.activo,
  }),
  detalle: (r: Rol): RolDetalleDto => ({
    ...RolMapper.fila(r),
    descripcion: r.descripcion,
    permisos: permisosVigentes(r.permisos),
  }),
};
