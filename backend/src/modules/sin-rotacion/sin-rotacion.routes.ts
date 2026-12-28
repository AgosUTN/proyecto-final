import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './sin-rotacion.controller';
import { sinRotacionPaginaDto } from './sin-rotacion.dto';
import { sinRotacionPaginaSchema } from './sin-rotacion.schemas';

export const sinRotacionRouter = Router();

sinRotacionRouter.get(
  '/',
  requirePermission('analisis:leer'),
  validar({ query: sinRotacionPaginaSchema }),
  controller.listar,
);

export const sinRotacionOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Detectar el stock sin rotación',
    descripcion:
      'CUU8.1: variantes activas de bienes activos con stock disponible y sin ventas no canceladas en los últimos ' +
      '`periodo` días (30, 60 o 90). Una variante que nunca se vendió cuenta los días desde su alta. El valor ' +
      'inmovilizado es el disponible por el costo vigente del producto; la respuesta suma el de todas las variantes ' +
      'detectadas. Búsqueda (`q`) por nombre o código interno del producto y por SKU; filtro por categoría.',
    permiso: 'analisis:leer',
    query: sinRotacionPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de variantes sin rotación.', esquema: sinRotacionPaginaDto },
  },
];
