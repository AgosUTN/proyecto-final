import { LockMode } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { em } from '../../shared/db/orm';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { paginar } from '../../shared/http/paginacion';
import { reintegrosDeVenta } from '../comprobantes/notas-credito.consultas';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import type { NombreMedioPago } from '../medios-pago/medio-pago.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { cobradoDeCuota, saldoDeCuota, type Cuota } from '../ventas/cuota.entity';
import { EstadoVenta, Venta } from '../ventas/venta.entity';
import { numeroDeRecibo, Recibo } from './recibo.entity';
import { ERRORES } from './recibos.errors';
import { generarPdfDeRecibo } from './recibos.pdf';
import type { ReciboPaginaDto } from './recibos.schemas';

export interface CobroDeCuota {
  importe: number;
  medioPago: NombreMedioPago;
  referencia: string | null;
}

/** Recibos de los cobros a clientes mayoristas (decisiones de implementación, RECIBO). */
export const recibosService = {
  listar({ clienteMayoristaId, ventaId, ...query }: ReciboPaginaDto) {
    return paginar(em(), Recibo, query, {
      where: {
        ...(clienteMayoristaId === undefined ? {} : { clienteMayorista: clienteMayoristaId }),
        ...(ventaId === undefined ? {} : { venta: ventaId }),
      },
      populate: ['usuario'],
    });
  },

  /**
   * Registra el recibo del cobro de una cuota, con su saldo antes del cobro. Lo usa ventas, dentro de su transacción y
   * antes de actualizar la cuota. Requiere la venta con sus cuotas y su cliente mayorista.
   */
  async emitir(venta: Venta, cuota: Cuota, cobro: CobroDeCuota): Promise<Recibo> {
    const usuarioId = contextoSesion.usuarioId();
    if (usuarioId === null || !venta.clienteMayorista) {
      throw new Error('El recibo requiere una sesión y una venta mayorista.');
    }
    const recibo = em().create(Recibo, {
      ...cobro,
      fecha: new Date(),
      clienteMayorista: venta.clienteMayorista,
      venta,
      numeroCuota: cuota.numeroCuota,
      cantidadCuotas: venta.cuotas.length,
      fechaVencimiento: cuota.fechaVencimiento,
      saldoAnterior: saldoDeCuota(cuota),
      usuario: em().getReference(Usuario, usuarioId),
    });
    await em().flush();
    await em().populate(recibo, ['usuario']);
    return recibo;
  },

  /** Anula un recibo: la cuota vuelve a adeudar su importe. El recibo se conserva, con la fecha de su anulación. */
  async anular(id: number): Promise<Recibo> {
    return em().transactional(async () => {
      const { venta: referencia } = await em().findOneOrFail(Recibo, { id });
      const venta = await em().findOneOrFail(
        Venta,
        { id: referencia.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      await em().populate(venta, ['cuotas'], { refresh: true });
      const recibo = await em().findOneOrFail(Recibo, { id }, { refresh: true, populate: ['usuario'] });
      if (recibo.fechaAnulacion) throw new ApiError(ERRORES.YA_ANULADO);
      if (venta.estado === EstadoVenta.CANCELADA) throw new ApiError(ERRORES.VENTA_CANCELADA);

      const cuotas = venta.cuotas.getItems();
      const cuota = cuotas.find((c) => c.numeroCuota === recibo.numeroCuota);
      if (!cuota) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
      const cobrado = cuotas.reduce((total, c) => total + cobradoDeCuota(c), 0);
      const { reintegrado } = await reintegrosDeVenta(venta);
      if (cobrado - recibo.importe < reintegrado || recibo.importe > cuota.importeCobrado) {
        throw new ApiError(ERRORES.COBRO_REINTEGRADO);
      }

      cuota.importeCobrado -= recibo.importe;
      cuota.fechaPago = null;
      recibo.fechaAnulacion = new Date();
      const usuarioId = contextoSesion.usuarioId();
      recibo.usuarioAnulacion = usuarioId === null ? null : em().getReference(Usuario, usuarioId);
      await em().flush();
      return recibo;
    });
  },

  async archivo(id: number): Promise<{ contenido: Buffer; nombre: string }> {
    const recibo = await em().findOneOrFail(Recibo, { id }, { populate: ['usuario', 'clienteMayorista'] });
    const { razonSocial, cuit, condicionIva, ...fiscales } = await datosFiscalesService.obtener();
    if (!razonSocial || !cuit) throw new ApiError(ERRORES.ARCHIVO_NO_DISPONIBLE);
    const contenido = await generarPdfDeRecibo(recibo, {
      razonSocial,
      cuit,
      condicionIva,
      domicilioComercial: fiscales.domicilioComercial ?? null,
      ingresosBrutos: fiscales.ingresosBrutos ?? null,
      inicioActividades: fiscales.inicioActividades ?? null,
    });
    return { contenido, nombre: `recibo-${numeroDeRecibo(id).toLowerCase()}.pdf` };
  },
};
