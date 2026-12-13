import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { Descuento } from '../src/modules/descuentos/descuento.entity';
import { Producto, TipoProducto } from '../src/modules/productos/producto.entity';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/descuentos';
const hoy = () => diaEnArgentina();

describe('Descuentos', () => {
  const contexto = usarContextoDePrueba();
  let escenario: EscenarioDeVentas;
  let cookie: string[];
  let categoriaId: number;

  beforeEach(async () => {
    // Producto «Copa de vino Rigolleau» de $4.500 con dos variantes, en la categoría «Cristalería»
    escenario = await prepararEscenarioDeVentas(contexto);
    await crearUsuario(contexto.orm, { nombreUsuario: 'promociones', permisos: ['descuentos:editar'] });
    cookie = await iniciarSesion(contexto.app, 'promociones');
    const producto = await contexto.orm.em.fork().findOneOrFail(Producto, escenario.productoId);
    categoriaId = producto.categoria.id;
  });

  const valido = () => ({
    nombre: 'Semana de la cristalería',
    tipoDescuento: 'PORCENTAJE',
    valor: 10,
    aplicableA: 'TODA_TIENDA',
    categoriaId: null,
    productoId: null,
    varianteId: null,
    fechaInicio: hoy(),
    fechaFin: sumarDias(hoy(), 7),
    cantidadMinimaCompra: 1,
  });
  const crear = (cambios: Record<string, unknown> = {}) =>
    request(contexto.app)
      .post(RUTA)
      .set('Cookie', cookie)
      .send({ ...valido(), ...cambios });
  const editar = (id: number, cambios: Record<string, unknown> = {}) =>
    request(contexto.app)
      .put(`${RUTA}/${id}`)
      .set('Cookie', cookie)
      .send({ ...valido(), ...cambios });
  const cancelar = (id: number) => request(contexto.app).post(`${RUTA}/${id}/cancelar`).set('Cookie', cookie);
  const listar = (query: Record<string, unknown> = {}) =>
    request(contexto.app).get(RUTA).set('Cookie', cookie).query(query);
  /** Descuento que el módulo informa para una línea, con el precio vigente de la variante ($4.500). */
  const vigente = async (varianteId: number, cantidad: number) =>
    (
      await request(contexto.app)
        .get('/api/ventas/descuento-vigente')
        .set('Cookie', escenario.cookie)
        .query({ varianteId, cantidad })
        .expect(200)
    ).body.datos.descuento;
  const moverFechas = (id: number, fechaInicio: string, fechaFin: string) =>
    contexto.orm.em.fork().nativeUpdate(Descuento, { id }, { fechaInicio, fechaFin });

  describe('POST /api/descuentos', () => {
    it('crea un descuento para toda la tienda', async () => {
      const { body } = await crear().expect(201);
      expect(body.datos).toEqual({
        id: expect.any(Number),
        ...valido(),
        categoriaId: undefined,
        productoId: undefined,
        varianteId: undefined,
        alcance: null,
        fechaCancelacion: null,
        estado: 'VIGENTE',
        categoria: null,
        producto: null,
        variante: null,
        fechaUltimaModificacion: expect.any(String),
      });
    });

    it('crea descuentos para una categoría, un producto y una variante, con el nombre de su alcance', async () => {
      const categoria = await crear({ aplicableA: 'CATEGORIA', categoriaId }).expect(201);
      expect(categoria.body.datos).toMatchObject({
        alcance: 'Cristalería',
        categoria: { id: categoriaId, nombre: 'Cristalería' },
      });
      const producto = await crear({ aplicableA: 'PRODUCTO', productoId: escenario.productoId }).expect(201);
      expect(producto.body.datos.alcance).toBe('Copa de vino Rigolleau');
      const variante = await crear({ aplicableA: 'PRODUCTO_VARIANTE', varianteId: escenario.variantes[0] }).expect(
        201,
      );
      expect(variante.body.datos).toMatchObject({
        alcance: 'Copa de vino Rigolleau · Ámbar · 350 ml',
        variante: { id: escenario.variantes[0], codigoSku: expect.any(String) },
      });
    });

    it('acepta un importe fijo por unidad y una fecha de inicio futura', async () => {
      const { body } = await crear({
        tipoDescuento: 'FIJO_MONTO',
        valor: 350.5,
        fechaInicio: sumarDias(hoy(), 3),
        fechaFin: sumarDias(hoy(), 3),
      }).expect(201);
      expect(body.datos).toMatchObject({ valor: 350.5, estado: 'PROGRAMADO' });
    });

    it('valida el valor, la cantidad mínima y las fechas', async () => {
      const porcentaje = await crear({ valor: 100.01 }).expect(400);
      expect(porcentaje.body.campos).toEqual({ valor: 'FUERA_DE_RANGO' });
      await crear({ valor: 100 }).expect(201);
      expect((await crear({ valor: 0 }).expect(400)).body.campos).toEqual({ valor: 'FUERA_DE_RANGO' });
      expect((await crear({ valor: 5.555 }).expect(400)).body.campos).toEqual({ valor: 'FORMATO_INVALIDO' });
      expect((await crear({ cantidadMinimaCompra: 0 }).expect(400)).body.campos).toEqual({
        cantidadMinimaCompra: 'FUERA_DE_RANGO',
      });
      const fechas = await crear({ fechaInicio: sumarDias(hoy(), 2), fechaFin: sumarDias(hoy(), 1) }).expect(400);
      expect(fechas.body.campos).toEqual({ fechaFin: 'FUERA_DE_RANGO' });
      expect((await crear({ tipoDescuento: 'POR_VOLUMEN' }).expect(400)).body.campos).toEqual({
        tipoDescuento: 'VALOR_NO_PERMITIDO',
      });
    });

    it('exige solo la relación que corresponde al alcance', async () => {
      const falta = await crear({ aplicableA: 'CATEGORIA' }).expect(400);
      expect(falta.body.campos).toEqual({ categoriaId: 'REQUERIDO' });
      const sobra = await crear({ aplicableA: 'PRODUCTO', productoId: escenario.productoId, categoriaId }).expect(400);
      expect(sobra.body.campos).toEqual({ categoriaId: 'VALOR_NO_PERMITIDO' });
      const tienda = await crear({ varianteId: escenario.variantes[0] }).expect(400);
      expect(tienda.body.campos).toEqual({ varianteId: 'VALOR_NO_PERMITIDO' });
      await crear({ aplicableA: 'PRODUCTO', productoId: 999999 }).expect(404);
    });

    it('rechaza una fecha de fin anterior a hoy', async () => {
      const { body } = await crear({ fechaInicio: sumarDias(hoy(), -5), fechaFin: sumarDias(hoy(), -1) }).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'DESCUENTO_FECHA_FIN_PASADA',
        mensaje: 'La fecha de fin no puede ser anterior al día de hoy.',
        campos: { fechaFin: 'DESCUENTO_FECHA_FIN_PASADA' },
      });
    });

    it('rechaza un producto de tipo servicio', async () => {
      await contexto.orm.em
        .fork()
        .nativeUpdate(Producto, { id: escenario.productoId }, { tipo: TipoProducto.SERVICIO });
      const producto = await crear({ aplicableA: 'PRODUCTO', productoId: escenario.productoId }).expect(409);
      expect(producto.body.campos).toEqual({ productoId: 'DESCUENTO_SERVICIO' });
      const variante = await crear({ aplicableA: 'PRODUCTO_VARIANTE', varianteId: escenario.variantes[1] }).expect(409);
      expect(variante.body.campos).toEqual({ varianteId: 'DESCUENTO_SERVICIO' });
    });

    it('exige el permiso de editar descuentos', async () => {
      await request(contexto.app).post(RUTA).set('Cookie', escenario.cookie).send(valido()).expect(403);
      await request(contexto.app).get(RUTA).set('Cookie', escenario.cookie).expect(403);
    });

    it('RNS-AUD-02: registra el alta en la auditoría', async () => {
      const { body } = await crear().expect(201);
      const registros = await contexto.orm.em.fork().find(ObjetoAuditoria, { entidad: 'DESCUENTO' });
      expect(registros.length).toBeGreaterThan(0);
      expect(registros.every((r) => r.idEntidad === body.datos.id && r.accion === 'ALTA')).toBe(true);
    });
  });

  describe('GET /api/descuentos', () => {
    it('lista con búsqueda y filtros por estado y alcance', async () => {
      const vigenteId = (await crear({ nombre: 'Liquidación de copas' }).expect(201)).body.datos.id;
      await crear({ nombre: 'Navidad', fechaInicio: sumarDias(hoy(), 10), fechaFin: sumarDias(hoy(), 20) }).expect(
        201,
      );
      const finalizadoId = (await crear({ nombre: 'Día del padre', aplicableA: 'CATEGORIA', categoriaId }).expect(201))
        .body.datos.id;
      await moverFechas(finalizadoId, sumarDias(hoy(), -30), sumarDias(hoy(), -1));
      const canceladoId = (await crear({ nombre: 'Primavera' }).expect(201)).body.datos.id;
      await cancelar(canceladoId).expect(200);

      const nombres = async (query: Record<string, unknown>) =>
        (await listar({ orden: 'nombre', ...query }).expect(200)).body.datos.map((d: { nombre: string }) => d.nombre);
      expect(await nombres({})).toEqual(['Día del padre', 'Liquidación de copas', 'Navidad', 'Primavera']);
      expect(await nombres({ estado: 'VIGENTE' })).toEqual(['Liquidación de copas']);
      expect(await nombres({ estado: 'PROGRAMADO' })).toEqual(['Navidad']);
      expect(await nombres({ estado: 'FINALIZADO' })).toEqual(['Día del padre']);
      expect(await nombres({ estado: 'CANCELADO' })).toEqual(['Primavera']);
      expect(await nombres({ aplicableA: 'CATEGORIA' })).toEqual(['Día del padre']);
      expect(await nombres({ q: 'copas' })).toEqual(['Liquidación de copas']);
      const { body } = await request(contexto.app).get(`${RUTA}/${vigenteId}`).set('Cookie', cookie).expect(200);
      expect(body.datos.estado).toBe('VIGENTE');
    });
  });

  describe('PUT /api/descuentos/:id y POST /api/descuentos/:id/cancelar', () => {
    it('edita un descuento y cambia su alcance', async () => {
      const { body } = await crear().expect(201);
      const editado = await editar(body.datos.id, {
        nombre: 'Copas de vino',
        aplicableA: 'PRODUCTO',
        productoId: escenario.productoId,
        valor: 12.5,
      }).expect(200);
      expect(editado.body.datos).toMatchObject({
        nombre: 'Copas de vino',
        valor: 12.5,
        aplicableA: 'PRODUCTO',
        producto: { id: escenario.productoId },
      });
    });

    it('cancela un descuento, que deja de regir y no se edita ni se cancela de nuevo', async () => {
      const { body } = await crear().expect(201);
      expect(await vigente(escenario.variantes[0]!, 1)).not.toBeNull();
      const cancelado = await cancelar(body.datos.id).expect(200);
      expect(cancelado.body.datos).toMatchObject({ estado: 'CANCELADO', fechaCancelacion: hoy() });
      expect(await vigente(escenario.variantes[0]!, 1)).toBeNull();
      expect((await editar(body.datos.id).expect(409)).body.code).toBe('DESCUENTO_CANCELADO');
      expect((await cancelar(body.datos.id).expect(409)).body.code).toBe('DESCUENTO_CANCELADO');
    });

    it('un descuento finalizado no se edita ni se cancela', async () => {
      const { body } = await crear().expect(201);
      await moverFechas(body.datos.id, sumarDias(hoy(), -10), sumarDias(hoy(), -2));
      expect((await editar(body.datos.id).expect(409)).body.code).toBe('DESCUENTO_FINALIZADO');
      expect((await cancelar(body.datos.id).expect(409)).body.code).toBe('DESCUENTO_FINALIZADO');
    });
  });

  describe('Descuento vigente de una línea de venta', () => {
    const [ambar, transparente] = [0, 1];

    it('rige el descuento cuya vigencia incluye hoy y cuyo alcance incluye la variante', async () => {
      expect(await vigente(escenario.variantes[ambar]!, 1)).toBeNull();
      await crear({ nombre: 'Ámbar', valor: 7, aplicableA: 'PRODUCTO_VARIANTE', varianteId: escenario.variantes[ambar] });
      expect(await vigente(escenario.variantes[ambar]!, 1)).toEqual({ nombre: 'Ámbar', porcentaje: 7 });
      expect(await vigente(escenario.variantes[transparente]!, 1)).toBeNull();
      // Uno programado todavía no rige
      await crear({ nombre: 'Navidad', valor: 30, fechaInicio: sumarDias(hoy(), 1), fechaFin: sumarDias(hoy(), 2) });
      expect(await vigente(escenario.variantes[transparente]!, 1)).toBeNull();
    });

    it('un descuento de una categoría alcanza a los productos de sus subcategorías', async () => {
      const fork = contexto.orm.em.fork();
      const hogar = fork.create(Categoria, { nombre: 'Hogar', descripcion: 'Artículos para el hogar.', padre: null });
      await fork.flush();
      await fork.nativeUpdate(Categoria, { id: categoriaId }, { padre: hogar.id });
      await crear({ nombre: 'Mes del hogar', valor: 8, aplicableA: 'CATEGORIA', categoriaId: hogar.id }).expect(201);
      expect(await vigente(escenario.variantes[transparente]!, 1)).toEqual({ nombre: 'Mes del hogar', porcentaje: 8 });
    });

    it('RNS-DESC-07: si varios alcanzan a la línea, rige el de mayor beneficio, sin sumarse', async () => {
      await crear({ nombre: 'Tienda', valor: 5 });
      await crear({ nombre: 'Copas', valor: 12, aplicableA: 'PRODUCTO', productoId: escenario.productoId });
      await crear({ nombre: 'Cristalería', valor: 9, aplicableA: 'CATEGORIA', categoriaId });
      expect(await vigente(escenario.variantes[ambar]!, 1)).toEqual({ nombre: 'Copas', porcentaje: 12 });
    });

    it('RNS-DESC-07: con el mismo beneficio, rige el de alcance más específico', async () => {
      await crear({ nombre: 'Tienda', valor: 10 });
      await crear({ nombre: 'Variante', valor: 10, aplicableA: 'PRODUCTO_VARIANTE', varianteId: escenario.variantes[0] });
      await crear({ nombre: 'Producto', valor: 10, aplicableA: 'PRODUCTO', productoId: escenario.productoId });
      expect(await vigente(escenario.variantes[ambar]!, 1)).toEqual({ nombre: 'Variante', porcentaje: 10 });
    });

    it('escalas por cantidad: rige el mayor descuento cuya cantidad mínima alcanza la línea', async () => {
      await crear({ nombre: 'Desde 1', valor: 5 });
      await crear({ nombre: 'Desde 3', valor: 10, cantidadMinimaCompra: 3 });
      await crear({ nombre: 'Desde 6', valor: 15, cantidadMinimaCompra: 6 });
      expect(await vigente(escenario.variantes[ambar]!, 2)).toEqual({ nombre: 'Desde 1', porcentaje: 5 });
      expect(await vigente(escenario.variantes[ambar]!, 3)).toEqual({ nombre: 'Desde 3', porcentaje: 10 });
      expect(await vigente(escenario.variantes[ambar]!, 8)).toEqual({ nombre: 'Desde 6', porcentaje: 15 });
    });

    it('un importe fijo se descuenta de cada unidad y se expresa como porcentaje del precio', async () => {
      // $450 sobre $4.500 es el 10 %; $5.000 supera el precio y queda en 100 %
      await crear({ nombre: 'Fijo', tipoDescuento: 'FIJO_MONTO', valor: 450 });
      expect(await vigente(escenario.variantes[ambar]!, 1)).toEqual({ nombre: 'Fijo', porcentaje: 10 });
      await crear({ nombre: 'Mayor que el precio', tipoDescuento: 'FIJO_MONTO', valor: 5000 });
      expect(await vigente(escenario.variantes[ambar]!, 1)).toEqual({ nombre: 'Mayor que el precio', porcentaje: 100 });
    });

    it('la venta registrada guarda el porcentaje del descuento vigente', async () => {
      await crear({ nombre: 'Copas', valor: 15, aplicableA: 'PRODUCTO', productoId: escenario.productoId });
      const { body } = await escenario.registrar().expect(201);
      expect(body.datos.lineas[0].descuentoAplicado).toBe(15);
      expect(body.datos).toMatchObject({ totalBruto: 9000, totalDescuentos: 1350, totalNeto: 7650 });
    });
  });

  describe('POST /api/descuentos/liquidacion', () => {
    const liquidacion = (cambios: Record<string, unknown> = {}) => ({
      nombre: 'Liquidación de cristalería',
      porcentaje: 30,
      fechaInicio: hoy(),
      fechaFin: sumarDias(hoy(), 30),
      varianteIds: escenario.variantes,
      ...cambios,
    });
    const liquidar = (cambios: Record<string, unknown> = {}) =>
      request(contexto.app).post(`${RUTA}/liquidacion`).set('Cookie', cookie).send(liquidacion(cambios));

    it('CUU8.2: crea un descuento por porcentaje para cada variante elegida, desde la primera unidad', async () => {
      const { body } = await liquidar().expect(201);
      expect(body.datos).toHaveLength(2);
      expect(body.datos[0]).toMatchObject({
        nombre: 'Liquidación de cristalería',
        tipoDescuento: 'PORCENTAJE',
        valor: 30,
        aplicableA: 'PRODUCTO_VARIANTE',
        cantidadMinimaCompra: 1,
        fechaFin: sumarDias(hoy(), 30),
        estado: 'VIGENTE',
      });
      expect(await vigente(escenario.variantes[1]!, 1)).toEqual({
        nombre: 'Liquidación de cristalería',
        porcentaje: 30,
      });
    });

    it('no crea ninguno si una variante no existe', async () => {
      await liquidar({ varianteIds: [escenario.variantes[0], 999_999] }).expect(404);
      expect(await contexto.orm.em.fork().count(Descuento)).toBe(0);
    });

    it('rechaza un servicio, un porcentaje fuera de rango, variantes repetidas y una fecha de fin pasada', async () => {
      await contexto.orm.em
        .fork()
        .nativeUpdate(Producto, { id: escenario.productoId }, { tipo: TipoProducto.SERVICIO });
      const servicio = await liquidar().expect(409);
      expect(servicio.body.campos).toEqual({ varianteIds: 'DESCUENTO_SERVICIO' });

      const invalida = await liquidar({ porcentaje: 0, varianteIds: [1, 1] }).expect(400);
      expect(invalida.body.campos).toEqual({ porcentaje: 'FUERA_DE_RANGO', varianteIds: 'FORMATO_INVALIDO' });
      const excede = await liquidar({ porcentaje: 100.5 }).expect(400);
      expect(excede.body.campos).toEqual({ porcentaje: 'FUERA_DE_RANGO' });

      const pasada = await liquidar({ fechaInicio: sumarDias(hoy(), -5), fechaFin: sumarDias(hoy(), -1) }).expect(409);
      expect(pasada.body.code).toBe('DESCUENTO_FECHA_FIN_PASADA');
      expect(await contexto.orm.em.fork().count(Descuento)).toBe(0);
    });

    it('exige el permiso de descuentos', async () => {
      await request(contexto.app)
        .post(`${RUTA}/liquidacion`)
        .set('Cookie', escenario.cookie)
        .send(liquidacion())
        .expect(403);
    });
  });

  describe('Uso del alcance', () => {
    it('una categoría que es alcance de un descuento se da de baja de forma lógica', async () => {
      const fork = contexto.orm.em.fork();
      const vacia = fork.create(Categoria, { nombre: 'Temporada', descripcion: 'Artículos de temporada.', padre: null });
      await fork.flush();
      await crear({ aplicableA: 'CATEGORIA', categoriaId: vacia.id }).expect(201);
      await crearUsuario(contexto.orm, { nombreUsuario: 'parametros', permisos: ['parametros:editar'] });
      const parametros = await iniciarSesion(contexto.app, 'parametros');
      await request(contexto.app)
        .delete(`/api/categorias/${vacia.id}`)
        .set('Cookie', parametros)
        .expect(200, { datos: { baja: 'logica' } });
    });
  });
});
