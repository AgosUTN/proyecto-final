import { LockMode } from "@mikro-orm/mysql";
import { em } from "../../shared/db/orm";
import { ApiError } from "../../shared/http/api-error";
import { ProductoVariante } from "../productos/producto-variante.entity";
import { TipoProducto } from "../productos/producto.entity";
import { ventasTiendaService } from "../ventas/ventas-tienda.service";
import {
  CompraTiendanube,
  EstadoCompraTiendanube,
} from "./compra-tiendanube.entity";
import type { CompraEnTienda, LineaCompraEnTienda } from "./tiendanube";
import {
  armar,
  comprasService,
  huellaDe,
  leerCompra,
  ProblemaCompra,
  procesar,
  variantesVinculadas,
} from "./tiendanube.compras";
import { ERRORES } from "./tiendanube.errors";
import type { CompraCompletarDto } from "./tiendanube.schemas";

/** Compra con problema, con la variante que se propone para cada uno de sus productos. */
export interface CompraParaCompletar {
  fila: CompraTiendanube;
  compra: CompraEnTienda;
  lineas: {
    linea: LineaCompraEnTienda;
    origen: "VINCULADA" | "POR_SKU" | null;
    variante: ProductoVariante | null;
  }[];
}

/** Compra con problema que todavía no tiene una venta. */
async function sinVenta(id: number): Promise<CompraTiendanube> {
  const fila = await comprasService.conProblema(id);
  if (fila.venta) throw new ApiError(ERRORES.COMPRA_CON_VENTA);
  return fila;
}

/** Productos que se cobran: una línea sin unidades no se registra. */
const conUnidades = (compra: CompraEnTienda): CompraEnTienda => ({
  ...compra,
  lineas: compra.lineas.filter((linea) => linea.cantidad > 0),
});

/** Error de una línea de la venta, informado en la línea de la compra que la originó. */
function enLaCompra(error: unknown, posiciones: readonly number[]): unknown {
  if (!(error instanceof ApiError)) return error;
  const [campo] = Object.keys(error.campos ?? {});
  const indice = /^lineas\.(\d+)\./.exec(campo ?? "")?.[1];
  if (indice === undefined) return error;
  return new ApiError(
    { status: error.status, code: error.code, mensaje: error.message },
    { campo: `lineas.${posiciones[Number(indice)]}.varianteId` },
  );
}

/**
 * Registro como venta de una compra de la tienda con un problema que el sistema no resuelve solo: productos sin vincular,
 * un documento inválido o una dirección que no se reconoce (decisiones de implementación, `COMPRA_TIENDANUBE`).
 */
export const completarCompraService = {
  /** Compra tal como está en Tiendanube, con la variante vinculada de cada producto o la que tiene su mismo SKU. */
  async preparar(id: number): Promise<CompraParaCompletar> {
    const fila = await sinVenta(id);
    const compra = conUnidades(await leerCompra(fila.idExterno));
    const vinculadas = await variantesVinculadas(compra);
    const skus = compra.lineas.flatMap((linea) => (linea.sku ? [linea.sku] : []));
    const variantes = await em().find(
      ProductoVariante,
      {
        producto: { tipo: TipoProducto.BIEN },
        $or: [
          { id: { $in: [...vinculadas.values()] } },
          { codigoSku: { $in: skus }, activo: true },
        ],
      },
      { populate: ["producto", "stock"] },
    );
    const porId = new Map(variantes.map((v) => [v.id, v]));
    const porSku = new Map(variantes.filter((v) => v.activo).map((v) => [v.codigoSku, v]));
    return {
      fila,
      compra,
      lineas: compra.lineas.map((linea) => {
        const vinculada = porId.get(vinculadas.get(linea.varianteId ?? "") ?? 0);
        if (vinculada) return { linea, origen: "VINCULADA", variante: vinculada };
        const propuesta = linea.sku ? porSku.get(linea.sku) : undefined;
        return propuesta
          ? { linea, origen: "POR_SKU", variante: propuesta }
          : { linea, origen: null, variante: null };
      }),
    };
  },

  /**
   * Registra la compra como venta con lo indicado y, si Tiendanube ya informó su pago, la completa. La compra que se
   * canceló mientras tanto queda CANCELADA, sin venta. Dos personas no la completan a la vez: la fila queda bloqueada.
   */
  async completar(
    id: number,
    dto: CompraCompletarDto,
  ): Promise<CompraTiendanube> {
    const { idExterno } = await sinVenta(id);
    const compra = conUnidades(await leerCompra(idExterno));
    if (compra.fechaActualizacion.getTime() !== Date.parse(dto.fechaActualizacion))
      throw new ApiError(ERRORES.COMPRA_MODIFICADA);
    if (dto.lineas.length !== compra.lineas.length)
      throw new ApiError(ERRORES.COMPRA_MODIFICADA);
    if (!compra.retiro && !dto.entrega)
      throw new ApiError(ERRORES.COMPRA_SIN_ENTREGA, { campo: "entrega" });

    if (!compra.cancelada && compra.estadoPago !== "ANULADA") {
      await em().transactional(async () => {
        const fila = await em().findOneOrFail(
          CompraTiendanube,
          { id },
          { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
        );
        if (fila.venta) throw new ApiError(ERRORES.COMPRA_CON_VENTA);
        if (fila.estado !== EstadoCompraTiendanube.CON_PROBLEMA)
          throw new ApiError(ERRORES.COMPRA_SIN_PROBLEMA);
        const { alta, posiciones } = await armar(compra, {
          variantes: dto.lineas.map((linea) => linea.varianteId),
          receptor: dto.receptor,
          entrega: compra.retiro ? null : dto.entrega,
        }).catch((error: unknown) => {
          // Con las variantes, el comprador y la entrega indicados, solo queda un total que no se corresponde
          throw error instanceof ProblemaCompra
            ? new ApiError(ERRORES.COMPRA_TOTAL_NO_COINCIDE)
            : error;
        });
        const { venta, diferencia } = await ventasTiendaService
          .registrar(alta)
          .catch((error: unknown) => {
            throw enLaCompra(error, posiciones);
          });
        fila.venta = venta;
        fila.diferencia = diferencia;
        fila.huella = huellaDe(compra);
        await em().flush();
      });
    }
    // Con la venta registrada, aplica el pago que informó la tienda, como en una importación
    await procesar(compra);
    return em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"], refresh: true },
    );
  },
};
