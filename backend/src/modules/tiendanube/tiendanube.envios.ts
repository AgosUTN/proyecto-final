import { RequestContext } from "@mikro-orm/mysql";
import { contextoSesion } from "../../shared/auth/contexto-sesion";
import type { ManejadorPedido } from "../../shared/db/eventos-pedido";
import { em, emAparte } from "../../shared/db/orm";
import { ApiError } from "../../shared/http/api-error";
import { logger } from "../../shared/logger";
import { EstadoPedido, Pedido } from "../pedidos/pedido.entity";
import { Usuario } from "../usuarios/usuario.entity";
import { EstadoVenta } from "../ventas/venta.entity";
import { ventasTiendaService } from "../ventas/ventas-tienda.service";
import {
  AvisoEnvioTiendanube,
  TipoAvisoEnvio,
} from "./aviso-envio-tiendanube.entity";
import {
  CompraTiendanube,
  EntregaCompraTiendanube,
  EstadoCompraTiendanube,
} from "./compra-tiendanube.entity";
import { TiendanubeNoDisponible, TiendanubeRechazo } from "./tiendanube";
import { tiendaOnline } from "./tiendanube.cliente";
import { ERRORES } from "./tiendanube.errors";
import { tiendanubeService } from "./tiendanube.service";

/** Permiso de la aplicación que admite informar la preparación, el despacho y la entrega de las compras. */
export const PERMISO_ENVIOS = "write_fulfillment_orders";

/** Espera antes de cada reintento de un aviso que no se pudo informar, en minutos; la última se repite. */
const ESPERAS_MINUTOS = [1, 5, 15, 60, 360];

/** Largo máximo del motivo guardado. */
const LARGO_MOTIVO = 500;

/** Paso de la entrega de una compra en el sistema. */
export type EntregaCompra =
  | "POR_PREPARAR"
  | "PREPARADO"
  | "DESPACHADO"
  | "NO_ENTREGADO"
  | "ENTREGADO"
  | "LISTA_PARA_RETIRAR"
  | "RETIRADO";

/** Situación de los avisos de la compra a Tiendanube. */
export type EstadoAvisos = "SIN_AVISOS" | "INFORMADO" | "PENDIENTE" | "NO_INFORMADO";

/** Seguimiento de la entrega de una compra pagada y lo informado a Tiendanube. */
export interface SeguimientoCompra {
  entrega: EntregaCompra;
  pedido: Pedido | null;
  avisos: EstadoAvisos;
  /** Último aviso informado y el primero pendiente, si los hay. */
  ultimoInformado: AvisoEnvioTiendanube | null;
  pendiente: AvisoEnvioTiendanube | null;
  /** Motivo por el que el aviso pendiente no se informó: el de su último intento o la falta del permiso. */
  motivo: string | null;
  /** Último código de seguimiento informado a Tiendanube. */
  codigoInformado: string | null;
}

/** Paso de la entrega que corresponde al estado del pedido; `null` si el pedido se canceló. */
const ENTREGA_DEL_PEDIDO: Record<EstadoPedido, EntregaCompra | null> = {
  [EstadoPedido.PENDIENTE_PREPARACION]: "POR_PREPARAR",
  [EstadoPedido.PREPARADO]: "PREPARADO",
  [EstadoPedido.DESPACHADO]: "DESPACHADO",
  [EstadoPedido.NO_ENTREGADO]: "NO_ENTREGADO",
  [EstadoPedido.ENTREGADO]: "ENTREGADO",
  [EstadoPedido.CANCELADO]: null,
};

const SIN_PERMISO =
  "La tienda no autorizó informar los envíos: falta el permiso de escritura de envíos de la aplicación.";

/** Si la tienda vinculada autorizó informar los envíos. */
async function tienePermiso(): Promise<boolean> {
  const conexion = await tiendanubeService.conexion();
  return !!conexion && conexion.permisos.split(",").includes(PERMISO_ENVIOS);
}

/** Texto del motivo por el que Tiendanube no aceptó un aviso, sin datos internos. */
function motivoDeFalla(error: unknown): string {
  if (error instanceof TiendanubeRechazo) {
    if (error.status === 401)
      return "Tiendanube rechazó la credencial de la tienda. Debe vincularse nuevamente la tienda.";
    return `Tiendanube rechazó el aviso: ${error.detalle}`.slice(0, LARGO_MOTIVO);
  }
  if (error instanceof ApiError) return error.message.slice(0, LARGO_MOTIVO);
  if (error instanceof TiendanubeNoDisponible) return "Tiendanube no respondió.";
  return "No se pudo informar el aviso a Tiendanube.";
}

/** Registra un aviso pendiente de la compra, dentro de la transacción en curso. */
async function registrarAviso(
  compra: CompraTiendanube,
  tipo: TipoAvisoEnvio,
  codigoSeguimiento: string | null = null,
): Promise<void> {
  em().create(AvisoEnvioTiendanube, {
    compra,
    tipo,
    codigoSeguimiento,
    fechaHecho: new Date(),
  });
  await em().flush();
}

/**
 * Informa a Tiendanube los avisos pendientes de la compra, de a uno y en el orden en que ocurrieron. Se detiene en el
 * primero que no se acepta, que conserva el motivo y se reintenta después de una espera creciente; con `ahora`, sin
 * esperarla. Resuelve con `true` si no quedó ninguno pendiente. Nunca se ejecuta dentro de una transacción.
 */
async function informarCompra(
  compraId: number,
  ahora = false,
): Promise<boolean> {
  const avisos = await em().find(
    AvisoEnvioTiendanube,
    { compra: compraId, fechaInformado: null },
    { orderBy: { id: "asc" }, populate: ["compra"] },
  );
  if (avisos.length === 0) return true;
  const primero = avisos[0]!;
  if (!ahora && primero.proximoIntento && primero.proximoIntento > new Date())
    return false;
  const { acceso } = await tiendanubeService.acceso();
  for (const aviso of avisos) {
    try {
      const estado = await tiendaOnline.informarEnvio(
        acceso,
        aviso.compra.idExterno,
        {
          tipo: aviso.tipo,
          codigoSeguimiento: aviso.codigoSeguimiento ?? null,
          fecha: aviso.fechaHecho,
        },
      );
      aviso.fechaInformado = new Date();
      aviso.motivo = null;
      aviso.proximoIntento = null;
      if (estado) aviso.compra.estadoEnvioEnTienda = estado;
      await em().flush();
    } catch (error) {
      aviso.intentos += 1;
      aviso.fechaUltimoIntento = new Date();
      aviso.motivo = motivoDeFalla(error);
      const espera =
        ESPERAS_MINUTOS[Math.min(aviso.intentos, ESPERAS_MINUTOS.length) - 1]!;
      aviso.proximoIntento = new Date(Date.now() + espera * 60 * 1000);
      await em().flush();
      return false;
    }
  }
  return true;
}

/** Compra de la tienda que se retira en el local, pagada y con su venta completada; 409 si no lo está. */
async function compraParaRetirar(id: number): Promise<CompraTiendanube> {
  const compra = await em().findOneOrFail(
    CompraTiendanube,
    { id },
    { populate: ["venta"], refresh: true },
  );
  if (compra.entrega !== EntregaCompraTiendanube.RETIRO)
    throw new ApiError(ERRORES.COMPRA_SIN_RETIRO);
  if (
    compra.estado !== EstadoCompraTiendanube.PAGADA ||
    compra.venta?.estado !== EstadoVenta.COMPLETADA ||
    compra.fechaRetiro
  ) {
    throw new ApiError(ERRORES.RETIRO_NO_DISPONIBLE);
  }
  return compra;
}

/** Nombre de usuario de la sesión. */
async function usuarioDeLaSesion(): Promise<string | null> {
  const usuarioId = contextoSesion.usuarioId();
  const usuario = usuarioId ? await em().findOne(Usuario, usuarioId) : null;
  return usuario?.nombreUsuario ?? null;
}

let alRegistrarAvisos: () => void = () => undefined;

export const enviosService = {
  /** Lo que se ejecuta al registrar un aviso fuera de un pedido: el sincronizador lo informa sin esperar su intervalo. */
  alRegistrarAvisos(funcion: () => void): void {
    alRegistrarAvisos = funcion;
  },

  /**
   * Informa los avisos pendientes de todas las compras, cada una con su propio EntityManager. Lo llama el sincronizador
   * en cada ciclo, aunque la sincronización automática no esté activa. Sin el permiso de la tienda no hace nada: los
   * avisos quedan pendientes.
   */
  async informarPendientes(): Promise<void> {
    if (!(await tienePermiso())) return;
    const ahora = new Date();
    const filas = await em().find(
      AvisoEnvioTiendanube,
      {
        fechaInformado: null,
        $or: [{ proximoIntento: null }, { proximoIntento: { $lte: ahora } }],
      },
      { fields: ["compra"], orderBy: { id: "asc" } },
    );
    const compraIds = [...new Set(filas.map((fila) => fila.compra.id))];
    for (const compraId of compraIds) {
      await RequestContext.create(emAparte(), () =>
        informarCompra(compraId),
      ).catch((error: unknown) =>
        logger.warn(
          { err: error, compraId },
          "No se pudieron informar a Tiendanube los avisos de entrega de la compra",
        ),
      );
    }
  },

  /**
   * Informa en el momento los avisos pendientes de la compra («Reintentar ahora»), sin esperar el próximo intento. Un
   * aviso que vuelve a fallar conserva el motivo: la respuesta lo informa en el seguimiento.
   */
  async informarAhora(id: number): Promise<CompraTiendanube> {
    const compra = await em().findOneOrFail(CompraTiendanube, { id });
    if (!(await tiendanubeService.conexion()))
      throw new ApiError(ERRORES.NO_VINCULADA);
    if (!(await tienePermiso()))
      throw new ApiError(ERRORES.SIN_PERMISO_ENVIOS);
    const pendientes = await em().count(AvisoEnvioTiendanube, {
      compra: id,
      fechaInformado: null,
    });
    if (pendientes === 0) throw new ApiError(ERRORES.SIN_AVISOS_PENDIENTES);
    await informarCompra(compra.id, true);
    return em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"], refresh: true },
    );
  },

  /**
   * Marca la compra que se retira en el local como lista para retirar (decisiones de implementación,
   * `ENVIO_TIENDANUBE`): Tiendanube la informa al comprador. Solo una vez, antes del retiro.
   */
  async listaParaRetirar(id: number): Promise<CompraTiendanube> {
    await em().transactional(async () => {
      const compra = await compraParaRetirar(id);
      if (compra.fechaListaParaRetirar)
        throw new ApiError(ERRORES.LISTA_PARA_RETIRAR);
      compra.fechaListaParaRetirar = new Date();
      compra.listaParaRetirarPor = await usuarioDeLaSesion();
      await registrarAviso(compra, TipoAvisoEnvio.LISTO_PARA_RETIRAR);
    });
    alRegistrarAvisos();
    return em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"], refresh: true },
    );
  },

  /**
   * Registra el retiro en el local de la compra: su venta pasa a ENTREGADA (RNS-VENTA-05) y Tiendanube marca la compra
   * como entregada. Admite el retiro de una compra que no se marcó lista para retirar.
   */
  async registrarRetiro(id: number): Promise<CompraTiendanube> {
    await em().transactional(async () => {
      const compra = await compraParaRetirar(id);
      if (!(await ventasTiendaService.registrarRetiro(compra.venta!.id)))
        throw new ApiError(ERRORES.RETIRO_NO_DISPONIBLE);
      compra.fechaRetiro = new Date();
      compra.retiroRegistradoPor = await usuarioDeLaSesion();
      await registrarAviso(compra, TipoAvisoEnvio.RETIRADO);
    });
    alRegistrarAvisos();
    return em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"], refresh: true },
    );
  },

  /**
   * Seguimiento de la entrega de cada compra pagada con su venta, por el id de la compra. Una compra con envío cuyo
   * pedido no existe o se canceló no tiene seguimiento.
   */
  async seguimientos(
    compras: readonly CompraTiendanube[],
  ): Promise<Map<number, SeguimientoCompra>> {
    const resultado = new Map<number, SeguimientoCompra>();
    const pagadas = compras.filter(
      (c) => c.estado === EstadoCompraTiendanube.PAGADA && c.venta,
    );
    if (pagadas.length === 0) return resultado;
    const ventaIds = pagadas
      .filter((c) => c.entrega === EntregaCompraTiendanube.ENVIO)
      .map((c) => c.venta!.id);
    const pedidos = ventaIds.length
      ? await em().find(Pedido, { venta: { $in: ventaIds } })
      : [];
    const pedidoDe = new Map(pedidos.map((p) => [p.venta.id, p]));
    const avisos = await em().find(
      AvisoEnvioTiendanube,
      { compra: { $in: pagadas.map((c) => c.id) } },
      { orderBy: { id: "asc" } },
    );
    const permiso = await tienePermiso();

    for (const compra of pagadas) {
      const pedido = pedidoDe.get(compra.venta!.id) ?? null;
      let entrega: EntregaCompra | null;
      if (compra.entrega === EntregaCompraTiendanube.RETIRO) {
        if (compra.fechaRetiro) entrega = "RETIRADO";
        else if (compra.fechaListaParaRetirar) entrega = "LISTA_PARA_RETIRAR";
        else entrega = "POR_PREPARAR";
      } else {
        entrega = pedido ? ENTREGA_DEL_PEDIDO[pedido.estado] : null;
      }
      if (!entrega) continue;

      const propios = avisos.filter((a) => a.compra.id === compra.id);
      const informados = propios.filter((a) => a.fechaInformado);
      const pendiente = propios.find((a) => !a.fechaInformado) ?? null;
      const motivo = pendiente
        ? permiso
          ? (pendiente.motivo ?? null)
          : SIN_PERMISO
        : null;
      let estadoAvisos: EstadoAvisos;
      if (pendiente) estadoAvisos = motivo ? "NO_INFORMADO" : "PENDIENTE";
      else estadoAvisos = informados.length ? "INFORMADO" : "SIN_AVISOS";
      const conCodigo = informados.filter((a) => a.codigoSeguimiento);
      resultado.set(compra.id, {
        entrega,
        pedido,
        avisos: estadoAvisos,
        ultimoInformado: informados.at(-1) ?? null,
        pendiente,
        motivo,
        codigoInformado: conCodigo.at(-1)?.codigoSeguimiento ?? null,
      });
    }
    return resultado;
  },
};

/** Aviso que registra cada cambio del pedido. */
const AVISO_DEL_EVENTO = {
  PREPARADO: TipoAvisoEnvio.PREPARADO,
  DESPACHADO: TipoAvisoEnvio.DESPACHADO,
  SEGUIMIENTO: TipoAvisoEnvio.SEGUIMIENTO,
  NO_ENTREGADO: TipoAvisoEnvio.NO_ENTREGADO,
  REINTENTO: TipoAvisoEnvio.REINTENTO,
  ENTREGADO: TipoAvisoEnvio.ENTREGADO,
} as const;

/**
 * El pedido de una compra de la tienda que se prepara, se despacha o se entrega deja pendiente su aviso a Tiendanube,
 * dentro de la transacción del cambio (decisiones de implementación, `ENVIO_TIENDANUBE`). Lo informa el sincronizador,
 * sin una transacción abierta: una falla no impide ni revierte el cambio en el sistema.
 */
export const tiendanubeManejadoresPedido: ManejadorPedido[] = [
  {
    modulo: "tiendanube",
    async pedidoModificado(evento, pedidoId) {
      const pedido = await em().findOneOrFail(Pedido, { id: pedidoId });
      const compra = await em().findOne(CompraTiendanube, {
        venta: pedido.venta.id,
      });
      if (!compra) return;
      const conCodigo = evento === "DESPACHADO" || evento === "SEGUIMIENTO";
      await registrarAviso(
        compra,
        AVISO_DEL_EVENTO[evento],
        conCodigo ? (pedido.codigoSeguimiento ?? null) : null,
      );
    },
  },
];
