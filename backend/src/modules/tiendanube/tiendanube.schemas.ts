import { z } from "zod";
import { montoPositivoSchema } from "../../shared/dinero";
import { esquemaPagina } from "../../shared/http/paginacion";
import {
  EntregaCompraTiendanube,
  EstadoCompraTiendanube,
} from "./compra-tiendanube.entity";

/** Parámetros del retorno de la autorización: los que agrega Tiendanube a la dirección de redirección. */
export const retornoQuerySchema = z.object({
  code: z.string().trim().min(1).max(500).optional(),
  state: z.string().trim().min(1).max(500).optional(),
  error: z.string().trim().max(500).optional(),
});
export type RetornoQueryDto = z.infer<typeof retornoQuerySchema>;

/** Productos del listado cuyas publicaciones se consultan: identificadores separados por comas, hasta 100. */
export const publicacionesQuerySchema = z
  .object({
    ids: z
      .string()
      .trim()
      .regex(/^\d{1,10}(,\d{1,10}){0,99}$/)
      .transform((ids) => [...new Set(ids.split(",").map(Number))]),
  })
  .strict();
export type PublicacionesQueryDto = z.infer<typeof publicacionesQuerySchema>;

export const productoIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type ProductoIdParamsDto = z.infer<typeof productoIdParamsSchema>;

/** Datos de la aplicación de Tiendanube (Integraciones › Tiendanube). */
export const aplicacionTiendanubeSchema = z
  .object({
    /** Identificador de la aplicación en el portal de socios de Tiendanube. */
    appId: z
      .string()
      .trim()
      .regex(/^\d{1,20}$/),
    /** Nombre con el que la aplicación se identifica ante Tiendanube. */
    nombre: z.string().trim().min(1).max(100),
    correoContacto: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    /** Clave secreta; `null` conserva la guardada. Nunca se devuelve. */
    secreto: z.string().trim().min(1).max(200).nullable(),
  })
  .strict()
  .meta({ id: "AplicacionTiendanube" });
export type AplicacionTiendanubeDto = z.infer<
  typeof aplicacionTiendanubeSchema
>;

/** Las rutas de la conexión no reciben parámetros. */
export const sinParametrosSchema = z.object({}).strict();

/** Frecuencias de la sincronización automática, en minutos: desde cada minuto hasta una vez por día. */
export const FRECUENCIAS_SINCRONIZACION = [
  1, 5, 15, 30, 60, 120, 240, 480, 1440,
] as const;

/** Configuración de la sincronización con Tiendanube; todos los parámetros admiten quedar vacíos. */
export const configuracionSincronizacionSchema = z
  .object({
    automatica: z.boolean(),
    frecuenciaMinutos: z.literal(FRECUENCIAS_SINCRONIZACION).nullable(),
    stockSeguridad: z.number().int().min(0).max(100000).nullable(),
    /** Hora de la actualización diaria en Argentina, `HH:MM`. */
    horaDiaria: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    /** Si las compras de la tienda se importan como ventas; sin indicarlo, se conserva. */
    importarCompras: z.boolean().optional(),
    /** Día desde el que se importan las compras, `AAAA-MM-DD`; sin indicarlo, se conserva. */
    importarDesde: z.iso.date().nullable().optional(),
  })
  .strict()
  .meta({ id: "ConfiguracionSincronizacionTiendanube" });
export type ConfiguracionSincronizacionDto = z.infer<
  typeof configuracionSincronizacionSchema
>;

/** Productos que se agregan a la integración, hasta 100. */
export const agregarProductosSchema = z
  .object({
    productoIds: z.array(z.number().int().positive()).min(1).max(100),
  })
  .strict()
  .meta({ id: "AgregarProductosTiendanube" });
export type AgregarProductosDto = z.infer<typeof agregarProductosSchema>;

/** Envío a Tiendanube: los productos indicados o, sin `productoIds`, todos los agregados a la integración. */
export const envioSchema = z
  .object({
    productoIds: z
      .array(z.number().int().positive())
      .min(1)
      .max(500)
      .optional(),
  })
  .strict()
  .meta({ id: "EnvioTiendanube" });
export type EnvioDto = z.infer<typeof envioSchema>;

/** Precio propio del producto en la tienda; `null` publica el precio de venta vigente. */
export const precioTiendaSchema = z
  .object({
    precio: montoPositivoSchema.nullable(),
  })
  .strict()
  .meta({ id: "PrecioTiendanube" });
export type PrecioTiendaDto = z.infer<typeof precioTiendaSchema>;

/** Estados por los que se filtra el listado de Integraciones; `PENDIENTE` reúne los cambios sin enviar. */
export const FILTROS_ESTADO = [
  "SIN_ENVIAR",
  "PUBLICADO",
  "PENDIENTE",
  "ERROR",
  "OCULTO",
  "DESVINCULADO",
] as const;

export const publicacionPaginaSchema = esquemaPagina({
  ordenables: ["producto", "fechaSincronizacion", "id"],
  filtros: {
    estado: z.enum(FILTROS_ESTADO).optional(),
    categoriaId: z.coerce.number().int().positive().optional(),
  },
});
export type PublicacionPaginaDto = z.infer<typeof publicacionPaginaSchema>;

export const compraIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type CompraIdParamsDto = z.infer<typeof compraIdParamsSchema>;

export const ventaIdParamsSchema = z.object({
  ventaId: z.coerce.number().int().positive(),
});
export type VentaIdParamsDto = z.infer<typeof ventaIdParamsSchema>;

/** Compras de la tienda importadas, con filtros por estado, forma de entrega y texto (número, comprador o documento). */
export const compraPaginaSchema = esquemaPagina({
  ordenables: ["fecha", "total", "id"],
  filtros: {
    estado: z.enum(EstadoCompraTiendanube).optional(),
    entrega: z.enum(EntregaCompraTiendanube).optional(),
  },
});
export type CompraPaginaDto = z.infer<typeof compraPaginaSchema>;
