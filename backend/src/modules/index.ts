import type { EntityClass } from '@mikro-orm/core';
import type { Modulo } from '../shared/http/modulo';
import { AccesoArca } from './arca/acceso-arca.entity';
import { Archivo } from './archivos/archivo.entity';
import { auditoriaOpenApi, auditoriaRouter } from './auditoria/auditoria.routes';
import { ObjetoAuditoria } from './auditoria/objeto-auditoria.entity';
import { authOpenApi, authRouter } from './auth/auth.routes';
import { CanalVenta } from './canales-venta/canal-venta.entity';
import { canalesVentaOpenApi, canalesVentaRouter } from './canales-venta/canales-venta.routes';
import { ClienteMayorista } from './clientes-mayoristas/cliente-mayorista.entity';
import { clientesMayoristasOpenApi, clientesMayoristasRouter } from './clientes-mayoristas/clientes-mayoristas.routes';
import { Comprobante } from './comprobantes/comprobante.entity';
import { LineaNotaCredito, NotaCredito } from './comprobantes/nota-credito.entity';
import { comprobantesManejadoresVenta } from './comprobantes/comprobantes.eventos';
import { Recibo } from './recibos/recibo.entity';
import { recibosOpenApi, recibosRouter } from './recibos/recibos.routes';
import { comprobantesOpenApi, comprobantesRouter } from './comprobantes/comprobantes.routes';
import { Categoria } from './categorias/categoria.entity';
import { categoriasOpenApi, categoriasRouter } from './categorias/categorias.routes';
import { compromisosPagoOpenApi, compromisosPagoRouter } from './compromisos-pago/compromisos-pago.routes';
import { CompromisoPago } from './compromisos-pago/compromiso-pago.entity';
import { PagoProveedor } from './compromisos-pago/pago-proveedor.entity';
import {
  cuentaCorrienteProveedorOpenApi,
  cuentaCorrienteProveedorRouter,
} from './cuenta-corriente-proveedor/cuenta-corriente-proveedor.routes';
import { ConfiguracionVencimientos } from './configuracion-vencimientos/configuracion-vencimientos.entity';
import {
  configuracionVencimientosOpenApi,
  configuracionVencimientosRouter,
} from './configuracion-vencimientos/configuracion-vencimientos.routes';
import { CondicionPago } from './condiciones-pago/condicion-pago.entity';
import { condicionesPagoOpenApi, condicionesPagoRouter } from './condiciones-pago/condiciones-pago.routes';
import { ComprobanteProveedor } from './comprobantes-proveedor/comprobante-proveedor.entity';
import { comprobantesProveedorOpenApi, comprobantesProveedorRouter } from './comprobantes-proveedor/comprobantes-proveedor.routes';
import { comprobantesProveedorVerificadoresUso } from './comprobantes-proveedor/comprobantes-proveedor.uso';
import { LineaComprobanteProveedor } from './comprobantes-proveedor/linea-comprobante-proveedor.entity';
import { LineaOrdenCompra } from './ordenes-compra/linea-orden-compra.entity';
import { OrdenCompra } from './ordenes-compra/orden-compra.entity';
import { ordenesCompraOpenApi, ordenesCompraRouter } from './ordenes-compra/ordenes-compra.routes';
import { ordenesCompraVerificadoresUso } from './ordenes-compra/ordenes-compra.uso';
import { LineaRecepcion } from './recepciones/linea-recepcion.entity';
import { RecepcionMercaderia } from './recepciones/recepcion-mercaderia.entity';
import { recepcionesOpenApi, recepcionesRouter } from './recepciones/recepciones.routes';
import { recepcionesVerificadoresUso } from './recepciones/recepciones.uso';
import { ProductoCosto } from './productos/producto-costo.entity';
import { ProductoPrecio } from './productos/producto-precio.entity';
import { ProductoVariante } from './productos/producto-variante.entity';
import { Producto } from './productos/producto.entity';
import { productosOpenApi, productosRouter } from './productos/productos.routes';
import { productosVerificadoresUso } from './productos/productos.uso';
import { VarianteFoto } from './productos/variante-foto.entity';
import { Proveedor } from './proveedores/proveedor.entity';
import { proveedoresOpenApi, proveedoresRouter } from './proveedores/proveedores.routes';
import { Descuento } from './descuentos/descuento.entity';
import { descuentosProveedor } from './descuentos/descuentos.proveedor';
import { descuentosOpenApi, descuentosRouter } from './descuentos/descuentos.routes';
import { descuentosVerificadoresUso } from './descuentos/descuentos.uso';
import { DatosFiscales } from './datos-fiscales/datos-fiscales.entity';
import { datosFiscalesOpenApi, datosFiscalesRouter } from './datos-fiscales/datos-fiscales.routes';
import { MedioPago } from './medios-pago/medio-pago.entity';
import { mediosPagoOpenApi, mediosPagoRouter } from './medios-pago/medios-pago.routes';
import { PoliticaDevolucion } from './politica-devolucion/politica-devolucion.entity';
import { politicaDevolucionOpenApi, politicaDevolucionRouter } from './politica-devolucion/politica-devolucion.routes';
import { Direccion } from '../shared/direccion';
import { Rol } from './roles/rol.entity';
import { Devolucion } from './devoluciones/devolucion.entity';
import { devolucionesManejadoresVenta } from './devoluciones/devoluciones.eventos';
import { devolucionesOpenApi, devolucionesRouter } from './devoluciones/devoluciones.routes';
import { Evaluacion } from './devoluciones/evaluacion.entity';
import { Bulto } from './pedidos/bulto.entity';
import { Pedido } from './pedidos/pedido.entity';
import { pedidosManejadoresVenta } from './pedidos/pedidos.eventos';
import { pedidosOpenApi, pedidosRouter } from './pedidos/pedidos.routes';
import { ConfiguracionEnvio } from './tarifas-envio/configuracion-envio.entity';
import { TarifaEnvio } from './tarifas-envio/tarifa-envio.entity';
import { tarifasEnvioOpenApi, tarifasEnvioRouter } from './tarifas-envio/tarifas-envio.routes';
import { ToleranciaCompra } from './tolerancias-compra/tolerancia-compra.entity';
import { toleranciasCompraOpenApi, toleranciasCompraRouter } from './tolerancias-compra/tolerancias-compra.routes';
import { rolesOpenApi, rolesRouter } from './roles/roles.routes';
import { sinRotacionOpenApi, sinRotacionRouter } from './sin-rotacion/sin-rotacion.routes';
import { MovimientoStock } from './stock/movimiento-stock.entity';
import { StockDisponible } from './stock/stock-disponible.entity';
import { stockOpenApi, stockRouter } from './stock/stock.routes';
import { stockVerificadoresUso } from './stock/stock.uso';
import { AplicacionTiendanube } from './tiendanube/aplicacion-tiendanube.entity';
import { SincronizacionTiendanube } from './tiendanube/sincronizacion-tiendanube.entity';
import { tiendanubeManejadoresProducto, tiendanubeManejadoresStock } from './tiendanube/tiendanube.eventos';
import { tiendanubeManejadoresPedido } from './tiendanube/tiendanube.envios';
import { AvisoEnvioTiendanube } from './tiendanube/aviso-envio-tiendanube.entity';
import { ConexionTiendanube } from './tiendanube/conexion-tiendanube.entity';
import { CompraTiendanube } from './tiendanube/compra-tiendanube.entity';
import {
  CategoriaTiendanube,
  FotoTiendanube,
  PublicacionTiendanube,
  VarianteTiendanube,
} from './tiendanube/publicacion-tiendanube.entity';
import {
  tiendanubeOpenApi,
  tiendanubeRetornoOpenApi,
  tiendanubeRetornoRouter,
  tiendanubeRouter,
} from './tiendanube/tiendanube.routes';
import { Usuario } from './usuarios/usuario.entity';
import { usuariosOpenApi, usuariosRouter } from './usuarios/usuarios.routes';
import { CodigoVerificacion } from './verificacion/codigo-verificacion.entity';
import { Cuota } from './ventas/cuota.entity';
import { EdicionVenta } from './ventas/edicion-venta.entity';
import { LineaVenta } from './ventas/linea-venta.entity';
import { Venta } from './ventas/venta.entity';
import { ventasOpenApi, ventasRouter } from './ventas/ventas.routes';
import { ventasVerificadoresUso } from './ventas/ventas.uso';

/** Módulos de la API: una línea por módulo. `app.ts` los monta bajo `/api`. */
export const MODULOS: Modulo[] = [
  { ruta: '/auth', router: authRouter, openapi: authOpenApi, publico: true },
  { ruta: '/categorias', router: categoriasRouter, openapi: categoriasOpenApi },
  { ruta: '/roles', router: rolesRouter, openapi: rolesOpenApi },
  { ruta: '/usuarios', router: usuariosRouter, openapi: usuariosOpenApi },
  {
    ruta: '/proveedores',
    router: proveedoresRouter,
    openapi: proveedoresOpenApi,
  },
  {
    ruta: '/productos',
    router: productosRouter,
    openapi: productosOpenApi,
    verificadoresUso: productosVerificadoresUso,
  },
  { ruta: '/stock', router: stockRouter, openapi: stockOpenApi, verificadoresUso: stockVerificadoresUso },
  { ruta: '/sin-rotacion', router: sinRotacionRouter, openapi: sinRotacionOpenApi },
  { ruta: '/auditoria', router: auditoriaRouter, openapi: auditoriaOpenApi },
  { ruta: '/canales-de-venta', router: canalesVentaRouter, openapi: canalesVentaOpenApi },
  { ruta: '/medios-de-pago', router: mediosPagoRouter, openapi: mediosPagoOpenApi },
  { ruta: '/politica-de-devolucion', router: politicaDevolucionRouter, openapi: politicaDevolucionOpenApi },
  { ruta: '/datos-fiscales', router: datosFiscalesRouter, openapi: datosFiscalesOpenApi },
  { ruta: '/tarifas-de-envio', router: tarifasEnvioRouter, openapi: tarifasEnvioOpenApi },
  { ruta: '/clientes-mayoristas', router: clientesMayoristasRouter, openapi: clientesMayoristasOpenApi },
  { ruta: '/ventas', router: ventasRouter, openapi: ventasOpenApi, verificadoresUso: ventasVerificadoresUso },
  // Antes que comprobantes: una devolución en curso o un pedido despachado impiden la cancelación antes de
  // emitir la nota de crédito
  {
    ruta: '/devoluciones',
    router: devolucionesRouter,
    openapi: devolucionesOpenApi,
    manejadoresVenta: devolucionesManejadoresVenta,
  },
  {
    ruta: '/pedidos',
    router: pedidosRouter,
    openapi: pedidosOpenApi,
    manejadoresVenta: pedidosManejadoresVenta,
  },
  {
    ruta: '/comprobantes',
    router: comprobantesRouter,
    openapi: comprobantesOpenApi,
    manejadoresVenta: comprobantesManejadoresVenta,
  },
  { ruta: '/recibos', router: recibosRouter, openapi: recibosOpenApi },
  { ruta: '/condiciones-de-pago', router: condicionesPagoRouter, openapi: condicionesPagoOpenApi },
  { ruta: '/tolerancias-compra', router: toleranciasCompraRouter, openapi: toleranciasCompraOpenApi },
  {
    ruta: '/ordenes-compra',
    router: ordenesCompraRouter,
    openapi: ordenesCompraOpenApi,
    verificadoresUso: ordenesCompraVerificadoresUso,
  },
  {
    ruta: '/recepciones',
    router: recepcionesRouter,
    openapi: recepcionesOpenApi,
    verificadoresUso: recepcionesVerificadoresUso,
  },
  {
    ruta: '/comprobantes-proveedor',
    router: comprobantesProveedorRouter,
    openapi: comprobantesProveedorOpenApi,
    verificadoresUso: comprobantesProveedorVerificadoresUso,
  },
  { ruta: '/compromisos-pago', router: compromisosPagoRouter, openapi: compromisosPagoOpenApi },
  { ruta: '/proveedores', router: cuentaCorrienteProveedorRouter, openapi: cuentaCorrienteProveedorOpenApi },
  {
    ruta: '/configuracion-vencimientos',
    router: configuracionVencimientosRouter,
    openapi: configuracionVencimientosOpenApi,
  },
  {
    ruta: '/descuentos',
    router: descuentosRouter,
    openapi: descuentosOpenApi,
    verificadoresUso: descuentosVerificadoresUso,
    proveedorDescuentos: descuentosProveedor,
  },
  {
    ruta: '/tiendanube',
    router: tiendanubeRouter,
    openapi: tiendanubeOpenApi,
    manejadoresProducto: tiendanubeManejadoresProducto,
    manejadoresStock: tiendanubeManejadoresStock,
    manejadoresPedido: tiendanubeManejadoresPedido,
  },
  {
    ruta: '/tiendanube-retorno',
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
  TarifaEnvio,
  Pedido,
  Bulto,
  ConfiguracionEnvio,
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
  OrdenCompra,
  LineaOrdenCompra,
  RecepcionMercaderia,
  LineaRecepcion,
  ComprobanteProveedor,
  LineaComprobanteProveedor,
  CompromisoPago,
  PagoProveedor,
  ConfiguracionVencimientos,
  Descuento,
  Devolucion,
  Evaluacion,
  AplicacionTiendanube,
  ConexionTiendanube,
  PublicacionTiendanube,
  VarianteTiendanube,
  FotoTiendanube,
  CategoriaTiendanube,
  SincronizacionTiendanube,
  CompraTiendanube,
  AvisoEnvioTiendanube,
];
