import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { ProductoCosto } from '../src/modules/productos/producto-costo.entity';
import { ProductoVariante } from '../src/modules/productos/producto-variante.entity';
import { Producto } from '../src/modules/productos/producto.entity';
import { claveCombinacion, codigoAtributo, codigoTamanio, generarSku } from '../src/modules/productos/productos.sku';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { StockDisponible } from '../src/modules/stock/stock-disponible.entity';
import type { Permiso } from '../src/shared/auth/permisos';
import { registrarVerificadorDeUso, type RecursoVerificable } from '../src/shared/db/uso';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/productos';

describe('SKU de variantes', () => {
  it('RNS-STK-12/13: toma las tres primeras letras sin tildes ni espacios', () => {
    expect(codigoAtributo('Azul')).toBe('AZU');
    expect(codigoAtributo('Ámbar claro')).toBe('AMB');
    expect(codigoAtributo('  ')).toBeNull();
    expect(codigoAtributo(null)).toBeNull();
  });

  it('RNS-STK-14: usa el número del tamaño cuando el producto mide por capacidad', () => {
    expect(codigoTamanio('250 ml', true)).toBe('250');
    expect(codigoTamanio('1,5 L', true)).toBe('1.5');
    expect(codigoTamanio('Grande', true)).toBeUndefined();
    expect(codigoTamanio('Grande', false)).toBe('GRA');
    expect(codigoTamanio(null, true)).toBeNull();
  });

  it('RNS-STK-11: arma CODIGO-COLOR-MATERIAL-TAMAÑO y omite los atributos vacíos', () => {
    expect(generarSku('BAZ-001', { color: 'Azul', material: null, tamanio: '250 ml' }, true)).toBe('BAZ-001-AZU-250');
    expect(generarSku('BAZ-001', { color: 'Azul', material: 'Vidrio', tamanio: 'Grande' }, false)).toBe(
      'BAZ-001-AZU-VID-GRA',
    );
    expect(generarSku('BAZ-001', {}, false)).toBe('BAZ-001');
    expect(generarSku('BAZ-001', { tamanio: 'Grande' }, true)).toBeNull();
  });

  it('compara combinaciones sin distinguir mayúsculas, tildes ni espacios', () => {
    expect(claveCombinacion({ color: 'Azul marino' })).toBe(claveCombinacion({ color: 'AZULMARINO', tamanio: ' ' }));
    expect(claveCombinacion({ color: 'Azul' })).not.toBe(claveCombinacion({ material: 'Azul' }));
  });
});

describe('Productos', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let categoriaId: number;
  let proveedorId: number;

  const crearCategoriaDirecta = async (nombre: string, padre: Categoria | null = null, activo = true) => {
    const em = contexto.orm.em.fork();
    const categoria = em.create(Categoria, {
      nombre,
      descripcion: `Descripción de ${nombre}`,
      padre: padre ? em.getReference(Categoria, padre.id) : null,
      activo,
    });
    await em.flush();
    return categoria;
  };

  const crearProveedorDirecto = async (razonSocial: string, cuit: string, activo = true) => {
    const em = contexto.orm.em.fork();
    const proveedor = em.create(Proveedor, {
      razonSocial,
      cuit,
      email: `${cuit}@proveedor.test`,
      telefono: '011 4000-1234',
      plazoEntregaDias: 5,
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      montoMinimoCompra: 0,
      activo,
    } as never);
    await em.flush();
    return proveedor;
  };

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['productos:leer', 'productos:editar', 'precios:editar']);
    categoriaId = (await crearCategoriaDirecta('Vasos')).id;
    proveedorId = (await crearProveedorDirecto('Cristalería Rigolleau S.A.', '30712345671')).id;
  });

  function datos(cambios: Record<string, unknown> = {}) {
    return {
      nombre: 'Vaso de vidrio',
      descripcion: 'Vaso de vidrio templado apto para lavavajillas.',
      stockMinimo: 10,
      codigoInterno: 'baz-001',
      pesoUnitario: 0.25,
      tamanioPorCapacidad: true,
      categoriaId,
      proveedorIds: [proveedorId],
      precio: 4500,
      costo: 2100.5,
      tipo: 'BIEN',
      usaToleranciaBase: true,
      toleranciaPrecioPorcentaje: null,
      toleranciaCantidadPorcentaje: null,
      variantes: [
        { color: 'Azul', material: null, tamanio: '250 ml', altoCm: 12, anchoCm: 8, largoCm: 8 },
        { color: 'Ámbar', material: null, tamanio: '350 ml', altoCm: null, anchoCm: null, largoCm: null },
      ],
      ...cambios,
    };
  }

  const crear = (body: Record<string, unknown>) => request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const editar = (id: number, body: Record<string, unknown>) =>
    request(contexto.app).put(`${RUTA}/${id}`).set('Cookie', cookie).send(body);
  const obtener = (id: number) => request(contexto.app).get(`${RUTA}/${id}`).set('Cookie', cookie);

  interface VarianteRespuesta {
    id: number;
    codigoSku: string;
    color: string | null;
    material: string | null;
    tamanio: string | null;
    esPrincipal: boolean;
    altoCm: number | null;
    anchoCm: number | null;
    largoCm: number | null;
  }
  interface ProductoRespuesta {
    id: number;
    variantes: VarianteRespuesta[];
    [clave: string]: unknown;
  }

  const crearProducto = async (cambios: Record<string, unknown> = {}) => {
    const respuesta = await crear(datos(cambios));
    expect(respuesta.status).toBe(201);
    return respuesta.body.datos as ProductoRespuesta;
  };

  /** Formulario de edición a partir del detalle. */
  function edicion(producto: ProductoRespuesta, cambios: Record<string, unknown> = {}) {
    const { nombre, descripcion, stockMinimo, pesoUnitario, tamanioPorCapacidad, categoriaId: categoria } = producto;
    const { usaToleranciaBase, toleranciaPrecioPorcentaje, toleranciaCantidadPorcentaje } = producto;
    return {
      nombre,
      descripcion,
      stockMinimo,
      pesoUnitario,
      tamanioPorCapacidad,
      usaToleranciaBase,
      toleranciaPrecioPorcentaje,
      toleranciaCantidadPorcentaje,
      categoriaId: categoria,
      proveedorIds: (producto['proveedores'] as { id: number }[]).map((p) => p.id),
      variantes: producto.variantes.map(({ id, color, material, tamanio, altoCm, anchoCm, largoCm }) => ({
        id,
        color,
        material,
        tamanio,
        altoCm,
        anchoCm,
        largoCm,
      })),
      ...cambios,
    };
  }

  describe('POST /api/productos', () => {
    it('crea el producto inactivo con sus variantes, SKU generado, stock en 0 y precio y costo vigentes', async () => {
      const { body } = await crear(datos()).expect(201);
      expect(body.datos).toMatchObject({
        nombre: 'Vaso de vidrio',
        codigoInterno: 'BAZ-001',
        categoria: 'Vasos',
        categoriaId,
        cantidadVariantes: 2,
        precio: 4500,
        stockDisponible: 0,
        stockMinimo: 10,
        activo: false,
        pesoUnitario: 0.25,
        tamanioPorCapacidad: true,
        proveedores: [{ id: proveedorId, razonSocial: 'Cristalería Rigolleau S.A.' }],
        precioVigente: { valor: 4500 },
        costoVigente: { valor: 2100.5 },
      });
      expect(body.datos.variantes).toEqual([
        expect.objectContaining({ codigoSku: 'BAZ-001-AZU-250', esPrincipal: true, altoCm: 12, stockDisponible: 0, activo: false }),
        expect.objectContaining({ codigoSku: 'BAZ-001-AMB-350', esPrincipal: false, altoCm: null, stockDisponible: 0 }),
      ]);
      const stocks = await contexto.orm.em.fork().count(StockDisponible, {});
      expect(stocks).toBe(2);
    });

    it('RNS-STK-10: rechaza un código interno repetido', async () => {
      await crearProducto();
      const { body } = await crear(datos({ codigoInterno: 'BAZ-001' })).expect(409);
      expect(body).toMatchObject({ code: 'PRODUCTO_CODIGO_DUPLICADO', campos: { codigoInterno: 'PRODUCTO_CODIGO_DUPLICADO' } });
    });

    it('RNS-STK-01: exige al menos una variante y valida los campos', async () => {
      const { body } = await crear(datos({ variantes: [], codigoInterno: 'baz 001', precio: 0 })).expect(400);
      expect(body.campos).toEqual({
        variantes: 'DEMASIADO_CORTO',
        codigoInterno: 'FORMATO_INVALIDO',
        precio: 'FUERA_DE_RANGO',
      });
    });

    it('RNS-CAT-06: rechaza una categoría con subcategorías', async () => {
      const padre = await crearCategoriaDirecta('Cocina');
      await crearCategoriaDirecta('Vajilla', padre);
      const { body } = await crear(datos({ categoriaId: padre.id })).expect(409);
      expect(body).toMatchObject({ code: 'PRODUCTO_CATEGORIA_NO_HOJA', campos: { categoriaId: 'PRODUCTO_CATEGORIA_NO_HOJA' } });
    });

    it('RNS-CAT-07: rechaza una categoría inactiva', async () => {
      const inactiva = await crearCategoriaDirecta('Discontinuada', null, false);
      expect((await crear(datos({ categoriaId: inactiva.id })).expect(409)).body.code).toBe('PRODUCTO_CATEGORIA_INACTIVA');
    });

    it('RNS-OC-10: rechaza un proveedor inactivo y uno inexistente', async () => {
      const inactivo = await crearProveedorDirecto('Bazar Inactivo S.R.L.', '20123456786', false);
      expect((await crear(datos({ proveedorIds: [proveedorId, inactivo.id] })).expect(409)).body.code).toBe(
        'PRODUCTO_PROVEEDOR_INACTIVO',
      );
      expect((await crear(datos({ proveedorIds: [999] })).expect(404)).body.code).toBe('NO_ENCONTRADO');
    });

    it('CUU9.4: rechaza dos variantes con la misma combinación de atributos', async () => {
      const variantes = [
        { color: 'Azul', material: null, tamanio: '250 ml', altoCm: null, anchoCm: null, largoCm: null },
        { color: ' azul ', material: null, tamanio: '250 ml', altoCm: null, anchoCm: null, largoCm: null },
      ];
      const { body } = await crear(datos({ variantes })).expect(409);
      expect(body).toMatchObject({ code: 'PRODUCTO_VARIANTE_DUPLICADA', campos: { 'variantes.1': 'PRODUCTO_VARIANTE_DUPLICADA' } });
    });

    it('RNS-STK-11: rechaza dos variantes distintas que generan el mismo SKU', async () => {
      const variantes = [
        { color: 'Azul', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
        { color: 'Azulino', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
      ];
      expect((await crear(datos({ variantes })).expect(409)).body.code).toBe('PRODUCTO_SKU_DUPLICADO');
    });

    it('RNS-STK-14: rechaza un tamaño sin número cuando el producto mide por capacidad', async () => {
      const variantes = [{ color: null, material: null, tamanio: 'Grande', altoCm: null, anchoCm: null, largoCm: null }];
      const { body } = await crear(datos({ variantes })).expect(409);
      expect(body).toMatchObject({
        code: 'PRODUCTO_TAMANIO_SIN_CAPACIDAD',
        campos: { 'variantes.0.tamanio': 'PRODUCTO_TAMANIO_SIN_CAPACIDAD' },
      });
    });

    it('exige el permiso productos:editar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'lector', permisos: ['productos:leer'] });
      const lector = await iniciarSesion(contexto.app, 'lector');
      await request(contexto.app).post(RUTA).set('Cookie', lector).send(datos()).expect(403);
    });
  });

  describe('GET /api/productos', () => {
    it('lista activos por defecto y filtra por categoría, proveedor y búsqueda', async () => {
      const producto = await crearProducto();
      const otraCategoria = await crearCategoriaDirecta('Jarras');
      await crearProducto({ codigoInterno: 'JAR-001', nombre: 'Jarra', categoriaId: otraCategoria.id });

      const listar = (query = '') => request(contexto.app).get(`${RUTA}${query}`).set('Cookie', cookie).expect(200);
      expect((await listar()).body.total).toBe(0);
      expect((await listar('?incluirInactivos=true')).body.total).toBe(2);
      const porCategoria = await listar(`?incluirInactivos=true&categoriaId=${categoriaId}`);
      expect(porCategoria.body.datos).toEqual([
        {
          id: producto.id,
          tipo: 'BIEN',
          nombre: 'Vaso de vidrio',
          codigoInterno: 'BAZ-001',
          categoria: 'Vasos',
          cantidadVariantes: 2,
          precio: 4500,
          precioProximo: null,
          fotoPrincipal: null,
          stockDisponible: 0,
          stockMinimo: 10,
          activo: false,
        },
      ]);
      expect((await listar(`?incluirInactivos=true&proveedorId=${proveedorId}`)).body.total).toBe(2);
      expect((await listar('?incluirInactivos=true&q=jar')).body.datos.map((p: { nombre: string }) => p.nombre)).toEqual([
        'Jarra',
      ]);
    });

    it('busca también por el SKU de cualquiera de sus variantes', async () => {
      await crearProducto();
      await crearProducto({ codigoInterno: 'JAR-001', nombre: 'Jarra' });
      const { body } = await request(contexto.app)
        .get(`${RUTA}?incluirInactivos=true&q=BAZ-001-AMB`)
        .set('Cookie', cookie)
        .expect(200);
      expect(body.datos.map((p: { codigoInterno: string }) => p.codigoInterno)).toEqual(['BAZ-001']);
    });

    it('informa el próximo precio programado', async () => {
      const producto = await crearProducto();
      const desde = new Date(Date.now() + 10 * 86_400_000).toISOString();
      await request(contexto.app)
        .post(`${RUTA}/${producto.id}/precios`)
        .set('Cookie', cookie)
        .send({ valor: 5200, desde })
        .expect(200);
      const { body } = await request(contexto.app).get(`${RUTA}?incluirInactivos=true`).set('Cookie', cookie).expect(200);
      expect(body.datos[0]).toMatchObject({ precio: 4500, precioProximo: { valor: 5200 } });
    });

    it('exige el permiso productos:leer', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'sin-permiso', permisos: ['stock:leer'] });
      const otra = await iniciarSesion(contexto.app, 'sin-permiso');
      await request(contexto.app).get(RUTA).set('Cookie', otra).expect(403);
    });
  });

  describe('PUT /api/productos/:id', () => {
    it('actualiza datos y variantes: recalcula el SKU, crea las nuevas con stock y elimina las omitidas', async () => {
      const producto = await crearProducto();
      const [principal, segunda] = producto.variantes;
      const body = edicion(producto, {
        nombre: 'Vaso templado',
        variantes: [
          { ...edicion(producto).variantes[0], color: 'Verde' },
          { color: 'Rojo', material: 'Vidrio', tamanio: '500 ml', altoCm: null, anchoCm: null, largoCm: null },
        ],
      });
      const { body: respuesta } = await editar(producto.id, body).expect(200);
      expect(respuesta.datos.nombre).toBe('Vaso templado');
      expect(respuesta.datos.variantes.map((v: VarianteRespuesta) => [v.id === principal!.id, v.codigoSku, v.esPrincipal])).toEqual([
        [true, 'BAZ-001-VER-250', true],
        [false, 'BAZ-001-ROJ-VID-500', false],
      ]);
      const em = contexto.orm.em.fork();
      expect(await em.count(ProductoVariante, { id: segunda!.id })).toBe(0);
      expect(await em.count(StockDisponible, {})).toBe(2);
    });

    it('RNS-STK-02: rechaza eliminar la variante principal', async () => {
      const producto = await crearProducto();
      const body = edicion(producto, { variantes: [edicion(producto).variantes[1]] });
      expect((await editar(producto.id, body).expect(409)).body.code).toBe('PRODUCTO_VARIANTE_PRINCIPAL');
    });

    it('rechaza el código interno, que no se edita', async () => {
      const producto = await crearProducto();
      const { body } = await editar(producto.id, edicion(producto, { codigoInterno: 'OTRO' })).expect(400);
      expect(body.campos).toEqual({ codigoInterno: 'CAMPO_NO_PERMITIDO' });
    });

    it('conserva un proveedor ya asignado aunque se haya desactivado', async () => {
      const producto = await crearProducto();
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: proveedorId }, { activo: false });
      await editar(producto.id, edicion(producto)).expect(200);
    });
  });

  describe('Precios y costos', () => {
    it('CUU9.2: registra un precio futuro sin cambiar el vigente y rechaza una fecha repetida', async () => {
      const producto = await crearProducto();
      const desde = new Date(Date.now() + 86_400_000).toISOString();
      const ruta = `${RUTA}/${producto.id}/precios`;
      const { body } = await request(contexto.app).post(ruta).set('Cookie', cookie).send({ valor: 5000, desde }).expect(200);
      expect(body.datos.precioVigente.valor).toBe(4500);

      const repetido = await request(contexto.app).post(ruta).set('Cookie', cookie).send({ valor: 5200, desde }).expect(409);
      expect(repetido.body.code).toBe('PRODUCTO_VIGENCIA_DUPLICADA');
    });

    it('RNS-STK-18: el costo vigente es el más reciente que ya rige', async () => {
      const producto = await crearProducto();
      const dia = 86_400_000;
      // El costo inicial pasa a regir desde hace dos días.
      await contexto.orm.em
        .fork()
        .nativeUpdate(ProductoCosto, { producto: producto.id }, { fechaDesde: new Date(Date.now() - 2 * dia) });
      const registrar = (valor: number, desde: Date) =>
        request(contexto.app)
          .post(`${RUTA}/${producto.id}/costos`)
          .set('Cookie', cookie)
          .send({ valor, desde: desde.toISOString() })
          .expect(200);

      const anterior = await registrar(2300, new Date(Date.now() - 3 * dia));
      expect(anterior.body.datos.costoVigente.valor).toBe(2100.5);
      const actual = await registrar(2400, new Date(Date.now() - dia));
      expect(actual.body.datos.costoVigente.valor).toBe(2400);
    });
  });

  describe('DELETE /api/productos/:id', () => {
    it('aplica baja física con sus variantes y su stock', async () => {
      const producto = await crearProducto();
      await request(contexto.app).delete(`${RUTA}/${producto.id}`).set('Cookie', cookie).expect(200, { datos: { baja: 'fisica' } });
      await obtener(producto.id).expect(404);
      const em = contexto.orm.em.fork();
      expect(await em.count(ProductoVariante, {})).toBe(0);
      expect(await em.count(StockDisponible, {})).toBe(0);
    });
  });

  describe('Verificadores de uso (simulan ventas, compras y movimientos de stock)', () => {
    let quitar: (() => void) | undefined;
    afterEach(() => quitar?.());

    /** Simula un módulo futuro que referencia los registros indicados. */
    const simularUso = (recurso: RecursoVerificable, ids: number[]) => {
      quitar = registrarVerificadorDeUso({ recurso, modulo: 'prueba', enUso: async (id) => ids.includes(id) });
    };

    it('aplica baja lógica a un producto con una variante utilizada y desactiva sus variantes', async () => {
      const producto = await crearProducto();
      simularUso('variante', [producto.variantes[1]!.id]);
      await request(contexto.app).delete(`${RUTA}/${producto.id}`).set('Cookie', cookie).expect(200, { datos: { baja: 'logica' } });
      const { body } = await obtener(producto.id).expect(200);
      expect([body.datos.activo, ...body.datos.variantes.map((v: { activo: boolean }) => v.activo)]).toEqual([false, false, false]);
    });

    it('aplica baja lógica a un producto utilizado directamente', async () => {
      const producto = await crearProducto();
      simularUso('producto', [producto.id]);
      await request(contexto.app).delete(`${RUTA}/${producto.id}`).set('Cookie', cookie).expect(200, { datos: { baja: 'logica' } });
    });

    it('rechaza quitar en la edición una variante utilizada', async () => {
      const producto = await crearProducto();
      simularUso('variante', [producto.variantes[1]!.id]);
      const body = edicion(producto, { variantes: [edicion(producto).variantes[0]] });
      expect((await editar(producto.id, body).expect(409)).body.code).toBe('EN_USO');
    });
  });

  describe('Auditoría', () => {
    it('RNS-AUD-02: registra los cambios del producto y de sus variantes', async () => {
      const producto = await crearProducto();
      await editar(producto.id, edicion(producto, { stockMinimo: 20 })).expect(200);
      await request(contexto.app).delete(`${RUTA}/${producto.id}`).set('Cookie', cookie).expect(200);

      const em = contexto.orm.em.fork();
      const motivos = async (entidad: string) =>
        (await em.find(ObjetoAuditoria, { entidad })).map((registro) => registro.motivoSistema);
      const delProducto = await motivos('PRODUCTO');
      expect(delProducto).toContain('ALTA_codigo_interno_FROM_NULL_TO_BAZ-001');
      expect(delProducto).toContain('MODIFICACION_stock_minimo_FROM_10_TO_20');
      expect(delProducto).toContain('BAJA_FISICA_nombre_FROM_Vaso de vidrio_TO_NULL');
      const deVariantes = await motivos('PRODUCTO_VARIANTE');
      expect(deVariantes).toContain('ALTA_codigo_sku_FROM_NULL_TO_BAZ-001-AZU-250');
      expect(deVariantes).toContain('BAJA_FISICA_codigo_sku_FROM_BAZ-001-AMB-350_TO_NULL');
    });
  });

  describe('Filtro de stock', () => {
    it('filtra por stock bajo el mínimo y sin stock', async () => {
      const sinStock = await crearProducto();
      const bajo = await crearProducto({ codigoInterno: 'JAR-001', nombre: 'Jarra' });
      const suficiente = await crearProducto({ codigoInterno: 'PLA-001', nombre: 'Plato', stockMinimo: 5 });
      const em = contexto.orm.em.fork();
      await em.nativeUpdate(StockDisponible, { variante: bajo.variantes[0]!.id }, { cantidadDisponible: 4 });
      await em.nativeUpdate(StockDisponible, { variante: suficiente.variantes[0]!.id }, { cantidadDisponible: 3 });
      await em.nativeUpdate(StockDisponible, { variante: suficiente.variantes[1]!.id }, { cantidadDisponible: 3 });

      const nombres = async (stock: string) =>
        (await request(contexto.app).get(`${RUTA}?incluirInactivos=true&stock=${stock}`).set('Cookie', cookie).expect(200))
          .body.datos.map((p: { id: number }) => p.id)
          .sort();
      expect(await nombres('BAJO')).toEqual([sinStock.id, bajo.id].sort());
      expect(await nombres('SIN_STOCK')).toEqual([sinStock.id]);
      await request(contexto.app).get(`${RUTA}?stock=OTRO`).set('Cookie', cookie).expect(400);
    });
  });

  describe('Acciones masivas', () => {
    it('RNS-CAT-06: cambia la categoría de varios productos a una categoría hoja', async () => {
      const uno = await crearProducto();
      const dos = await crearProducto({ codigoInterno: 'JAR-001', nombre: 'Jarra' });
      const jarras = await crearCategoriaDirecta('Jarras');
      const { body } = await request(contexto.app)
        .post(`${RUTA}/cambiar-categoria`)
        .set('Cookie', cookie)
        .send({ ids: [uno.id, dos.id], categoriaId: jarras.id })
        .expect(200);
      expect(body).toEqual({ datos: { actualizados: 2 } });
      expect((await obtener(uno.id).expect(200)).body.datos.categoria).toBe('Jarras');

      const padre = await crearCategoriaDirecta('Cocina');
      await crearCategoriaDirecta('Ollas', padre);
      const rechazo = await request(contexto.app)
        .post(`${RUTA}/cambiar-categoria`)
        .set('Cookie', cookie)
        .send({ ids: [uno.id], categoriaId: padre.id })
        .expect(409);
      expect(rechazo.body.code).toBe('PRODUCTO_CATEGORIA_NO_HOJA');
    });

    it('desactiva solo los activos y rechaza un producto inexistente sin cambiar ninguno', async () => {
      const activo = await crearProducto();
      const inactivo = await crearProducto({ codigoInterno: 'JAR-001', nombre: 'Jarra' });
      await contexto.orm.em.fork().nativeUpdate(Producto, { id: activo.id }, { activo: true });

      await request(contexto.app)
        .post(`${RUTA}/desactivar`)
        .set('Cookie', cookie)
        .send({ ids: [activo.id, 999] })
        .expect(404);
      expect((await obtener(activo.id).expect(200)).body.datos.activo).toBe(true);

      const { body } = await request(contexto.app)
        .post(`${RUTA}/desactivar`)
        .set('Cookie', cookie)
        .send({ ids: [activo.id, inactivo.id] })
        .expect(200);
      expect(body).toEqual({ datos: { actualizados: 1 } });
      expect((await obtener(activo.id).expect(200)).body.datos.activo).toBe(false);
    });

    it('exige al menos un producto', async () => {
      const { body } = await request(contexto.app).post(`${RUTA}/desactivar`).set('Cookie', cookie).send({ ids: [] }).expect(400);
      expect(body.campos).toEqual({ ids: 'DEMASIADO_CORTO' });
    });
  });

  describe('Reglas de categorías y proveedores con productos', () => {
    let categorias: string[];
    let proveedores: string[];

    beforeEach(async () => {
      categorias = await sesionDe('categorias', ['parametros:editar']);
      proveedores = await sesionDe('proveedores', ['proveedores:gestionar']);
    });

    async function sesionDe(nombreUsuario: string, permisos: Permiso[]) {
      await crearUsuario(contexto.orm, { nombreUsuario, permisos });
      return iniciarSesion(contexto.app, nombreUsuario);
    }

    it('RNS-CAT-10: aplica baja lógica a una categoría referenciada por algún producto', async () => {
      await crearProducto();
      await request(contexto.app)
        .delete(`/api/categorias/${categoriaId}`)
        .set('Cookie', categorias)
        .expect(200, { datos: { baja: 'logica' } });
    });

    it('RNS-CAT-06: rechaza una subcategoría bajo una categoría con productos', async () => {
      await crearProducto();
      const { body } = await request(contexto.app)
        .post('/api/categorias')
        .set('Cookie', categorias)
        .send({ nombre: 'Vasos largos', descripcion: 'Vasos de trago largo', padreId: categoriaId })
        .expect(409);
      expect(body).toMatchObject({ code: 'CATEGORIA_PADRE_CON_PRODUCTOS', campos: { padreId: 'CATEGORIA_PADRE_CON_PRODUCTOS' } });
    });

    it('RNS-CAT-06: lista solo las categorías hoja con hoja=true', async () => {
      const padre = await crearCategoriaDirecta('Cocina');
      await crearCategoriaDirecta('Ollas', padre);
      const { body } = await request(contexto.app).get('/api/categorias?hoja=true').set('Cookie', categorias).expect(200);
      expect(body.datos.map((c: { nombre: string }) => c.nombre).sort()).toEqual(['Ollas', 'Vasos']);
    });

    it('aplica baja lógica a un proveedor asignado a algún producto', async () => {
      await crearProducto();
      await request(contexto.app)
        .delete(`/api/proveedores/${proveedorId}`)
        .set('Cookie', proveedores)
        .expect(200, { datos: { baja: 'logica' } });
    });
  });
});
