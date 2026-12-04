import type { FilterQuery } from '@mikro-orm/mysql';
import { cuitValido, normalizarBusquedaCuit } from '../../shared/cuit';
import { em } from '../../shared/db/orm';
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
} from './clientes-mayoristas.schemas';

export type TipoBaja = 'fisica' | 'logica';

/** Decisiones de implementación, CLIENTE_MAYORISTA: el dígito verificador del CUIT tiene que ser válido. */
function validarCuit(cuit: string): void {
  if (!cuitValido(cuit)) throw new ApiError(ERRORES.CUIT_INVALIDO, { campo: 'cuit' });
}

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

/** Datos del formulario, con el límite de crédito en centavos. */
function datosDelFormulario(dto: ClienteMayoristaAltaDto | ClienteMayoristaEdicionDto, usuario: Usuario | null) {
  return {
    razonSocial: dto.razonSocial,
    cuit: dto.cuit,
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

  obtener(id: number): Promise<ClienteMayorista> {
    return buscarOFallar(ClienteMayorista, id, { populate: ['usuario'] });
  },

  async crear(dto: ClienteMayoristaAltaDto): Promise<ClienteMayorista> {
    validarCuit(dto.cuit);
    await validarCuitUnico(dto.cuit);
    const usuario = await usuarioAsignable(dto.usuarioId);
    const cliente = em().create(ClienteMayorista, datosDelFormulario(dto, usuario));
    await em().flush();
    return cliente;
  },

  async actualizar(id: number, dto: ClienteMayoristaEdicionDto): Promise<ClienteMayorista> {
    const cliente = await this.obtener(id);
    validarCuit(dto.cuit);
    await validarCuitUnico(dto.cuit, cliente.id);
    const usuario = await usuarioAsignable(dto.usuarioId, cliente.id);
    em().assign(cliente, datosDelFormulario(dto, usuario));
    await em().flush();
    return cliente;
  },

  /**
   * Decisiones de implementación, CLIENTE_MAYORISTA («Baja»): un cliente es utilizado si tiene al menos una venta, en
   * cualquier estado. Punto de control: cuando exista el módulo de ventas, consultar a su servicio. Hasta entonces
   * ningún cliente está utilizado.
   */
  async estaUtilizado(_cliente: ClienteMayorista): Promise<boolean> {
    return false;
  },

  /** Baja según la sección 7.2 de las convenciones: lógica si el cliente está utilizado, física si no. */
  async eliminar(id: number): Promise<TipoBaja> {
    const cliente = await this.obtener(id);
    if (await clientesMayoristasService.estaUtilizado(cliente)) {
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
