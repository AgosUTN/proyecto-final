import type { Request, Response } from "express";
import { montoACentavos } from "../../shared/dinero";
import type {
  AgregarProductosDto,
  CompraCompletarDto,
  CompraIdParamsDto,
  CompraPaginaDto,
  VentaIdParamsDto,
  AplicacionTiendanubeDto,
  ConfiguracionSincronizacionDto,
  EnvioDto,
  PrecioTiendaDto,
  PublicacionPaginaDto,
  ProductoIdParamsDto,
  PublicacionesQueryDto,
  RetornoQueryDto,
} from "./tiendanube.schemas";
import { categoriasTiendaService } from "./tiendanube.categorias";
import { completarCompraService } from "./tiendanube.completar";
import type { CompraTiendanube } from "./compra-tiendanube.entity";
import { comprasService } from "./tiendanube.compras";
import { enviosService } from "./tiendanube.envios";
import { TiendanubeMapper } from "./tiendanube.mapper";
import { publicacionService } from "./tiendanube.publicacion";
import { tiendanubeService as service } from "./tiendanube.service";
import { sincronizacionService } from "./tiendanube.sincronizacion";

async function sincronizacionDto() {
  const configuracion = await sincronizacionService.configuracion();
  return TiendanubeMapper.sincronizacion(configuracion, {
    proximaEjecucion: sincronizacionService.proximaEjecucion(configuracion),
    verificacion: sincronizacionService.ultimaVerificacion(configuracion),
    conteos: await sincronizacionService.conteos(),
    envio: await sincronizacionService.envioEnCurso(configuracion),
    conteosCompras: await comprasService.conteos(),
  });
}

/** Dirección de la tienda vinculada, para el enlace de cada compra a su administración. */
async function urlTienda(): Promise<string | null> {
  return (await service.conexion())?.urlTienda ?? null;
}

/** Compras con el seguimiento de su entrega. */
async function comprasDto(compras: CompraTiendanube[]) {
  const [url, seguimientos] = await Promise.all([
    urlTienda(),
    enviosService.seguimientos(compras),
  ]);
  return compras.map((c) =>
    TiendanubeMapper.compra(c, url, seguimientos.get(c.id) ?? null),
  );
}

async function compraDto(compra: CompraTiendanube) {
  const [dto] = await comprasDto([compra]);
  return dto!;
}

async function publicacionDto(productoId: number) {
  const [publicacion, avisos] = await Promise.all([
    publicacionService.obtener(productoId),
    publicacionService.avisos(productoId),
  ]);
  return TiendanubeMapper.publicacion(productoId, publicacion, avisos);
}

async function conexionDto() {
  const [conexion, aplicacion] = await Promise.all([
    service.conexion(),
    service.aplicacion(),
  ]);
  return TiendanubeMapper.conexion(conexion, aplicacion);
}

export const controller = {
  async conexion(_req: Request, res: Response) {
    res.json({ datos: await conexionDto() });
  },

  async guardarAplicacion(_req: Request, res: Response) {
    const dto: AplicacionTiendanubeDto = res.locals.validado.body;
    await service.guardarAplicacion(dto);
    res.json({ datos: await conexionDto() });
  },

  async vincular(_req: Request, res: Response) {
    res.json({ datos: await service.iniciarVinculacion() });
  },

  async desvincular(_req: Request, res: Response) {
    await service.desvincular();
    res.json({ datos: await conexionDto() });
  },

  async importarCategorias(_req: Request, res: Response) {
    res.json({ datos: await categoriasTiendaService.importar() });
  },

  async retorno(_req: Request, res: Response) {
    const { code, state }: RetornoQueryDto = res.locals.validado.query;
    res.redirect(
      302,
      service.direccionDeRetorno(
        await service.completarVinculacion(code, state),
      ),
    );
  },

  async publicaciones(_req: Request, res: Response) {
    const { ids }: PublicacionesQueryDto = res.locals.validado.query;
    res.json({
      datos: (await publicacionService.listar(ids)).map(
        TiendanubeMapper.resumen,
      ),
    });
  },

  async publicacion(_req: Request, res: Response) {
    const { id }: ProductoIdParamsDto = res.locals.validado.params;
    res.json({ datos: await publicacionDto(id) });
  },

  async sincronizacion(_req: Request, res: Response) {
    res.json({ datos: await sincronizacionDto() });
  },

  async guardarSincronizacion(_req: Request, res: Response) {
    const dto: ConfiguracionSincronizacionDto = res.locals.validado.body;
    await sincronizacionService.guardar(dto);
    res.json({ datos: await sincronizacionDto() });
  },

  async listarIntegracion(_req: Request, res: Response) {
    const query: PublicacionPaginaDto = res.locals.validado.query;
    // En orden: la configuración puede crearse en esta consulta, y el listado no comparte la conexión con esa escritura
    const configuracion = await sincronizacionService.configuracion();
    const pagina = await sincronizacionService.listar(query);
    const stockSeguridad = configuracion.stockSeguridad ?? 0;
    res.json({
      ...pagina,
      datos: pagina.datos.map((p) => TiendanubeMapper.fila(p, stockSeguridad)),
    });
  },

  async agregar(_req: Request, res: Response) {
    const { productoIds }: AgregarProductosDto = res.locals.validado.body;
    res.json({ datos: await publicacionService.agregar(productoIds) });
  },

  async quitar(_req: Request, res: Response) {
    const { id }: ProductoIdParamsDto = res.locals.validado.params;
    await publicacionService.quitar(id);
    res.json({ datos: await publicacionDto(id) });
  },

  async guardarPrecio(_req: Request, res: Response) {
    const { id }: ProductoIdParamsDto = res.locals.validado.params;
    const { precio }: PrecioTiendaDto = res.locals.validado.body;
    await publicacionService.guardarPrecio(
      id,
      precio === null ? null : montoACentavos(precio),
    );
    res.json({ datos: await publicacionDto(id) });
  },

  async enviar(_req: Request, res: Response) {
    const dto: EnvioDto = res.locals.validado.body;
    res.json({
      datos: { solicitados: await sincronizacionService.solicitarEnvio(dto) },
    });
  },

  async verificar(_req: Request, res: Response) {
    await sincronizacionService.verificar();
    res.json({ datos: await sincronizacionDto() });
  },

  async publicar(_req: Request, res: Response) {
    const { id }: ProductoIdParamsDto = res.locals.validado.params;
    await publicacionService.publicar(id);
    res.json({ datos: await publicacionDto(id) });
  },

  async listarCompras(_req: Request, res: Response) {
    const query: CompraPaginaDto = res.locals.validado.query;
    const pagina = await comprasService.listar(query);
    res.json({ ...pagina, datos: await comprasDto(pagina.datos) });
  },

  async importarCompras(_req: Request, res: Response) {
    res.json({ datos: await comprasService.importar({ manual: true }) });
  },

  async compraDeVenta(_req: Request, res: Response) {
    const { ventaId }: VentaIdParamsDto = res.locals.validado.params;
    const compra = await comprasService.porVenta(ventaId);
    res.json({ datos: compra ? await compraDto(compra) : null });
  },

  async reintentarCompra(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    const compra = await comprasService.reintentar(id);
    res.json({ datos: await compraDto(compra) });
  },

  async compraParaCompletar(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    const datos = await completarCompraService.preparar(id);
    res.json({
      datos: TiendanubeMapper.paraCompletar(datos, await urlTienda()),
    });
  },

  async completarCompra(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    const dto: CompraCompletarDto = res.locals.validado.body;
    const compra = await completarCompraService.completar(id, dto);
    res.json({ datos: await compraDto(compra) });
  },

  async descartarCompra(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    const compra = await comprasService.descartar(id);
    res.json({ datos: await compraDto(compra) });
  },

  async informarEnvio(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    res.json({ datos: await compraDto(await enviosService.informarAhora(id)) });
  },

  async listaParaRetirar(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    res.json({ datos: await compraDto(await enviosService.listaParaRetirar(id)) });
  },

  async registrarRetiro(_req: Request, res: Response) {
    const { id }: CompraIdParamsDto = res.locals.validado.params;
    res.json({ datos: await compraDto(await enviosService.registrarRetiro(id)) });
  },
};
