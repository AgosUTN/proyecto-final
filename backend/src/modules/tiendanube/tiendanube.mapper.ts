import { env } from "../../config/env";
import { CondicionIva } from "../../shared/condicion-iva";
import { cuitSchema } from "../../shared/cuit";
import { centavosAMonto } from "../../shared/dinero";
import { TipoDocumento } from "../../shared/tipo-documento";
import { variantesPublicables } from "./tiendanube.armado";
import { datosPublicados } from "./tiendanube.publicacion";
import type { SincronizacionTiendanube } from "./sincronizacion-tiendanube.entity";
import { numeroDeVenta } from "../ventas/numero-venta";
import {
  EntregaCompraTiendanube,
  type CompraTiendanube,
} from "./compra-tiendanube.entity";
import type { SeguimientoCompra } from "./tiendanube.envios";
import type { CompraParaCompletar } from "./tiendanube.completar";
import {
  medioLegible,
  provinciaDe,
  type ConteosCompras,
} from "./tiendanube.compras";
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
  CompraParaCompletarDto,
  CompraTiendanubeDto,
  ConexionTiendanubeDto,
  PublicacionFilaDto,
  PublicacionResumenDto,
  PublicacionTiendanubeDto,
  SeguimientoCompraDto,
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
    conteosCompras: datos.conteosCompras,
  }),

  /**
   * La compra llega con su venta. `urlTienda`: dirección de la tienda vinculada, para el enlace a la compra;
   * `seguimiento`: el de su entrega, si la compra lo tiene.
   */
  compra: (
    c: CompraTiendanube,
    urlTienda: string | null,
    seguimiento: SeguimientoCompra | null = null,
  ): CompraTiendanubeDto => ({
    id: c.id,
    idExterno: c.idExterno,
    numero: c.numero,
    fechaCompra: c.fechaCompra.toISOString(),
    comprador: c.comprador,
    documento: c.documento ?? null,
    entrega: c.entrega,
    medioPago: c.medioPago,
    medioInformado: medioLegible(c.medioInformado),
    total: centavosAMonto(c.total),
    diferencia: centavosAMonto(c.diferencia),
    venta: c.venta
      ? { id: c.venta.id, numero: numeroDeVenta(c.venta.id), estado: c.venta.estado }
      : null,
    estado: c.estado,
    motivo: c.motivo ?? null,
    fechaPago: c.fechaPago?.toISOString() ?? null,
    fechaCancelacion: c.fechaCancelacion?.toISOString() ?? null,
    fechaCambioEnTienda: c.fechaCambioEnTienda?.toISOString() ?? null,
    descartadaPor: c.descartadaPor ?? null,
    fechaImportacion: c.fechaCreacion.toISOString(),
    url: urlTienda ? `${urlTienda}/admin/orders/${c.idExterno}` : null,
    seguimiento: seguimiento && TiendanubeMapper.seguimiento(c, seguimiento),
  }),

  seguimiento: (c: CompraTiendanube, s: SeguimientoCompra): SeguimientoCompraDto => ({
    entrega: s.entrega,
    pedidoId: s.pedido?.id ?? null,
    operadorLogistico: s.pedido?.operadorLogistico ?? null,
    codigoSeguimiento: s.pedido?.codigoSeguimiento ?? null,
    fechaDespacho: s.pedido?.fechaDespacho?.toISOString() ?? null,
    fechaListaParaRetirar: c.fechaListaParaRetirar?.toISOString() ?? null,
    listaParaRetirarPor: c.listaParaRetirarPor ?? null,
    fechaRetiro: c.fechaRetiro?.toISOString() ?? null,
    retiroRegistradoPor: c.retiroRegistradoPor ?? null,
    avisos: s.avisos,
    estadoEnTienda: (c.estadoEnvioEnTienda ?? null) as SeguimientoCompraDto["estadoEnTienda"],
    codigoInformado: s.codigoInformado,
    ultimoAviso: s.ultimoInformado?.fechaInformado?.toISOString() ?? null,
    pendiente: s.pendiente && {
      tipo: s.pendiente.tipo,
      codigoSeguimiento: s.pendiente.codigoSeguimiento ?? null,
      fechaUltimoIntento: s.pendiente.fechaUltimoIntento?.toISOString() ?? null,
    },
    motivo: s.motivo,
  }),

  /** Las variantes llegan con su producto y su stock. */
  paraCompletar: (
    { fila: c, compra, lineas }: CompraParaCompletar,
    urlTienda: string | null,
  ): CompraParaCompletarDto => {
    const { direccion: d, comprador } = compra;
    const documento = comprador.documento;
    const cuit =
      documento?.length === 11 && cuitSchema.safeParse(documento).success
        ? documento
        : null;
    const dni = documento && /^\d{7,8}$/.test(documento) ? documento : null;
    return {
      id: c.id,
      numero: c.numero,
      fechaCompra: c.fechaCompra.toISOString(),
      fechaActualizacion: compra.fechaActualizacion.toISOString(),
      pagada: compra.estadoPago === "PAGADA",
      motivo: c.motivo ?? null,
      total: Number(compra.total),
      totalEnvio: Number(compra.envio),
      medioPago: c.medioPago,
      medioInformado: medioLegible(c.medioInformado),
      entrega: compra.retiro
        ? EntregaCompraTiendanube.RETIRO
        : EntregaCompraTiendanube.ENVIO,
      url: urlTienda ? `${urlTienda}/admin/orders/${c.idExterno}` : null,
      lineas: lineas.map(({ linea, origen, variante: v }) => ({
        nombre: linea.nombre,
        sku: linea.sku,
        cantidad: linea.cantidad,
        precioUnitario: Number(linea.precio),
        origen,
        variante: v && {
          varianteId: v.id,
          producto: v.producto.nombre,
          codigoSku: v.codigoSku,
          color: v.color ?? null,
          material: v.material ?? null,
          tamanio: v.tamanio ?? null,
          disponible: v.stock?.cantidadDisponible ?? 0,
        },
      })),
      receptor: {
        razonSocial: (comprador.razonSocial ?? comprador.nombre).trim() || null,
        condicionIva: CondicionIva.CONSUMIDOR_FINAL,
        cuit,
        tipoDocumento: dni ? TipoDocumento.DNI : null,
        numeroDocumento: dni,
        documentoInformado: documento,
      },
      direccion: compra.retiro
        ? null
        : {
            nombreDestinatario: d?.nombre ?? (comprador.nombre || null),
            telefonoContacto: d?.telefono ?? null,
            calle: d?.calle ?? null,
            numero: d?.numero ?? null,
            piso: d?.piso ?? null,
            codigoPostal: d?.codigoPostal ?? null,
            localidad: d?.localidad ?? null,
            provincia: d?.provincia ? provinciaDe(d.provincia) : null,
            provinciaInformada: d?.provincia ?? null,
          },
    };
  },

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
