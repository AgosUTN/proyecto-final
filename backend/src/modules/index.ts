import type { EntityClass } from "@mikro-orm/core";
import type { Modulo } from "../shared/http/modulo";
import { AccesoArca } from "./arca/acceso-arca.entity";
import { Archivo } from "./archivos/archivo.entity";
import {
  auditoriaOpenApi,
  auditoriaRouter,
} from "./auditoria/auditoria.routes";
import { ObjetoAuditoria } from "./auditoria/objeto-auditoria.entity";
import { authOpenApi, authRouter } from "./auth/auth.routes";
import { CanalVenta } from "./canales-venta/canal-venta.entity";
import {
  canalesVentaOpenApi,
  canalesVentaRouter,
} from "./canales-venta/canales-venta.routes";
import { ClienteMayorista } from "./clientes-mayoristas/cliente-mayorista.entity";
import {
  clientesMayoristasOpenApi,
  clientesMayoristasRouter,
} from "./clientes-mayoristas/clientes-mayoristas.routes";
import { Comprobante } from "./comprobantes/comprobante.entity";
import {
  LineaNotaCredito,
  NotaCredito,
} from "./comprobantes/nota-credito.entity";
import { comprobantesManejadoresVenta } from "./comprobantes/comprobantes.eventos";
import { Recibo } from "./recibos/recibo.entity";
import { recibosOpenApi, recibosRouter } from "./recibos/recibos.routes";
import {
  comprobantesOpenApi,
  comprobantesRouter,
} from "./comprobantes/comprobantes.routes";
import { Categoria } from "./categorias/categoria.entity";
import {
  categoriasOpenApi,
  categoriasRouter,
} from "./categorias/categorias.routes";
import { CondicionPago } from "./condiciones-pago/condicion-pago.entity";
import {
  condicionesPagoOpenApi,
  condicionesPagoRouter,
} from "./condiciones-pago/condiciones-pago.routes";
import { ProductoCosto } from "./productos/producto-costo.entity";
import { ProductoPrecio } from "./productos/producto-precio.entity";
import { ProductoVariante } from "./productos/producto-variante.entity";
import { Producto } from "./productos/producto.entity";
import {
  productosOpenApi,
  productosRouter,
} from "./productos/productos.routes";
import { productosVerificadoresUso } from "./productos/productos.uso";
import { VarianteFoto } from "./productos/variante-foto.entity";
import { Proveedor } from "./proveedores/proveedor.entity";
import {
  proveedoresOpenApi,
  proveedoresRouter,
} from "./proveedores/proveedores.routes";
import { DatosFiscales } from "./datos-fiscales/datos-fiscales.entity";
import {
  datosFiscalesOpenApi,
  datosFiscalesRouter,
} from "./datos-fiscales/datos-fiscales.routes";
import { MedioPago } from "./medios-pago/medio-pago.entity";
import {
  mediosPagoOpenApi,
  mediosPagoRouter,
} from "./medios-pago/medios-pago.routes";
import { PoliticaDevolucion } from "./politica-devolucion/politica-devolucion.entity";
import {
  politicaDevolucionOpenApi,
  politicaDevolucionRouter,
} from "./politica-devolucion/politica-devolucion.routes";
import { Direccion } from "../shared/direccion";
import { Rol } from "./roles/rol.entity";
import { ToleranciaCompra } from "./tolerancias-compra/tolerancia-compra.entity";
import {
  toleranciasCompraOpenApi,
  toleranciasCompraRouter,
} from "./tolerancias-compra/tolerancias-compra.routes";
import { rolesOpenApi, rolesRouter } from "./roles/roles.routes";
import { MovimientoStock } from "./stock/movimiento-stock.entity";
import { StockDisponible } from "./stock/stock-disponible.entity";
import { stockOpenApi, stockRouter } from "./stock/stock.routes";
import { stockVerificadoresUso } from "./stock/stock.uso";
import { AplicacionTiendanube } from "./tiendanube/aplicacion-tiendanube.entity";
import { SincronizacionTiendanube } from "./tiendanube/sincronizacion-tiendanube.entity";
import {
  tiendanubeManejadoresProducto,
  tiendanubeManejadoresStock,
} from "./tiendanube/tiendanube.eventos";
import { ConexionTiendanube } from "./tiendanube/conexion-tiendanube.entity";
import { CompraTiendanube } from "./tiendanube/compra-tiendanube.entity";
import {
  CategoriaTiendanube,
  FotoTiendanube,
  PublicacionTiendanube,
  VarianteTiendanube,
} from "./tiendanube/publicacion-tiendanube.entity";
import {
  tiendanubeOpenApi,
  tiendanubeRetornoOpenApi,
  tiendanubeRetornoRouter,
  tiendanubeRouter,
} from "./tiendanube/tiendanube.routes";
import { Usuario } from "./usuarios/usuario.entity";
import { usuariosOpenApi, usuariosRouter } from "./usuarios/usuarios.routes";
import { CodigoVerificacion } from "./verificacion/codigo-verificacion.entity";
import { Cuota } from "./ventas/cuota.entity";
import { EdicionVenta } from "./ventas/edicion-venta.entity";
import { LineaVenta } from "./ventas/linea-venta.entity";
import { Venta } from "./ventas/venta.entity";
import { ventasOpenApi, ventasRouter } from "./ventas/ventas.routes";
import { ventasVerificadoresUso } from "./ventas/ventas.uso";

/** Módulos de la API: una línea por módulo. `app.ts` los monta bajo `/api`. */
export const MODULOS: Modulo[] = [
  { ruta: "/auth", router: authRouter, openapi: authOpenApi, publico: true },
  { ruta: "/categorias", router: categoriasRouter, openapi: categoriasOpenApi },
  { ruta: "/roles", router: rolesRouter, openapi: rolesOpenApi },
  { ruta: "/usuarios", router: usuariosRouter, openapi: usuariosOpenApi },
  {
    ruta: "/proveedores",
    router: proveedoresRouter,
    openapi: proveedoresOpenApi,
  },
  {
    ruta: "/productos",
    router: productosRouter,
    openapi: productosOpenApi,
    verificadoresUso: productosVerificadoresUso,
  },
  {
    ruta: "/stock",
    router: stockRouter,
    openapi: stockOpenApi,
    verificadoresUso: stockVerificadoresUso,
  },
  { ruta: "/auditoria", router: auditoriaRouter, openapi: auditoriaOpenApi },
  {
    ruta: "/canales-de-venta",
    router: canalesVentaRouter,
    openapi: canalesVentaOpenApi,
  },
  {
    ruta: "/medios-de-pago",
    router: mediosPagoRouter,
    openapi: mediosPagoOpenApi,
  },
  {
    ruta: "/politica-de-devolucion",
    router: politicaDevolucionRouter,
    openapi: politicaDevolucionOpenApi,
  },
  {
    ruta: "/datos-fiscales",
    router: datosFiscalesRouter,
    openapi: datosFiscalesOpenApi,
  },
  {
    ruta: "/clientes-mayoristas",
    router: clientesMayoristasRouter,
    openapi: clientesMayoristasOpenApi,
  },
  {
    ruta: "/ventas",
    router: ventasRouter,
    openapi: ventasOpenApi,
    verificadoresUso: ventasVerificadoresUso,
  },
  {
    ruta: "/comprobantes",
    router: comprobantesRouter,
    openapi: comprobantesOpenApi,
    manejadoresVenta: comprobantesManejadoresVenta,
  },
  { ruta: "/recibos", router: recibosRouter, openapi: recibosOpenApi },
  {
    ruta: "/condiciones-de-pago",
    router: condicionesPagoRouter,
    openapi: condicionesPagoOpenApi,
  },
  {
    ruta: "/tolerancias-compra",
    router: toleranciasCompraRouter,
    openapi: toleranciasCompraOpenApi,
  },
  {
    ruta: "/tiendanube",
    router: tiendanubeRouter,
    openapi: tiendanubeOpenApi,
    manejadoresProducto: tiendanubeManejadoresProducto,
    manejadoresStock: tiendanubeManejadoresStock,
  },
  {
    ruta: "/tiendanube-retorno",
    router: tiendanubeRetornoRouter,
    openapi: tiendanubeRetornoOpenApi,
    publico: true,
  },
];

/** Entidades de MikroORM: una línea por módulo. */
export const ENTIDADES: EntityClass<object>[] = [
  Rol,
  Usuario,
  CodigoVerificacion,
  Categoria,
  Proveedor,
  Producto,
  ProductoVariante,
  ProductoPrecio,
  ProductoCosto,
  VarianteFoto,
  StockDisponible,
  MovimientoStock,
  Archivo,
  AccesoArca,
  ObjetoAuditoria,
  CanalVenta,
  MedioPago,
  PoliticaDevolucion,
  DatosFiscales,
  Direccion,
  ClienteMayorista,
  Venta,
  LineaVenta,
  Cuota,
  EdicionVenta,
  Comprobante,
  Recibo,
  NotaCredito,
  LineaNotaCredito,
  CondicionPago,
  ToleranciaCompra,
  AplicacionTiendanube,
  ConexionTiendanube,
  PublicacionTiendanube,
  VarianteTiendanube,
  FotoTiendanube,
  CategoriaTiendanube,
  SincronizacionTiendanube,
  CompraTiendanube,
];
