import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { em } from '../../shared/db/orm';
import { montoACentavos } from '../../shared/dinero';
import { ApiError } from '../../shared/http/api-error';
import { proveedoresService } from '../proveedores/proveedores.service';
import { Usuario } from '../usuarios/usuario.entity';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { ERRORES } from './comprobantes-proveedor.errors';
import { datosFiscales, subtotalDe } from './comprobantes-proveedor.fiscales';
import { acreditaciones } from './comprobantes-proveedor.grupos';
import { imputacionService } from './comprobantes-proveedor.imputacion';
import { incidenciasPorAcreditar } from './comprobantes-proveedor.incidencias';
import type { NotaCreditoAltaDto } from './comprobantes-proveedor.schemas';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/**
 * Importe de la factura que todavía puede acreditarse, en centavos: su total menos el de sus notas de crédito no
 * anuladas.
 */
export async function importeAcreditable(factura: ComprobanteProveedor): Promise<number> {
  const notas = await em().find(ComprobanteProveedor, {
    facturaOriginal: factura.id,
    estado: { $ne: EstadoComprobanteProveedor.ANULADO },
  });
  return factura.importeTotal - notas.reduce((total, nota) => total + nota.importeTotal, 0);
}

/**
 * Registro de una nota de crédito dentro de su transacción (decisiones de implementación, COMPROBANTE_PROVEEDOR, «Notas
 * de crédito»). Lleva el proveedor y la letra de su factura, que puede ser de un proveedor inactivo. No consume la
 * orden, no tiene compromisos y queda IMPUTADA. Recalcula la imputación del grupo de su factura. Devuelve su id.
 */
export async function registrarNota(dto: NotaCreditoAltaDto): Promise<number> {
  const usuarioId = contextoSesion.usuarioId();
  if (usuarioId === null) throw new Error('El registro de una nota de crédito requiere una sesión.');

  const tipo = TipoComprobanteProveedor.FACTURA;
  const referida = await em().findOne(ComprobanteProveedor, { id: dto.facturaId, tipo });
  // El proveedor, antes que las demás filas: después, la factura se vuelve a leer con lo último confirmado
  const proveedor = referida ? await proveedoresService.bloquear(referida.proveedor.id) : null;
  const factura = await em().findOne(
    ComprobanteProveedor,
    { id: dto.facturaId, tipo },
    { populate: ['recepciones', 'lineas.variante.producto', 'lineas.lineaOrden'], refresh: true },
  );
  if (!proveedor || !factura || factura.estado === EstadoComprobanteProveedor.ANULADO) {
    throw new ApiError(ERRORES.FACTURA_NO_ACREDITABLE, { campo: 'facturaId' });
  }

  const lineasDeFactura = new Map(factura.lineas.getItems().map((linea) => [linea.id, linea]));
  const acreditadas = new Map(
    [...(await acreditaciones([factura]))].map(([id, acreditacion]) => [id, acreditacion.total]),
  );
  const incidencias = new Map((await incidenciasPorAcreditar(factura)).map((i) => [i.linea.id, i]));

  const lineas = dto.lineas.map((linea, indice) => {
    const campo = (nombre: string) => `lineas.${indice}.${nombre}`;
    const acreditada = lineasDeFactura.get(linea.lineaFacturaId);
    if (!acreditada) throw new ApiError(ERRORES.LINEA_FACTURA_INVALIDA, { campo: campo('lineaFacturaId') });

    const total = (acreditadas.get(acreditada.id) ?? 0) + linea.cantidad;
    if (total > acreditada.cantidad) {
      throw new ApiError(ERRORES.CANTIDAD_ACREDITABLE_SUPERADA, { campo: campo('cantidad') });
    }
    acreditadas.set(acreditada.id, total);

    const incidencia = linea.lineaRecepcionId === null ? null : incidencias.get(linea.lineaRecepcionId);
    if (incidencia !== null) {
      if (!incidencia || incidencia.lineaFactura.id !== acreditada.id) {
        throw new ApiError(ERRORES.INCIDENCIA_NO_DISPONIBLE, { campo: campo('lineaRecepcionId') });
      }
      if (linea.cantidad > incidencia.unidades) {
        throw new ApiError(ERRORES.CANTIDAD_INCIDENCIA_SUPERADA, { campo: campo('cantidad') });
      }
      // Cada incidencia tiene una sola línea de nota de crédito
      incidencias.delete(incidencia.linea.id);
    }

    const precioUnitario = linea.cantidad === 0 ? 0 : montoACentavos(linea.precioUnitario);
    return {
      variante: acreditada.variante,
      lineaOrden: acreditada.lineaOrden ?? null,
      lineaRecepcion: incidencia?.linea ?? null,
      cantidad: linea.cantidad,
      precioUnitario,
      subtotal:
        linea.cantidad === 0 ? montoACentavos(linea.importe!) : subtotalDe(linea.cantidad, precioUnitario, indice),
    };
  });

  const fiscales = await datosFiscales(
    dto,
    { proveedor, tipo: TipoComprobanteProveedor.NOTA_CREDITO, letra: factura.letra },
    lineas.map((linea) => linea.subtotal),
  );
  if (fiscales.importeTotal > (await importeAcreditable(factura))) {
    throw new ApiError(ERRORES.IMPORTE_ACREDITABLE_SUPERADO, { campo: 'importeTotal' });
  }

  const nota = em().create(ComprobanteProveedor, {
    ...fiscales,
    estado: EstadoComprobanteProveedor.IMPUTADO,
    cantidadCuotas: null,
    diasPrimeraCuota: null,
    diasEntreCuotas: null,
    tasaInteresMoraAnual: null,
    fechaAprobacion: null,
    motivoAprobacion: null,
    orden: null,
    condicionPago: null,
    facturaOriginal: factura,
    usuarioRegistro: em().getReference(Usuario, usuarioId),
    usuarioAprobacion: null,
  });
  for (const linea of lineas) em().create(LineaComprobanteProveedor, { comprobante: nota, ...linea });
  // Lo acreditado puede cubrir a una factura OBSERVADA o PENDIENTE del grupo
  await imputacionService.recalcular({ facturas: [factura.id] });
  return nota.id;
}
