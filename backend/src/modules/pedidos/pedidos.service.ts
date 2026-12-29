import { type FilterQuery, LockMode } from '@mikro-orm/core';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { montoACentavos } from '../../shared/dinero';
import { Direccion } from '../../shared/direccion';
import { type EventoPedido, notificarEventoDePedido } from '../../shared/db/eventos-pedido';
import { em } from '../../shared/db/orm';
import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { ApiError } from '../../shared/http/api-error';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { tarifasEnvioService } from '../tarifas-envio/tarifas-envio.service';
import { Usuario } from '../usuarios/usuario.entity';
import { EdicionVenta } from '../ventas/edicion-venta.entity';
import { EstadoVenta, Venta } from '../ventas/venta.entity';
import { ERRORES as ERRORES_VENTA } from '../ventas/ventas.errors';
import { llevaPedido } from '../ventas/ventas.entrega';
import { bloquear as bloquearVenta, ventasService } from '../ventas/ventas.service';
import { Bulto } from './bulto.entity';
import { EstadoPedido, Pedido } from './pedido.entity';
import { ERRORES } from './pedidos.errors';
import { lineasDelPedido } from './pedidos.mapper';
import type { BultosDto, DespachoDto, PedidoEdicionDto, PedidoPaginaDto } from './pedidos.schemas';

const POBLAR_FILA = ['venta.canal', 'venta.lineas', 'bultos'] as const;
const POBLAR_DETALLE = ['venta.canal', 'venta.lineas.variante.producto', 'bultos', 'preparadoPor'] as const;

/** Estados en los que el pedido no se modifica (decisiones de implementación, PEDIDO). */
const CERRADOS: readonly EstadoPedido[] = [EstadoPedido.ENTREGADO, EstadoPedido.CANCELADO];
/** Estados anteriores al despacho. */
const ANTES_DEL_DESPACHO: readonly EstadoPedido[] = [EstadoPedido.PENDIENTE_PREPARACION, EstadoPedido.PREPARADO];
/** Estados en los que el pedido ya salió del negocio: su venta no se edita (decisiones de implementación, VENTA). */
const SALIDOS: readonly EstadoPedido[] = [EstadoPedido.DESPACHADO, EstadoPedido.NO_ENTREGADO, EstadoPedido.ENTREGADO];

/** Copia al pedido los datos de entrega de la venta (RNS-ENV-04 a RNS-ENV-06). */
function copiarEntrega(pedido: Pedido, venta: Venta): void {
  pedido.nombreDestinatario = venta.nombreDestinatario!;
  if (pedido.direccionDestino) Object.assign(pedido.direccionDestino, venta.direccionDestino!);
  else pedido.direccionDestino = Object.assign(new Direccion(), venta.direccionDestino!);
  pedido.telefonoContacto = venta.telefonoContacto ?? null;
  pedido.emailDestinatario = venta.emailDestinatario ?? null;
  pedido.tipoDocumento = venta.tipoDocumentoDestinatario ?? null;
  pedido.numeroDocumento = venta.numeroDocumentoDestinatario ?? null;
}

/** Día de la venta más los días de entrega de la tarifa de la provincia de destino. */
async function entregaEstimada(venta: Venta): Promise<string> {
  const dias = await tarifasEnvioService.diasEntrega(venta.direccionDestino!.provincia);
  return sumarDias(diaEnArgentina(venta.fechaCreacion), dias);
}

/** Si la última edición de la venta cambió sus productos, sus cantidades o sus precios. */
async function cambiaronLasLineas(ventaId: number): Promise<boolean> {
  const ultima = await em().findOne(EdicionVenta, { venta: ventaId }, { orderBy: { id: 'desc' } });
  return !!ultima?.cambios.some((cambio) => cambio.detalle !== null);
}

/** Bloquea el pedido para cambiar su estado y lo carga con lo que muestra su detalle. */
async function bloquear(id: number): Promise<Pedido> {
  const pedido = await em().findOneOrFail(Pedido, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
  await em().populate(pedido, [...POBLAR_DETALLE], { refresh: true });
  return pedido;
}

/**
 * Ejecuta un cambio sobre el pedido bloqueado, en una transacción, y devuelve su detalle actualizado. El cambio devuelve
 * el evento que informa a los demás módulos (`shared/db/eventos-pedido.ts`), si corresponde.
 */
async function cambiar(
  id: number,
  cambio: (pedido: Pedido) => Promise<EventoPedido | void> | EventoPedido | void,
): Promise<Pedido> {
  await em().transactional(async () => {
    const pedido = await bloquear(id);
    const evento = await cambio(pedido);
    await em().flush();
    if (evento) await notificarEventoDePedido(evento, id);
  });
  return pedidosService.obtener(id);
}

/** Suma de los subtotales de las líneas vigentes de la venta, en centavos (RNS-ENV-09). */
function valorDeLineas(pedido: Pedido): number {
  return lineasDelPedido(pedido).reduce((suma, linea) => suma + linea.subtotal, 0);
}

/** Mayor valor de una medida entre las variantes, o `null` si alguna no lo tiene en el catálogo (RNS-ENV-15). */
function mayor(valores: (number | null | undefined)[]): number | null {
  if (valores.length === 0 || valores.some((valor) => valor == null)) return null;
  return Math.max(...(valores as number[]));
}

export const pedidosService = {
  /**
   * Crea el pedido de una venta que se completa con envío (RNS-ENV-01; decisiones de implementación, PEDIDO). Copia sus
   * datos de entrega (RNS-ENV-04 a RNS-ENV-06) y estima la entrega con los días de la tarifa de la provincia de
   * destino. Lo llama el manejador del evento COMPLETADA, dentro de la transacción de la venta.
   */
  async crearDeVenta(ventaId: number): Promise<Pedido | null> {
    const venta = await em().findOneOrFail(Venta, { id: ventaId }, { populate: ['canal'] });
    if (!llevaPedido(venta) || !venta.nombreDestinatario || !venta.direccionDestino) return null;
    const existente = await em().findOne(Pedido, { venta: ventaId });
    if (existente) return existente;

    const pedido = em().create(Pedido, {
      venta,
      estado: EstadoPedido.PENDIENTE_PREPARACION,
      nombreDestinatario: venta.nombreDestinatario,
      direccionDestino: Object.assign(new Direccion(), venta.direccionDestino),
      telefonoContacto: venta.telefonoContacto ?? null,
      emailDestinatario: venta.emailDestinatario ?? null,
      tipoDocumento: venta.tipoDocumentoDestinatario ?? null,
      numeroDocumento: venta.numeroDocumentoDestinatario ?? null,
      fechaEntregaEstimada: await entregaEstimada(venta),
    });
    await em().flush();
    return pedido;
  },

  /**
   * Actualiza el pedido de una venta editada (decisiones de implementación, PEDIDO). Lo llama el manejador del evento
   * EDITADA, dentro de la transacción de la edición, con la venta ya bloqueada.
   * - Un pedido despachado, no entregado o entregado impide la edición.
   * - La venta que deja de llevar envío cancela su pedido.
   * - La venta cobrada que pasa a llevarlo crea su pedido o reactiva el que se había cancelado (RNS-ENV-01).
   * - Se copian los datos de entrega y, si cambia la provincia, se estima de nuevo la entrega desde el día de la venta.
   * - Si cambian las líneas, el pedido vuelve a PENDIENTE_PREPARACION sin sus bultos, que se cargan de nuevo: la suma de
   *   sus valores declarados no puede superar los subtotales nuevos (RNS-ENV-09). Si solo cambia la entrega, conserva
   *   su estado.
   */
  async actualizarDeVenta(ventaId: number): Promise<void> {
    const venta = await em().findOneOrFail(Venta, { id: ventaId }, { populate: ['canal'] });
    const pedido = await em().findOne(
      Pedido,
      { venta: ventaId },
      { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true, populate: ['bultos'] },
    );
    if (pedido && SALIDOS.includes(pedido.estado)) {
      throw new ApiError(
        pedido.estado === EstadoPedido.ENTREGADO ? ERRORES_VENTA.EDICION_PEDIDO_ENTREGADO : ERRORES_VENTA.EDICION_PEDIDO_DESPACHADO,
      );
    }
    const lleva = llevaPedido(venta) && !!venta.nombreDestinatario && !!venta.direccionDestino;
    if (!lleva) {
      if (pedido && pedido.estado !== EstadoPedido.CANCELADO) {
        pedido.estado = EstadoPedido.CANCELADO;
        await em().flush();
      }
      return;
    }
    // La venta pendiente de cobro crea su pedido al completarse
    if (venta.estado === EstadoVenta.PENDIENTE) return;
    if (!pedido) {
      await pedidosService.crearDeVenta(ventaId);
      return;
    }

    const reactivado = pedido.estado === EstadoPedido.CANCELADO;
    const cambiaProvincia = pedido.direccionDestino.provincia !== venta.direccionDestino!.provincia;
    copiarEntrega(pedido, venta);
    if (reactivado || cambiaProvincia) pedido.fechaEntregaEstimada = await entregaEstimada(venta);
    if (reactivado || (await cambiaronLasLineas(ventaId))) {
      pedido.estado = EstadoPedido.PENDIENTE_PREPARACION;
      pedido.bultos.removeAll();
      pedido.fechaFinPreparacion = null;
      pedido.preparadoPor = null;
    }
    if (reactivado) {
      pedido.operadorLogistico = null;
      pedido.codigoSeguimiento = null;
      pedido.costoEnvioOperador = null;
      pedido.fechaDespacho = null;
      pedido.fechaEntrega = null;
    }
    await em().flush();
  },

  /**
   * Cancela el pedido de una venta que se cancela (RNS-ENV-03 y RNS-ENV-17). Un pedido despachado o entregado impide la
   * cancelación (RNS-VENTA-16); el no entregado se cancela, porque la mercadería volvió al negocio. Los bultos se
   * conservan. Lo llama el manejador del evento CANCELADA, dentro de la transacción de la venta.
   */
  async cancelarDeVenta(ventaId: number): Promise<void> {
    const pedido = await em().findOne(Pedido, { venta: ventaId }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
    if (!pedido || pedido.estado === EstadoPedido.CANCELADO) return;
    if (pedido.estado === EstadoPedido.DESPACHADO || pedido.estado === EstadoPedido.ENTREGADO) {
      throw new ApiError(ERRORES.DESPACHADO);
    }
    pedido.estado = EstadoPedido.CANCELADO;
    await em().flush();
  },

  listar(query: PedidoPaginaDto) {
    const condiciones: FilterQuery<Pedido>[] = [];
    if (query.estado) condiciones.push({ estado: query.estado });
    if (query.operadorLogistico) condiciones.push({ operadorLogistico: query.operadorLogistico });
    if (query.ventaId) condiciones.push({ venta: query.ventaId });
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      const digitos = query.q.replace(/\D/g, '');
      condiciones.push({
        $or: [
          { nombreDestinatario: { $like: patron } },
          { direccionDestino: { localidad: { $like: patron } } },
          { codigoSeguimiento: { $like: patron } },
          // El número de la venta es su identificador: `V-00412` se busca por 412
          ...(digitos.length > 0 ? [{ venta: Number(digitos) }] : []),
        ],
      });
    }
    return paginar(em(), Pedido, query, {
      where: { $and: condiciones } as FilterQuery<Pedido>,
      populate: [...POBLAR_FILA],
      ordenes: {
        fechaEntregaEstimada: (direccion) => ({ fechaEntregaEstimada: direccion, id: direccion }),
        venta: (direccion) => ({ venta: { id: direccion } }),
        destinatario: (direccion) => ({ nombreDestinatario: direccion }),
        estado: (direccion) => ({ estado: direccion }),
      },
    });
  },

  async obtener(id: number): Promise<Pedido> {
    return em().findOneOrFail(Pedido, { id }, { populate: [...POBLAR_DETALLE], refresh: true });
  },

  /**
   * Bulto que propone la preparación (RNS-ENV-15): el peso estimado (peso unitario por cantidad), la mayor de cada
   * medida entre las variantes y, como valor declarado, la suma de los subtotales. Un dato sin valor queda vacío.
   */
  async bultoPropuesto(id: number) {
    const pedido = await pedidosService.obtener(id);
    const lineas = lineasDelPedido(pedido);
    const pesos = lineas.map((l) => l.variante.producto.pesoUnitario);
    const pesoKg = pesos.some((peso) => peso == null)
      ? null
      : Math.round(lineas.reduce((suma, l) => suma + (l.variante.producto.pesoUnitario ?? 0) * l.cantidad, 0) * 100) /
        100;
    return {
      pesoKg: pesoKg === 0 ? null : pesoKg,
      largoCm: mayor(lineas.map((l) => l.variante.largoCm)),
      anchoCm: mayor(lineas.map((l) => l.variante.anchoCm)),
      altoCm: mayor(lineas.map((l) => l.variante.altoCm)),
      valorDeclarado: valorDeLineas(pedido),
    };
  },

  /**
   * Reemplaza los bultos mientras el pedido está PENDIENTE_PREPARACION (decisiones de implementación, BULTO). La suma
   * de los valores declarados no supera la de los subtotales de las líneas (RNS-ENV-09).
   */
  reemplazarBultos(id: number, dto: BultosDto): Promise<Pedido> {
    return cambiar(id, (pedido) => {
      if (pedido.estado !== EstadoPedido.PENDIENTE_PREPARACION) throw new ApiError(ERRORES.BULTOS_NO_EDITABLES);
      const bultos = dto.bultos.map((b) => ({ ...b, valorDeclarado: montoACentavos(b.valorDeclarado) }));
      const declarado = bultos.reduce((suma, b) => suma + b.valorDeclarado, 0);
      if (declarado > valorDeLineas(pedido)) {
        throw new ApiError(ERRORES.VALOR_DECLARADO_EXCEDIDO, { campo: 'bultos' });
      }
      pedido.bultos.removeAll();
      for (const datos of bultos) pedido.bultos.add(em().create(Bulto, { ...datos, pedido }));
    });
  },

  /** Modifica los datos que admite el estado del pedido (decisiones de implementación, PEDIDO). */
  actualizar(id: number, dto: PedidoEdicionDto): Promise<Pedido> {
    return cambiar(id, (pedido) => {
      if (CERRADOS.includes(pedido.estado)) throw new ApiError(ERRORES.NO_EDITABLE);
      const antesDelDespacho = ANTES_DEL_DESPACHO.includes(pedido.estado);
      if (dto.fechaEntregaEstimada !== pedido.fechaEntregaEstimada && !antesDelDespacho) {
        throw new ApiError(ERRORES.FECHA_ESTIMADA_NO_EDITABLE, { campo: 'fechaEntregaEstimada' });
      }
      // RNS-ENV-12: el costo del operador se conoce desde el despacho
      if (antesDelDespacho && (dto.codigoSeguimiento !== null || dto.costoEnvioOperador !== null)) {
        const campo = dto.codigoSeguimiento !== null ? 'codigoSeguimiento' : 'costoEnvioOperador';
        throw new ApiError(ERRORES.ENVIO_ANTES_DEL_DESPACHO, { campo });
      }
      const cambiaElCodigo = !antesDelDespacho && dto.codigoSeguimiento !== (pedido.codigoSeguimiento ?? null);
      pedido.fechaEntregaEstimada = dto.fechaEntregaEstimada;
      pedido.observaciones = dto.observaciones;
      pedido.codigoSeguimiento = dto.codigoSeguimiento;
      pedido.costoEnvioOperador = dto.costoEnvioOperador === null ? null : montoACentavos(dto.costoEnvioOperador);
      if (cambiaElCodigo && dto.codigoSeguimiento !== null) return 'SEGUIMIENTO';
    });
  },

  /** PENDIENTE_PREPARACION → PREPARADO, con al menos un bulto (RNS-ENV-08) y quien la confirma (RNS-ENV-07). */
  preparar(id: number): Promise<Pedido> {
    return cambiar(id, (pedido) => {
      if (pedido.estado !== EstadoPedido.PENDIENTE_PREPARACION) throw new ApiError(ERRORES.NO_PREPARABLE);
      if (pedido.bultos.count() === 0) throw new ApiError(ERRORES.SIN_BULTOS);
      const usuarioId = contextoSesion.usuarioId();
      pedido.estado = EstadoPedido.PREPARADO;
      pedido.fechaFinPreparacion = new Date();
      pedido.preparadoPor = usuarioId === null ? null : em().getReference(Usuario, usuarioId);
      return 'PREPARADO';
    });
  },

  /** PREPARADO → DESPACHADO, después de la verificación física (RNS-ENV-13), con el operador logístico. */
  despachar(id: number, dto: DespachoDto): Promise<Pedido> {
    return cambiar(id, (pedido) => {
      if (pedido.estado !== EstadoPedido.PREPARADO) throw new ApiError(ERRORES.NO_DESPACHABLE);
      pedido.estado = EstadoPedido.DESPACHADO;
      pedido.fechaDespacho = new Date();
      pedido.operadorLogistico = dto.operadorLogistico;
      pedido.codigoSeguimiento = dto.codigoSeguimiento;
      pedido.costoEnvioOperador = dto.costoEnvioOperador === null ? null : montoACentavos(dto.costoEnvioOperador);
      return 'DESPACHADO';
    });
  },

  /** DESPACHADO → ENTREGADO; la venta pasa a ENTREGADA en el mismo acto (RNS-ENV-16). */
  async entregar(id: number): Promise<Pedido> {
    await em().transactional(async () => {
      // La venta se bloquea antes que el pedido, en el mismo orden que su cancelación
      const { venta } = await em().findOneOrFail(Pedido, { id }, { fields: ['venta'] });
      const ventaBloqueada = await bloquearVenta(venta.id);
      const pedido = await bloquear(id);
      if (pedido.estado !== EstadoPedido.DESPACHADO) throw new ApiError(ERRORES.NO_ENTREGABLE);
      pedido.estado = EstadoPedido.ENTREGADO;
      pedido.fechaEntrega = new Date();
      await em().flush();
      await ventasService.marcarEntregada(ventaBloqueada);
      await notificarEventoDePedido('ENTREGADO', id);
    });
    return pedidosService.obtener(id);
  },

  /** DESPACHADO → NO_ENTREGADO, cuando la entrega no se logra. */
  noEntregado(id: number): Promise<Pedido> {
    return cambiar(id, (pedido) => {
      if (pedido.estado !== EstadoPedido.DESPACHADO) throw new ApiError(ERRORES.NO_ENTREGABLE);
      pedido.estado = EstadoPedido.NO_ENTREGADO;
      return 'NO_ENTREGADO';
    });
  },

  /** NO_ENTREGADO → DESPACHADO, en cada reintento de la entrega. */
  reintentar(id: number): Promise<Pedido> {
    return cambiar(id, (pedido) => {
      if (pedido.estado !== EstadoPedido.NO_ENTREGADO) throw new ApiError(ERRORES.NO_REINTENTABLE);
      pedido.estado = EstadoPedido.DESPACHADO;
      pedido.fechaDespacho = new Date();
      return 'REINTENTO';
    });
  },
};
