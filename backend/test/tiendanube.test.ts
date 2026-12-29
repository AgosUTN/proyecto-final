import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestContext } from "@mikro-orm/mysql";
import { Categoria } from "../src/modules/categorias/categoria.entity";
import {
  Producto,
  TipoProducto,
} from "../src/modules/productos/producto.entity";
import { TipoMovimientoStock } from "../src/modules/stock/movimiento-stock.entity";
import { stockService } from "../src/modules/stock/stock.service";
import { PublicacionTiendanube } from "../src/modules/tiendanube/publicacion-tiendanube.entity";
import { SincronizacionTiendanube } from "../src/modules/tiendanube/sincronizacion-tiendanube.entity";
import { sincronizacionService } from "../src/modules/tiendanube/tiendanube.sincronizacion";
import { registrarProveedorDeDescuentos } from "../src/shared/db/descuentos";
import { ProductoPrecio } from "../src/modules/productos/producto-precio.entity";
import { ProductoVariante } from "../src/modules/productos/producto-variante.entity";
import { Proveedor } from "../src/modules/proveedores/proveedor.entity";
import { StockDisponible } from "../src/modules/stock/stock-disponible.entity";
import { AplicacionTiendanube } from "../src/modules/tiendanube/aplicacion-tiendanube.entity";
import { ConexionTiendanube } from "../src/modules/tiendanube/conexion-tiendanube.entity";
import {
  TiendanubeNoDisponible,
  TiendanubeRechazo,
  motivoLegible,
} from "../src/modules/tiendanube/tiendanube";
import { tiendanubeApi } from "../src/modules/tiendanube/tiendanube-api";
import {
  reiniciarTiendanubeSimulado,
  tiendanubeSimulado,
  tiendaSimulada,
} from "../src/modules/tiendanube/tiendanube-simulado";
import {
  descripcionHtml,
  importe,
} from "../src/modules/tiendanube/tiendanube.armado";
import { esperarTareasDeProducto } from "../src/shared/db/eventos-producto";
import { registrarVerificadorDeUso } from "../src/shared/db/uso";
import { usarContextoDePrueba } from "./apoyo/contexto";
import { crearUsuario, iniciarSesion, sesionCon } from "./apoyo/datos";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("png-de-prueba"),
]);

describe("Armado de la publicación", () => {
  it("convierte los centavos en el importe que recibe Tiendanube, sin punto flotante", () => {
    expect(importe(1_490_000)).toBe("14900.00");
    expect(importe(1999)).toBe("19.99");
    expect(importe(5)).toBe("0.05");
  });

  it("publica la descripción como párrafos escapados", () => {
    expect(
      descripcionHtml("Vaso <templado>\n\n  Apto lavavajillas & microondas  "),
    ).toBe(
      "<p>Vaso &lt;templado&gt;</p><p>Apto lavavajillas &amp; microondas</p>",
    );
  });
});

describe("Integración con Tiendanube", () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  interface ProductoCreado {
    id: number;
    variantes: { id: number; esPrincipal: boolean; codigoSku: string }[];
  }

  beforeEach(async () => {
    reiniciarTiendanubeSimulado();
    cookie = await sesionCon(contexto.orm, contexto.app, [
      "parametros:editar",
      "productos:leer",
      "productos:editar",
      "precios:editar",
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const APLICACION = {
    appId: "12345",
    nombre: "ERP Champagne Florentina",
    correoContacto: "sistemas@bazar.test",
    secreto: "secreto-de-prueba",
  };

  const configurarAplicacion = (
    datos: Partial<typeof APLICACION> | { secreto: null } = {},
  ) =>
    request(contexto.app)
      .put("/api/tiendanube/aplicacion")
      .set("Cookie", cookie)
      .send({ ...APLICACION, ...datos });

  async function vincular(): Promise<void> {
    await configurarAplicacion().expect(200);
    const { body } = await request(contexto.app)
      .post("/api/tiendanube/conexion/vincular")
      .set("Cookie", cookie)
      .expect(200);
    const respuesta = await request(contexto.app)
      .get(body.datos.direccion)
      .expect(302);
    expect(respuesta.headers.location).toMatch(
      /\/config\/integraciones\/tiendanube\/configuracion\?vinculacion=exitosa$/,
    );
  }

  async function crearProducto(
    precio = 4500,
    variantes = [{ color: "Azul" }, { color: null }],
    codigoInterno = "BAZ-001",
  ): Promise<ProductoCreado> {
    const em = contexto.orm.em.fork();
    const existente = await em.findOne(Categoria, { nombre: "Vasos" });
    const existenteProveedor = await em.findOne(Proveedor, {
      cuit: "30712345671",
    });
    if (existente && existenteProveedor)
      return altaDeProducto(
        precio,
        variantes,
        codigoInterno,
        existente.id,
        existenteProveedor.id,
      );
    const raiz = em.create(Categoria, {
      nombre: "Cocina",
      descripcion: "Artículos de cocina",
      padre: null,
    });
    const categoria = em.create(Categoria, {
      nombre: "Vasos",
      descripcion: "Vasos de vidrio",
      padre: raiz,
    });
    const proveedor = em.create(Proveedor, {
      razonSocial: "Cristalería del Sur S.A.",
      cuit: "30712345671",
      email: "ventas@cristaleria.test",
      telefono: "011 4000-1234",
      plazoEntregaDias: 5,
      metodosPago: "TRANSFERENCIA",
      condicionTributaria: "IVA",
      montoMinimoCompra: 0,
    } as never);
    await em.flush();
    return altaDeProducto(
      precio,
      variantes,
      codigoInterno,
      categoria.id,
      proveedor.id,
    );
  }

  async function altaDeProducto(
    precio: number,
    variantes: { color: string | null }[],
    codigoInterno: string,
    categoriaId: number,
    proveedorId: number,
  ): Promise<ProductoCreado> {
    const { body } = await request(contexto.app)
      .post("/api/productos")
      .set("Cookie", cookie)
      .send({
        nombre: "Vaso de vidrio",
        descripcion: "Vaso templado.",
        stockMinimo: 0,
        codigoInterno,
        pesoUnitario: 0.35,
        tamanioPorCapacidad: false,
        categoriaId,
        proveedorIds: [proveedorId],
        precio,
        costo: 2100,
        tipo: "BIEN",
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        toleranciaCantidadPorcentaje: null,
        variantes: variantes.map((v) => ({
          color: v.color,
          material: null,
          tamanio: null,
          altoCm: 12,
          anchoCm: 8,
          largoCm: 8,
        })),
      })
      .expect(201);
    return body.datos as ProductoCreado;
  }

  async function activar(producto: ProductoCreado): Promise<void> {
    const principal = producto.variantes.find((v) => v.esPrincipal)!;
    await request(contexto.app)
      .post(`/api/productos/${producto.id}/variantes/${principal.id}/fotos`)
      .set("Cookie", cookie)
      .set("Content-Type", "image/png")
      .send(PNG)
      .expect(201);
    await request(contexto.app)
      .post(`/api/productos/${producto.id}/activar`)
      .set("Cookie", cookie)
      .expect(200);
  }

  /** Cambia el importe del precio vigente, en centavos. */
  async function cambiarPrecio(
    producto: ProductoCreado,
    centavos: number,
  ): Promise<void> {
    const fork = contexto.orm.em.fork();
    const precio = await fork.findOneOrFail(ProductoPrecio, {
      producto: producto.id,
    });
    precio.valor = centavos;
    await fork.flush();
  }

  const publicar = (producto: ProductoCreado) =>
    request(contexto.app)
      .post(`/api/tiendanube/productos/${producto.id}/publicar`)
      .set("Cookie", cookie);

  describe("Conexión de la tienda", () => {
    it("guarda los datos de la aplicación sin devolver la clave secreta y la conserva si no se informa", async () => {
      const { body } = await configurarAplicacion().expect(200);
      expect(body.datos.aplicacion).toEqual({
        appId: "12345",
        nombre: "ERP Champagne Florentina",
        correoContacto: "sistemas@bazar.test",
      });
      expect(JSON.stringify(body)).not.toContain("secreto-de-prueba");
      await configurarAplicacion({
        nombre: "ERP del bazar",
        secreto: null,
      }).expect(200);
      const fork = contexto.orm.em.fork();
      const guardada = await fork.findOneOrFail(AplicacionTiendanube, {
        id: { $gt: 0 },
      });
      expect(guardada.nombre).toBe("ERP del bazar");
      expect(guardada.secreto).not.toContain("secreto-de-prueba");
      expect(guardada.secreto.length).toBeGreaterThan(0);
    });

    it("exige la clave secreta al configurar la aplicación por primera vez o al cambiar su identificador", async () => {
      const primera = await configurarAplicacion({ secreto: null }).expect(409);
      expect(primera.body).toMatchObject({
        code: "TIENDANUBE_SECRETO_REQUERIDO",
        campos: { secreto: "TIENDANUBE_SECRETO_REQUERIDO" },
      });
      await vincular();
      const cambio = await configurarAplicacion({
        appId: "999",
        secreto: null,
      }).expect(409);
      expect(cambio.body.code).toBe("TIENDANUBE_SECRETO_REQUERIDO");
      // Con otra aplicación, la credencial anterior deja de servir: la tienda se desvincula
      const { body } = await configurarAplicacion({ appId: "999" }).expect(200);
      expect(body.datos).toMatchObject({
        vinculada: false,
        aplicacion: { appId: "999" },
      });
    });

    it("rechaza un identificador de aplicación o un correo electrónico con formato inválido", async () => {
      const { body } = await configurarAplicacion({
        appId: "abc",
        correoContacto: "sin-arroba",
      }).expect(400);
      expect(body.campos).toMatchObject({
        appId: "FORMATO_INVALIDO",
        correoContacto: "FORMATO_INVALIDO",
      });
    });

    it("exige la aplicación configurada para vincular la tienda", async () => {
      const { body } = await request(contexto.app)
        .post("/api/tiendanube/conexion/vincular")
        .set("Cookie", cookie)
        .expect(409);
      expect(body.code).toBe("TIENDANUBE_APLICACION_NO_CONFIGURADA");
    });

    it("informa que no hay una tienda vinculada", async () => {
      const { body } = await request(contexto.app)
        .get("/api/tiendanube/conexion")
        .set("Cookie", cookie)
        .expect(200);
      expect(body.datos).toMatchObject({
        aplicacion: null,
        vinculada: false,
        servicio: "simulado",
        tiendaId: null,
        permisos: [],
      });
    });

    it("vincula la tienda al volver de la autorización y guarda la credencial cifrada", async () => {
      await vincular();
      const { body } = await request(contexto.app)
        .get("/api/tiendanube/conexion")
        .set("Cookie", cookie)
        .expect(200);
      expect(body.datos).toMatchObject({
        vinculada: true,
        tiendaId: "1000001",
        nombreTienda: "Tienda simulada",
        permisos: ["write_products", "read_locations", "read_orders", "write_fulfillment_orders"],
      });
      expect(JSON.stringify(body)).not.toContain("token-simulado");
      const conexion = await contexto.orm.em
        .fork()
        .findOneOrFail(ConexionTiendanube, { id: { $gt: 0 } });
      expect(conexion.credencial).not.toContain("token-simulado");
    });

    it("rechaza el retorno con un state adulterado o sin código", async () => {
      await configurarAplicacion().expect(200);
      const { body } = await request(contexto.app)
        .post("/api/tiendanube/conexion/vincular")
        .set("Cookie", cookie)
        .expect(200);
      const adulterado = String(body.datos.direccion).replace(
        /state=([^&]+)/,
        (_t, estado: string) => `state=${estado}x`,
      );
      const vencida = await request(contexto.app).get(adulterado).expect(302);
      expect(vencida.headers.location).toMatch(/vinculacion=vencida$/);
      const sinCodigo = await request(contexto.app)
        .get(String(body.datos.direccion).replace("code=codigo-simulado&", ""))
        .expect(302);
      expect(sinCodigo.headers.location).toMatch(/vinculacion=rechazada$/);
      const { body: conexion } = await request(contexto.app)
        .get("/api/tiendanube/conexion")
        .set("Cookie", cookie);
      expect(conexion.datos.vinculada).toBe(false);
    });

    it("desvincula la tienda", async () => {
      await vincular();
      await request(contexto.app)
        .delete("/api/tiendanube/conexion")
        .set("Cookie", cookie)
        .expect(200);
      const { body } = await request(contexto.app)
        .get("/api/tiendanube/conexion")
        .set("Cookie", cookie)
        .expect(200);
      expect(body.datos.vinculada).toBe(false);
    });

    it("exige el permiso de parámetros para vincular la tienda, que se consulta también con la edición de productos", async () => {
      await crearUsuario(contexto.orm, {
        nombreUsuario: "otro",
        permisos: ["productos:editar"],
      });
      const otra = await iniciarSesion(contexto.app, "otro");
      await request(contexto.app)
        .get("/api/tiendanube/conexion")
        .set("Cookie", otra)
        .expect(200);
      await request(contexto.app)
        .post("/api/tiendanube/conexion/vincular")
        .set("Cookie", otra)
        .expect(403);
    });
  });

  describe("Publicación de un producto", () => {
    it("exige una tienda vinculada", async () => {
      const producto = await crearProducto();
      await activar(producto);
      expect((await publicar(producto).expect(409)).body.code).toBe(
        "TIENDANUBE_NO_VINCULADA",
      );
    });

    it("rechaza un producto inactivo", async () => {
      await vincular();
      const producto = await crearProducto();
      expect((await publicar(producto).expect(409)).body.code).toBe(
        "TIENDANUBE_PRODUCTO_INACTIVO",
      );
    });

    it("publica el producto con sus variantes, precio, stock, fotos y categoría", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      const fork = contexto.orm.em.fork();
      const stock = await fork.findOneOrFail(StockDisponible, {
        variante: producto.variantes[0]!.id,
      });
      stock.cantidadDisponible = 7;
      await fork.flush();

      const { body } = await publicar(producto).expect(200);
      expect(body.datos).toMatchObject({
        productoId: producto.id,
        estado: "PUBLICADO",
        ultimoError: null,
        avisos: [],
      });

      const { productos, categorias } = tiendaSimulada();
      const publicado = productos.get(body.datos.idExterno)!;
      expect(publicado).toMatchObject({
        nombre: "Vaso de vidrio",
        descripcion: "<p>Vaso templado.</p>",
        visible: true,
      });
      // Solo se publica el atributo que usa alguna variante; la que no lo tiene lo publica como «Único»
      expect(publicado.atributos).toEqual(["Color"]);
      expect(
        publicado.variantes.map((v) => [
          v.valores,
          v.precio,
          v.stock,
          v.peso,
          v.alto,
        ]),
      ).toEqual([
        [["Azul"], "4500.00", 7, "0.350", "12.00"],
        [["Único"], "4500.00", 0, "0.350", "12.00"],
      ]);
      expect(publicado.imagenes).toHaveLength(1);
      // RNS-STK-05: la variante sin fotos se muestra con la foto de la principal
      expect(
        publicado.variantes.every(
          (v) => v.imagenId === publicado.imagenes[0]!.id,
        ),
      ).toBe(true);
      // La rama de categorías se crea de la raíz a la hoja
      const hoja = categorias.get(publicado.categoriaId!)!;
      expect(hoja.nombre).toBe("Vasos");
      expect(categorias.get(hoja.padreId!)).toEqual({
        nombre: "Cocina",
        padreId: null,
      });
    });

    it("no envía nada si el producto no cambió desde la última publicación", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      await publicar(producto).expect(200);
      const actualizar = vi.spyOn(tiendanubeSimulado, "actualizarProducto");
      await publicar(producto).expect(200);
      expect(actualizar).not.toHaveBeenCalled();
    });

    it("actualiza el precio y quita la variante desactivada", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      const { body: primera } = await publicar(producto).expect(200);
      await cambiarPrecio(producto, 520_000);
      const fork = contexto.orm.em.fork();
      const secundaria = await fork.findOneOrFail(ProductoVariante, {
        id: producto.variantes[1]!.id,
      });
      secundaria.activo = false;
      await fork.flush();

      const { body } = await publicar(producto).expect(200);
      expect(body.datos.idExterno).toBe(primera.datos.idExterno);
      const publicado = tiendaSimulada().productos.get(body.datos.idExterno)!;
      expect(publicado.variantes.map((v) => [v.sku, v.precio])).toEqual([
        [producto.variantes[0]!.codigoSku, "5200.00"],
      ]);
    });

    it("informa el rechazo de Tiendanube con su motivo y deja la publicación con error", async () => {
      await vincular();
      const producto = await crearProducto(4500.97);
      await activar(producto);
      const { body } = await publicar(producto).expect(409);
      expect(body).toMatchObject({
        code: "TIENDANUBE_RECHAZO",
        detalle: "price: is invalid",
      });
      const { body: estado } = await request(contexto.app)
        .get(`/api/tiendanube/productos/${producto.id}`)
        .set("Cookie", cookie)
        .expect(200);
      expect(estado.datos.estado).toBe("ERROR");
      expect(estado.datos.ultimoError).toContain("price: is invalid");
    });

    it("presenta en texto el motivo que Tiendanube informa en JSON", () => {
      expect(
        motivoLegible(
          '{"price":["is invalid"],"values":["is too long","is blank"]}',
        ),
      ).toBe("price: is invalid; values: is too long, is blank");
      expect(
        motivoLegible(
          '{"code":422,"message":"Unprocessable Entity","description":"Variants cannot be repeated"}',
        ),
      ).toBe("Variants cannot be repeated");
      expect(motivoLegible("Not found")).toBe("Not found");
      expect(motivoLegible("[1,2]")).toBe("[1,2]");
    });

    it("responde 503 si Tiendanube no responde y permite reintentar", async () => {
      await vincular();
      const producto = await crearProducto(4500.98);
      await activar(producto);
      expect((await publicar(producto).expect(503)).body.code).toBe(
        "TIENDANUBE_NO_DISPONIBLE",
      );
      const { body } = await publicar(producto).expect(200);
      expect(body.datos.estado).toBe("PUBLICADO");
      expect(tiendaSimulada().productos.size).toBe(1);
    });

    it("no duplica un producto que la tienda ya tiene con el mismo SKU", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      await tiendanubeSimulado.crearProducto(
        {
          tiendaId: "1000001",
          token: "token-simulado",
          userAgent: "Prueba (prueba@bazar.test)",
        },
        {
          nombre: "Cargado a mano",
          descripcion: "",
          atributos: [],
          categoriaId: null,
          visible: true,
          variantes: [
            {
              sku: producto.variantes[0]!.codigoSku,
              valores: [],
              precio: "1.00",
              stock: 1,
              peso: null,
              alto: null,
              ancho: null,
              profundidad: null,
            },
          ],
        },
        null,
      );
      const { body } = await publicar(producto).expect(409);
      expect(body).toMatchObject({
        code: "TIENDANUBE_SKU_EXISTENTE",
        detalle: producto.variantes[0]!.codigoSku,
      });
      expect(tiendaSimulada().productos.size).toBe(1);
    });

    it("desvincula la publicación si el producto ya no existe en Tiendanube", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      const { body: primera } = await publicar(producto).expect(200);
      tiendaSimulada().productos.delete(primera.datos.idExterno);
      await cambiarPrecio(producto, 520_000);
      const { body } = await publicar(producto).expect(200);
      expect(body.datos.estado).toBe("DESVINCULADO");
      const { body: nueva } = await publicar(producto).expect(200);
      expect(nueva.datos.estado).toBe("PUBLICADO");
      expect(nueva.datos.idExterno).not.toBe(primera.datos.idExterno);
    });

    it("exige el permiso de edición de productos para publicar", async () => {
      await crearUsuario(contexto.orm, {
        nombreUsuario: "lector",
        permisos: ["productos:leer"],
      });
      const lectura = await iniciarSesion(contexto.app, "lector");
      const producto = await crearProducto();
      await request(contexto.app)
        .post(`/api/tiendanube/productos/${producto.id}/publicar`)
        .set("Cookie", lectura)
        .expect(403);
      await request(contexto.app)
        .get(`/api/tiendanube/productos/${producto.id}`)
        .set("Cookie", lectura)
        .expect(200);
    });
  });

  describe("Cambios de estado de un producto publicado", () => {
    async function publicado(): Promise<{
      producto: ProductoCreado;
      idExterno: string;
    }> {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      const { body } = await publicar(producto).expect(200);
      return { producto, idExterno: body.datos.idExterno };
    }

    const estado = async (producto: ProductoCreado) =>
      (
        await request(contexto.app)
          .get(`/api/tiendanube/productos/${producto.id}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body.datos;

    it("oculta en Tiendanube el producto desactivado y lo vuelve a mostrar al activarlo", async () => {
      const { producto, idExterno } = await publicado();
      await request(contexto.app)
        .post("/api/productos/desactivar")
        .set("Cookie", cookie)
        .send({ ids: [producto.id] })
        .expect(200);
      await esperarTareasDeProducto();
      expect(tiendaSimulada().productos.get(idExterno)!.visible).toBe(false);
      expect((await estado(producto)).estado).toBe("OCULTO");

      await request(contexto.app)
        .post(`/api/productos/${producto.id}/activar`)
        .set("Cookie", cookie)
        .expect(200);
      await esperarTareasDeProducto();
      expect(tiendaSimulada().productos.get(idExterno)!.visible).toBe(true);
      expect((await estado(producto)).estado).toBe("PUBLICADO");
    });

    it("la baja física oculta el producto en Tiendanube y no lo elimina", async () => {
      const { producto, idExterno } = await publicado();
      const { body } = await request(contexto.app)
        .delete(`/api/productos/${producto.id}`)
        .set("Cookie", cookie)
        .expect(200);
      expect(body.datos.baja).toBe("fisica");
      await esperarTareasDeProducto();
      expect(tiendaSimulada().productos.get(idExterno)).toMatchObject({
        visible: false,
      });
    });

    it("la baja lógica oculta el producto en Tiendanube", async () => {
      const { producto, idExterno } = await publicado();
      const quitar = registrarVerificadorDeUso({
        recurso: "producto",
        modulo: "ventas",
        enUso: async (id) => id === producto.id,
      });
      try {
        const { body } = await request(contexto.app)
          .delete(`/api/productos/${producto.id}`)
          .set("Cookie", cookie)
          .expect(200);
        expect(body.datos.baja).toBe("logica");
      } finally {
        quitar();
      }
      await esperarTareasDeProducto();
      expect(tiendaSimulada().productos.get(idExterno)!.visible).toBe(false);
      expect((await estado(producto)).estado).toBe("OCULTO");
    });

    it("si Tiendanube no responde al ocultarlo, informa el error y permite reintentar desde la publicación", async () => {
      const { producto, idExterno } = await publicado();
      const ocultar = vi
        .spyOn(tiendanubeSimulado, "cambiarVisibilidad")
        .mockRejectedValueOnce(new TiendanubeNoDisponible("Sin respuesta."));
      await request(contexto.app)
        .post("/api/productos/desactivar")
        .set("Cookie", cookie)
        .send({ ids: [producto.id] })
        .expect(200);
      await esperarTareasDeProducto();
      const conError = await estado(producto);
      expect(conError.estado).toBe("ERROR");
      expect(conError.ultimoError).toContain("No se pudo ocultar");
      expect(tiendaSimulada().productos.get(idExterno)!.visible).toBe(true);

      const { body } = await publicar(producto).expect(200);
      expect(body.datos.estado).toBe("OCULTO");
      expect(ocultar).toHaveBeenCalledTimes(2);
      expect(tiendaSimulada().productos.get(idExterno)!.visible).toBe(false);
    });

    it("no se comunica con Tiendanube por un producto que nunca se publicó", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      const ocultar = vi.spyOn(tiendanubeSimulado, "cambiarVisibilidad");
      await request(contexto.app)
        .post("/api/productos/desactivar")
        .set("Cookie", cookie)
        .send({ ids: [producto.id] })
        .expect(200);
      await esperarTareasDeProducto();
      expect(ocultar).not.toHaveBeenCalled();
    });

    it("informa el estado de la publicación de varios productos para el listado", async () => {
      const { producto } = await publicado();
      const { body } = await request(contexto.app)
        .get(`/api/tiendanube/productos?ids=${producto.id},999999`)
        .set("Cookie", cookie)
        .expect(200);
      expect(body.datos).toEqual([
        {
          productoId: producto.id,
          estado: "PUBLICADO",
          url: expect.any(String),
        },
      ]);
      const invalido = await request(contexto.app)
        .get("/api/tiendanube/productos?ids=a,b")
        .set("Cookie", cookie);
      expect(invalido.status).toBe(400);
    });
  });

  describe("Integraciones y sincronización", () => {
    /** Ejecuta un ciclo del sincronizador, como lo hace el temporizador del servidor. */
    const ciclo = () =>
      RequestContext.create(contexto.orm.em.fork(), () =>
        sincronizacionService.ciclo(),
      );

    const agregar = (...productos: ProductoCreado[]) =>
      request(contexto.app)
        .post("/api/tiendanube/publicaciones")
        .set("Cookie", cookie)
        .send({ productoIds: productos.map((p) => p.id) });

    const enviar = (productoIds?: number[]) =>
      request(contexto.app)
        .post("/api/tiendanube/publicaciones/enviar")
        .set("Cookie", cookie)
        .send(productoIds ? { productoIds } : {});

    const sincronizacion = async () =>
      (
        await request(contexto.app)
          .get("/api/tiendanube/sincronizacion")
          .set("Cookie", cookie)
          .expect(200)
      ).body.datos;

    /** Da por vencida la frecuencia: el próximo ciclo hace el envío automático. */
    const vencerFrecuencia = () =>
      contexto.orm.em
        .fork()
        .nativeUpdate(SincronizacionTiendanube, {}, { ultimaAutomatica: null });

    const configurar = (datos: Record<string, unknown>) =>
      request(contexto.app)
        .put("/api/tiendanube/sincronizacion")
        .set("Cookie", cookie)
        .send({
          automatica: false,
          frecuenciaMinutos: null,
          stockSeguridad: null,
          horaDiaria: null,
          ...datos,
        });

    const estado = async (producto: ProductoCreado) =>
      (
        await request(contexto.app)
          .get(`/api/tiendanube/productos/${producto.id}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body.datos;

    const listado = async (query = "") =>
      (
        await request(contexto.app)
          .get(`/api/tiendanube/publicaciones${query}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body;

    /** Producto agregado y enviado a Tiendanube desde Integraciones. */
    async function enviado(): Promise<{
      producto: ProductoCreado;
      idExterno: string;
    }> {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      await agregar(producto).expect(200);
      await enviar([producto.id]).expect(200);
      await ciclo();
      const datos = await estado(producto);
      expect(datos.estado).toBe("PUBLICADO");
      return { producto, idExterno: datos.idExterno };
    }

    /** Suma unidades al stock de la variante con un movimiento, como una compra o una devolución. */
    async function sumarStock(
      varianteId: number,
      cantidad: number,
    ): Promise<void> {
      const fork = contexto.orm.em.fork();
      await RequestContext.create(fork, async () => {
        const variante = await fork.findOneOrFail(ProductoVariante, varianteId);
        await stockService.registrarMovimiento({
          variante,
          tipo: TipoMovimientoStock.AJUSTE_INVENTARIO,
          cantidad,
          motivo: "Conteo",
        });
      });
    }

    it("los parámetros de la sincronización empiezan vacíos", async () => {
      expect(await sincronizacion()).toMatchObject({
        automatica: false,
        frecuenciaMinutos: null,
        stockSeguridad: null,
        horaDiaria: null,
        ultimaEjecucion: null,
        proximaEjecucion: null,
        ultimaVerificacion: null,
        envio: null,
      });
    });

    it("exige la frecuencia para activar la sincronización automática", async () => {
      const { body } = await configurar({ automatica: true }).expect(409);
      expect(body).toMatchObject({
        code: "TIENDANUBE_FRECUENCIA_REQUERIDA",
        campos: { frecuenciaMinutos: "TIENDANUBE_FRECUENCIA_REQUERIDA" },
      });
      expect(
        (await configurar({ frecuenciaMinutos: 7 }).expect(400)).body.campos
          .frecuenciaMinutos,
      ).toBe("VALOR_NO_PERMITIDO");
      expect(
        (await configurar({ horaDiaria: "24:00" }).expect(400)).body.campos
          .horaDiaria,
      ).toBe("FORMATO_INVALIDO");
      const { body: guardada } = await configurar({
        automatica: true,
        frecuenciaMinutos: 5,
        horaDiaria: "00:05",
      }).expect(200);
      expect(guardada.datos).toMatchObject({
        automatica: true,
        frecuenciaMinutos: 5,
        horaDiaria: "00:05",
      });
      expect(guardada.datos.proximaEjecucion).not.toBeNull();
    });

    it.each([1, 5, 15, 30, 60, 120, 240, 480, 1440])(
      "decisión PUBLICACION_TIENDANUBE: admite sincronizar cada %i minutos",
      async (frecuenciaMinutos) => {
        const { body } = await configurar({
          automatica: true,
          frecuenciaMinutos,
        }).expect(200);
        expect(body.datos.frecuenciaMinutos).toBe(frecuenciaMinutos);
      },
    );

    it("agrega productos sin enviarlos a Tiendanube y omite los servicios", async () => {
      await vincular();
      const producto = await crearProducto();
      const crear = vi.spyOn(tiendanubeSimulado, "crearProducto");
      const { body } = await agregar(producto).expect(200);
      expect(body.datos).toEqual({ agregados: 1, existentes: 0, omitidos: [] });
      expect((await agregar(producto).expect(200)).body.datos).toEqual({
        agregados: 0,
        existentes: 1,
        omitidos: [],
      });
      expect(crear).not.toHaveBeenCalled();
      expect(await estado(producto)).toMatchObject({
        estado: "SIN_ENVIAR",
        pendiente: false,
        idExterno: null,
      });

      const fork = contexto.orm.em.fork();
      const otro = await crearProducto(4500, undefined, "BAZ-002");
      await fork.nativeUpdate(
        Producto,
        { id: otro.id },
        { tipo: TipoProducto.SERVICIO },
      );
      const { body: conServicio } = await agregar(otro).expect(200);
      expect(conServicio.datos.omitidos).toEqual([
        {
          productoId: otro.id,
          nombre: "Vaso de vidrio",
          motivo: "Un servicio no se publica en la tienda online.",
        },
      ]);
      await agregar({ id: 999999, variantes: [] }).expect(404);
    });

    it("lista los productos agregados con el precio y el stock que se publican, y filtra por estado", async () => {
      await vincular();
      const producto = await crearProducto();
      await agregar(producto).expect(200);
      const { datos, total } = await listado();
      expect(total).toBe(1);
      expect(datos[0]).toMatchObject({
        productoId: producto.id,
        nombre: "Vaso de vidrio",
        codigoInterno: "BAZ-001",
        categoria: "Cocina › Vasos",
        precioPublicado: 4500,
        precioPropio: false,
        precioTienda: null,
        precioVenta: { valor: 4500 },
        estado: "SIN_ENVIAR",
        pendiente: false,
      });
      const vasos = await contexto.orm.em
        .fork()
        .findOneOrFail(Categoria, { nombre: "Vasos" });
      expect((await listado(`?categoriaId=${vasos.id}`)).total).toBe(1);
      expect((await listado("?categoriaId=999999")).total).toBe(0);
      expect((await listado("?q=BAZ-001")).total).toBe(1);
      expect((await listado("?estado=SIN_ENVIAR")).total).toBe(1);
      expect((await listado("?estado=PUBLICADO")).total).toBe(0);
      expect((await listado("?q=BAZ-001")).total).toBe(1);
      expect((await listado("?q=otro")).total).toBe(0);
      expect((await sincronizacion()).conteos).toMatchObject({
        todos: 1,
        sinEnviar: 1,
        publicados: 0,
        pendientes: 0,
      });
    });

    it("envía los productos solicitados en segundo plano e informa el avance", async () => {
      await vincular();
      const producto = await crearProducto();
      await activar(producto);
      await agregar(producto).expect(200);
      expect((await enviar().expect(200)).body.datos).toEqual({
        solicitados: 1,
      });
      expect((await sincronizacion()).envio).toEqual({
        total: 1,
        restantes: 1,
      });

      await ciclo();
      const datos = await estado(producto);
      expect(datos).toMatchObject({ estado: "PUBLICADO", pendiente: false });
      expect(tiendaSimulada().productos.get(datos.idExterno)).toBeDefined();
      const resumen = await sincronizacion();
      expect(resumen.envio).toBeNull();
      expect(resumen.ultimaEjecucion).not.toBeNull();
    });

    it("sin sincronización automática, los cambios quedan pendientes hasta que se envían", async () => {
      const { producto, idExterno } = await enviado();
      await sumarStock(producto.variantes[0]!.id, 3);
      expect((await estado(producto)).pendiente).toBe(true);
      expect((await listado("?estado=PENDIENTE")).total).toBe(1);

      await ciclo();
      expect((await estado(producto)).pendiente).toBe(true);
      expect(
        tiendaSimulada().productos.get(idExterno)!.variantes[0]!.stock,
      ).toBe(0);

      await configurar({ automatica: true, frecuenciaMinutos: 1 }).expect(200);
      await vencerFrecuencia();
      await ciclo();
      expect((await estado(producto)).pendiente).toBe(false);
      expect(
        tiendaSimulada().productos.get(idExterno)!.variantes[0]!.stock,
      ).toBe(3);
    });

    it("con la sincronización automática, el cambio de precio se envía en el próximo ciclo", async () => {
      const { producto, idExterno } = await enviado();
      await configurar({ automatica: true, frecuenciaMinutos: 1 }).expect(200);
      await request(contexto.app)
        .post(`/api/productos/${producto.id}/precios`)
        .set("Cookie", cookie)
        .send({ valor: 4800, desde: new Date(Date.now() + 1500).toISOString() })
        .expect(200);
      await esperarTareasDeProducto();
      await new Promise((resolver) => setTimeout(resolver, 1600));
      expect((await estado(producto)).pendiente).toBe(true);
      await vencerFrecuencia();
      await ciclo();
      expect(
        tiendaSimulada()
          .productos.get(idExterno)!
          .variantes.map((v) => v.precio),
      ).toEqual(["4800.00", "4800.00"]);
    });

    it("si solo cambiaron el precio o el stock, actualiza solo las variantes", async () => {
      const { producto } = await enviado();
      await configurar({ automatica: true, frecuenciaMinutos: 1 }).expect(200);
      const datosGenerales = vi.spyOn(tiendanubeSimulado, "actualizarProducto");
      const variantes = vi.spyOn(tiendanubeSimulado, "actualizarVariantes");
      await sumarStock(producto.variantes[0]!.id, 2);
      await vencerFrecuencia();
      await ciclo();
      expect(datosGenerales).not.toHaveBeenCalled();
      expect(variantes).toHaveBeenCalledTimes(1);
    });

    it("un cambio que llega durante el envío queda pendiente para el próximo ciclo", async () => {
      const { producto } = await enviado();
      await configurar({ automatica: true, frecuenciaMinutos: 1 }).expect(200);
      await sumarStock(producto.variantes[0]!.id, 2);
      const original =
        tiendanubeSimulado.actualizarVariantes.bind(tiendanubeSimulado);
      vi.spyOn(
        tiendanubeSimulado,
        "actualizarVariantes",
      ).mockImplementationOnce(async (...args) => {
        await sumarStock(producto.variantes[0]!.id, 1);
        return original(...args);
      });
      await vencerFrecuencia();
      await ciclo();
      expect((await estado(producto)).pendiente).toBe(true);
    });

    it("descuenta el stock de seguridad del stock publicado y reenvía al cambiarlo", async () => {
      const { producto, idExterno } = await enviado();
      await sumarStock(producto.variantes[0]!.id, 7);
      await configurar({
        automatica: true,
        frecuenciaMinutos: 1,
        stockSeguridad: 2,
      }).expect(200);
      await vencerFrecuencia();
      await ciclo();
      expect(
        tiendaSimulada()
          .productos.get(idExterno)!
          .variantes.map((v) => v.stock),
      ).toEqual([5, 0]);
      expect((await listado()).datos[0].stockPublicado).toBe(5);

      await configurar({
        automatica: true,
        frecuenciaMinutos: 1,
        stockSeguridad: null,
      }).expect(200);
      expect((await estado(producto)).pendiente).toBe(true);
    });

    it("publica el precio propio de la tienda sin modificar el precio de venta", async () => {
      const { producto, idExterno } = await enviado();
      const guardar = (precio: number | null) =>
        request(contexto.app)
          .put(`/api/tiendanube/productos/${producto.id}/precio`)
          .set("Cookie", cookie)
          .send({ precio });
      const { body } = await guardar(5200).expect(200);
      expect(body.datos).toMatchObject({ precioTienda: 5200, pendiente: true });
      await enviar([producto.id]).expect(200);
      await ciclo();
      expect(
        tiendaSimulada().productos.get(idExterno)!.variantes[0]!.precio,
      ).toBe("5200.00");
      expect((await listado()).datos[0]).toMatchObject({
        precioPublicado: 5200,
        precioPropio: true,
      });
      const { body: detalle } = await request(contexto.app)
        .get(`/api/productos/${producto.id}`)
        .set("Cookie", cookie)
        .expect(200);
      expect(detalle.datos.precioVigente.valor).toBe(4500);

      await guardar(null).expect(200);
      await enviar([producto.id]).expect(200);
      await ciclo();
      expect(
        tiendaSimulada().productos.get(idExterno)!.variantes[0]!.precio,
      ).toBe("4500.00");
      expect((await guardar(0).expect(400)).body.campos.precio).toBe(
        "FUERA_DE_RANGO",
      );
    });

    it("publica el precio con el descuento vigente como precio promocional", async () => {
      const quitar = registrarProveedorDeDescuentos({
        modulo: "prueba",
        vigentes: async (consultas) =>
          consultas.map(() => ({ nombre: "Liquidación", porcentaje: 10 })),
      });
      try {
        const { idExterno } = await enviado();
        expect(
          tiendaSimulada().productos.get(idExterno)!.variantes[0],
        ).toMatchObject({
          precio: "4500.00",
          precioPromocional: "4050.00",
        });
      } finally {
        quitar();
      }
    });

    it("un rechazo deja el producto con error y sin pendiente; la falta de respuesta lo reintenta después", async () => {
      await vincular();
      const rechazado = await crearProducto(4500.97, undefined, "BAZ-002");
      await activar(rechazado);
      await agregar(rechazado).expect(200);
      await enviar([rechazado.id]).expect(200);
      await ciclo();
      expect(await estado(rechazado)).toMatchObject({
        estado: "ERROR",
        pendiente: false,
      });
      expect((await estado(rechazado)).ultimoError).toContain(
        "Tiendanube rechazó la solicitud.",
      );

      const sinRespuesta = await crearProducto(4500.98, undefined, "BAZ-003");
      await activar(sinRespuesta);
      await agregar(sinRespuesta).expect(200);
      await enviar([sinRespuesta.id]).expect(200);
      await ciclo();
      const fork = contexto.orm.em.fork();
      const publicacion = await fork.findOneOrFail(PublicacionTiendanube, {
        producto: sinRespuesta.id,
      });
      expect(publicacion).toMatchObject({
        estado: "ERROR",
        intentos: 1,
        envioSolicitado: true,
      });
      expect(publicacion.proximoIntento!.getTime()).toBeGreaterThan(Date.now());
      // Antes del reintento no se vuelve a enviar
      await ciclo();
      expect((await fork.refresh(publicacion))!.intentos).toBe(1);
      await fork.nativeUpdate(
        PublicacionTiendanube,
        { id: publicacion.id },
        { proximoIntento: new Date(0) },
      );
      await ciclo();
      expect(await estado(sinRespuesta)).toMatchObject({
        estado: "PUBLICADO",
        pendiente: false,
      });
    });

    it("quita el producto de la integración y lo elimina de Tiendanube", async () => {
      const { producto, idExterno } = await enviado();
      const quitar = () =>
        request(contexto.app)
          .delete(`/api/tiendanube/productos/${producto.id}`)
          .set("Cookie", cookie);
      expect((await quitar().expect(200)).body.datos.estado).toBeNull();
      expect(tiendaSimulada().productos.has(idExterno)).toBe(false);
      expect((await listado()).total).toBe(0);
      expect((await quitar().expect(409)).body.code).toBe(
        "TIENDANUBE_PRODUCTO_NO_AGREGADO",
      );
    });

    it("verifica la tienda: desvincula lo eliminado, corrige diferencias e informa lo que no tiene vínculo", async () => {
      const { producto, idExterno } = await enviado();
      const otro = await crearProducto(4500, undefined, "BAZ-002");
      await activar(otro);
      await agregar(otro).expect(200);
      await enviar([otro.id]).expect(200);
      await ciclo();
      const idOtro = (await estado(otro)).idExterno as string;
      const { productos } = tiendaSimulada();
      productos.delete(idOtro);
      productos.get(idExterno)!.variantes[0]!.stock = 40;
      const ajeno = await tiendanubeSimulado.crearProducto(
        { tiendaId: "1000001", token: "token-simulado", userAgent: "Prueba" },
        {
          nombre: "Gift card",
          descripcion: "",
          atributos: [],
          categoriaId: null,
          visible: true,
          variantes: [
            {
              sku: "GC-01",
              valores: [],
              precio: "20000.00",
              precioPromocional: null,
              stock: 1,
              peso: null,
              alto: null,
              ancho: null,
              profundidad: null,
            },
          ],
        },
        null,
      );

      const { body } = await request(contexto.app)
        .post("/api/tiendanube/verificar")
        .set("Cookie", cookie)
        .expect(200);
      expect(body.datos.ultimaVerificacion).toMatchObject({
        desvinculados: [{ productoId: otro.id, nombre: "Vaso de vidrio" }],
        corregidos: [{ productoId: producto.id, nombre: "Vaso de vidrio" }],
        sinVinculo: [
          { idExterno: ajeno.id, nombre: "Gift card", sku: "GC-01" },
        ],
      });
      expect((await estado(otro)).estado).toBe("DESVINCULADO");
      await ciclo();
      expect(productos.get(idExterno)!.variantes[0]!.stock).toBe(0);
    });

    it("la actualización diaria envía todo lo publicado y verifica la tienda una vez por día", async () => {
      const { producto } = await enviado();
      await configurar({ horaDiaria: "00:00" }).expect(200);
      const verificar = vi.spyOn(tiendanubeSimulado, "listarProductos");
      await ciclo();
      expect(verificar).toHaveBeenCalledTimes(1);
      expect((await sincronizacion()).ultimaVerificacion).not.toBeNull();
      expect((await estado(producto)).pendiente).toBe(false);
      await ciclo();
      expect(verificar).toHaveBeenCalledTimes(1);
    });

    it("la tienda online se consulta con la edición de productos y se configura con el permiso de parámetros", async () => {
      await crearUsuario(contexto.orm, {
        nombreUsuario: "productos",
        permisos: ["productos:editar"],
      });
      await crearUsuario(contexto.orm, {
        nombreUsuario: "parametros",
        permisos: ["parametros:editar"],
      });
      await crearUsuario(contexto.orm, {
        nombreUsuario: "stock",
        permisos: ["stock:leer"],
      });
      const soloProductos = await iniciarSesion(contexto.app, "productos");
      const soloParametros = await iniciarSesion(contexto.app, "parametros");
      const soloStock = await iniciarSesion(contexto.app, "stock");
      for (const ruta of ["publicaciones", "sincronizacion", "conexion"])
        await request(contexto.app)
          .get(`/api/tiendanube/${ruta}`)
          .set("Cookie", soloProductos)
          .expect(200);
      for (const ruta of ["publicaciones", "sincronizacion", "conexion"])
        await request(contexto.app)
          .get(`/api/tiendanube/${ruta}`)
          .set("Cookie", soloStock)
          .expect(403);
      await request(contexto.app)
        .put("/api/tiendanube/sincronizacion")
        .set("Cookie", soloProductos)
        .send({ automatica: false })
        .expect(403);
      await request(contexto.app)
        .post("/api/tiendanube/publicaciones")
        .set("Cookie", soloParametros)
        .send({ productoIds: [1] })
        .expect(403);
      await request(contexto.app)
        .put("/api/tiendanube/productos/1/precio")
        .set("Cookie", soloProductos)
        .send({ precio: 1 })
        .expect(403);
    });
  });

  describe("Importación de categorías", () => {
    const ACCESO = {
      tiendaId: "1000001",
      token: "token-simulado",
      userAgent: "Prueba (prueba@bazar.test)",
    };
    const importar = () =>
      request(contexto.app)
        .post("/api/tiendanube/categorias/importar")
        .set("Cookie", cookie);

    it("crea en el sistema las categorías de Tiendanube que no existen y vincula las que ya existen", async () => {
      await vincular();
      const fork = contexto.orm.em.fork();
      fork.create(Categoria, {
        nombre: "Cocina",
        descripcion: "Artículos de cocina",
        padre: null,
      });
      await fork.flush();
      const cocina = await tiendanubeSimulado.crearCategoria(
        ACCESO,
        "COCINA",
        null,
      );
      const tazas = await tiendanubeSimulado.crearCategoria(
        ACCESO,
        "Tazas",
        cocina,
      );
      await tiendanubeSimulado.crearCategoria(ACCESO, "Jardín", null);
      tiendaSimulada().categorias.get(tazas)!.descripcion = "Tazas de cerámica";

      const { body } = await importar().expect(200);
      expect(body.datos).toEqual({ creadas: 2, vinculadas: 1, omitidas: [] });
      const categorias = await contexto.orm.em
        .fork()
        .find(Categoria, {}, { populate: ["padre"], orderBy: { id: "asc" } });
      expect(
        categorias.map((c) => [
          c.nombre,
          c.padre?.nombre ?? null,
          c.descripcion,
        ]),
      ).toEqual([
        ["Cocina", null, "Artículos de cocina"],
        // Primero las categorías raíz y después sus subcategorías
        ["Jardín", null, "Categoría importada de Tiendanube."],
        ["Tazas", "Cocina", "Tazas de cerámica"],
      ]);

      // Una segunda importación no duplica nada
      expect((await importar().expect(200)).body.datos).toEqual({
        creadas: 0,
        vinculadas: 0,
        omitidas: [],
      });
    });

    it("RNS-CAT-06: informa la categoría que no puede crearse debajo de una categoría con productos", async () => {
      await vincular();
      const producto = await crearProducto();
      const fork = contexto.orm.em.fork();
      const vasos = await fork.findOneOrFail(
        Categoria,
        { nombre: "Vasos" },
        { populate: ["padre"] },
      );
      expect(vasos.padre?.nombre).toBe("Cocina");
      expect(producto.id).toBeGreaterThan(0);
      const cocina = await tiendanubeSimulado.crearCategoria(
        ACCESO,
        "Cocina",
        null,
      );
      const enTienda = await tiendanubeSimulado.crearCategoria(
        ACCESO,
        "Vasos",
        cocina,
      );
      await tiendanubeSimulado.crearCategoria(ACCESO, "Templados", enTienda);

      const { body } = await importar().expect(200);
      expect(body.datos.vinculadas).toBe(2);
      expect(body.datos.omitidas).toEqual([
        { nombre: "Templados", motivo: expect.stringContaining("productos") },
      ]);
    });

    it("al publicar, vincula la categoría que ya existe en Tiendanube en lugar de crear otra igual", async () => {
      await vincular();
      const cocina = await tiendanubeSimulado.crearCategoria(
        ACCESO,
        "Cocina",
        null,
      );
      const producto = await crearProducto();
      await activar(producto);
      const { body } = await publicar(producto).expect(200);
      const { productos, categorias } = tiendaSimulada();
      expect(categorias.size).toBe(2);
      expect(
        categorias.get(productos.get(body.datos.idExterno)!.categoriaId!),
      ).toMatchObject({
        nombre: "Vasos",
        padreId: cocina,
      });
    });

    it("exige una tienda vinculada", async () => {
      expect((await importar().expect(409)).body.code).toBe(
        "TIENDANUBE_NO_VINCULADA",
      );
    });
  });
});

describe("Cliente de la API de Tiendanube", () => {
  const acceso = {
    tiendaId: "123",
    token: "token-de-prueba",
    userAgent: "ERP del bazar (sistemas@bazar.test)",
  };
  const respuesta = (
    status: number,
    cuerpo: unknown,
    headers: Record<string, string> = {},
  ) =>
    new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
      status,
      headers,
    });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("envía la credencial y los headers que exige Tiendanube", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(respuesta(201, { id: 99 }));
    await expect(
      tiendanubeApi.crearCategoria(acceso, "Vasos", null),
    ).resolves.toBe("99");
    const [url, opciones] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.tiendanube.com/2025-03/123/categories");
    expect(opciones?.headers).toMatchObject({
      Authorization: "Bearer token-de-prueba",
      "User-Agent": "ERP del bazar (sistemas@bazar.test)",
      "Content-Type": "application/json; charset=utf-8",
    });
    expect(JSON.parse(String(opciones?.body))).toEqual({
      name: { es: "Vasos" },
      parent: null,
    });
  });

  it("espera lo que informa Tiendanube ante el límite de solicitudes y reintenta", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuesta(429, {}, { "x-rate-limit-reset": "10" }))
      .mockResolvedValueOnce(respuesta(201, { id: 5 }));
    await expect(
      tiendanubeApi.crearCategoria(acceso, "Vasos", null),
    ).resolves.toBe("5");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("informa un 422 como rechazo, con el motivo de Tiendanube", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      respuesta(422, { name: ["can't be blank"] }),
    );
    const error = await tiendanubeApi
      .crearCategoria(acceso, "", null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TiendanubeRechazo);
    expect(error).toMatchObject({
      status: 422,
      detalle: "name: can't be blank",
    });
  });

  it("informa la falta de respuesta después de reintentar", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("fetch failed"),
    );
    vi.useFakeTimers();
    const promesa = tiendanubeApi
      .crearCategoria(acceso, "Vasos", null)
      .catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await promesa).toBeInstanceOf(TiendanubeNoDisponible);
    vi.useRealTimers();
  });

  it("recorre todas las páginas de un listado con el header Link", async () => {
    const siguiente =
      "https://api.tiendanube.com/2025-03/123/products/1/variants?page=2&per_page=200";
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuesta(200, [{ id: 1, sku: "A", values: [{ es: "Azul" }] }], {
          link: `<${siguiente}>; rel="next"`,
        }),
      )
      .mockResolvedValueOnce(respuesta(200, [{ id: 2, sku: "B", values: [] }]));
    const variantes = await tiendanubeApi.listarVariantes(acceso, "1");
    expect(variantes).toEqual([
      { id: "1", sku: "A", valores: ["Azul"] },
      { id: "2", sku: "B", valores: [] },
    ]);
    expect(fetch.mock.calls[0]![0]).toBe(
      "https://api.tiendanube.com/2025-03/123/products/1/variants?per_page=200",
    );
    expect(fetch.mock.calls[1]![0]).toBe(siguiente);
  });
});
