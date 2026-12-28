import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import { respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './auditoria.controller';
import { objetoAuditoriaFilaDto } from './auditoria.dto';
import { auditoriaPaginaSchema } from './auditoria.schemas';

export const auditoriaRouter = Router();

auditoriaRouter.get(
  '/',
  requirePermission('auditoria:leer'),
  validar({ query: auditoriaPaginaSchema }),
  controller.listar,
);

export const auditoriaOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los cambios auditados',
    descripcion:
      'Un registro por campo dado de alta, modificado o eliminado en una entidad auditada (RNS-AUD-01 a 04). Filtros ' +
      'por entidad, registro, usuario, acción y rango de fechas (`desde` inclusive, `hasta` exclusivo, ISO 8601 con ' +
      'zona horaria); búsqueda libre en el motivo (`q`). Solo lectura: los registros son inmutables (RNS-AUD-03).',
    permiso: 'auditoria:leer',
    query: auditoriaPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de cambios auditados.',
      esquema: respuestaPagina(objetoAuditoriaFilaDto),
    },
  },
];
