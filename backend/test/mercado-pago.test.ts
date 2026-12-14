import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquemaEnv } from '../src/config/env';
import { NombreMedioPago } from '../src/modules/medios-pago/medio-pago.entity';
import { configurarCaja, UBICACION_DE_PRUEBA } from '../src/modules/pagos/mercado-pago.caja';
import { crearClienteMercadoPago } from '../src/modules/pagos/mercado-pago.cliente';
import { EstadoCobro } from '../src/modules/pagos/procesador-pagos';
import { crearProcesadorMercadoPago } from '../src/modules/pagos/procesador-mercado-pago';

const TOKEN = 'credencial-de-prueba';
const ORDER = 'ORD01K371WBFDS4MD9JG0K8ZMECBE';
const PAGO = 'PAY01K371WBFDS4MD9JG0KCV6PRKQ';
const QR = '00020101021243650016com.mercadolibre63041094';

/** Respuesta de la API con un cuerpo JSON; sin cuerpo, vacía. */
const respuesta = (status: number, cuerpo?: unknown) =>
  new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status });

/** Order de $90,00 con los cambios indicados, como la informa la API. */
const order = (cambios: Record<string, unknown> = {}) => ({
  id: ORDER,
  type: 'qr',
  status: 'created',
  status_detail: 'created',
  total_amount: '90.00',
  transactions: { payments: [{ id: PAGO, amount: '90.00', status: 'created' }] },
  ...cambios,
});

const reembolso = (id: string, amount: string, status = 'processed') => ({ id, transaction_id: PAGO, amount, status });

/** Order pagada, con los reembolsos indicados. */
const pagada = (refunds: unknown[] = []) =>
  order({ status: 'processed', transactions: { payments: [{ id: PAGO, amount: '90.00' }], refunds } });

describe('Mercado Pago', () => {
  const fetchSimulado = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchSimulado.mockReset();
    vi.stubGlobal('fetch', fetchSimulado);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Solicitud enviada en la llamada indicada. */
  const llamada = (indice: number) => {
    const [url, opciones] = fetchSimulado.mock.calls[indice]!;
    return {
      url: String(url),
      metodo: opciones?.method,
      cabeceras: opciones?.headers as Record<string, string>,
      cuerpo: opciones?.body ? JSON.parse(String(opciones.body)) : undefined,
    };
  };

  describe('Procesador de pagos', () => {
    const procesador = crearProcesadorMercadoPago({ token: TOKEN, externalPosId: 'CAJA01' });
    const crear = (importe = 9000) =>
      procesador.crearCobro({ importe, medio: NombreMedioPago.DEBITO, descripcion: 'Venta V-00412' });
    const creada = () => respuesta(201, order({ type_response: { qr_data: QR } }));
    const noDisponible = { status: 503, code: 'PAGO_PROCESADOR_NO_DISPONIBLE' };

    it('D04: crea una order con código QR dinámico, vencimiento de 10 minutos y clave de idempotencia', async () => {
      vi.useFakeTimers({ now: new Date('2026-12-14T15:00:00Z'), toFake: ['Date'] });
      fetchSimulado.mockResolvedValueOnce(creada());

      expect(await crear()).toEqual({
        referencia: ORDER,
        estado: EstadoCobro.PENDIENTE,
        importe: 9000,
        qr: QR,
        vencimiento: new Date('2026-12-14T15:10:00Z'),
      });
      const { url, metodo, cabeceras, cuerpo } = llamada(0);
      expect(url).toBe('https://api.mercadopago.com/v1/orders');
      expect(metodo).toBe('POST');
      expect(cabeceras).toMatchObject({
        Authorization: `Bearer ${TOKEN}`,
        'X-Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/),
      });
      expect(cuerpo).toMatchObject({
        type: 'qr',
        total_amount: '90.00',
        description: 'Venta V-00412',
        expiration_time: 'PT10M',
        config: { qr: { external_pos_id: 'CAJA01', mode: 'dynamic' } },
        transactions: { payments: [{ amount: '90.00' }] },
        items: [{ title: 'Venta V-00412', unit_price: '90.00', quantity: 1 }],
      });
    });

    it('envía el importe con dos decimales, sin errores de punto flotante', async () => {
      fetchSimulado.mockImplementation(async () => creada());
      for (const [centavos, texto] of [
        [1999, '19.99'],
        [5, '0.05'],
        [999_999_999_999, '9999999999.99'],
      ] as const) {
        fetchSimulado.mockClear();
        await crear(centavos);
        expect(llamada(0).cuerpo.total_amount).toBe(texto);
      }
      await expect(crear(0)).rejects.toThrow(RangeError);
      await expect(crear(10.5)).rejects.toThrow(RangeError);
    });

    it('la referencia externa usa los caracteres admitidos y no se repite entre cobros de la misma venta', async () => {
      fetchSimulado.mockImplementation(async () => creada());
      await crear();
      await crear();
      const referencias = [llamada(0).cuerpo.external_reference, llamada(1).cuerpo.external_reference];
      for (const referencia of referencias) expect(referencia).toMatch(/^Venta-V-00412-[0-9a-f]{8}$/);
      expect(referencias[0]).not.toBe(referencias[1]);
      expect(llamada(0).cabeceras['X-Idempotency-Key']).not.toBe(llamada(1).cabeceras['X-Idempotency-Key']);

      await procesador.crearCobro({ importe: 100, medio: NombreMedioPago.DEBITO, descripcion: 'Devolución ñ '.repeat(20) });
      expect(llamada(2).cuerpo.external_reference).toMatch(/^[A-Za-z0-9_-]{64}$/);
    });

    it('si la respuesta no llega, repite la creación una vez con la misma clave', async () => {
      fetchSimulado.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(creada());
      expect((await crear()).referencia).toBe(ORDER);
      expect(fetchSimulado).toHaveBeenCalledTimes(2);
      expect(llamada(1).cabeceras['X-Idempotency-Key']).toBe(llamada(0).cabeceras['X-Idempotency-Key']);
      expect(llamada(1).cuerpo).toEqual(llamada(0).cuerpo);
    });

    it.each([
      ['un error de red', () => Promise.reject(new TypeError('fetch failed'))],
      ['un error del servidor', async () => respuesta(500, { errors: [{ code: 'internal_server_error' }] })],
      ['una credencial rechazada', async () => respuesta(401, { errors: [{ code: 'unauthorized', message: TOKEN }] })],
      ['una caja inexistente', async () => respuesta(404, { errors: [{ code: 'pos_not_found' }] })],
      ['una respuesta sin código QR', async () => respuesta(201, order())],
      ['una respuesta con otra forma', async () => respuesta(201, { resultado: 'ok' })],
      ['una respuesta que no es JSON', async () => new Response('<html></html>', { status: 200 })],
    ])('%s responde PAGO_PROCESADOR_NO_DISPONIBLE, sin exponer lo que informó Mercado Pago', async (_caso, responder) => {
      fetchSimulado.mockImplementation(responder);
      const error = await crear().catch((e: unknown) => e);
      expect(error).toMatchObject(noDisponible);
      expect(JSON.stringify((error as { cuerpo: unknown }).cuerpo)).not.toMatch(/unauthorized|pos_not_found|credencial/);
    });

    it.each([
      ['created', EstadoCobro.PENDIENTE],
      ['processing', EstadoCobro.PENDIENTE],
      ['processed', EstadoCobro.APROBADO],
      ['expired', EstadoCobro.RECHAZADO],
      ['canceled', EstadoCobro.RECHAZADO],
      ['failed', EstadoCobro.RECHAZADO],
      ['refunded', EstadoCobro.RECHAZADO],
    ])('una order en %s es un cobro %s', async (status, estado) => {
      fetchSimulado.mockResolvedValueOnce(respuesta(200, order({ status })));
      expect(await procesador.consultarEstado(ORDER)).toEqual({ referencia: ORDER, estado, importe: 9000 });
      expect(llamada(0)).toMatchObject({ url: `https://api.mercadopago.com/v1/orders/${ORDER}`, metodo: 'GET' });
    });

    it('una order con un reembolso parcial sigue aprobada', async () => {
      fetchSimulado.mockResolvedValueOnce(
        respuesta(200, { ...pagada([reembolso('REF1', '40.00')]), status_detail: 'partially_refunded' }),
      );
      expect((await procesador.consultarEstado(ORDER))?.estado).toBe(EstadoCobro.APROBADO);
    });

    it('no conoce una order inexistente ni una referencia de otro procesador, que no se consulta', async () => {
      fetchSimulado.mockResolvedValueOnce(respuesta(404, { errors: [{ code: 'order_not_found' }] }));
      expect(await procesador.consultarEstado(ORDER)).toBeNull();
      for (const ajena of ['SIM-9000-1f0c9a3e', 'Devolución D-00012']) {
        expect(await procesador.consultarEstado(ajena)).toBeNull();
        expect(await procesador.cancelarCobro(ajena)).toBe(false);
        expect(await procesador.reintegrar(ajena, 9000)).toBeNull();
      }
      expect(fetchSimulado).toHaveBeenCalledOnce();
    });

    it('una consulta sin respuesta no resuelve el cobro', async () => {
      fetchSimulado.mockRejectedValue(new TypeError('fetch failed'));
      await expect(procesador.consultarEstado(ORDER)).rejects.toMatchObject(noDisponible);
    });

    it('cancela una order sin pagar, con clave de idempotencia', async () => {
      fetchSimulado.mockResolvedValueOnce(respuesta(200, order({ status: 'canceled' })));
      expect(await procesador.cancelarCobro(ORDER)).toBe(true);
      expect(llamada(0)).toMatchObject({ url: `https://api.mercadopago.com/v1/orders/${ORDER}/cancel`, metodo: 'POST' });
      expect(llamada(0).cabeceras['X-Idempotency-Key']).toEqual(expect.any(String));
    });

    it('no cancela una order que ya se pagó o venció', async () => {
      fetchSimulado.mockResolvedValueOnce(respuesta(409, { errors: [{ code: 'cannot_cancel_order' }] }));
      expect(await procesador.cancelarCobro(ORDER)).toBe(false);
      fetchSimulado.mockResolvedValueOnce(respuesta(401, { errors: [{ code: 'unauthorized' }] }));
      await expect(procesador.cancelarCobro(ORDER)).rejects.toMatchObject(noDisponible);
    });

    it('reembolsa el total sin cuerpo en la solicitud', async () => {
      fetchSimulado
        .mockResolvedValueOnce(respuesta(200, pagada()))
        .mockResolvedValueOnce(
          respuesta(201, { id: ORDER, status: 'refunded', transactions: { refunds: [reembolso('REF1', '90.00', 'processing')] } }),
        );
      expect(await procesador.reintegrar(ORDER, 9000)).toEqual({ referencia: 'REF1', importe: 9000 });
      const { url, cuerpo, cabeceras } = llamada(1);
      expect(url).toBe(`https://api.mercadopago.com/v1/orders/${ORDER}/refund`);
      expect(cuerpo).toBeUndefined();
      expect(cabeceras['X-Idempotency-Key']).toEqual(expect.any(String));
    });

    it('reembolsa una parte indicando el pago y el importe, también después de otro reembolso', async () => {
      const previo = reembolso('REF1', '40.00');
      fetchSimulado
        .mockResolvedValueOnce(respuesta(200, pagada([previo])))
        .mockResolvedValueOnce(
          respuesta(201, { id: ORDER, transactions: { refunds: [previo, reembolso('REF2', '50.00')] } }),
        );
      expect(await procesador.reintegrar(ORDER, 5000)).toEqual({ referencia: 'REF2', importe: 5000 });
      expect(llamada(1).cuerpo).toEqual({ transactions: [{ id: PAGO, amount: '50.00' }] });
    });

    it('no reembolsa más que lo que queda, ni una order sin pagar, y no envía la solicitud', async () => {
      fetchSimulado.mockImplementation(async () => respuesta(200, pagada([reembolso('REF1', '40.00')])));
      expect(await procesador.reintegrar(ORDER, 5001)).toBeNull();
      expect(await procesador.reintegrar(ORDER, 0)).toBeNull();
      fetchSimulado.mockImplementation(async () => respuesta(200, order()));
      expect(await procesador.reintegrar(ORDER, 9000)).toBeNull();
      for (const [, opciones] of fetchSimulado.mock.calls) expect(opciones?.method).toBe('GET');
    });

    it('un reembolso que Mercado Pago no admite cuenta como rechazado; una falla del servicio, no', async () => {
      fetchSimulado
        .mockResolvedValueOnce(respuesta(200, pagada()))
        .mockResolvedValueOnce(respuesta(428, { errors: [{ code: 'insufficient_money_for_refund' }] }));
      expect(await procesador.reintegrar(ORDER, 9000)).toBeNull();

      fetchSimulado
        .mockResolvedValueOnce(respuesta(200, pagada()))
        .mockImplementation(async () => respuesta(500, { errors: [{ code: 'internal_server_error' }] }));
      await expect(procesador.reintegrar(ORDER, 9000)).rejects.toMatchObject(noDisponible);
    });
  });

  describe('Sucursal y caja', () => {
    const datos = { userId: '123456', externalStoreId: 'SUCURSAL01', externalPosId: 'SUCURSAL01CAJA01' };
    const configurar = () => configurarCaja(crearClienteMercadoPago(TOKEN), datos);
    const sucursal = { id: 30163646, external_id: 'SUCURSAL01' };
    const caja = { id: 1234567, external_id: 'SUCURSAL01CAJA01' };

    it('crea la sucursal y la caja que faltan', async () => {
      fetchSimulado
        .mockResolvedValueOnce(respuesta(200, { paging: { total: 0 }, results: [] }))
        .mockResolvedValueOnce(respuesta(201, sucursal))
        .mockResolvedValueOnce(respuesta(200, { paging: { total: 0 }, data: [] }))
        .mockResolvedValueOnce(respuesta(201, caja));
      expect(await configurar()).toEqual({
        sucursal: { id: '30163646', creada: true },
        caja: { id: '1234567', creada: true },
      });
      expect(llamada(1)).toMatchObject({
        url: 'https://api.mercadopago.com/users/123456/stores',
        metodo: 'POST',
        cuerpo: { external_id: 'SUCURSAL01', location: UBICACION_DE_PRUEBA },
      });
      expect(llamada(3)).toMatchObject({
        url: 'https://api.mercadopago.com/v2/pos',
        metodo: 'POST',
        cuerpo: { store_id: '30163646', external_id: 'SUCURSAL01CAJA01', config: { qr: { operating_mode: 'pdv' } } },
      });
    });

    it('no crea lo que ya existe', async () => {
      fetchSimulado
        // La documentación muestra la búsqueda de sucursales dentro de una lista
        .mockResolvedValueOnce(respuesta(200, [{ paging: { total: 1 }, results: [sucursal] }]))
        .mockResolvedValueOnce(respuesta(200, { paging: { total: 1 }, data: [caja] }));
      expect(await configurar()).toEqual({
        sucursal: { id: '30163646', creada: false },
        caja: { id: '1234567', creada: false },
      });
      for (const [, opciones] of fetchSimulado.mock.calls) expect(opciones?.method).toBe('GET');
    });

    it('informa el motivo si Mercado Pago no permite crearlas', async () => {
      fetchSimulado
        .mockResolvedValueOnce(respuesta(404, { error: 'store_not_found' }))
        .mockResolvedValueOnce(respuesta(400, { error: 'validation_error', message: 'location.state_name was invalid' }));
      await expect(configurar()).rejects.toThrow(/crear la sucursal: 400 validation_error: location\.state_name/);
    });
  });

  describe('Variables de entorno', () => {
    const base = { ...process.env, MP_ACCESS_TOKEN: '', MP_USER_ID: '', MP_EXTERNAL_STORE_ID: '', MP_EXTERNAL_POS_ID: '' };
    const faltantes = (cambios: Record<string, string>) => {
      const resultado = esquemaEnv.safeParse({ ...base, ...cambios });
      return resultado.success ? [] : resultado.error.issues.map((issue) => issue.path.join('.'));
    };

    it('la credencial y la cuenta son obligatorias solo con PROCESADOR_PAGOS=mercado-pago', () => {
      expect(faltantes({ PROCESADOR_PAGOS: '' })).toEqual([]);
      expect(faltantes({ PROCESADOR_PAGOS: 'simulado' })).toEqual([]);
      expect(faltantes({ PROCESADOR_PAGOS: 'mercado-pago' })).toEqual(['MP_ACCESS_TOKEN', 'MP_USER_ID']);
      expect(faltantes({ PROCESADOR_PAGOS: 'mercado-pago', MP_ACCESS_TOKEN: TOKEN, MP_USER_ID: '123456' })).toEqual([]);
      expect(faltantes({ PROCESADOR_PAGOS: 'otro' })).toEqual(['PROCESADOR_PAGOS']);
    });

    it('la sucursal y la caja tienen un identificador por defecto y admiten solo letras y números', () => {
      expect(esquemaEnv.parse({ ...base, PROCESADOR_PAGOS: 'simulado' })).toMatchObject({
        PROCESADOR_PAGOS: 'simulado',
        MP_EXTERNAL_STORE_ID: 'SUCURSAL01',
        MP_EXTERNAL_POS_ID: 'SUCURSAL01CAJA01',
      });
      expect(faltantes({ PROCESADOR_PAGOS: 'simulado', MP_EXTERNAL_POS_ID: 'caja-01' })).toEqual(['MP_EXTERNAL_POS_ID']);
    });
  });
});
