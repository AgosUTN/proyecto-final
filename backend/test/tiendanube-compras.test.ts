import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rol } from "../src/modules/roles/rol.entity";
import { Usuario } from "../src/modules/usuarios/usuario.entity";
import {
  MovimientoStock,
  TipoMovimientoStock,
} from "../src/modules/stock/movimiento-stock.entity";
import { ProductoVariante } from "../src/modules/productos/producto-variante.entity";
import { Venta } from "../src/modules/ventas/venta.entity";
import { repartirDescuento } from "../src/modules/ventas/ventas-tienda.service";
import {
  CompraTiendanube,
  EstadoCompraTiendanube,
} from "../src/modules/tiendanube/compra-tiendanube.entity";
import { ConexionTiendanube } from "../src/modules/tiendanube/conexion-tiendanube.entity";
import { SincronizacionTiendanube } from "../src/modules/tiendanube/sincronizacion-tiendanube.entity";
import {
  EstadoPublicacion,
  PublicacionTiendanube,
  VarianteTiendanube,
} from "../src/modules/tiendanube/publicacion-tiendanube.entity";
import { TiendanubeNoDisponible, type CompraEnTienda } from "../src/modules/tiendanube/tiendanube";
import { Pedido } from "../src/modules/pedidos/pedido.entity";
import { tiendanubeApi } from "../src/modules/tiendanube/tiendanube-api";
import {
  registrarCompraSimulada,
  reiniciarTiendanubeSimulado,
  tiendaSimulada,
  tiendanubeSimulado,
} from "../src/modules/tiendanube/tiendanube-simulado";
import {
  medioDeLaCompra,
  medioLegible,
  provinciaDe,
} from "../src/modules/tiendanube/tiendanube.compras";
import { publicacionService } from "../src/modules/tiendanube/tiendanube.publicacion";
import { sincronizacionService } from "../src/modules/tiendanube/tiendanube.sincronizacion";
import { usarContextoDePrueba } from "./apoyo/contexto";
import {
  prepararEscenarioDeVentas,
  type EscenarioDeVentas,
} from "./apoyo/ventas";

describe("Reparto del descuento de una compra de la tienda", () => {
  it("aplica el mismo porcentaje a todas las líneas cuando el descuento es un porcentaje del total", () => {
    expect(repartirDescuento([450_000, 900_000], 135_000)).toEqual([10, 10]);
  });

  it("reparte un descuento fijo en proporción al importe de cada línea", () => {
    expect(repartirDescuento([100_000, 300_000], 40_000)).toEqual([10, 10]);
    expect(repartirDescuento([450_000], 100_000)).toEqual([22.22]);
  });

  it("corrige el redondeo en la línea de menor importe", () => {
    const porcentajes = repartirDescuento([1_000, 999_000], 100_050);
    const descontado = Math.round((1_000 * porcentajes[0]!) / 100) +
      Math.round((999_000 * porcentajes[1]!) / 100);
    expect(Math.abs(descontado - 100_050)).toBeLessThanOrEqual(50);
  });

  it("no descuenta nada sin diferencia entre los productos y el total", () => {
    expect(repartirDescuento([450_000, 900_000], 0)).toEqual([0, 0]);
  });
});

describe("Medio de pago y provincia de una compra de la tienda", () => {
  it("registra la tarjeta como crédito o débito, el efectivo y Rapipago como efectivo y lo demás como transferencia", () => {
    const medio = (metodoPago: string | null, nombreMedioPago: string | null = null) =>
      medioDeLaCompra({ metodoPago, nombreMedioPago });
    expect(medio("credit_card")).toBe("CREDITO");
    expect(medio("debit_card")).toBe("DEBITO");
    expect(medio("cash")).toBe("EFECTIVO");
    expect(medio("other", "Rapipago")).toBe("EFECTIVO");
    expect(medio("wire_transfer")).toBe("TRANSFERENCIA");
    expect(medio("pix")).toBe("TRANSFERENCIA");
    expect(medio("account_money", "Mercado Pago")).toBe("TRANSFERENCIA");
    expect(medio(null, "Transferencia o depósito")).toBe("TRANSFERENCIA");
  });

  it("no informa como medio el código de una compra sin plataforma de pago", () => {
    expect(medioLegible("not-provided")).toBeNull();
    expect(medioLegible("not-provided · transferencia bancaria")).toBe("transferencia bancaria");
    expect(medioLegible("Mercado Pago · tarjeta de crédito")).toBe("Mercado Pago · tarjeta de crédito");
    expect(medioLegible(null)).toBeNull();
  });

  it("reconoce las provincias con o sin acentos y sus otros nombres", () => {
    expect(provinciaDe("Santa Fe")).toBe("SANTA_FE");
    expect(provinciaDe("Córdoba")).toBe("CORDOBA");
    expect(provinciaDe("Capital Federal")).toBe(
      "CIUDAD_AUTONOMA_DE_BUENOS_AIRES",
    );
    expect(provinciaDe("Ciudad Autónoma de Buenos Aires")).toBe(
      "CIUDAD_AUTONOMA_DE_BUENOS_AIRES",
    );
    expect(provinciaDe("Atlántida")).toBeNull();
  });
});

describe("Compras de la tienda online", () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;
  let minuto = 0;

  /** Instantes crecientes del 06/12/2026, para que cada modificación de una compra sea posterior a la anterior. */
  const momento = () => new Date(Date.UTC(2026, 11, 6, 14, minuto++));

  const con = <T extends { set(campo: string, valor: string[]): T }>(
    solicitud: T,
  ) => solicitud.set("Cookie", e.cookie);

  const importar = () =>
    con(request(contexto.app).post("/api/tiendanube/compras/importar"));

  const configurar = (cambios: Record<string, unknown> = {}) =>
    con(request(contexto.app).put("/api/tiendanube/sincronizacion")).send({
      automatica: false,
      frecuenciaMinutos: null,
      stockSeguridad: null,
      horaDiaria: null,
      importarCompras: true,
      importarDesde: "2026-12-01",
      ...cambios,
    });

  /** Compra pendiente de pago de dos copas de la primera variante, que se retira en el local. */
  const compra = (
    id: string,
    cambios: Partial<CompraEnTienda> = {},
  ): CompraEnTienda =>
    registrarCompraSimulada({
      id,
      numero: `10${id}`,
      fechaCreacion: new Date(Date.UTC(2026, 11, 6, 13, 0)),
      fechaActualizacion: momento(),
      total: "9000.00",
      envio: "0.00",
      metodoPago: "credit_card",
      nombreMedioPago: "Mercado Pago",
      retiro: true,
      direccion: null,
      comprador: {
        nombre: "Lucía Fernández",
        documento: "30111222",
        razonSocial: null,
      },
      lineas: [
        {
          varianteId: "V1",
          nombre: "Copa de vino · Ámbar",
          sku: null,
          precio: "4500.00",
          cantidad: 2,
        },
      ],
      ...cambios,
    });

  /** Registra el pago de una compra en Tiendanube. */
  const pagar = (id: string) =>
    registrarCompraSimulada({
      id,
      estadoPago: "PAGADA",
      fechaPago: new Date(Date.UTC(2026, 11, 6, 15, 0)),
      fechaActualizacion: momento(),
    });

  const filaDe = (idExterno: string) =>
    contexto.orm.em
      .fork()
      .findOneOrFail(CompraTiendanube, { idExterno }, { populate: ["venta"] });

  /** Vincula una variante del sistema con una variante publicada en Tiendanube. */
  async function vincularVariante(
    varianteId: number,
    idExterno: string,
  ): Promise<void> {
    const fork = contexto.orm.em.fork();
    let publicacion = await fork.findOne(PublicacionTiendanube, {
      producto: e.productoId,
    });
    publicacion ??= fork.create(PublicacionTiendanube, {
      producto: e.productoId,
      idExterno: "P1",
      estado: EstadoPublicacion.PUBLICADO,
    });
    fork.create(VarianteTiendanube, {
      publicacion,
      variante: varianteId,
      idExterno,
    });
    await fork.flush();
  }

  beforeEach(async () => {
    reiniciarTiendanubeSimulado();
    e = await prepararEscenarioDeVentas(contexto);
    const fork = contexto.orm.em.fork();
    const usuario = await fork.findOneOrFail(
      Usuario,
      { nombreUsuario: "prueba" },
      { populate: ["rol"] },
    );
    const rol = usuario.rol as Rol;
    rol.permisos = [...rol.permisos, "parametros:editar"];
    await fork.flush();

    await con(request(contexto.app).put("/api/tiendanube/aplicacion"))
      .send({
        appId: "12345",
        nombre: "ERP Champagne Florentina",
        correoContacto: "sistemas@bazar.test",
        secreto: "secreto-de-prueba",
      })
      .expect(200);
    const { body } = await con(
      request(contexto.app).post("/api/tiendanube/conexion/vincular"),
    ).expect(200);
    await request(contexto.app).get(body.datos.direccion).expect(302);
    await vincularVariante(e.variantes[0]!, "V1");
    await vincularVariante(e.variantes[1]!, "V2");
    await configurar().expect(200);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Configuración", () => {
    it("exige el día desde el que se importan las compras para activar la importación", async () => {
      const { body } = await configurar({ importarDesde: null }).expect(409);
      expect(body).toMatchObject({
        code: "TIENDANUBE_IMPORTAR_DESDE_REQUERIDO",
        campos: { importarDesde: "TIENDANUBE_IMPORTAR_DESDE_REQUERIDO" },
      });
    });

    it("conserva la importación al guardar la sincronización sin indicarla", async () => {
      const { body } = await con(
        request(contexto.app).put("/api/tiendanube/sincronizacion"),
      )
        .send({
          automatica: true,
          frecuenciaMinutos: 15,
          stockSeguridad: null,
          horaDiaria: null,
        })
        .expect(200);
      expect(body.datos).toMatchObject({
        importarCompras: true,
        importarDesde: "2026-12-01",
        frecuenciaMinutos: 15,
      });
    });

    it("informa que la importación no está activa", async () => {
      await configurar({ importarCompras: false }).expect(200);
      const { body } = await importar().expect(409);
      expect(body.code).toBe("TIENDANUBE_IMPORTACION_INACTIVA");
    });

    it("informa que la tienda se vinculó sin el permiso de lectura de órdenes", async () => {
      const fork = contexto.orm.em.fork();
      const conexion = await fork.findOneOrFail(ConexionTiendanube, {
        id: { $gt: 0 },
      });
      conexion.permisos = "write_products,read_locations";
      await fork.flush();
      const { body } = await importar().expect(409);
      expect(body.code).toBe("TIENDANUBE_SIN_PERMISO_COMPRAS");
    });
  });

  describe("Registro", () => {
    it("RNS-VENTA-06: registra la compra como venta pendiente de la tienda online, sin vendedor ni stock reservado", async () => {
      compra("501");
      const { body } = await importar().expect(200);
      expect(body.datos).toEqual({
        registradas: 1,
        conProblema: 0,
        actualizadas: 0,
      });

      const fila = await filaDe("501");
      expect(fila).toMatchObject({
        estado: EstadoCompraTiendanube.PENDIENTE_PAGO,
        numero: "10501",
        comprador: "Lucía Fernández",
        medioPago: "CREDITO",
        medioInformado: "Mercado Pago · tarjeta de crédito",
      });
      const { body: venta } = await e.obtener(fila.venta!.id).expect(200);
      expect(venta.datos).toMatchObject({
        estado: "PENDIENTE",
        estadoFacturacion: "PENDIENTE_FACTURACION",
        canal: "ECOMMERCE_PROPIO",
        medioPago: "CREDITO",
        vendedor: null,
        totalNeto: 9000,
        fecha: "2026-12-06T13:00:00.000Z",
      });
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });

    it("identifica al comprador con su DNI o su CUIT para la factura", async () => {
      compra("502");
      compra("503", {
        comprador: {
          nombre: "Juan Pérez",
          documento: "20123456786",
          razonSocial: "Juan Pérez",
        },
      });
      await importar().expect(200);
      const fork = contexto.orm.em.fork();
      const dni = await fork.findOneOrFail(Venta, (await filaDe("502")).venta!.id);
      expect(dni).toMatchObject({
        tipoDocumentoReceptor: "DNI",
        numeroDocumentoReceptor: "30111222",
        razonSocialReceptor: "Lucía Fernández",
        condicionIvaReceptor: "CONSUMIDOR_FINAL",
      });
      const cuit = await fork.findOneOrFail(Venta, (await filaDe("503")).venta!.id);
      expect(cuit).toMatchObject({
        cuitReceptor: "20123456786",
        condicionIvaReceptor: "CONSUMIDOR_FINAL",
      });
    });

    it("suma las líneas de una misma variante y conserva el precio cobrado por la tienda", async () => {
      compra("504", {
        total: "8000.00",
        lineas: [
          { varianteId: "V1", nombre: "Copa", sku: null, precio: "4000.00", cantidad: 1 },
          { varianteId: "V1", nombre: "Copa", sku: null, precio: "4000.00", cantidad: 1 },
        ],
      });
      await importar().expect(200);
      const { body } = await e.obtener((await filaDe("504")).venta!.id).expect(200);
      expect(body.datos.lineas).toHaveLength(1);
      expect(body.datos.lineas[0]).toMatchObject({
        cantidad: 2,
        precioUnitarioVendido: 4000,
        descuentoAplicado: 0,
      });
    });

    it("reproduce el descuento de la tienda con un porcentaje por línea e informa la diferencia de redondeo", async () => {
      compra("505", {
        total: "8000.00",
        lineas: [
          { varianteId: "V1", nombre: "Copa ámbar", sku: null, precio: "4500.00", cantidad: 1 },
          { varianteId: "V2", nombre: "Copa transparente", sku: null, precio: "4500.00", cantidad: 1 },
        ],
      });
      await importar().expect(200);
      const fila = await filaDe("505");
      const { body } = await e.obtener(fila.venta!.id).expect(200);
      expect(body.datos.lineas.map((l: { descuentoAplicado: number }) => l.descuentoAplicado)).toEqual([11.11, 11.11]);
      expect(body.datos.totalNeto).toBe(8000.1);
      expect(fila.diferencia).toBe(-10);
    });

    it("registra el envío y los datos de entrega de una compra con envío", async () => {
      compra("506", {
        retiro: false,
        total: "10200.00",
        envio: "1200.00",
        direccion: {
          nombre: "Lucía Fernández",
          telefono: "+54 341 555-0142",
          calle: "San Martín",
          numero: "1450",
          piso: "3B",
          codigoPostal: "2000",
          localidad: "Rosario",
          provincia: "Santa Fe",
        },
      });
      await importar().expect(200);
      const venta = await contexto.orm.em
        .fork()
        .findOneOrFail(Venta, (await filaDe("506")).venta!.id);
      expect(venta).toMatchObject({
        totalEnvio: 120_000,
        totalNeto: 1_020_000,
        nombreDestinatario: "Lucía Fernández",
        telefonoContacto: "+54 341 555-0142",
      });
      expect(venta.direccionDestino).toMatchObject({
        calle: "San Martín",
        piso: "3B",
        provincia: "SANTA_FE",
      });
    });

    it("registra el envío y el descuento por el medio de pago, que solo se aplica a los productos", async () => {
      compra("522", {
        total: "11050.00",
        envio: "2500.00",
        metodoPago: "wire_transfer",
        retiro: false,
        direccion: {
          nombre: "Lucía Fernández",
          telefono: null,
          calle: "San Martín",
          numero: "1450",
          piso: null,
          codigoPostal: "2000",
          localidad: "Rosario",
          provincia: "Santa Fe",
        },
      });
      await importar().expect(200);
      const fila = await filaDe("522");
      expect(fila).toMatchObject({ diferencia: 0, motivo: null });
      const { body } = await e.obtener(fila.venta!.id).expect(200);
      expect(body.datos).toMatchObject({
        totalBruto: 9000,
        totalDescuentos: 450,
        totalEnvio: 2500,
        totalNeto: 11050,
      });
      expect(body.datos.lineas[0].descuentoAplicado).toBe(5);
    });

    it("procesa dos veces la misma compra sin registrar otra venta", async () => {
      compra("507");
      await importar().expect(200);
      compra("507");
      const { body } = await importar().expect(200);
      expect(body.datos.registradas).toBe(0);
      expect(await contexto.orm.em.fork().count(Venta, {})).toBe(1);
    });

    it("no importa las compras anteriores al día configurado", async () => {
      compra("508", { fechaCreacion: new Date(Date.UTC(2026, 10, 30, 12, 0)) });
      const { body } = await importar().expect(200);
      expect(body.datos.registradas).toBe(0);
      expect(await contexto.orm.em.fork().count(CompraTiendanube, {})).toBe(0);
    });

    const ciclo = () => contexto.enContexto(() => sincronizacionService.ciclo());
    const compras = () => contexto.orm.em.fork().count(CompraTiendanube, {});
    /** Simula que la última sincronización automática se hizo hace los minutos indicados. */
    const ultimaHace = (minutos: number) =>
      contexto.orm.em.fork().nativeUpdate(
        SincronizacionTiendanube,
        {},
        { ultimaAutomatica: new Date(Date.now() - minutos * 60 * 1000) },
      );

    it("decisión COMPRA_TIENDANUBE: importa las compras con la misma frecuencia que los productos", async () => {
      await configurar({ automatica: true, frecuenciaMinutos: 240 }).expect(200);
      await ciclo();
      compra("509");
      await ultimaHace(239);
      await ciclo();
      expect(await compras()).toBe(0);
      await ultimaHace(240);
      await ciclo();
      expect((await filaDe("509")).estado).toBe(
        EstadoCompraTiendanube.PENDIENTE_PAGO,
      );
    });

    it("decisión COMPRA_TIENDANUBE: sin la sincronización automática, solo las importa a pedido", async () => {
      compra("510");
      await ciclo();
      expect(await compras()).toBe(0);
      await importar().expect(200);
      expect(await compras()).toBe(1);
    });

    it("un envío solicitado importa antes las compras y no posterga la sincronización automática", async () => {
      await configurar({ automatica: true, frecuenciaMinutos: 1440 }).expect(200);
      await ciclo();
      await ultimaHace(600);
      const antes = await con(
        request(contexto.app).get("/api/tiendanube/sincronizacion"),
      ).expect(200);
      compra("520");
      const orden: string[] = [];
      const listar = tiendanubeSimulado.listarCompras.bind(tiendanubeSimulado);
      vi.spyOn(tiendanubeSimulado, "listarCompras").mockImplementation((...args) => {
        orden.push("compras");
        return listar(...args);
      });
      vi.spyOn(publicacionService, "publicar").mockImplementation(async () => {
        orden.push("producto");
        return undefined as never;
      });
      await con(
        request(contexto.app).post("/api/tiendanube/publicaciones/enviar"),
      )
        .send({ productoIds: [e.productoId] })
        .expect(200);
      await ciclo();
      expect(orden).toEqual(["compras", "producto"]);
      expect(await compras()).toBe(1);
      const despues = await con(
        request(contexto.app).get("/api/tiendanube/sincronizacion"),
      ).expect(200);
      expect(despues.body.datos.proximaEjecucion).toBe(
        antes.body.datos.proximaEjecucion,
      );
    });
  });

  describe("Pago y cancelación", () => {
    it("RNS-VENTA-05: al registrarse el pago completa la venta que se retira, a la espera del retiro, y descuenta el stock", async () => {
      compra("511");
      await importar().expect(200);
      pagar("511");
      const { body } = await importar().expect(200);
      expect(body.datos.actualizadas).toBe(1);

      const fila = await filaDe("511");
      expect(fila.estado).toBe(EstadoCompraTiendanube.PAGADA);
      expect(fila.fechaPago).toEqual(new Date(Date.UTC(2026, 11, 6, 15, 0)));
      const { body: venta } = await e.obtener(fila.venta!.id).expect(200);
      expect(venta.datos.estado).toBe("COMPLETADA");
      expect(venta.datos.comprobantes).toEqual([
        expect.objectContaining({ tipo: "TICKET", importeTotal: 9000 }),
      ]);
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      const movimiento = await contexto.orm.em.fork().findOneOrFail(
        MovimientoStock,
        { tipo: TipoMovimientoStock.VENTA_ECOMMERCE },
      );
      expect(movimiento.usuario ?? null).toBeNull();
    });

    it("RNS-VENTA-05: la venta pagada con envío queda completada, a la espera de su pedido", async () => {
      compra("512", {
        retiro: false,
        direccion: {
          nombre: "Lucía Fernández",
          telefono: null,
          calle: "San Martín",
          numero: "1450",
          piso: null,
          codigoPostal: "2000",
          localidad: "Rosario",
          provincia: "Santa Fe",
        },
        estadoPago: "PAGADA",
        fechaPago: new Date(Date.UTC(2026, 11, 6, 13, 5)),
      });
      const { body } = await importar().expect(200);
      expect(body.datos.registradas).toBe(1);
      const fila = await filaDe("512");
      expect(fila.estado).toBe(EstadoCompraTiendanube.PAGADA);
      expect(fila.venta!.estado).toBe("COMPLETADA");
    });

    it("RNS-VMO-04: la compra cancelada en Tiendanube cancela la venta, reversa el stock y emite la nota de crédito", async () => {
      compra("513", { estadoPago: "PAGADA", fechaPago: new Date(Date.UTC(2026, 11, 6, 13, 5)) });
      await importar().expect(200);
      compra("513", {
        cancelada: true,
        estadoPago: "ANULADA",
        fechaCancelacion: new Date(Date.UTC(2026, 11, 7, 10, 0)),
        fechaActualizacion: momento(),
      });
      await importar().expect(200);

      const fila = await filaDe("513");
      expect(fila.estado).toBe(EstadoCompraTiendanube.CANCELADA);
      const { body } = await e.obtener(fila.venta!.id).expect(200);
      expect(body.datos.estado).toBe("CANCELADA");
      expect(body.datos.comprobantes.map((c: { tipo: string }) => c.tipo)).toEqual([
        "TICKET",
        "NOTA_CREDITO",
      ]);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });

    it("una compra anulada antes de importarse no se registra como venta", async () => {
      compra("514", { estadoPago: "ANULADA" });
      await importar().expect(200);
      const fila = await filaDe("514");
      expect(fila.estado).toBe(EstadoCompraTiendanube.CANCELADA);
      expect(fila.venta).toBeNull();
    });

    it("la venta de la tienda no se cancela ni cambia su medio de pago desde el sistema", async () => {
      compra("515");
      await importar().expect(200);
      const ventaId = (await filaDe("515")).venta!.id;
      const cancelar = await con(
        request(contexto.app).post(`/api/ventas/${ventaId}/cancelar`),
      ).expect(409);
      expect(cancelar.body.code).toBe("VENTA_GESTIONADA_EN_LA_TIENDA");
      const medio = await con(
        request(contexto.app).post(`/api/ventas/${ventaId}/cambiar-medio-de-pago`),
      ).send({ medioPago: "EFECTIVO" });
      expect(medio.body.code).toBe("VENTA_GESTIONADA_EN_LA_TIENDA");
    });
  });

  describe("Compras con problema", () => {
    it("deja con problema la compra de un producto sin vínculo y la registra al reintentarla", async () => {
      compra("521", {
        lineas: [{ varianteId: "X9", nombre: "Jarra de vidrio", sku: null, precio: "4500.00", cantidad: 2 }],
      });
      const { body } = await importar().expect(200);
      expect(body.datos.conProblema).toBe(1);
      const fila = await filaDe("521");
      expect(fila).toMatchObject({
        estado: EstadoCompraTiendanube.CON_PROBLEMA,
        venta: null,
        motivo: "La compra incluye productos que no están vinculados con el sistema («Jarra de vidrio»).",
      });

      const fork = contexto.orm.em.fork();
      const vinculo = await fork.findOneOrFail(VarianteTiendanube, { idExterno: "V1" });
      vinculo.idExterno = "X9";
      await fork.flush();
      const { body: reintento } = await con(
        request(contexto.app).post(`/api/tiendanube/compras/${fila.id}/reintentar`),
      ).expect(200);
      expect(reintento.datos).toMatchObject({
        estado: "PENDIENTE_PAGO",
        motivo: null,
        venta: { estado: "PENDIENTE" },
      });
    });

    it("deja con problema la compra cuyo total no coincide con los productos y el envío", async () => {
      compra("522", { total: "9500.00" });
      await importar().expect(200);
      expect((await filaDe("522")).motivo).toBe(
        "El total cobrado por Tiendanube no coincide con los productos y el envío de la compra.",
      );
    });

    it("deja con problema la compra con una provincia que no se reconoce", async () => {
      compra("523", {
        retiro: false,
        direccion: {
          nombre: "Lucía Fernández",
          telefono: null,
          calle: "San Martín",
          numero: "1450",
          piso: null,
          codigoPostal: "2000",
          localidad: "Rosario",
          provincia: "Atlántida",
        },
      });
      await importar().expect(200);
      expect((await filaDe("523")).motivo).toBe(
        "La provincia de entrega «Atlántida» no se reconoce.",
      );
    });

    it("RNS-VMO-03: si el stock no alcanza al registrarse el pago, la venta sigue pendiente y la compra queda con problema", async () => {
      compra("524", {
        lineas: [{ varianteId: "V2", nombre: "Copa transparente", sku: null, precio: "4500.00", cantidad: 5 }],
        total: "22500.00",
      });
      await importar().expect(200);
      pagar("524");
      await importar().expect(200);
      const fila = await filaDe("524");
      expect(fila).toMatchObject({
        estado: EstadoCompraTiendanube.CON_PROBLEMA,
        motivo: "El stock disponible de «Copa de vino Rigolleau» no alcanza para registrar el pago.",
      });
      expect(fila.venta!.estado).toBe("PENDIENTE");
      expect(await e.disponible(e.variantes[1]!)).toBe(3);
    });

    it("descarta una compra con problema: cancela su venta pendiente y no la procesa más", async () => {
      compra("525", {
        lineas: [{ varianteId: "V2", nombre: "Copa transparente", sku: null, precio: "4500.00", cantidad: 5 }],
        total: "22500.00",
        estadoPago: "PAGADA",
        fechaPago: new Date(Date.UTC(2026, 11, 6, 13, 5)),
      });
      await importar().expect(200);
      const fila = await filaDe("525");
      const { body } = await con(
        request(contexto.app).post(`/api/tiendanube/compras/${fila.id}/descartar`),
      ).expect(200);
      expect(body.datos).toMatchObject({
        estado: "DESCARTADA",
        descartadaPor: "prueba",
        venta: { estado: "CANCELADA" },
      });

      await e.ajustar(e.variantes[1]!, 10);
      compra("525", { fechaActualizacion: momento() });
      await importar().expect(200);
      expect((await filaDe("525")).estado).toBe(EstadoCompraTiendanube.DESCARTADA);

      const segunda = await con(
        request(contexto.app).post(`/api/tiendanube/compras/${fila.id}/descartar`),
      ).expect(409);
      expect(segunda.body.code).toBe("TIENDANUBE_COMPRA_SIN_PROBLEMA");
    });
  });

  describe("Completar una compra con problema", () => {
    const preparar = (id: number) =>
      con(request(contexto.app).get(`/api/tiendanube/compras/${id}/para-completar`));
    const completar = (id: number, cuerpo: Record<string, unknown>) =>
      con(request(contexto.app).post(`/api/tiendanube/compras/${id}/completar`)).send(cuerpo);

    /** Compra de un producto que no está vinculado, con un documento inválido, que se envía a una provincia inexistente. */
    const conProblema = async () => {
      compra("1", {
        total: "10200.00",
        envio: "1200.00",
        retiro: false,
        comprador: { nombre: "Nicolás Pereyra", documento: "123", razonSocial: null },
        direccion: {
          nombre: "Nicolás Pereyra",
          telefono: "341 555-0100",
          calle: "Mendoza",
          numero: "812",
          piso: null,
          codigoPostal: "2000",
          localidad: "Rosario",
          provincia: "Atlántida",
        },
        lineas: [
          { varianteId: "V9", nombre: "Copa de vino", sku: "SIN-VINCULO", precio: "4500.00", cantidad: 2 },
        ],
      });
      await importar().expect(200);
      return filaDe("1");
    };
    const ENTREGA = {
      nombreDestinatario: "Nicolás Pereyra",
      telefonoContacto: null,
      direccion: {
        calle: "Mendoza",
        numero: "812",
        piso: null,
        departamento: null,
        codigoPostal: "2000",
        localidad: "Rosario",
        provincia: "SANTA_FE",
      },
    };

    it("propone la variante vinculada o la del mismo SKU y los datos que se reconocen", async () => {
      const fila = await conProblema();
      const sinPropuesta = (await preparar(fila.id).expect(200)).body.datos;
      expect(sinPropuesta).toMatchObject({
        pagada: false,
        total: 10200,
        totalEnvio: 1200,
        entrega: "ENVIO",
        lineas: [{ nombre: "Copa de vino", cantidad: 2, precioUnitario: 4500, origen: null, variante: null }],
        receptor: { razonSocial: "Nicolás Pereyra", cuit: null, numeroDocumento: null, documentoInformado: "123" },
        direccion: { calle: "Mendoza", provincia: null, provinciaInformada: "Atlántida" },
      });

      const stock = await con(request(contexto.app).get(`/api/stock?varianteIds=${e.variantes[0]}`)).expect(200);
      const linea = { nombre: "Copa", precio: "4500.00", cantidad: 1 };
      registrarCompraSimulada({
        id: "1",
        fechaActualizacion: momento(),
        lineas: [
          { ...linea, varianteId: null, sku: stock.body.datos[0].codigoSku },
          { ...linea, varianteId: "V2", sku: null },
        ],
      });
      const { lineas } = (await preparar(fila.id).expect(200)).body.datos;
      expect(lineas[0]).toMatchObject({ origen: "POR_SKU", variante: { varianteId: e.variantes[0], disponible: 10 } });
      expect(lineas[1]).toMatchObject({ origen: "VINCULADA", variante: { varianteId: e.variantes[1] } });
    });

    it("registra la venta con el importe cobrado, los datos corregidos y el pago informado, sin vincular el producto", async () => {
      const fila = await conProblema();
      pagar("1");
      const datos = (await preparar(fila.id).expect(200)).body.datos;
      expect(datos.pagada).toBe(true);
      const cuerpo = {
        fechaActualizacion: datos.fechaActualizacion,
        lineas: [{ varianteId: e.variantes[0] }],
        receptor: { razonSocial: "Nicolás Pereyra", condicionIva: "CONSUMIDOR_FINAL", tipoDocumento: "DNI", numeroDocumento: "30111222" },
      };
      const falta = await completar(fila.id, cuerpo).expect(409);
      expect(falta.body.code).toBe("TIENDANUBE_COMPRA_SIN_ENTREGA");

      const { body } = await completar(fila.id, { ...cuerpo, entrega: ENTREGA }).expect(200);
      expect(body.datos).toMatchObject({ estado: "PAGADA", motivo: null, venta: { estado: "COMPLETADA" } });
      const venta = (await e.obtener(body.datos.venta.id)).body.datos;
      expect(venta).toMatchObject({
        totalNeto: 10200,
        totalEnvio: 1200,
        cliente: "Nicolás Pereyra",
        entrega: { direccion: { provincia: "SANTA_FE" } },
      });
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      const vinculos = await contexto.orm.em.fork().count(VarianteTiendanube, { idExterno: "V9" });
      expect(vinculos).toBe(0);

      const otra = await completar(fila.id, { ...cuerpo, entrega: ENTREGA }).expect(409);
      expect(otra.body.code).toBe("TIENDANUBE_COMPRA_SIN_PROBLEMA");
    });

    it("rechaza la compra que cambió en Tiendanube, la que ya tiene venta y la variante inactiva", async () => {
      const fila = await conProblema();
      const datos = (await preparar(fila.id).expect(200)).body.datos;
      const cuerpo = {
        fechaActualizacion: datos.fechaActualizacion,
        lineas: [{ varianteId: e.variantes[0] }],
        entrega: ENTREGA,
      };
      await contexto.orm.em.fork().nativeUpdate(ProductoVariante, { id: e.variantes[0] }, { activo: false });
      const inactiva = await completar(fila.id, cuerpo).expect(409);
      expect(inactiva.body).toMatchObject({
        code: "VENTA_VARIANTE_INACTIVA",
        campos: { "lineas.0.varianteId": "VENTA_VARIANTE_INACTIVA" },
      });
      await contexto.orm.em.fork().nativeUpdate(ProductoVariante, { id: e.variantes[0] }, { activo: true });

      registrarCompraSimulada({ id: "1", fechaActualizacion: momento() });
      const cambio = await completar(fila.id, cuerpo).expect(409);
      expect(cambio.body.code).toBe("TIENDANUBE_COMPRA_MODIFICADA");

      // Pagada sin stock suficiente: tiene venta, que se edita
      compra("2", { lineas: [{ varianteId: "V1", nombre: "Copa", sku: null, precio: "900.00", cantidad: 10 }] });
      await importar().expect(200);
      await con(request(contexto.app).post("/api/ventas")).send({
        canal: "MOSTRADOR",
        medioPago: "EFECTIVO",
        lineas: [{ varianteId: e.variantes[0], cantidad: 1 }],
      }).expect(201);
      pagar("2");
      await importar().expect(200);
      const segunda = await filaDe("2");
      expect(segunda.estado).toBe(EstadoCompraTiendanube.CON_PROBLEMA);
      expect((await preparar(segunda.id).expect(409)).body.code).toBe("TIENDANUBE_COMPRA_CON_VENTA");

      // Se edita la venta y se reintenta la compra: la venta conserva lo que cobró la tienda
      await con(request(contexto.app).put(`/api/ventas/${segunda.venta!.id}`))
        .send({ version: 0, motivo: "Se acordó entregar menos unidades.", medioPago: "CREDITO", lineas: [{ varianteId: e.variantes[0], cantidad: 9 }] })
        .expect(200);
      const { body } = await con(request(contexto.app).post(`/api/tiendanube/compras/${segunda.id}/reintentar`)).expect(200);
      expect(body.datos.estado).toBe("PAGADA");
      const venta = (await e.obtener(segunda.venta!.id)).body.datos;
      expect(venta).toMatchObject({ estado: "COMPLETADA", totalNeto: 8100, cobrado: 9000, diferenciaDeCobro: -900 });
      const medio = await con(request(contexto.app).put(`/api/ventas/${venta.id}`))
        .send({ version: 1, motivo: "Corrección", medioPago: "EFECTIVO", lineas: [{ varianteId: e.variantes[0], cantidad: 9 }] })
        .expect(409);
      expect(medio.body.code).toBe("VENTA_MEDIO_DE_PAGO_FIJO");
    });
  });

  describe("Compra que cambia en Tiendanube después de registrarse", () => {
    it("no modifica la venta y conserva la fecha del cambio; el pago no es un cambio", async () => {
      compra("1");
      await importar().expect(200);
      pagar("1");
      await importar().expect(200);
      expect((await filaDe("1")).fechaCambioEnTienda).toBeNull();

      const cambiada = registrarCompraSimulada({
        id: "1",
        fechaActualizacion: momento(),
        total: "13500.00",
        lineas: [{ varianteId: "V1", nombre: "Copa de vino", sku: null, precio: "4500.00", cantidad: 3 }],
      });
      await importar().expect(200);
      const fila = await filaDe("1");
      expect(fila.fechaCambioEnTienda).toEqual(cambiada.fechaActualizacion);
      const { body } = await con(request(contexto.app).get(`/api/tiendanube/compras/venta/${fila.venta!.id}`)).expect(200);
      expect(body.datos.fechaCambioEnTienda).toBe(cambiada.fechaActualizacion.toISOString());
      expect((await e.obtener(fila.venta!.id)).body.datos).toMatchObject({ totalNeto: 9000, unidades: 2 });
    });
  });

  describe("Consulta", () => {
    it("lista las compras con filtros e informa la cantidad en cada estado", async () => {
      compra("531");
      compra("532", { lineas: [{ varianteId: "X9", nombre: "Jarra", sku: null, precio: "9000.00", cantidad: 1 }] });
      await importar().expect(200);

      const { body } = await con(
        request(contexto.app).get("/api/tiendanube/compras?estado=CON_PROBLEMA"),
      ).expect(200);
      expect(body.total).toBe(1);
      expect(body.datos[0]).toMatchObject({
        numero: "10532",
        estado: "CON_PROBLEMA",
        venta: null,
        url: "https://tienda-simulada.test/admin/orders/532",
      });

      const busqueda = await con(
        request(contexto.app).get("/api/tiendanube/compras?q=10531"),
      ).expect(200);
      expect(busqueda.body.datos.map((c: { numero: string }) => c.numero)).toEqual(["10531"]);

      const { body: sincronizacion } = await con(
        request(contexto.app).get("/api/tiendanube/sincronizacion"),
      ).expect(200);
      expect(sincronizacion.datos.conteosCompras).toEqual({
        todas: 2,
        pendientes: 1,
        pagadas: 0,
        conProblema: 1,
        canceladas: 0,
        descartadas: 0,
      });
      expect(sincronizacion.datos.ultimaImportacion).not.toBeNull();
    });

    it("informa la compra de la tienda que registró una venta", async () => {
      compra("533");
      await importar().expect(200);
      const ventaId = (await filaDe("533")).venta!.id;
      const { body } = await con(
        request(contexto.app).get(`/api/tiendanube/compras/venta/${ventaId}`),
      ).expect(200);
      expect(body.datos).toMatchObject({
        numero: "10533",
        venta: { id: ventaId, numero: `V-${String(ventaId).padStart(5, "0")}` },
      });

      const { body: mostrador } = await e.registrar().expect(201);
      const { body: ninguna } = await con(
        request(contexto.app).get(`/api/tiendanube/compras/venta/${mostrador.datos.id}`),
      ).expect(200);
      expect(ninguna.datos).toBeNull();
    });

    it("las ventas de la tienda se consultan con el permiso de ventas y se importan con el de registrarlas", async () => {
      const fork = contexto.orm.em.fork();
      const usuario = await fork.findOneOrFail(
        Usuario,
        { nombreUsuario: "prueba" },
        { populate: ["rol"] },
      );
      const rol = usuario.rol as Rol;
      rol.permisos = ["ventas:leer", "ventas:registrar"];
      await fork.flush();
      await con(request(contexto.app).get("/api/tiendanube/compras")).expect(200);
      await con(request(contexto.app).get("/api/tiendanube/conexion")).expect(200);
      await importar().expect(200);

      rol.permisos = ["ventas:leer"];
      await fork.flush();
      await importar().expect(403);
      await con(
        request(contexto.app).post("/api/tiendanube/compras/1/reintentar"),
      ).expect(403);

      rol.permisos = ["stock:leer"];
      await fork.flush();
      await con(request(contexto.app).get("/api/tiendanube/compras")).expect(403);
    });

    it("exige el permiso de cancelar ventas para descartar una compra", async () => {
      const fork = contexto.orm.em.fork();
      const usuario = await fork.findOneOrFail(
        Usuario,
        { nombreUsuario: "prueba" },
        { populate: ["rol"] },
      );
      const rol = usuario.rol as Rol;
      rol.permisos = rol.permisos.filter((p) => p !== "ventas:cancelar");
      await fork.flush();
      await con(
        request(contexto.app).post("/api/tiendanube/compras/1/descartar"),
      ).expect(403);
    });
  });

  describe("Seguimiento de la entrega", () => {
    const DIRECCION = {
      nombre: "Lucía Fernández",
      telefono: null,
      calle: "San Martín",
      numero: "1450",
      piso: null,
      codigoPostal: "2000",
      localidad: "Rosario",
      provincia: "Santa Fe",
    };
    const BULTO = { pesoKg: 1.2, largoCm: 30, anchoCm: 20, altoCm: 15, valorDeclarado: 9000 };
    const pagada = { estadoPago: "PAGADA" as const, fechaPago: new Date(Date.UTC(2026, 11, 6, 13, 5)) };

    const accionCompra = (id: number, accion: string) =>
      con(request(contexto.app).post(`/api/tiendanube/compras/${id}/${accion}`));
    const accionPedido = (id: number, accion: string, cuerpo: object = {}) =>
      con(request(contexto.app).post(`/api/pedidos/${id}/${accion}`)).send(cuerpo);
    const seguimiento = async (ventaId: number) =>
      (await con(request(contexto.app).get(`/api/tiendanube/compras/venta/${ventaId}`)).expect(200)).body.datos
        .seguimiento;
    const avisosRecibidos = () => tiendaSimulada().avisos.map((a) => a.tipo);

    /** Importa una compra pagada con envío y devuelve su fila y el id de su pedido. */
    const conEnvio = async (id: string) => {
      compra(id, { retiro: false, direccion: DIRECCION, ...pagada });
      await importar().expect(200);
      const fila = await filaDe(id);
      const pedido = await contexto.orm.em.fork().findOneOrFail(Pedido, { venta: fila.venta!.id });
      return { fila, pedidoId: pedido.id };
    };

    it("RNS-VENTA-05: la venta pagada que se retira en el local queda completada hasta el retiro", async () => {
      compra("601", pagada);
      await importar().expect(200);
      const fila = await filaDe("601");
      expect(fila.venta!.estado).toBe("COMPLETADA");
      expect(await seguimiento(fila.venta!.id)).toMatchObject({
        entrega: "POR_PREPARAR",
        avisos: "SIN_AVISOS",
        pedidoId: null,
      });
    });

    it("informa a Tiendanube la compra lista para retirar y su retiro, que entrega la venta", async () => {
      compra("602", pagada);
      await importar().expect(200);
      const fila = await filaDe("602");
      const arrepentimiento = async () => (await e.obtener(fila.venta!.id).expect(200)).body.datos.arrepentimiento;
      // El plazo de arrepentimiento corre desde el retiro: hasta entonces, está vigente y sin fecha
      expect(await arrepentimiento()).toMatchObject({ hasta: null, vigente: true });

      const lista = await accionCompra(fila.id, "lista-para-retirar").expect(200);
      expect(lista.body.datos.seguimiento).toMatchObject({
        entrega: "LISTA_PARA_RETIRAR",
        avisos: "PENDIENTE",
        listaParaRetirarPor: "prueba",
        pendiente: { tipo: "LISTO_PARA_RETIRAR" },
      });
      expect((await accionCompra(fila.id, "lista-para-retirar").expect(409)).body.code).toBe(
        "TIENDANUBE_LISTA_PARA_RETIRAR",
      );
      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(tiendaSimulada().envios.get("602")).toBe("READY_FOR_PICKUP");
      expect(await seguimiento(fila.venta!.id)).toMatchObject({
        avisos: "INFORMADO",
        estadoEnTienda: "READY_FOR_PICKUP",
      });

      const retiro = await accionCompra(fila.id, "retiro").expect(200);
      expect(retiro.body.datos).toMatchObject({
        venta: { estado: "ENTREGADA" },
        seguimiento: { entrega: "RETIRADO", retiroRegistradoPor: "prueba" },
      });
      expect(await arrepentimiento()).toMatchObject({ hasta: expect.any(String), vigente: true });
      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(tiendaSimulada().envios.get("602")).toBe("DELIVERED");
      expect(avisosRecibidos()).toEqual(["LISTO_PARA_RETIRAR", "RETIRADO"]);
      expect((await accionCompra(fila.id, "retiro").expect(409)).body.code).toBe(
        "TIENDANUBE_RETIRO_NO_DISPONIBLE",
      );
    });

    it("no registra como retiro una compra con envío ni el retiro de una compra sin pagar", async () => {
      const { fila } = await conEnvio("603");
      expect((await accionCompra(fila.id, "retiro").expect(409)).body.code).toBe("TIENDANUBE_COMPRA_SIN_RETIRO");
      compra("604");
      await importar().expect(200);
      const pendiente = await filaDe("604");
      expect((await accionCompra(pendiente.id, "retiro").expect(409)).body.code).toBe(
        "TIENDANUBE_RETIRO_NO_DISPONIBLE",
      );
    });

    it("informa la preparación, el despacho con su código y la entrega del pedido", async () => {
      const { fila, pedidoId } = await conEnvio("605");
      expect(await seguimiento(fila.venta!.id)).toMatchObject({ entrega: "POR_PREPARAR", pedidoId });

      await con(request(contexto.app).put(`/api/pedidos/${pedidoId}/bultos`)).send({ bultos: [BULTO] }).expect(200);
      await accionPedido(pedidoId, "preparar").expect(200);
      await accionPedido(pedidoId, "despachar", {
        operadorLogistico: "ANDREANI",
        codigoSeguimiento: "AND-000123",
      }).expect(200);
      expect(await seguimiento(fila.venta!.id)).toMatchObject({
        entrega: "DESPACHADO",
        avisos: "PENDIENTE",
        pendiente: { tipo: "PREPARADO" },
      });

      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(tiendaSimulada().avisos).toEqual([
        expect.objectContaining({ tipo: "PREPARADO", codigoSeguimiento: null }),
        expect.objectContaining({ tipo: "DESPACHADO", codigoSeguimiento: "AND-000123" }),
      ]);
      expect(await seguimiento(fila.venta!.id)).toMatchObject({
        avisos: "INFORMADO",
        estadoEnTienda: "DISPATCHED",
        codigoInformado: "AND-000123",
        operadorLogistico: "ANDREANI",
      });

      await accionPedido(pedidoId, "entregar").expect(200);
      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(avisosRecibidos()).toEqual(["PREPARADO", "DESPACHADO", "ENTREGADO"]);
      expect(tiendaSimulada().envios.get("605")).toBe("DELIVERED");
      expect(await seguimiento(fila.venta!.id)).toMatchObject({ entrega: "ENTREGADO", avisos: "INFORMADO" });
    });

    it("una falla de Tiendanube no impide el despacho: el aviso conserva el motivo y se informa al reintentarlo", async () => {
      const { fila, pedidoId } = await conEnvio("606");
      await con(request(contexto.app).put(`/api/pedidos/${pedidoId}/bultos`)).send({ bultos: [BULTO] }).expect(200);
      await accionPedido(pedidoId, "preparar").expect(200);
      const informar = vi
        .spyOn(tiendanubeSimulado, "informarEnvio")
        .mockRejectedValueOnce(new TiendanubeNoDisponible("Sin respuesta"));
      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(informar).toHaveBeenCalledTimes(1);
      expect(await seguimiento(fila.venta!.id)).toMatchObject({
        entrega: "PREPARADO",
        avisos: "NO_INFORMADO",
        motivo: "Tiendanube no respondió.",
        pendiente: { tipo: "PREPARADO" },
      });
      // El próximo intento espera: otro ciclo inmediato no lo repite
      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(informar).toHaveBeenCalledTimes(1);

      const { body } = await accionCompra(fila.id, "informar-envio").expect(200);
      expect(body.datos.seguimiento).toMatchObject({ avisos: "INFORMADO", motivo: null, estadoEnTienda: "PACKED" });
      expect((await accionCompra(fila.id, "informar-envio").expect(409)).body.code).toBe(
        "TIENDANUBE_SIN_AVISOS_PENDIENTES",
      );
    });

    it("sin el permiso de envíos de la tienda, los avisos quedan pendientes con su motivo", async () => {
      const fork = contexto.orm.em.fork();
      const conexion = await fork.findOneOrFail(ConexionTiendanube, { id: { $gt: 0 } });
      conexion.permisos = conexion.permisos
        .split(",")
        .filter((p) => p !== "write_fulfillment_orders")
        .join(",");
      await fork.flush();
      const { fila, pedidoId } = await conEnvio("607");
      await con(request(contexto.app).put(`/api/pedidos/${pedidoId}/bultos`)).send({ bultos: [BULTO] }).expect(200);
      await accionPedido(pedidoId, "preparar").expect(200);
      await contexto.enContexto(() => sincronizacionService.ciclo());
      expect(tiendaSimulada().avisos).toEqual([]);
      const actual = await seguimiento(fila.venta!.id);
      expect(actual).toMatchObject({ entrega: "PREPARADO", avisos: "NO_INFORMADO" });
      expect(actual.motivo).toContain("permiso");
      expect((await accionCompra(fila.id, "informar-envio").expect(409)).body.code).toBe(
        "TIENDANUBE_SIN_PERMISO_ENVIOS",
      );
    });
  });

});

describe("Lectura de las compras en la API de Tiendanube", () => {
  const acceso = {
    tiendaId: "123",
    token: "token-de-prueba",
    userAgent: "ERP del bazar (sistemas@bazar.test)",
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Envío de una orden, con la forma en que lo informa la API 2025-03. */
  const envio = (type: string, shippable: boolean, costo?: number) => ({
    id: "01M9",
    shipping: {
      type,
      extras: { shippable },
      ...(costo === undefined
        ? {}
        : { consumer_cost: { value: costo, currency: "ARS" } }),
    },
  });
  const orden = (cambios: Record<string, unknown>) => ({
    id: 102,
    number: 102,
    status: "open",
    payment_status: "pending",
    created_at: "2026-12-12T19:50:55+0000",
    updated_at: "2026-12-12T19:50:55+0000",
    subtotal: "5.00",
    discount: "0.25",
    discount_coupon: null,
    discount_gateway: "0.25",
    promotional_discount: { total_discount_amount: "0.00" },
    total: "2504.75",
    fulfillments: [envio("ship", true)],
    products: [{ variant_id: 101, name: "Copa", price: "5.00", quantity: 1 }],
    ...cambios,
  });
  const responder = (...cuerpos: unknown[]) => {
    const fetch = vi.spyOn(globalThis, "fetch");
    for (const cuerpo of cuerpos)
      fetch.mockResolvedValueOnce(
        new Response(JSON.stringify(cuerpo), { status: 200 }),
      );
    return fetch;
  };
  const leer = () =>
    tiendanubeApi.listarCompras(acceso, new Date("2026-12-12T00:00:00Z"));

  it("obtiene el envío de una compra con descuento por el medio de pago", async () => {
    const fetch = responder([orden({})]);
    const [compra] = await leer();
    expect(compra).toMatchObject({ envio: "2500.00", total: "2504.75", retiro: false });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reconoce el retiro en el local y lo distingue del punto de retiro de un transportista", async () => {
    const punto = orden({ id: 2, fulfillments: [envio("pickup", true)] });
    responder(
      [
      orden({ id: 1, total: "4.75", fulfillments: [envio("pickup", false)] }),
      punto,
      orden({ id: 3, total: "4.75", fulfillments: [envio("non-shippable", false)] }),
      orden({ id: 4, fulfillments: [envio("pickup", false), envio("ship", true)] }),
      ],
      punto,
    );
    expect((await leer()).map((c) => [c.id, c.retiro, c.envio])).toEqual([
      ["1", true, "0.00"],
      ["2", false, "2500.00"],
      ["3", true, "0.00"],
      ["4", false, "2500.00"],
    ]);
  });

  it("entrega en la dirección del punto de retiro de un transportista, que informa el detalle", async () => {
    const enPunto = orden({
      shipping_address: { name: "Lucía Fernández", phone: "341 555-0142", address: "", city: "Rosario", province: "Santa Fe", zipcode: "2000" },
      fulfillments: [envio("pickup", true)],
    });
    const detallado = envio("pickup", true, 2500);
    const fetch = responder([enPunto], {
      ...enPunto,
      fulfillments: [
        {
          ...detallado,
          shipping: {
            ...detallado.shipping,
            pickup_details: {
              location_id: "S2000",
              name: "Correo Argentino · Rosario Centro",
              address: { street: "Córdoba", number: "721", floor: null, locality: "Centro", city: "Rosario", zipcode: "2000", province: { code: "S", name: "Santa Fe" } },
            },
          },
        },
      ],
    });
    const [compra] = await leer();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(compra).toMatchObject({
      retiro: false,
      envio: "2500.00",
      direccion: {
        nombre: "Lucía Fernández",
        telefono: "341 555-0142",
        calle: "Córdoba",
        numero: "721",
        piso: null,
        codigoPostal: "2000",
        localidad: "Rosario",
        provincia: "Santa Fe",
      },
    });
  });

  it("con un cupón toma el costo del envío del detalle de la compra", async () => {
    // Cupón de envío gratis: descuenta los 2500 del envío y no de los productos
    const conCupon = { subtotal: "3000.00", discount: "2500.00", discount_coupon: "2500.00", discount_gateway: "0.00", total: "3000.00" };
    const fetch = responder(
      [orden(conCupon)],
      orden({ ...conCupon, fulfillments: [envio("ship", true, 0)] }),
    );
    const [compra] = await leer();
    expect(String(fetch.mock.calls[1]![0])).toBe(
      "https://api.tiendanube.com/2025-03/123/orders/102?aggregates=fulfillment_orders",
    );
    expect(compra).toMatchObject({ envio: "0.00", total: "3000.00" });
  });

  it("lee las órdenes modificadas desde un instante y las convierte en compras", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: 450789469,
            number: 1050,
            status: "open",
            payment_status: "paid",
            created_at: "2026-12-06T11:05:00+0000",
            updated_at: "2026-12-06T11:20:00+0000",
            paid_at: "2026-12-06T11:10:00+0000",
            cancelled_at: null,
            total: "10200.00",
            subtotal: "9000.00",
            discount: "0.00",
            gateway_name: "Mercado Pago",
            payment_details: { method: "credit_card" },
            contact_name: "Lucía Fernández",
            contact_identification: "30.111.222",
            billing_business_name: null,
            fulfillments: [envio("ship", true)],
            shipping_address: {
              name: "Lucía Fernández",
              phone: "+54 341 555-0142",
              address: "San Martín",
              number: "1450",
              floor: "3B",
              locality: "Centro",
              city: "Rosario",
              province: "Santa Fe",
              zipcode: "2000",
            },
            products: [
              { variant_id: 101, name: "Copa de vino (Ámbar)", sku: "CRI-077-01", price: "4500.00", quantity: "2" },
            ],
          },
        ]),
        { status: 200 },
      ),
    );
    const [compra] = await tiendanubeApi.listarCompras(
      acceso,
      new Date("2026-12-06T00:00:00Z"),
    );
    expect(String(fetch.mock.calls[0]![0])).toBe(
      "https://api.tiendanube.com/2025-03/123/orders?status=any&aggregates=fulfillment_orders&updated_at_min=2026-12-06T00%3A00%3A00.000Z&per_page=200",
    );
    expect(compra).toEqual({
      id: "450789469",
      numero: "1050",
      cancelada: false,
      estadoPago: "PAGADA",
      fechaCreacion: new Date("2026-12-06T11:05:00Z"),
      fechaActualizacion: new Date("2026-12-06T11:20:00Z"),
      fechaPago: new Date("2026-12-06T11:10:00Z"),
      fechaCancelacion: null,
      total: "10200.00",
      envio: "1200.00",
      metodoPago: "credit_card",
      nombreMedioPago: "Mercado Pago",
      comprador: { nombre: "Lucía Fernández", documento: "30111222", razonSocial: null },
      retiro: false,
      direccion: {
        nombre: "Lucía Fernández",
        telefono: "+54 341 555-0142",
        calle: "San Martín",
        numero: "1450",
        piso: "3B",
        codigoPostal: "2000",
        localidad: "Rosario",
        provincia: "Santa Fe",
      },
      lineas: [
        { varianteId: "101", nombre: "Copa de vino (Ámbar)", sku: "CRI-077-01", precio: "4500.00", cantidad: 2 },
      ],
    });
  });

  it("responde nulo si la compra no existe", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Not found", { status: 404 }),
    );
    await expect(tiendanubeApi.obtenerCompra(acceso, "9")).resolves.toBeNull();
  });

  describe("Avisos de entrega", () => {
    const fecha = new Date("2026-12-20T15:00:00Z");
    const solicitud = (fetch: ReturnType<typeof responder>, indice: number) => {
      const [url, opciones] = fetch.mock.calls[indice]!;
      return {
        url: String(url),
        metodo: (opciones as RequestInit).method,
        cuerpo: JSON.parse(String((opciones as RequestInit).body)),
      };
    };

    it("despacha cada orden de envío de la compra con su código de seguimiento y avisa al comprador", async () => {
      const fetch = responder(
        orden({ fulfillments: [{ id: "FO1", status: "PACKED" }, { id: "FO2", status: "UNPACKED" }] }),
        { id: "FO1", status: "DISPATCHED" },
        { id: "FO2", status: "DISPATCHED" },
      );
      const estado = await tiendanubeApi.informarEnvio(acceso, "102", {
        tipo: "DESPACHADO",
        codigoSeguimiento: "AND-000123",
        fecha,
      });
      expect(estado).toBe("DISPATCHED");
      expect(fetch).toHaveBeenCalledTimes(3);
      for (const [indice, fo] of [[1, "FO1"], [2, "FO2"]] as const) {
        expect(solicitud(fetch, indice)).toEqual({
          url: expect.stringContaining(`/orders/102/fulfillment-orders/${fo}`),
          metodo: "PATCH",
          cuerpo: { status: "DISPATCHED", tracking_info: { code: "AND-000123", notify_customer: true } },
        });
      }
    });

    it("informa la entrega como evento de seguimiento y despacha antes la orden que no se despachó", async () => {
      const fetch = responder(orden({ fulfillments: [{ id: "FO1", status: "PACKED" }] }), {}, {});
      const estado = await tiendanubeApi.informarEnvio(acceso, "102", {
        tipo: "ENTREGADO",
        codigoSeguimiento: null,
        fecha,
      });
      expect(estado).toBe("DELIVERED");
      expect(solicitud(fetch, 1)).toMatchObject({ metodo: "PATCH", cuerpo: { status: "DISPATCHED" } });
      expect(solicitud(fetch, 2)).toEqual({
        url: expect.stringContaining("/fulfillment-orders/FO1/tracking-events"),
        metodo: "POST",
        cuerpo: { status: "delivered", happened_at: "2026-12-20T15:00:00.000Z" },
      });
    });

    it("no repite un aviso sobre una orden de envío entregada ni retrocede su estado", async () => {
      const fetch = responder(orden({ fulfillments: [{ id: "FO1", status: "DELIVERED" }] }));
      await expect(
        tiendanubeApi.informarEnvio(acceso, "102", { tipo: "PREPARADO", codigoSeguimiento: null, fecha }),
      ).resolves.toBe("DELIVERED");
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("rechaza el aviso de una compra sin órdenes de envío", async () => {
      responder(orden({ fulfillments: [] }));
      await expect(
        tiendanubeApi.informarEnvio(acceso, "102", { tipo: "PREPARADO", codigoSeguimiento: null, fecha }),
      ).rejects.toThrow("La compra no tiene órdenes de envío en Tiendanube.");
    });
  });
});
