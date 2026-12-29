import { z } from "zod";
import { CondicionIva } from "../../shared/condicion-iva";
import { Provincia } from "../../shared/direccion";
import { TipoDocumento } from "../../shared/tipo-documento";
import { NombreMedioPago } from "../medios-pago/medio-pago.entity";
import { EstadoVenta } from "../ventas/venta.entity";
import {
  EntregaCompraTiendanube,
  EstadoCompraTiendanube,
} from "./compra-tiendanube.entity";
import { OperadorLogistico } from "../pedidos/pedido.entity";
import { TipoAvisoEnvio } from "./aviso-envio-tiendanube.entity";
import { EstadoPublicacion } from "./publicacion-tiendanube.entity";

export const aplicacionConfiguradaDto = z
  .object({
    appId: z.string(),
    nombre: z.string(),
    correoContacto: z.string(),
  })
  .meta({ id: "AplicacionTiendanubeConfigurada" });

export const conexionTiendanubeDto = z
  .object({
    /** Datos de la aplicación de Tiendanube; `null` si no se configuraron. La clave secreta nunca se devuelve. */
    aplicacion: aplicacionConfiguradaDto.nullable(),
    vinculada: z.boolean(),
    /** `simulado`: la tienda es una simulación en memoria, sin comunicación con Tiendanube. */
    servicio: z.enum(["simulado", "api"]),
    tiendaId: z.string().nullable(),
    nombreTienda: z.string().nullable(),
    urlTienda: z.string().nullable(),
    /** Permisos otorgados a la aplicación: `write_products`, `read_locations`. */
    permisos: z.array(z.string()),
    /** Fecha y hora de la vinculación (ISO 8601, UTC). */
    fechaVinculacion: z.iso.datetime().nullable(),
  })
  .meta({ id: "ConexionTiendanube" });
export type ConexionTiendanubeDto = z.infer<typeof conexionTiendanubeDto>;

export const direccionAutorizacionDto = z
  .object({
    /** Dirección a la que se dirige el navegador para autorizar la aplicación en la tienda. */
    direccion: z.string(),
  })
  .meta({ id: "DireccionAutorizacionTiendanube" });
export type DireccionAutorizacionDto = z.infer<typeof direccionAutorizacionDto>;

export const importacionCategoriasDto = z
  .object({
    creadas: z.number().int(),
    vinculadas: z.number().int(),
    /** Categorías de Tiendanube que no se importaron, con el motivo. */
    omitidas: z.array(z.object({ nombre: z.string(), motivo: z.string() })),
  })
  .meta({ id: "ImportacionCategoriasTiendanube" });
export type ImportacionCategoriasDto = z.infer<typeof importacionCategoriasDto>;

export const publicacionTiendanubeDto = z
  .object({
    productoId: z.number().int(),
    /** `null` si el producto no se agregó a la integración. */
    estado: z.enum(EstadoPublicacion).nullable(),
    /** Si hay cambios del producto que todavía no se enviaron a Tiendanube. */
    pendiente: z.boolean(),
    /** Precio propio en la tienda; `null` publica el precio de venta vigente. */
    precioTienda: z.number().nullable(),
    idExterno: z.string().nullable(),
    url: z.string().nullable(),
    ultimoError: z.string().nullable(),
    /** Fecha y hora de la última sincronización exitosa (ISO 8601, UTC). */
    fechaSincronizacion: z.iso.datetime().nullable(),
    /** Fecha y hora en que el producto se agregó a la integración; `null` si no está agregado. */
    fechaAgregado: z.iso.datetime().nullable(),
    /** Datos que faltan para que Tiendanube calcule el envío: `PESO`, `MEDIDAS`. */
    avisos: z.array(z.enum(["PESO", "MEDIDAS"])),
  })
  .meta({ id: "PublicacionTiendanube" });
export type PublicacionTiendanubeDto = z.infer<typeof publicacionTiendanubeDto>;

/** Estado de la publicación de un producto en el listado de productos. */
export const publicacionResumenDto = z
  .object({
    productoId: z.number().int(),
    estado: z.enum(EstadoPublicacion),
    url: z.string().nullable(),
  })
  .meta({ id: "PublicacionTiendanubeResumen" });
export type PublicacionResumenDto = z.infer<typeof publicacionResumenDto>;

/** Producto agregado a la integración, para el listado de Integraciones › Tiendanube. */
export const publicacionFilaDto = z
  .object({
    productoId: z.number().int(),
    nombre: z.string(),
    codigoInterno: z.string(),
    /** Nombre de la categoría, con el de su categoría padre: «Mesa › Copas». */
    categoria: z.string(),
    /** Dirección de la primera foto de la variante principal; nula si no tiene fotos. */
    fotoPrincipal: z.string().nullable(),
    /** Si el producto está activo en el sistema. */
    activo: z.boolean(),
    /** Variantes activas, las que se publican. */
    variantes: z.number().int(),
    /** Precio que se publica: el propio de la tienda o, sin él, el de venta vigente. */
    precioPublicado: z.number().nullable(),
    /** Si el precio publicado es el propio de la tienda. */
    precioPropio: z.boolean(),
    /** Precio propio de la tienda; nulo si se publica el de venta. */
    precioTienda: z.number().nullable(),
    /** Precio de venta vigente del producto, con el instante desde el que rige; nulo si no rige ninguno. */
    precioVenta: z
      .object({ valor: z.number(), desde: z.iso.datetime() })
      .nullable(),
    /** Stock que se publica: el disponible de las variantes activas menos el stock de seguridad. */
    stockPublicado: z.number().int(),
    estado: z.enum(EstadoPublicacion),
    pendiente: z.boolean(),
    ultimoError: z.string().nullable(),
    url: z.string().nullable(),
    fechaSincronizacion: z.iso.datetime().nullable(),
    /** Fecha y hora en que el producto se agregó a la integración. */
    fechaAgregado: z.iso.datetime(),
  })
  .meta({ id: "PublicacionTiendanubeFila" });
export type PublicacionFilaDto = z.infer<typeof publicacionFilaDto>;

export const resultadoVerificacionDto = z
  .object({
    fecha: z.iso.datetime(),
    desvinculados: z.array(
      z.object({ productoId: z.number().int(), nombre: z.string() }),
    ),
    corregidos: z.array(
      z.object({ productoId: z.number().int(), nombre: z.string() }),
    ),
    sinVinculo: z.array(
      z.object({
        idExterno: z.string(),
        nombre: z.string(),
        sku: z.string().nullable(),
      }),
    ),
  })
  .meta({ id: "VerificacionTiendanube" });

/** Configuración y estado de la sincronización, con la cantidad de productos en cada estado. */
export const sincronizacionTiendanubeDto = z
  .object({
    automatica: z.boolean(),
    frecuenciaMinutos: z.number().int().nullable(),
    stockSeguridad: z.number().int().nullable(),
    horaDiaria: z.string().nullable(),
    ultimaEjecucion: z.iso.datetime().nullable(),
    /** Próxima sincronización automática, de productos y compras; `null` si no está activa. */
    proximaEjecucion: z.iso.datetime().nullable(),
    ultimaVerificacion: resultadoVerificacionDto.nullable(),
    conteos: z.object({
      todos: z.number().int(),
      sinEnviar: z.number().int(),
      publicados: z.number().int(),
      pendientes: z.number().int(),
      conError: z.number().int(),
      ocultos: z.number().int(),
      desvinculados: z.number().int(),
    }),
    /** Envío solicitado desde Integraciones que está en curso; `null` si no hay ninguno. */
    envio: z
      .object({ total: z.number().int(), restantes: z.number().int() })
      .nullable(),
    /** Si las compras de la tienda se importan como ventas. */
    importarCompras: z.boolean(),
    /** Día desde el que se importan las compras, `AAAA-MM-DD`. */
    importarDesde: z.string().nullable(),
    ultimaImportacion: z.iso.datetime().nullable(),
    /** Cantidad de compras importadas en cada estado. */
    conteosCompras: z.object({
      todas: z.number().int(),
      pendientes: z.number().int(),
      pagadas: z.number().int(),
      conProblema: z.number().int(),
      canceladas: z.number().int(),
      descartadas: z.number().int(),
    }),
  })
  .meta({ id: "SincronizacionTiendanube" });
export type SincronizacionTiendanubeDto = z.infer<
  typeof sincronizacionTiendanubeDto
>;

export const resultadoAgregarDto = z
  .object({
    agregados: z.number().int(),
    /** Productos que ya estaban agregados. */
    existentes: z.number().int(),
    /** Productos que no se agregaron, con el motivo. */
    omitidos: z.array(
      z.object({
        productoId: z.number().int(),
        nombre: z.string(),
        motivo: z.string(),
      }),
    ),
  })
  .meta({ id: "ResultadoAgregarTiendanube" });

export const envioSolicitadoDto = z
  .object({
    /** Productos cuyo envío quedó solicitado. */
    solicitados: z.number().int(),
  })
  .meta({ id: "EnvioSolicitadoTiendanube" });

/** Seguimiento de la entrega de una compra pagada y lo informado a Tiendanube (decisiones, `ENVIO_TIENDANUBE`). */
export const seguimientoCompraDto = z
  .object({
    /** Paso de la entrega en el sistema: el estado del pedido o el del retiro en el local. */
    entrega: z.enum([
      "POR_PREPARAR",
      "PREPARADO",
      "DESPACHADO",
      "NO_ENTREGADO",
      "ENTREGADO",
      "LISTA_PARA_RETIRAR",
      "RETIRADO",
    ]),
    /** Pedido de la compra con envío; `null` en la que se retira en el local. */
    pedidoId: z.number().int().nullable(),
    operadorLogistico: z.enum(OperadorLogistico).nullable(),
    codigoSeguimiento: z.string().nullable(),
    fechaDespacho: z.iso.datetime().nullable(),
    fechaListaParaRetirar: z.iso.datetime().nullable(),
    listaParaRetirarPor: z.string().nullable(),
    fechaRetiro: z.iso.datetime().nullable(),
    retiroRegistradoPor: z.string().nullable(),
    /**
     * Situación de los avisos a Tiendanube: `SIN_AVISOS`, `INFORMADO` (todos aceptados), `PENDIENTE` (por informar en la
     * próxima sincronización) o `NO_INFORMADO` (el último intento falló o falta el permiso de la tienda).
     */
    avisos: z.enum(["SIN_AVISOS", "INFORMADO", "PENDIENTE", "NO_INFORMADO"]),
    /** Estado de las órdenes de envío en Tiendanube después del último aviso aceptado. */
    estadoEnTienda: z
      .enum(["UNPACKED", "IN_PREPARATION", "PACKED", "DISPATCHED", "READY_FOR_PICKUP", "DELIVERED"])
      .nullable(),
    /** Último código de seguimiento que aceptó Tiendanube. */
    codigoInformado: z.string().nullable(),
    /** Cuándo Tiendanube aceptó el último aviso. */
    ultimoAviso: z.iso.datetime().nullable(),
    /** Primer aviso pendiente de informar. */
    pendiente: z
      .object({
        tipo: z.enum(TipoAvisoEnvio),
        codigoSeguimiento: z.string().nullable(),
        fechaUltimoIntento: z.iso.datetime().nullable(),
      })
      .nullable(),
    /** Motivo por el que el aviso pendiente no se informó. */
    motivo: z.string().nullable(),
  })
  .meta({ id: "SeguimientoCompraTiendanube" });
export type SeguimientoCompraDto = z.infer<typeof seguimientoCompraDto>;

/** Compra de la tienda importada desde Tiendanube. */
export const compraTiendanubeDto = z
  .object({
    id: z.number().int(),
    /** Identificador de la orden en Tiendanube. */
    idExterno: z.string(),
    numero: z.string(),
    fechaCompra: z.iso.datetime(),
    comprador: z.string(),
    /** DNI o CUIT del comprador, sin separadores. */
    documento: z.string().nullable(),
    entrega: z.enum(EntregaCompraTiendanube),
    /** Medio con el que se registró la venta. */
    medioPago: z.enum(NombreMedioPago),
    /** Medio de pago tal como lo informa Tiendanube. */
    medioInformado: z.string().nullable(),
    /** Total cobrado por Tiendanube. */
    total: z.number(),
    /** Total cobrado menos el total de la venta, por el redondeo de los descuentos. */
    diferencia: z.number(),
    /** Venta que registra la compra; `null` si no se pudo registrar. */
    venta: z
      .object({
        id: z.number().int(),
        numero: z.string(),
        estado: z.enum(EstadoVenta),
      })
      .nullable(),
    estado: z.enum(EstadoCompraTiendanube),
    /** Motivo del problema; solo en una compra con problema o descartada. */
    motivo: z.string().nullable(),
    fechaPago: z.iso.datetime().nullable(),
    fechaCancelacion: z.iso.datetime().nullable(),
    /** Último cambio de la compra en Tiendanube posterior a su venta, que no se modifica; `null` si no cambió. */
    fechaCambioEnTienda: z.iso.datetime().nullable(),
    /** Nombre de usuario de quien la descartó. */
    descartadaPor: z.string().nullable(),
    /** Fecha y hora en que se importó. */
    fechaImportacion: z.iso.datetime(),
    /** Dirección de la compra en la administración de la tienda; `null` si la tienda no informa su dirección. */
    url: z.string().nullable(),
    /** Seguimiento de la entrega; `null` si la compra no está pagada o su pedido se canceló. */
    seguimiento: seguimientoCompraDto.nullable(),
  })
  .meta({ id: "CompraTiendanube" });
export type CompraTiendanubeDto = z.infer<typeof compraTiendanubeDto>;

/** Compra con problema y sin venta, con lo que se propone para completarla. */
export const compraParaCompletarDto = z
  .object({
    id: z.number().int(),
    numero: z.string(),
    fechaCompra: z.iso.datetime(),
    /** Última modificación en Tiendanube; se envía al completarla. */
    fechaActualizacion: z.iso.datetime(),
    /** Tiendanube ya informó el pago: al registrarse, la venta queda cobrada y descuenta el stock. */
    pagada: z.boolean(),
    motivo: z.string().nullable(),
    total: z.number(),
    totalEnvio: z.number(),
    medioPago: z.enum(NombreMedioPago),
    medioInformado: z.string().nullable(),
    entrega: z.enum(EntregaCompraTiendanube),
    url: z.string().nullable(),
    lineas: z.array(
      z.object({
        /** Nombre y SKU del producto en la tienda. */
        nombre: z.string(),
        sku: z.string().nullable(),
        cantidad: z.number().int(),
        precioUnitario: z.number(),
        /** `VINCULADA`: la variante publicada desde el sistema; `POR_SKU`: la que tiene el mismo SKU. */
        origen: z.enum(["VINCULADA", "POR_SKU"]).nullable(),
        variante: z
          .object({
            varianteId: z.number().int(),
            producto: z.string(),
            codigoSku: z.string(),
            color: z.string().nullable(),
            material: z.string().nullable(),
            tamanio: z.string().nullable(),
            disponible: z.number().int(),
          })
          .nullable(),
      }),
    ),
    /** Comprador informado, con su documento en el campo que corresponde si es válido. */
    receptor: z.object({
      razonSocial: z.string().nullable(),
      condicionIva: z.enum(CondicionIva),
      cuit: z.string().nullable(),
      tipoDocumento: z.enum(TipoDocumento).nullable(),
      numeroDocumento: z.string().nullable(),
      /** Documento tal como lo informa Tiendanube. */
      documentoInformado: z.string().nullable(),
    }),
    /** Dirección informada, aunque esté incompleta; `null` si la compra se retira en el local. */
    direccion: z
      .object({
        nombreDestinatario: z.string().nullable(),
        telefonoContacto: z.string().nullable(),
        calle: z.string().nullable(),
        numero: z.string().nullable(),
        piso: z.string().nullable(),
        codigoPostal: z.string().nullable(),
        localidad: z.string().nullable(),
        provincia: z.enum(Provincia).nullable(),
        /** Provincia tal como la informa Tiendanube. */
        provinciaInformada: z.string().nullable(),
      })
      .nullable(),
  })
  .meta({ id: "CompraTiendanubeParaCompletar" });
export type CompraParaCompletarDto = z.infer<typeof compraParaCompletarDto>;

export const resultadoImportacionDto = z
  .object({
    registradas: z.number().int(),
    conProblema: z.number().int(),
    /** Compras ya importadas que cambiaron de estado: pagadas o canceladas. */
    actualizadas: z.number().int(),
  })
  .meta({ id: "ResultadoImportacionTiendanube" });
