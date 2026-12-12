import { env } from "../../config/env";
import { centavosAMonto } from "../../shared/dinero";
import { variantesPublicables } from "./tiendanube.armado";
import { datosPublicados } from "./tiendanube.publicacion";
import type { SincronizacionTiendanube } from "./sincronizacion-tiendanube.entity";
import { numeroDeVenta } from "../ventas/numero-venta";
import type { CompraTiendanube } from "./compra-tiendanube.entity";
import type { ConteosCompras } from "./tiendanube.compras";
import type {
  ConteosPublicaciones,
  ResultadoVerificacion,
} from "./tiendanube.sincronizacion";
import type { AplicacionTiendanube } from "./aplicacion-tiendanube.entity";
import type { ConexionTiendanube } from "./conexion-tiendanube.entity";
import {
  EstadoPublicacion,
  type PublicacionTiendanube,
} from "./publicacion-tiendanube.entity";
import type {
  CompraTiendanubeDto,
  ConexionTiendanubeDto,
  PublicacionFilaDto,
  PublicacionResumenDto,
  PublicacionTiendanubeDto,
  SincronizacionTiendanubeDto,
} from "./tiendanube.dto";

/** Si la publicación tiene cambios sin enviar: un producto «Sin enviar» no cuenta como pendiente. */
function pendiente(p: PublicacionTiendanube | null): boolean {
  return !!p?.cambioPendiente && p.estado !== EstadoPublicacion.SIN_ENVIAR;
}

export const TiendanubeMapper = {
  /** El producto llega con su categoría, sus variantes con stock y sus precios. */
  fila: (
    p: PublicacionTiendanube,
    stockSeguridad: number,
  ): PublicacionFilaDto => {
    const producto = p.producto;
    const { precio, stock } = datosPublicados(producto, p, stockSeguridad);
    return {
      productoId: producto.id,
      nombre: producto.nombre,
      codigoInterno: producto.codigoInterno,
      categoria: producto.categoria.padre
        ? `${producto.categoria.padre.nombre} › ${producto.categoria.nombre}`
        : producto.categoria.nombre,
      fotoPrincipal: (() => {
        const principal = producto.variantes
          .getItems()
          .find((v) => v.esPrincipal);
        return principal?.fotos.isInitialized()
          ? (principal.fotos.getItems()[0]?.url ?? null)
          : null;
      })(),
      activo: producto.activo,
      variantes: variantesPublicables(producto).length,
      precioPublicado: precio === null ? null : centavosAMonto(precio),
      precioPropio: p.precioTienda != null,
      precioTienda:
        p.precioTienda == null ? null : centavosAMonto(p.precioTienda),
      precioVenta: (() => {
        const ahora = new Date();
        const vigente = producto.precios
          .getItems()
          .filter((precio) => precio.precioDesde <= ahora)
          .sort((a, b) => b.precioDesde.getTime() - a.precioDesde.getTime())[0];
        return vigente
          ? {
              valor: centavosAMonto(vigente.valor),
              desde: vigente.precioDesde.toISOString(),
            }
          : null;
      })(),
      stockPublicado: stock,
      estado: p.estado,
      pendiente: pendiente(p),
      ultimoError: p.ultimoError ?? null,
      url: p.url ?? null,
      fechaSincronizacion: p.fechaSincronizacion?.toISOString() ?? null,
      fechaAgregado: p.fechaCreacion.toISOString(),
    };
  },

  sincronizacion: (
    s: SincronizacionTiendanube,
    datos: {
      proximaEjecucion: Date | null;
      verificacion: ResultadoVerificacion | null;
      conteos: ConteosPublicaciones;
      envio: { total: number; restantes: number } | null;
      conteosCompras: ConteosCompras;
    },
  ): SincronizacionTiendanubeDto => ({
    automatica: s.automatica,
    frecuenciaMinutos: s.frecuenciaMinutos ?? null,
    stockSeguridad: s.stockSeguridad ?? null,
    horaDiaria: s.horaDiaria ?? null,
    ultimaEjecucion: s.ultimaEjecucion?.toISOString() ?? null,
    proximaEjecucion: datos.proximaEjecucion?.toISOString() ?? null,
    ultimaVerificacion: datos.verificacion,
    conteos: datos.conteos,
    envio: datos.envio,
    importarCompras: s.importarCompras,
    importarDesde: s.importarDesde ?? null,
    ultimaImportacion: s.ultimaImportacion?.toISOString() ?? null,
    frecuenciaImportacion: s.frecuenciaMinutos ?? 5,
    conteosCompras: datos.conteosCompras,
  }),

  /** La compra llega con su venta. `urlTienda`: dirección de la tienda vinculada, para el enlace a la compra. */
  compra: (c: CompraTiendanube, urlTienda: string | null): CompraTiendanubeDto => ({
    id: c.id,
    idExterno: c.idExterno,
    numero: c.numero,
    fechaCompra: c.fechaCompra.toISOString(),
    comprador: c.comprador,
    documento: c.documento ?? null,
    entrega: c.entrega,
    medioPago: c.medioPago,
    medioInformado: c.medioInformado ?? null,
    total: centavosAMonto(c.total),
    diferencia: centavosAMonto(c.diferencia),
    venta: c.venta
      ? { id: c.venta.id, numero: numeroDeVenta(c.venta.id), estado: c.venta.estado }
      : null,
    estado: c.estado,
    motivo: c.motivo ?? null,
    fechaPago: c.fechaPago?.toISOString() ?? null,
    fechaCancelacion: c.fechaCancelacion?.toISOString() ?? null,
    descartadaPor: c.descartadaPor ?? null,
    fechaImportacion: c.fechaCreacion.toISOString(),
    url: urlTienda ? `${urlTienda}/admin/orders/${c.idExterno}` : null,
  }),

  conexion: (
    c: ConexionTiendanube | null,
    a: AplicacionTiendanube | null,
  ): ConexionTiendanubeDto => ({
    aplicacion: a
      ? { appId: a.appId, nombre: a.nombre, correoContacto: a.correoContacto }
      : null,
    vinculada: c !== null,
    servicio: env.SERVICIO_TIENDANUBE,
    tiendaId: c?.tiendaId ?? null,
    nombreTienda: c?.nombreTienda ?? null,
    urlTienda: c?.urlTienda ?? null,
    permisos: c?.permisos
      ? c.permisos
          .split(",")
          .map((permiso) => permiso.trim())
          .filter(Boolean)
      : [],
    fechaVinculacion: c?.fechaVinculacion.toISOString() ?? null,
  }),

  resumen: (p: PublicacionTiendanube): PublicacionResumenDto => ({
    productoId: p.producto.id,
    estado: p.estado,
    url: p.url ?? null,
  }),

  publicacion: (
    productoId: number,
    p: PublicacionTiendanube | null,
    avisos: PublicacionTiendanubeDto["avisos"],
  ): PublicacionTiendanubeDto => ({
    productoId,
    estado: p?.estado ?? null,
    pendiente: pendiente(p),
    precioTienda:
      p?.precioTienda == null ? null : centavosAMonto(p.precioTienda),
    idExterno: p?.idExterno ?? null,
    url: p?.url ?? null,
    ultimoError: p?.ultimoError ?? null,
    fechaSincronizacion: p?.fechaSincronizacion?.toISOString() ?? null,
    fechaAgregado: p?.fechaCreacion.toISOString() ?? null,
    avisos,
  }),
};
