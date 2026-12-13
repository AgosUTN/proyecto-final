import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { Categoria } from "../src/modules/categorias/categoria.entity";
import { Proveedor } from "../src/modules/proveedores/proveedor.entity";
import {
  MovimientoStock,
  TipoMovimientoStock,
} from "../src/modules/stock/movimiento-stock.entity";
import { StockDisponible } from "../src/modules/stock/stock-disponible.entity";
import { ProductoVariante } from "../src/modules/productos/producto-variante.entity";
import { stockService } from "../src/modules/stock/stock.service";
import { usarContextoDePrueba } from "./apoyo/contexto";
import { crearUsuario, iniciarSesion, sesionCon } from "./apoyo/datos";

const RUTA = "/api/stock";

interface VarianteCreada {
  id: number;
  codigoSku: string;
}

describe("Stock", () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let categoriaId: number;
  let proveedorId: number;

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, [
      "stock:leer",
      "stock:ajustar",
      "productos:leer",
      "productos:editar",
      "precios:editar",
    ]);
    const em = contexto.orm.em.fork();
    const categoria = em.create(Categoria, {
      nombre: "Cristalería",
      descripcion: "Copas y vasos.",
      padre: null,
    });
    const proveedor = em.create(Proveedor, {
      razonSocial: "Cristalería Rigolleau S.A.",
      cuit: "30712345671",
      email: "ventas@rigolleau.test",
      telefono: "011 4000-1234",
      plazoEntregaDias: 5,
      metodosPago: "TRANSFERENCIA",
      condicionTributaria: "IVA",
      montoMinimoCompra: 0,
    } as never);
    await em.flush();
    categoriaId = categoria.id;
    proveedorId = proveedor.id;
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(
    solicitud: T,
  ) => solicitud.set("Cookie", cookie);

  /** Producto con dos variantes (stock en 0, RNS-MOV-09) y el stock mínimo indicado. */
  const crearProducto = async (
    codigoInterno = "CRI-077",
    stockMinimo = 12,
    nombre = "Copa de vino Rigolleau",
  ) => {
    const { body } = await con(request(contexto.app).post("/api/productos"))
      .send({
        nombre,
        descripcion: "Copa de vidrio para vino.",
        stockMinimo,
        codigoInterno,
        pesoUnitario: null,
        tamanioPorCapacidad: true,
        categoriaId,
        proveedorIds: [proveedorId],
        precio: 4500,
        costo: 2100,
        tipo: "BIEN",
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        toleranciaCantidadPorcentaje: null,
        variantes: [
          {
            color: "Ámbar",
            material: null,
            tamanio: "350 ml",
            altoCm: null,
            anchoCm: null,
            largoCm: null,
          },
          {
            color: "Transparente",
            material: null,
            tamanio: "350 ml",
            altoCm: null,
            anchoCm: null,
            largoCm: null,
          },
        ],
      })
      .expect(201);
    return {
      id: body.datos.id as number,
      variantes: body.datos.variantes as VarianteCreada[],
    };
  };

  const ajustar = (varianteId: number, cuerpo: Record<string, unknown>) =>
    con(request(contexto.app).post(`${RUTA}/${varianteId}/ajustar`)).send(
      cuerpo,
    );
  const sumar = (
    varianteId: number,
    cantidad: number,
    motivo = "Conteo inicial del depósito.",
  ) =>
    ajustar(varianteId, {
      modo: "DIFERENCIA",
      tipo: "AJUSTE_INVENTARIO",
      cantidad,
      motivo,
    }).expect(200);
  const disponible = async (varianteId: number) =>
    (
      await contexto.orm.em
        .fork()
        .findOneOrFail(StockDisponible, { variante: varianteId })
    ).cantidadDisponible;

  describe("POST /api/stock/:id/ajustar", () => {
    it("RNS-MOV-01: el ajuste actualiza el stock disponible y registra el movimiento", async () => {
      const { variantes } = await crearProducto();
      const { body } = await sumar(variantes[0]!.id, 7);
      expect(body.datos).toMatchObject({
        varianteId: variantes[0]!.id,
        disponible: 7,
        reservada: 0,
        pendientePago: 0,
        pendiente: 0,
      });
      expect(body.datos.ultimosMovimientos).toEqual([
        expect.objectContaining({
          tipo: "AJUSTE_INVENTARIO",
          cantidad: 7,
          motivo: "Conteo inicial del depósito.",
        }),
      ]);
      expect(await disponible(variantes[0]!.id)).toBe(7);
    });

    it("RNS-MOV-02: rechaza un ajuste que dejaría el stock negativo", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 4);
      const { body } = await ajustar(variantes[0]!.id, {
        modo: "DIFERENCIA",
        tipo: "PERDIDA",
        cantidad: 6,
        motivo: "Rotura de una caja.",
      }).expect(409);
      expect(body).toMatchObject({
        code: "STOCK_NEGATIVO",
        campos: { cantidad: "STOCK_NEGATIVO" },
      });
      expect(await disponible(variantes[0]!.id)).toBe(4);
      expect(await contexto.orm.em.fork().count(MovimientoStock, {})).toBe(1);
    });

    it("RNS-MOV-02: dos pérdidas simultáneas no dejan el stock negativo", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 5);
      const perdida = () =>
        ajustar(variantes[0]!.id, {
          modo: "DIFERENCIA",
          tipo: "PERDIDA",
          cantidad: 3,
          motivo: "Rotura.",
        });
      const estados = (await Promise.all([perdida(), perdida()]))
        .map((r) => r.status)
        .sort();
      expect(estados).toEqual([200, 409]);
      expect(await disponible(variantes[0]!.id)).toBe(2);
    });

    it("RNS-MOV-03: exige el motivo", async () => {
      const { variantes } = await crearProducto();
      const { body } = await ajustar(variantes[0]!.id, {
        modo: "DIFERENCIA",
        tipo: "AJUSTE_INVENTARIO",
        cantidad: 3,
        motivo: "  ",
      }).expect(400);
      expect(body.campos).toEqual({ motivo: "DEMASIADO_CORTO" });
    });

    it("RNS-MOV-04: registra el usuario que hizo el ajuste", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 2);
      const [movimiento] = await contexto.orm.em
        .fork()
        .find(MovimientoStock, {}, { populate: ["usuario"] });
      expect(movimiento?.usuario?.nombreUsuario).toBe("prueba");
    });

    it("RNS-MOV-05: el stock disponible es la suma de los movimientos", async () => {
      const { variantes } = await crearProducto();
      const id = variantes[0]!.id;
      await sumar(id, 10);
      await ajustar(id, {
        modo: "DIFERENCIA",
        tipo: "PERDIDA",
        cantidad: 3,
        motivo: "Rotura.",
      }).expect(200);
      await ajustar(id, {
        modo: "CONTEO",
        tipo: "AJUSTE_INVENTARIO",
        cantidad: 9,
        motivo: "Conteo mensual.",
      }).expect(200);
      const movimientos = await contexto.orm.em
        .fork()
        .find(MovimientoStock, { variante: id });
      expect(movimientos.map((m) => m.cantidad).sort((a, b) => a - b)).toEqual([
        -3, 2, 10,
      ]);
      expect(await disponible(id)).toBe(
        movimientos.reduce((total, m) => total + m.cantidad, 0),
      );
    });

    it("RNS-MOV-06: la pérdida resta las unidades perdidas", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 5);
      const { body } = await ajustar(variantes[0]!.id, {
        modo: "DIFERENCIA",
        tipo: "PERDIDA",
        cantidad: 2,
        motivo: "Rotura en la reposición.",
      }).expect(200);
      expect(body.datos.disponible).toBe(3);
      expect(body.datos.ultimosMovimientos[0]).toMatchObject({
        tipo: "PERDIDA",
        cantidad: -2,
      });
    });

    it("RNS-MOV-06: el conteo registra la diferencia con el stock disponible", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 4);
      const { body } = await ajustar(variantes[0]!.id, {
        modo: "CONTEO",
        tipo: "AJUSTE_INVENTARIO",
        cantidad: 1,
        motivo: "Conteo mensual.",
      }).expect(200);
      expect(body.datos.disponible).toBe(1);
      expect(body.datos.ultimosMovimientos[0]).toMatchObject({
        tipo: "AJUSTE_INVENTARIO",
        cantidad: -3,
      });
    });

    it("RNS-MOV-06: rechaza un conteo igual al stock disponible", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 4);
      const { body } = await ajustar(variantes[0]!.id, {
        modo: "CONTEO",
        tipo: "AJUSTE_INVENTARIO",
        cantidad: 4,
        motivo: "Conteo mensual.",
      }).expect(409);
      expect(body.code).toBe("STOCK_SIN_DIFERENCIA");
    });

    it("RNS-MOV-06: rechaza un ajuste en 0, una pérdida negativa y un conteo de pérdida", async () => {
      const { variantes } = await crearProducto();
      const id = variantes[0]!.id;
      const cero = await ajustar(id, {
        modo: "DIFERENCIA",
        tipo: "AJUSTE_INVENTARIO",
        cantidad: 0,
        motivo: "X",
      });
      expect(cero.status).toBe(400);
      expect(cero.body.campos).toEqual({ cantidad: "FUERA_DE_RANGO" });
      const negativa = await ajustar(id, {
        modo: "DIFERENCIA",
        tipo: "PERDIDA",
        cantidad: -2,
        motivo: "X",
      });
      expect(negativa.body.campos).toEqual({ cantidad: "FUERA_DE_RANGO" });
      const conteo = await ajustar(id, {
        modo: "CONTEO",
        tipo: "PERDIDA",
        cantidad: 2,
        motivo: "X",
      });
      expect(conteo.status).toBe(400);
    });

    it("RNS-MOV-06: el servicio rechaza una cantidad con el signo contrario al tipo", async () => {
      const { variantes } = await crearProducto();
      const variante = await contexto.orm.em
        .fork()
        .findOneOrFail(ProductoVariante, variantes[0]!.id);
      await expect(
        contexto.enContexto(() =>
          stockService.registrarMovimiento({
            variante,
            tipo: TipoMovimientoStock.VENTA_MOSTRADOR,
            cantidad: 2,
          }),
        ),
      ).rejects.toThrow("RNS-MOV-06");
    });

    it("responde 404 NO_ENCONTRADO si la variante no existe", async () => {
      const { body } = await ajustar(9999, {
        modo: "DIFERENCIA",
        tipo: "AJUSTE_INVENTARIO",
        cantidad: 2,
        motivo: "Conteo.",
      }).expect(404);
      expect(body.code).toBe("NO_ENCONTRADO");
    });
  });

  describe("GET /api/stock", () => {
    it("RNS-MOV-09: lista cada variante nueva con su stock en 0", async () => {
      const { variantes } = await crearProducto();
      const { body } = await con(request(contexto.app).get(RUTA)).expect(200);
      expect(body.total).toBe(2);
      expect(body.datos[0]).toEqual({
        varianteId: variantes[0]!.id,
        productoId: expect.any(Number),
        producto: "Copa de vino Rigolleau",
        codigoSku: variantes[0]!.codigoSku,
        color: "Ámbar",
        material: null,
        tamanio: "350 ml",
        categoria: "Cristalería",
        activo: false,
        disponible: 0,
        reservada: 0,
        pendientePago: 0,
        pendiente: 0,
        totalProducto: 0,
        stockMinimoProducto: 12,
        nivel: "SIN_STOCK",
        ultimaActualizacion: expect.any(String),
        precioVigente: 4500,
      });
    });

    it("calcula el nivel con el total del producto y filtra por nivel", async () => {
      const copa = await crearProducto("CRI-077", 12);
      const vaso = await crearProducto("CRI-210", 2, "Vaso de whisky");
      await sumar(copa.variantes[0]!.id, 4);
      await sumar(vaso.variantes[0]!.id, 6);

      const bajo = await con(request(contexto.app).get(RUTA))
        .query({ nivel: "BAJO" })
        .expect(200);
      expect(
        bajo.body.datos.map((f: { codigoSku: string }) => f.codigoSku),
      ).toEqual([copa.variantes[0]!.codigoSku]);
      expect(bajo.body.datos[0]).toMatchObject({
        totalProducto: 4,
        nivel: "BAJO",
      });

      const sinStock = await con(request(contexto.app).get(RUTA))
        .query({ nivel: "SIN_STOCK" })
        .expect(200);
      expect(sinStock.body.total).toBe(2);
      expect(
        sinStock.body.datos.every(
          (f: { nivel: string }) => f.nivel === "SIN_STOCK",
        ),
      ).toBe(true);

      const normal = (
        await con(request(contexto.app).get(RUTA))
          .query({ q: vaso.variantes[0]!.codigoSku })
          .expect(200)
      ).body.datos[0];
      expect(normal).toMatchObject({ disponible: 6, nivel: null });
    });

    it("busca por SKU, nombre y código interno, filtra por categoría y estado, y ordena por disponible", async () => {
      const copa = await crearProducto("CRI-077", 12);
      await crearProducto("MES-301", 2, "Bandeja de bambú");
      await sumar(copa.variantes[1]!.id, 9);

      const porNombre = await con(request(contexto.app).get(RUTA))
        .query({ q: "bambú" })
        .expect(200);
      expect(porNombre.body.total).toBe(2);
      const porCodigo = await con(request(contexto.app).get(RUTA))
        .query({ q: "CRI-077" })
        .expect(200);
      expect(porCodigo.body.total).toBe(2);
      const porCategoria = await con(request(contexto.app).get(RUTA))
        .query({ categoriaId })
        .expect(200);
      expect(porCategoria.body.total).toBe(4);
      const activas = await con(request(contexto.app).get(RUTA))
        .query({ activo: "true" })
        .expect(200);
      expect(activas.body.total).toBe(0);

      const orden = await con(request(contexto.app).get(RUTA))
        .query({ orden: "disponible", direccion: "desc" })
        .expect(200);
      expect(orden.body.datos[0]).toMatchObject({
        varianteId: copa.variantes[1]!.id,
        disponible: 9,
      });
    });

    it("rechaza ordenar por una columna fuera de la lista blanca", async () => {
      const { body } = await con(request(contexto.app).get(RUTA))
        .query({ orden: "costo" })
        .expect(400);
      expect(body.campos).toEqual({ orden: "VALOR_NO_PERMITIDO" });
    });
  });

  describe("GET /api/stock/resumen", () => {
    it("cuenta variantes, productos, variantes sin stock y variantes bajo el mínimo", async () => {
      const copa = await crearProducto("CRI-077", 12);
      const vaso = await crearProducto("CRI-210", 2, "Vaso de whisky");
      await sumar(copa.variantes[0]!.id, 4);
      await sumar(vaso.variantes[0]!.id, 6);
      const { body } = await con(
        request(contexto.app).get(`${RUTA}/resumen`),
      ).expect(200);
      expect(body.datos).toEqual({
        variantes: 4,
        productos: 2,
        sinStock: 2,
        bajoMinimo: 1,
      });
    });
  });

  describe("GET /api/stock/:id", () => {
    it("devuelve el stock de la variante con sus últimos 10 movimientos, del más reciente al más antiguo", async () => {
      const { variantes } = await crearProducto();
      const id = variantes[0]!.id;
      for (let i = 1; i <= 11; i++) await sumar(id, 1, `Ingreso ${i}`);
      const { body } = await con(
        request(contexto.app).get(`${RUTA}/${id}`),
      ).expect(200);
      expect(body.datos.disponible).toBe(11);
      expect(body.datos.ultimosMovimientos).toHaveLength(10);
      expect(body.datos.ultimosMovimientos[0]).toMatchObject({
        motivo: "Ingreso 11",
        usuario: "prueba",
      });
    });

    it("CUU1.1: informa el precio vigente del producto, sin contar un precio programado (RNS-STK-18)", async () => {
      const producto = await crearProducto();
      const futuro = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000,
      ).toISOString();
      await con(
        request(contexto.app).post(`/api/productos/${producto.id}/precios`),
      )
        .send({ valor: 5200.5, desde: futuro })
        .expect(200);
      const { body } = await con(
        request(contexto.app).get(`${RUTA}/${producto.variantes[0]!.id}`),
      ).expect(200);
      expect(body.datos.precioVigente).toBe(4500);
      const lista = await con(request(contexto.app).get(RUTA)).expect(200);
      expect(lista.body.datos[0].precioVigente).toBe(4500);
    });
  });

  describe("GET /api/stock/movimientos", () => {
    it("filtra por variante, tipo, fechas y texto, del más reciente al más antiguo", async () => {
      const { variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 5, "Conteo inicial.");
      await sumar(variantes[1]!.id, 3, "Conteo inicial.");
      await ajustar(variantes[0]!.id, {
        modo: "DIFERENCIA",
        tipo: "PERDIDA",
        cantidad: 1,
        motivo: "Rotura.",
      }).expect(200);

      const listar = (query: Record<string, string | number>) =>
        con(request(contexto.app).get(`${RUTA}/movimientos`))
          .query(query)
          .expect(200);

      const todos = await listar({});
      expect(todos.body.total).toBe(3);
      expect(todos.body.datos[0]).toMatchObject({
        tipo: "PERDIDA",
        cantidad: -1,
        usuario: "prueba",
      });
      expect((await listar({ varianteId: variantes[1]!.id })).body.total).toBe(
        1,
      );
      expect((await listar({ tipo: "PERDIDA" })).body.total).toBe(1);
      expect((await listar({ q: "Rotura" })).body.total).toBe(1);
      expect((await listar({ q: variantes[1]!.codigoSku })).body.total).toBe(1);
      const manana = new Date(Date.now() + 86_400_000).toISOString();
      expect((await listar({ desde: manana })).body.total).toBe(0);
    });

    it("valida el rango de fechas", async () => {
      const { body } = await con(
        request(contexto.app).get(`${RUTA}/movimientos`),
      )
        .query({
          desde: "2026-11-30T03:00:00.000Z",
          hasta: "2026-11-29T03:00:00.000Z",
        })
        .expect(400);
      expect(body.campos).toEqual({ hasta: "FORMATO_INVALIDO" });
    });
  });

  describe("Variantes utilizadas (convenciones, sección 7.2)", () => {
    it("un producto con movimientos se desactiva en lugar de eliminarse", async () => {
      const { id, variantes } = await crearProducto();
      await sumar(variantes[0]!.id, 2);
      await con(request(contexto.app).delete(`/api/productos/${id}`)).expect(
        200,
        { datos: { baja: "logica" } },
      );
      expect(await contexto.orm.em.fork().count(MovimientoStock, {})).toBe(1);
    });

    it("no permite quitar en la edición una variante con movimientos", async () => {
      const { id, variantes } = await crearProducto();
      await sumar(variantes[1]!.id, 2);
      const { body: detalle } = await con(
        request(contexto.app).get(`/api/productos/${id}`),
      ).expect(200);
      const p = detalle.datos;
      const { body } = await con(
        request(contexto.app).put(`/api/productos/${id}`),
      )
        .send({
          nombre: p.nombre,
          descripcion: p.descripcion,
          stockMinimo: p.stockMinimo,
          pesoUnitario: p.pesoUnitario,
          tamanioPorCapacidad: p.tamanioPorCapacidad,
          categoriaId: p.categoriaId,
          proveedorIds: p.proveedores.map((x: { id: number }) => x.id),
          usaToleranciaBase: true,
          toleranciaPrecioPorcentaje: null,
          toleranciaCantidadPorcentaje: null,
          variantes: [p.variantes[0]].map((v: Record<string, unknown>) => ({
            id: v["id"],
            color: v["color"],
            material: v["material"],
            tamanio: v["tamanio"],
            altoCm: v["altoCm"],
            anchoCm: v["anchoCm"],
            largoCm: v["largoCm"],
          })),
        })
        .expect(409);
      expect(body.code).toBe("EN_USO");
    });
  });

  describe("Acceso", () => {
    it("responde 401 SESION_INVALIDA sin sesión", async () => {
      const { body } = await request(contexto.app).get(RUTA).expect(401);
      expect(body.code).toBe("SESION_INVALIDA");
    });

    it("responde 403 SIN_PERMISO al ajustar sin stock:ajustar, pero permite consultar con stock:leer", async () => {
      const { variantes } = await crearProducto();
      await crearUsuario(contexto.orm, {
        nombreUsuario: "vendedor",
        permisos: ["stock:leer"],
      });
      const otra = await iniciarSesion(contexto.app, "vendedor");
      await request(contexto.app).get(RUTA).set("Cookie", otra).expect(200);
      const { body } = await request(contexto.app)
        .post(`${RUTA}/${variantes[0]!.id}/ajustar`)
        .set("Cookie", otra)
        .send({
          modo: "DIFERENCIA",
          tipo: "AJUSTE_INVENTARIO",
          cantidad: 2,
          motivo: "Conteo.",
        })
        .expect(403);
      expect(body.code).toBe("SIN_PERMISO");
    });

    it("CUU1.1: permite buscar variantes con ventas:registrar, sin acceso al detalle ni a los movimientos", async () => {
      const { variantes } = await crearProducto();
      await crearUsuario(contexto.orm, {
        nombreUsuario: "vendedor",
        permisos: ["ventas:registrar"],
      });
      const otra = await iniciarSesion(contexto.app, "vendedor");
      await request(contexto.app).get(RUTA).set("Cookie", otra).expect(200);
      await request(contexto.app)
        .get(`${RUTA}/${variantes[0]!.id}`)
        .set("Cookie", otra)
        .expect(403);
      await request(contexto.app)
        .get(`${RUTA}/movimientos`)
        .set("Cookie", otra)
        .expect(403);
    });
  });
});
