import type { FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { configuracionVencimientosService } from '../configuracion-vencimientos/configuracion-vencimientos.service';
import { CompromisoPago } from './compromiso-pago.entity';
import { conSituacion, limitePorVencer, SIN_PAGO, type CompromisoConSituacion } from './compromisos-pago.service';

/** Compromisos que vencen o vencieron un día. Importes en centavos. */
export interface DiaDeVencimiento {
  fecha: string;
  vencido: boolean;
  pendiente: number;
  interes: number;
  compromisos: CompromisoConSituacion[];
}

export interface AgendaDeVencimientos {
  diasAnticipacion: number;
  dias: DiaDeVencimiento[];
}

export interface CantidadDeVencimientos {
  vencidos: number;
  porVencer: number;
}

/**
 * Vencimientos de los compromisos de pago (CUU6.2; decisiones de implementación, COMPROMISO_PAGO): los vencidos y los que
 * vencen dentro de los días de anticipación configurados. No se guarda ninguno de los dos.
 */
export const vencimientosService = {
  /** Vencidos y por vencer, agrupados por día de vencimiento, con el total de cada día. */
  async agenda(proveedorId?: number): Promise<AgendaDeVencimientos> {
    const limite = await limitePorVencer(diaEnArgentina());
    const compromisos = (await em().find(
      CompromisoPago,
      {
        ...SIN_PAGO,
        fechaVencimiento: { $lte: limite },
        ...(proveedorId === undefined ? {} : { factura: { proveedor: proveedorId } }),
      } as FilterQuery<CompromisoPago>,
      { populate: ['factura.proveedor'], orderBy: { fechaVencimiento: 'asc', id: 'asc' } },
    )) as CompromisoPago[];

    const dias = new Map<string, DiaDeVencimiento>();
    for (const situacion of await conSituacion(compromisos)) {
      const fecha = situacion.compromiso.fechaVencimiento;
      const dia = dias.get(fecha) ?? { fecha, vencido: situacion.vencido, pendiente: 0, interes: 0, compromisos: [] };
      dia.pendiente += situacion.pendiente;
      dia.interes += situacion.interes;
      dia.compromisos.push(situacion);
      dias.set(fecha, dia);
    }
    return { diasAnticipacion: await configuracionVencimientosService.diasAnticipacion(), dias: [...dias.values()] };
  },

  /** Cantidades para el aviso de la aplicación, sin traer los compromisos. */
  async contar(): Promise<CantidadDeVencimientos> {
    const hoy = diaEnArgentina();
    const limite = await limitePorVencer(hoy);
    return {
      vencidos: await em().count(CompromisoPago, { ...SIN_PAGO, fechaVencimiento: { $lt: hoy } }),
      porVencer: await em().count(CompromisoPago, { ...SIN_PAGO, fechaVencimiento: { $gte: hoy, $lte: limite } }),
    };
  },
};
