import { UniqueConstraintViolationException, type FilterQuery } from '@mikro-orm/mysql';
import { normalizarBusquedaCuit } from '../../shared/cuit';
import { em } from '../../shared/db/orm';
import { estaEnUso } from '../../shared/db/uso';
import { montoACentavos } from '../../shared/dinero';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { Usuario } from '../usuarios/usuario.entity';
import { ClienteMayorista } from './cliente-mayorista.entity';
import { ERRORES } from './clientes-mayoristas.errors';
import type {
  ClienteMayoristaAltaDto,
  ClienteMayoristaEdicionDto,
  ClienteMayoristaPaginaDto,
  UsuarioDisponiblePaginaDto,
} from './clientes-mayoristas.schemas';

export type TipoBaja = 'fisica' | 'logica';

/** Decisiones de implementación, CLIENTE_MAYORISTA: el CUIT es único entre todos los clientes, activos o inactivos. */
async function validarCuitUnico(cuit: string, exceptoId?: number): Promise<void> {
  const where: FilterQuery<ClienteMayorista> = { cuit };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if ((await em().count(ClienteMayorista, where)) > 0) throw new ApiError(ERRORES.CUIT_DUPLICADO, { campo: 'cuit' });
}

/**
 * Decisiones de implementación, CLIENTE_MAYORISTA: el usuario es opcional; si se indica, debe existir, estar activo y
 * no estar asociado con otro cliente mayorista.
 */
async function usuarioAsignable(usuarioId: number | null, exceptoId?: number): Promise<Usuario | null> {
  if (usuarioId === null) return null;
  const usuario = await em().findOne(Usuario, { id: usuarioId });
  const where: FilterQuery<ClienteMayorista> = { usuario: usuarioId };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if (!usuario || !usuario.activo || (await em().count(ClienteMayorista, where)) > 0) {
    throw new ApiError(ERRORES.USUARIO_NO_DISPONIBLE, { campo: 'usuarioId' });
  }
  return usuario;
}

/**
 * Guarda los cambios. Si dos solicitudes con el mismo CUIT pasan juntas la validación, la clave única de la base
 * rechaza la segunda: se informa como el CUIT duplicado, sobre su campo, igual que el control previo.
 */
async function guardar(): Promise<void> {
  try {
    await em().flush();
  } catch (error) {
    if (error instanceof UniqueConstraintViolationException) {
      throw new ApiError(ERRORES.CUIT_DUPLICADO, { campo: 'cuit' });
    }
    throw error;
  }
}

/**
 * Decisiones de implementación, CLIENTE_MAYORISTA («Baja»): un cliente es utilizado si tiene al menos una venta, en
 * cualquier estado. Lo informa el módulo que lo referencia (convenciones, sección 7.2); hasta que existan las ventas
 * mayoristas, ningún cliente está utilizado.
 */
function estaUtilizado(id: number): Promise<boolean> {
  return estaEnUso('cliente-mayorista', id);
}

/** Datos del formulario, con el límite de crédito en centavos. */
function datosDelFormulario(dto: ClienteMayoristaAltaDto | ClienteMayoristaEdicionDto, usuario: Usuario | null) {
  return {
    razonSocial: dto.razonSocial,
    cuit: dto.cuit,
    condicionIva: dto.condicionIva,
    emailFacturacion: dto.emailFacturacion,
    limiteCredito: montoACentavos(dto.limiteCredito),
    plazoPagoDefault: dto.plazoPagoDefault,
    telefono: dto.telefono,
    direccionFiscal: dto.direccionFiscal,
    direccionEntrega: dto.direccionEntrega,
    usuario,
  };
}

/**
 * CRUD de clientes mayoristas. El límite de crédito y el plazo de pago los aplicará el módulo de ventas mayoristas
 * (CUU7). La suspensión por pagos atrasados no se guarda: se calculará a partir de las cuotas vencidas.
 */
export const clientesMayoristasService = {
  listar(query: ClienteMayoristaPaginaDto) {
    const where: FilterQuery<ClienteMayorista> = {};
    if (query.provincia) where.direccionEntrega = { provincia: query.provincia };
    const consulta = { ...query, q: normalizarBusquedaCuit(query.q) };
    return paginar(em(), ClienteMayorista, consulta, { buscarEn: ['razonSocial', 'cuit'], where });
  },

  /**
   * Decisiones de implementación, CLIENTE_MAYORISTA: usuarios que el formulario puede ofrecer, con la misma regla que
   * valida el guardado (`usuarioAsignable`): activos y sin asociar con un cliente mayorista, activo o inactivo.
   */
  async usuariosDisponibles(query: UsuarioDisponiblePaginaDto) {
    const asociados = await em().find(ClienteMayorista, { usuario: { $ne: null } }, { fields: ['usuario'] });
    const where: FilterQuery<Usuario> = { activo: true };
    if (asociados.length > 0) where.id = { $nin: asociados.map((cliente) => cliente.usuario!.id) };
    return paginar(em(), Usuario, query, { buscarEn: ['nombreUsuario', 'email'], where });
  },

  obtener(id: number): Promise<ClienteMayorista> {
    return buscarOFallar(ClienteMayorista, id, { populate: ['usuario'] });
  },

  async crear(dto: ClienteMayoristaAltaDto): Promise<ClienteMayorista> {
    await validarCuitUnico(dto.cuit);
    const usuario = await usuarioAsignable(dto.usuarioId);
    const cliente = em().create(ClienteMayorista, datosDelFormulario(dto, usuario));
    await guardar();
    return cliente;
  },

  async actualizar(id: number, dto: ClienteMayoristaEdicionDto): Promise<ClienteMayorista> {
    const cliente = await this.obtener(id);
    await validarCuitUnico(dto.cuit, cliente.id);
    const usuario = await usuarioAsignable(dto.usuarioId, cliente.id);
    em().assign(cliente, datosDelFormulario(dto, usuario));
    await guardar();
    return cliente;
  },

  /** Baja según la sección 7.2 de las convenciones: lógica si el cliente está utilizado, física si no. */
  async eliminar(id: number): Promise<TipoBaja> {
    const cliente = await this.obtener(id);
    if (await estaUtilizado(cliente.id)) {
      cliente.activo = false;
      await em().flush();
      return 'logica';
    }
    em().remove(cliente);
    await em().flush();
    return 'fisica';
  },

  /** Vuelve a activar un cliente dado de baja lógica, sin condiciones. Si ya está activo, no cambia nada. */
  async reactivar(id: number): Promise<ClienteMayorista> {
    const cliente = await this.obtener(id);
    cliente.activo = true;
    await em().flush();
    return cliente;
  },
};
