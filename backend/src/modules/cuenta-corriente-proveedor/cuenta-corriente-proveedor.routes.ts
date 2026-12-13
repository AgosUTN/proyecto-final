import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './cuenta-corriente-proveedor.controller';
import { cuentaCorrienteProveedorDto } from './cuenta-corriente-proveedor.dto';

/**
 * Se monta bajo `/proveedores`, pero es un módulo propio: depende de los comprobantes y de los compromisos de pago, que a
 * su vez dependen de los proveedores.
 */
export const cuentaCorrienteProveedorRouter = Router();

cuentaCorrienteProveedorRouter.get(
  '/:id/cuenta-corriente',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);

export const cuentaCorrienteProveedorOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/:id/cuenta-corriente',
    resumen: 'Obtener la cuenta corriente de un proveedor',
    descripcion:
      'Saldo deudor, saldo a favor e interés acumulado a la fecha, las facturas con sus cuotas y los movimientos: ' +
      'facturas, notas de crédito y pagos. Se calcula al consultarla. Una factura sin imputar figura con su estado y no ' +
      'suma deuda.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Cuenta corriente del proveedor.',
      esquema: respuestaDatos(cuentaCorrienteProveedorDto),
    },
  },
];
