import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { ProductoPrecio } from '../src/modules/productos/producto-precio.entity';
import { Producto, TipoProducto } from '../src/modules/productos/producto.entity';
import { toleranciasEfectivas } from '../src/modules/productos/productos.tolerancias';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { StockDisponible } from '../src/modules/stock/stock-disponible.entity';
import { usarContextoDePrueba } from './apoyo/contexto';
import { sesionCon } from './apoyo/datos';

const RUTA = '/api/productos';

describe('Tolerancias efectivas de un producto', () => {
  const base = { toleranciaPrecioPorcentaje: 5, toleranciaCantidadPorcentaje: 10 };
  const propias = { usaToleranciaBase: false, toleranciaPrecioPorcentaje: 2.5, toleranciaCantidadPorcentaje: 0 };
  const conBase = { usaToleranciaBase: true, toleranciaPrecioPorcentaje: null, toleranciaCantidadPorcentaje: null };

  it('un bien con la tolerancia base usa las generales', () => {
    expect(toleranciasEfectivas({ tipo: TipoProducto.BIEN, ...conBase }, base)).toEqual({ precio: 5, cantidad: 10 });
  });

  it('un bien sin la tolerancia base usa las propias, también cuando son 0', () => {
    expect(toleranciasEfectivas({ tipo: TipoProducto.BIEN, ...propias }, base)).toEqual({ precio: 2.5, cantidad: 0 });
  });

  it('en un servicio la tolerancia de cantidad es 0, con las propias o con las generales', () => {
    const servicio = { tipo: TipoProducto.SERVICIO, toleranciaCantidadPorcentaje: 0 };
    expect(toleranciasEfectivas({ ...conBase, ...servicio }, base)).toEqual({ precio: 5, cantidad: 0 });
    expect(toleranciasEfectivas({ ...propias, ...servicio, toleranciaPrecioPorcentaje: 7 }, base)).toEqual({
      precio: 7,
      cantidad: 0,
    });
  });

  it('falla si un producto con tolerancias propias no tiene alguna', () => {
    expect(() =>
      toleranciasEfectivas({ tipo: TipoProducto.BIEN, ...propias, toleranciaPrecioPorcentaje: null }, base),
    ).toThrow();
  });
});

describe('Tipo y tolerancias de los productos', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let categoriaId: number;
  let proveedorId: number;

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, [
      'productos:leer',
      'productos:editar',
      'precios:editar',
      'stock:leer',
      'stock:ajustar',
    ]);
    const em = contexto.orm.em.fork();
    const categoria = em.create(Categoria, { nombre: 'Fletes', descripcion: 'Servicios de transporte.', padre: null });
    const proveedor = em.create(Proveedor, {
      razonSocial: 'Transportes del Sur S.A.',
      cuit: '30712345671',
      email: 'fletes@transportes.test',
      telefono: '011 4000-1234',
      plazoEntregaDias: 2,
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      montoMinimoCompra: 0,
    } as never);
    await em.flush();
    categoriaId = categoria.id;
    proveedorId = proveedor.id;
  });

  const conBase = { usaToleranciaBase: true, toleranciaPrecioPorcentaje: null, toleranciaCantidadPorcentaje: null };

  function datosBien(cambios: Record<string, unknown> = {}) {
    return {
      tipo: 'BIEN',
      nombre: 'Vaso de vidrio',
      descripcion: 'Vaso de vidrio templado.',
      stockMinimo: 10,
      codigoInterno: 'BAZ-001',
      pesoUnitario: 0.25,
      tamanioPorCapacidad: false,
      categoriaId,
      proveedorIds: [proveedorId],
      precio: 4500,
      costo: 2100,
      ...conBase,
      variantes: [
        { color: 'Azul', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
        { color: 'Verde', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
      ],
      ...cambios,
    };
  }

  function datosServicio(cambios: Record<string, unknown> = {}) {
    return {
      tipo: 'SERVICIO',
      nombre: 'Flete a domicilio',
      descripcion: 'Traslado de mercadería desde el depósito del proveedor.',
      codigoInterno: 'fle-001',
      categoriaId,
      proveedorIds: [proveedorId],
      costo: 15000,
      ...conBase,
      ...cambios,
    };
  }

  const crear = (body: Record<string, unknown>) => request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const editar = (id: number, body: Record<string, unknown>) =>
    request(contexto.app).put(`${RUTA}/${id}`).set('Cookie', cookie).send(body);
  const obtener = (id: number) => request(contexto.app).get(`${RUTA}/${id}`).set('Cookie', cookie);
  const consultar = (ruta: string) => request(contexto.app).get(ruta).set('Cookie', cookie);

  interface Detalle {
    id: number;
    variantes: { id: number; color: string | null; material: string | null; tamanio: string | null }[];
    [clave: string]: unknown;
  }

  const crearBien = async (cambios: Record<string, unknown> = {}) =>
    (await crear(datosBien(cambios)).expect(201)).body.datos as Detalle;
  const crearServicio = async (cambios: Record<string, unknown> = {}) =>
    (await crear(datosServicio(cambios)).expect(201)).body.datos as Detalle;

  /** Formulario de edición a partir del detalle. */
  function edicion(p: Detalle, cambios: Record<string, unknown> = {}) {
    return {
      nombre: p['nombre'],
      descripcion: p['descripcion'],
      stockMinimo: p['stockMinimo'],
      pesoUnitario: p['pesoUnitario'],
      tamanioPorCapacidad: p['tamanioPorCapacidad'],
      categoriaId: p['categoriaId'],
      proveedorIds: (p['proveedores'] as { id: number }[]).map((proveedor) => proveedor.id),
      usaToleranciaBase: p['usaToleranciaBase'],
      toleranciaPrecioPorcentaje: p['toleranciaPrecioPorcentaje'],
      toleranciaCantidadPorcentaje: p['toleranciaCantidadPorcentaje'],
      variantes: p.variantes.map(({ id, color, material, tamanio }) => ({
        id,
        color,
        material,
        tamanio,
        altoCm: null,
        anchoCm: null,
        largoCm: null,
      })),
      ...cambios,
    };
  }

  describe('Alta por tipo', () => {
    it('crea un bien con su tipo, la tolerancia base y el stock de cada variante', async () => {
      const bien = await crearBien();
      expect(bien).toMatchObject({
        tipo: 'BIEN',
        precio: 4500,
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        toleranciaCantidadPorcentaje: null,
      });
      expect(await contexto.orm.em.fork().count(StockDisponible, {})).toBe(2);
    });

    it('crea un servicio con una sola variante, cuyo SKU es el código interno, sin stock ni precio de venta', async () => {
      const servicio = await crearServicio();
      expect(servicio).toMatchObject({
        tipo: 'SERVICIO',
        codigoInterno: 'FLE-001',
        stockMinimo: 0,
        pesoUnitario: null,
        tamanioPorCapacidad: false,
        precio: null,
        precioVigente: null,
        costoVigente: { valor: 15000 },
        stockDisponible: 0,
        cantidadVariantes: 1,
      });
      expect(servicio.variantes).toEqual([
        expect.objectContaining({ codigoSku: 'FLE-001', esPrincipal: true, color: null, material: null, tamanio: null }),
      ]);
      const em = contexto.orm.em.fork();
      expect(await em.count(StockDisponible, {})).toBe(0);
      expect(await em.count(ProductoPrecio, {})).toBe(0);
    });

    it('exige el tipo y rechaza uno que no existe', async () => {
      const { tipo: _tipo, ...sinTipo } = datosBien();
      expect((await crear(sinTipo).expect(400)).body.campos).toEqual({ tipo: 'REQUERIDO' });
      expect((await crear(datosBien({ tipo: 'OTRO' })).expect(400)).body.campos).toEqual({ tipo: 'VALOR_NO_PERMITIDO' });
    });

    it('rechaza en el alta de un servicio los datos de un bien: precio, variantes, stock mínimo, peso y capacidad', async () => {
      const { body } = await crear(
        datosServicio({
          precio: 4500,
          variantes: [],
          stockMinimo: 0,
          pesoUnitario: null,
          tamanioPorCapacidad: false,
        }),
      ).expect(400);
      expect(body.campos).toEqual({
        precio: 'CAMPO_NO_PERMITIDO',
        variantes: 'CAMPO_NO_PERMITIDO',
        stockMinimo: 'CAMPO_NO_PERMITIDO',
        pesoUnitario: 'CAMPO_NO_PERMITIDO',
        tamanioPorCapacidad: 'CAMPO_NO_PERMITIDO',
      });
    });

    it('RNS-STK-11: el SKU de un servicio no repite el de otra variante, y el error apunta al código interno', async () => {
      await crearBien();
      const { body } = await crear(datosServicio({ codigoInterno: 'BAZ-001-AZU' })).expect(409);
      expect(body).toMatchObject({ code: 'PRODUCTO_SKU_DUPLICADO', campos: { codigoInterno: 'PRODUCTO_SKU_DUPLICADO' } });
    });
  });

  describe('Reglas del servicio', () => {
    it('no admite un precio de venta, pero sí costos', async () => {
      const servicio = await crearServicio();
      const desde = new Date(Date.now() + 86_400_000).toISOString();
      const precio = await request(contexto.app)
        .post(`${RUTA}/${servicio.id}/precios`)
        .set('Cookie', cookie)
        .send({ valor: 20000, desde })
        .expect(409);
      expect(precio.body.code).toBe('PRODUCTO_SERVICIO_SIN_PRECIO');
      await request(contexto.app)
        .post(`${RUTA}/${servicio.id}/costos`)
        .set('Cookie', cookie)
        .send({ valor: 16000, desde })
        .expect(200);
    });

    it('RNS-STK-03: un servicio se activa sin fotos; un bien sin foto principal, no', async () => {
      const servicio = await crearServicio();
      const bien = await crearBien();
      const activado = await request(contexto.app).post(`${RUTA}/${servicio.id}/activar`).set('Cookie', cookie).expect(200);
      expect(activado.body.datos).toMatchObject({ activo: true, variantes: [expect.objectContaining({ activo: true })] });
      const rechazado = await request(contexto.app).post(`${RUTA}/${bien.id}/activar`).set('Cookie', cookie).expect(409);
      expect(rechazado.body.code).toBe('PRODUCTO_SIN_FOTO_PRINCIPAL');
    });

    it('RNS-STK-03: un servicio activo sigue activo al eliminar la última foto de su variante principal', async () => {
      const servicio = await crearServicio();
      await request(contexto.app).post(`${RUTA}/${servicio.id}/activar`).set('Cookie', cookie).expect(200);
      const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png')]);
      const subida = await request(contexto.app)
        .post(`${RUTA}/${servicio.id}/variantes/${servicio.variantes[0]!.id}/fotos`)
        .set('Cookie', cookie)
        .set('Content-Type', 'image/png')
        .send(png)
        .expect(201);
      const fotoId = subida.body.datos.variantes[0].fotos[0].id;
      const { body } = await request(contexto.app)
        .delete(`${RUTA}/${servicio.id}/fotos/${fotoId}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(body.datos).toMatchObject({ activo: true, fotoPrincipal: null });
    });

    it('no figura en la consulta de stock, en su resumen ni en el filtro de stock de productos', async () => {
      const bien = await crearBien();
      const servicio = await crearServicio();

      const stock = await consultar('/api/stock').expect(200);
      expect(stock.body.total).toBe(2);
      expect(stock.body.datos.every((fila: { productoId: number }) => fila.productoId === bien.id)).toBe(true);
      expect((await consultar('/api/stock?q=FLE').expect(200)).body.total).toBe(0);
      expect((await consultar('/api/stock?nivel=SIN_STOCK').expect(200)).body.total).toBe(2);

      const resumen = await consultar('/api/stock/resumen').expect(200);
      expect(resumen.body.datos).toEqual({ variantes: 2, productos: 1, sinStock: 2, bajoMinimo: 0 });

      const sinStock = await consultar(`${RUTA}?incluirInactivos=true&stock=SIN_STOCK`).expect(200);
      expect(sinStock.body.datos.map((p: { id: number }) => p.id)).toEqual([bien.id]);
      const todos = await consultar(`${RUTA}?incluirInactivos=true`).expect(200);
      expect(todos.body.datos.map((p: { id: number }) => p.id).sort()).toEqual([bien.id, servicio.id].sort());
    });

    it('su variante no tiene stock: la consulta y el ajuste responden 404', async () => {
      const servicio = await crearServicio();
      const varianteId = servicio.variantes[0]!.id;
      await consultar(`/api/stock/${varianteId}`).expect(404);
      await request(contexto.app)
        .post(`/api/stock/${varianteId}/ajustar`)
        .set('Cookie', cookie)
        .send({ modo: 'DIFERENCIA', tipo: 'AJUSTE_INVENTARIO', cantidad: 5, motivo: 'Conteo del depósito.' })
        .expect(404);
      expect(await contexto.orm.em.fork().count(StockDisponible, {})).toBe(0);
    });

    it('la edición conserva sus datos fijos y rechaza los de un bien', async () => {
      const servicio = await crearServicio();
      const editado = await editar(servicio.id, edicion(servicio, { nombre: 'Flete con descarga' })).expect(200);
      expect(editado.body.datos).toMatchObject({ nombre: 'Flete con descarga', tipo: 'SERVICIO', cantidadVariantes: 1 });

      const casos: [Record<string, unknown>, string, string][] = [
        [{ stockMinimo: 5 }, 'stockMinimo', 'PRODUCTO_SERVICIO_SIN_STOCK'],
        [{ pesoUnitario: 1.5 }, 'pesoUnitario', 'PRODUCTO_SERVICIO_SIN_STOCK'],
        [{ tamanioPorCapacidad: true }, 'tamanioPorCapacidad', 'PRODUCTO_SERVICIO_SIN_STOCK'],
        [
          {
            variantes: [
              ...edicion(servicio).variantes,
              { color: 'Azul', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
            ],
          },
          'variantes',
          'PRODUCTO_SERVICIO_VARIANTE_UNICA',
        ],
        [
          { variantes: [{ ...edicion(servicio).variantes[0], color: 'Azul' }] },
          'variantes.0.color',
          'PRODUCTO_SERVICIO_VARIANTE_UNICA',
        ],
        [
          { variantes: [{ ...edicion(servicio).variantes[0], altoCm: 10 }] },
          'variantes.0.altoCm',
          'PRODUCTO_SERVICIO_VARIANTE_UNICA',
        ],
      ];
      for (const [cambios, campo, code] of casos) {
        const { body } = await editar(servicio.id, edicion(servicio, cambios)).expect(409);
        expect(body).toMatchObject({ code, campos: { [campo]: code } });
      }
    });

    it('el tipo no se edita', async () => {
      const bien = await crearBien();
      const { body } = await editar(bien.id, edicion(bien, { tipo: 'SERVICIO' })).expect(400);
      expect(body.campos).toEqual({ tipo: 'CAMPO_NO_PERMITIDO' });
      expect((await obtener(bien.id).expect(200)).body.datos.tipo).toBe('BIEN');
    });

    it('el listado se filtra por tipo', async () => {
      const bien = await crearBien();
      const servicio = await crearServicio();
      const ids = async (tipo: string) =>
        (await consultar(`${RUTA}?incluirInactivos=true&tipo=${tipo}`).expect(200)).body.datos.map(
          (p: { id: number; tipo: string }) => [p.id, p.tipo],
        );
      expect(await ids('SERVICIO')).toEqual([[servicio.id, 'SERVICIO']]);
      expect(await ids('BIEN')).toEqual([[bien.id, 'BIEN']]);
      expect((await consultar(`${RUTA}?tipo=OTRO`).expect(400)).body.campos).toEqual({ tipo: 'VALOR_NO_PERMITIDO' });
    });

    it('un producto creado sin indicar tipo ni tolerancias es un bien que usa la tolerancia base', async () => {
      const em = contexto.orm.em.fork();
      const producto = em.create(Producto, {
        nombre: 'Plato playo',
        descripcion: 'Plato de loza.',
        stockMinimo: 0,
        codigoInterno: 'PLA-001',
        categoria: em.getReference(Categoria, categoriaId),
      });
      await em.flush();
      const guardado = await contexto.orm.em.fork().findOneOrFail(Producto, producto.id);
      expect(guardado).toMatchObject({
        tipo: TipoProducto.BIEN,
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        toleranciaCantidadPorcentaje: null,
      });
    });
  });

  describe('Tolerancias del producto', () => {
    const propias = (precio: unknown, cantidad: unknown) => ({
      usaToleranciaBase: false,
      toleranciaPrecioPorcentaje: precio,
      toleranciaCantidadPorcentaje: cantidad,
    });

    it('guarda las propias sin la tolerancia base y las deja en nulo al volver a la base', async () => {
      const bien = await crearBien(propias(5.25, 10));
      expect(bien).toMatchObject(propias(5.25, 10));
      const { body } = await editar(bien.id, edicion(bien, conBase)).expect(200);
      expect(body.datos).toMatchObject(conBase);
      const otra = await editar(bien.id, edicion(bien, propias(0, 100))).expect(200);
      expect(otra.body.datos).toMatchObject(propias(0, 100));
    });

    it('con la tolerancia base rechaza tolerancias propias', async () => {
      const { body } = await crear(datosBien({ toleranciaPrecioPorcentaje: 5, toleranciaCantidadPorcentaje: 0 })).expect(400);
      expect(body.campos).toEqual({
        toleranciaPrecioPorcentaje: 'VALOR_NO_PERMITIDO',
        toleranciaCantidadPorcentaje: 'VALOR_NO_PERMITIDO',
      });
    });

    it('sin la tolerancia base exige las dos, en el alta y en la edición', async () => {
      const alta = await crear(datosBien(propias(null, null))).expect(400);
      expect(alta.body.campos).toEqual({ toleranciaPrecioPorcentaje: 'REQUERIDO', toleranciaCantidadPorcentaje: 'REQUERIDO' });

      const bien = await crearBien();
      const sinPrecio = await editar(bien.id, edicion(bien, propias(null, 5))).expect(400);
      expect(sinPrecio.body.campos).toEqual({ toleranciaPrecioPorcentaje: 'REQUERIDO' });
      const sinCantidad = await editar(bien.id, edicion(bien, propias(5, null))).expect(400);
      expect(sinCantidad.body).toMatchObject({ code: 'VALIDACION', campos: { toleranciaCantidadPorcentaje: 'REQUERIDO' } });
      const conBaseYCantidad = await editar(bien.id, edicion(bien, { ...conBase, toleranciaCantidadPorcentaje: 3 })).expect(400);
      expect(conBaseYCantidad.body.campos).toEqual({ toleranciaCantidadPorcentaje: 'VALOR_NO_PERMITIDO' });
    });

    it('acepta de 0 a 100 con hasta dos decimales', async () => {
      const casos: [unknown, string][] = [
        [-1, 'FUERA_DE_RANGO'],
        [100.01, 'FUERA_DE_RANGO'],
        [5.555, 'FORMATO_INVALIDO'],
        ['5', 'FORMATO_INVALIDO'],
      ];
      for (const [valor, codigo] of casos) {
        const { body } = await crear(datosBien(propias(valor, valor))).expect(400);
        expect(body.campos).toEqual({ toleranciaPrecioPorcentaje: codigo, toleranciaCantidadPorcentaje: codigo });
      }
      expect(await crearBien(propias(0, 99.99))).toMatchObject(propias(0, 99.99));
    });

    it('en un servicio la tolerancia de cantidad se guarda siempre en 0 e ignora lo enviado', async () => {
      const conBaseServicio = await crearServicio();
      expect(conBaseServicio).toMatchObject({ ...conBase, toleranciaCantidadPorcentaje: 0 });

      const servicio = await crearServicio({ codigoInterno: 'FLE-002', ...propias(3, 50) });
      expect(servicio).toMatchObject(propias(3, 0));
      const { toleranciaCantidadPorcentaje: _cantidad, ...sinCantidad } = datosServicio({
        codigoInterno: 'FLE-003',
        ...propias(3, null),
      });
      expect(await crearServicio(sinCantidad)).toMatchObject(propias(3, 0));

      // Con la base, la de cantidad que muestra el formulario (0) no se rechaza: se ignora
      const editado = await editar(
        servicio.id,
        edicion(servicio, { usaToleranciaBase: true, toleranciaPrecioPorcentaje: null }),
      ).expect(200);
      expect(edicion(servicio)['toleranciaCantidadPorcentaje']).toBe(0);
      expect(editado.body.datos).toMatchObject({ ...conBase, toleranciaCantidadPorcentaje: 0 });
      const sinTolerancia = await editar(servicio.id, edicion(servicio, propias(4, null))).expect(200);
      expect(sinTolerancia.body.datos).toMatchObject(propias(4, 0));
      // La de precio sigue la regla general
      const sinPrecio = await crear(datosServicio({ codigoInterno: 'FLE-004', ...propias(null, 0) })).expect(400);
      expect(sinPrecio.body.campos).toEqual({ toleranciaPrecioPorcentaje: 'REQUERIDO' });
    });
  });
});
