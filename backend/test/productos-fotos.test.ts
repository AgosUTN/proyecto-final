import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Archivo } from '../src/modules/archivos/archivo.entity';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { tipoDeImagen } from '../src/modules/productos/productos.fotos';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/productos';

/** Encabezados de cada formato seguidos de bytes de relleno: el backend valida el formato por los primeros bytes. */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png-de-prueba')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpg-de-prueba')]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);

describe('Formato de las fotos', () => {
  it('reconoce JPG, PNG y WebP por su contenido y rechaza lo demás', () => {
    expect(tipoDeImagen(JPG)).toBe('image/jpeg');
    expect(tipoDeImagen(PNG)).toBe('image/png');
    expect(tipoDeImagen(WEBP)).toBe('image/webp');
    expect(tipoDeImagen(Buffer.from('GIF89a'))).toBeNull();
    expect(tipoDeImagen(Buffer.alloc(0))).toBeNull();
  });
});

describe('Fotos, activación e historial de productos', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  interface Variante {
    id: number;
    esPrincipal: boolean;
    activo: boolean;
    fotos: { id: number; url: string; orden: number }[];
  }
  interface Producto {
    id: number;
    activo: boolean;
    variantes: Variante[];
  }

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['productos:leer', 'productos:editar', 'precios:editar']);
  });

  async function crearProducto(): Promise<Producto> {
    const em = contexto.orm.em.fork();
    const categoria = em.create(Categoria, { nombre: 'Vasos', descripcion: 'Vasos de vidrio', padre: null });
    const proveedor = em.create(Proveedor, {
      razonSocial: 'Cristalería Rigolleau S.A.',
      cuit: '30712345671',
      email: 'ventas@rigolleau.test',
      telefono: '011 4000-1234',
      plazoEntregaDias: 5,
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      montoMinimoCompra: 0,
    } as never);
    await em.flush();
    const { body } = await request(contexto.app)
      .post(RUTA)
      .set('Cookie', cookie)
      .send({
        nombre: 'Vaso de vidrio',
        descripcion: 'Vaso templado.',
        stockMinimo: 0,
        codigoInterno: 'BAZ-001',
        pesoUnitario: null,
        tamanioPorCapacidad: false,
        categoriaId: categoria.id,
        proveedorIds: [proveedor.id],
        precio: 4500,
        costo: 2100,
        tipo: 'BIEN',
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        toleranciaCantidadPorcentaje: null,
        variantes: [
          { color: 'Azul', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
          { color: 'Verde', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
        ],
      })
      .expect(201);
    return body.datos as Producto;
  }

  const subirFoto = (producto: Producto, varianteId: number, contenido: Buffer, tipo = 'image/png') =>
    request(contexto.app)
      .post(`${RUTA}/${producto.id}/variantes/${varianteId}/fotos`)
      .set('Cookie', cookie)
      .set('Content-Type', tipo)
      .send(contenido);
  const activar = (producto: Producto) =>
    request(contexto.app).post(`${RUTA}/${producto.id}/activar`).set('Cookie', cookie);
  const principalDe = (producto: Producto) => producto.variantes.find((v) => v.esPrincipal)!;

  describe('POST /api/productos/:id/variantes/:varianteId/fotos', () => {
    it('guarda la foto en la base y la sirve desde su url con el tipo real', async () => {
      const producto = await crearProducto();
      const { body } = await subirFoto(producto, principalDe(producto).id, PNG).expect(201);
      const [foto] = principalDe(body.datos).fotos;
      expect(foto).toMatchObject({ orden: 1, url: `/api/productos/fotos/${foto!.id}/archivo` });

      const archivo = await request(contexto.app).get(foto!.url).set('Cookie', cookie).buffer(true).expect(200);
      expect(archivo.headers['content-type']).toBe('image/png');
      expect(Buffer.compare(archivo.body as Buffer, PNG)).toBe(0);
    });

    it('informa en el listado la primera foto de la variante principal', async () => {
      const producto = await crearProducto();
      const { body: conFoto } = await subirFoto(producto, principalDe(producto).id, PNG).expect(201);
      const { body } = await request(contexto.app).get(`${RUTA}?incluirInactivos=true`).set('Cookie', cookie).expect(200);
      expect(body.datos[0].fotoPrincipal).toBe(principalDe(conFoto.datos).fotos[0]!.url);
    });

    it('agrega las fotos al final del orden', async () => {
      const producto = await crearProducto();
      const varianteId = principalDe(producto).id;
      await subirFoto(producto, varianteId, PNG).expect(201);
      const { body } = await subirFoto(producto, varianteId, JPG, 'image/jpeg').expect(201);
      expect(principalDe(body.datos).fotos.map((f: { orden: number }) => f.orden)).toEqual([1, 2]);
    });

    it('rechaza un contenido que no es JPG, PNG ni WebP aunque declare serlo', async () => {
      const producto = await crearProducto();
      const { body } = await subirFoto(producto, principalDe(producto).id, Buffer.from('texto plano')).expect(400);
      expect(body.code).toBe('PRODUCTO_FOTO_FORMATO');
    });

    it('rechaza una foto de más de 5 MB', async () => {
      const producto = await crearProducto();
      const grande = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
      expect((await subirFoto(producto, principalDe(producto).id, grande).expect(413)).body.code).toBe(
        'CUERPO_DEMASIADO_GRANDE',
      );
    });

    it('rechaza la foto número 11 de una variante', async () => {
      const producto = await crearProducto();
      const varianteId = principalDe(producto).id;
      for (let i = 0; i < 10; i++) await subirFoto(producto, varianteId, PNG).expect(201);
      expect((await subirFoto(producto, varianteId, PNG).expect(409)).body.code).toBe('PRODUCTO_FOTOS_LIMITE');
    });

    it('responde 404 para una variante de otro producto', async () => {
      const producto = await crearProducto();
      await subirFoto(producto, 999, PNG).expect(404);
    });

    it('exige el permiso productos:editar', async () => {
      const producto = await crearProducto();
      await crearUsuario(contexto.orm, { nombreUsuario: 'lector', permisos: ['productos:leer'] });
      const lector = await iniciarSesion(contexto.app, 'lector');
      await request(contexto.app)
        .post(`${RUTA}/${producto.id}/variantes/${principalDe(producto).id}/fotos`)
        .set('Cookie', lector)
        .set('Content-Type', 'image/png')
        .send(PNG)
        .expect(403);
    });
  });

  describe('Activación', () => {
    it('RNS-STK-03: rechaza activar un producto cuya variante principal no tiene fotos', async () => {
      const producto = await crearProducto();
      await subirFoto(producto, producto.variantes.find((v) => !v.esPrincipal)!.id, PNG).expect(201);
      expect((await activar(producto).expect(409)).body.code).toBe('PRODUCTO_SIN_FOTO_PRINCIPAL');
    });

    it('RNS-STK-03/05: activa el producto con todas sus variantes cuando la principal tiene foto', async () => {
      const producto = await crearProducto();
      await subirFoto(producto, principalDe(producto).id, PNG).expect(201);
      const { body } = await activar(producto).expect(200);
      expect(body.datos.activo).toBe(true);
      expect(body.datos.variantes.map((v: Variante) => v.activo)).toEqual([true, true]);
    });

    it('desactiva el producto con sus variantes', async () => {
      const producto = await crearProducto();
      await subirFoto(producto, principalDe(producto).id, PNG).expect(201);
      await activar(producto).expect(200);
      await request(contexto.app).post(`${RUTA}/desactivar`).set('Cookie', cookie).send({ ids: [producto.id] }).expect(200);
      const { body } = await request(contexto.app).get(`${RUTA}/${producto.id}`).set('Cookie', cookie).expect(200);
      expect([body.datos.activo, ...body.datos.variantes.map((v: Variante) => v.activo)]).toEqual([false, false, false]);
    });
  });

  describe('Orden y baja de fotos', () => {
    it('RNS-STK-06: reordena las fotos y rechaza un orden incompleto', async () => {
      const producto = await crearProducto();
      const varianteId = principalDe(producto).id;
      await subirFoto(producto, varianteId, PNG).expect(201);
      const { body: conDos } = await subirFoto(producto, varianteId, JPG, 'image/jpeg').expect(201);
      const [primera, segunda] = principalDe(conDos.datos).fotos;
      const ruta = `${RUTA}/${producto.id}/variantes/${varianteId}/fotos/orden`;

      const { body } = await request(contexto.app)
        .put(ruta)
        .set('Cookie', cookie)
        .send({ ids: [segunda!.id, primera!.id] })
        .expect(200);
      expect(principalDe(body.datos).fotos.map((f: { id: number }) => f.id)).toEqual([segunda!.id, primera!.id]);

      const incompleto = await request(contexto.app).put(ruta).set('Cookie', cookie).send({ ids: [primera!.id] }).expect(409);
      expect(incompleto.body.code).toBe('PRODUCTO_ORDEN_FOTOS');
    });

    it('elimina una foto con su archivo y reordena las restantes', async () => {
      const producto = await crearProducto();
      const varianteId = principalDe(producto).id;
      await subirFoto(producto, varianteId, PNG).expect(201);
      const { body: conDos } = await subirFoto(producto, varianteId, JPG, 'image/jpeg').expect(201);
      const [primera, segunda] = principalDe(conDos.datos).fotos;

      const { body } = await request(contexto.app).delete(`${RUTA}/${producto.id}/fotos/${primera!.id}`).set('Cookie', cookie).expect(200);
      expect(principalDe(body.datos).fotos).toEqual([expect.objectContaining({ id: segunda!.id, orden: 1 })]);
      expect(await contexto.orm.em.fork().count(Archivo, {})).toBe(1);
      await request(contexto.app).get(primera!.url).set('Cookie', cookie).expect(404);
    });

    it('RNS-STK-03: al eliminar la última foto de la principal de un producto activo, lo desactiva', async () => {
      const producto = await crearProducto();
      const { body: conFoto } = await subirFoto(producto, principalDe(producto).id, PNG).expect(201);
      await activar(producto).expect(200);
      const fotoId = principalDe(conFoto.datos).fotos[0]!.id;
      const { body } = await request(contexto.app).delete(`${RUTA}/${producto.id}/fotos/${fotoId}`).set('Cookie', cookie).expect(200);
      expect(body.datos.activo).toBe(false);
      expect(body.datos.variantes.every((v: Variante) => !v.activo)).toBe(true);
    });

    it('elimina los archivos de las fotos al eliminar el producto', async () => {
      const producto = await crearProducto();
      await subirFoto(producto, principalDe(producto).id, PNG).expect(201);
      await request(contexto.app).delete(`${RUTA}/${producto.id}`).set('Cookie', cookie).expect(200);
      expect(await contexto.orm.em.fork().count(Archivo, {})).toBe(0);
    });
  });

  describe('GET /api/productos/:id/historial', () => {
    it('RNS-STK-15/18: lista precios y costos del más reciente al más antiguo y marca el vigente', async () => {
      const producto = await crearProducto();
      const dia = 86_400_000;
      await request(contexto.app)
        .post(`${RUTA}/${producto.id}/precios`)
        .set('Cookie', cookie)
        .send({ valor: 4000, desde: new Date(Date.now() - 30 * dia).toISOString() })
        .expect(200);
      await request(contexto.app)
        .post(`${RUTA}/${producto.id}/precios`)
        .set('Cookie', cookie)
        .send({ valor: 5000, desde: new Date(Date.now() + 30 * dia).toISOString() })
        .expect(200);

      const { body } = await request(contexto.app).get(`${RUTA}/${producto.id}/historial`).set('Cookie', cookie).expect(200);
      expect(body.datos.precios.map((p: { valor: number; vigente: boolean }) => [p.valor, p.vigente])).toEqual([
        [5000, false],
        [4500, true],
        [4000, false],
      ]);
      expect(body.datos.costos).toEqual([expect.objectContaining({ valor: 2100, vigente: true })]);
    });
  });
});
