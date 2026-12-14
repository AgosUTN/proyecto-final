import { AccionAuditoria, EntidadAuditada } from './models/objeto-auditoria-fila.dto';

/** Cambio de un campo, leído del motivo del sistema (`ACCION_CAMPO_FROM_VALOR_ANTERIOR_TO_VALOR_NUEVO`, RNS-AUD-04). */
export interface CambioAuditado {
  /** Nombre legible del campo. */
  campo: string;
  /** Valores legibles; `null` cuando el registro no guarda valores, como en una contraseña. */
  anterior: string | null;
  nuevo: string | null;
}

export const TEXTOS_ENTIDAD: Record<EntidadAuditada, string> = {
  CATEGORIA: 'Categoría',
  PRODUCTO: 'Producto',
  PRODUCTO_VARIANTE: 'Variante de producto',
  PROVEEDOR: 'Proveedor',
  ROL: 'Rol',
  USUARIO: 'Usuario',
  CLIENTE_MAYORISTA: 'Cliente mayorista',
  CONDICION_PAGO: 'Condición de pago',
  DESCUENTO: 'Descuento',
  TOLERANCIA_COMPRA: 'Tolerancias de compra',
  ORDEN_COMPRA: 'Orden de compra',
  PEDIDO: 'Pedido',
  VENTA: 'Venta',
  LINEA_VENTA: 'Línea de venta',
  CUOTA: 'Cuota de venta',
  COMPROMISO_PAGO: 'Compromiso de pago',
};

export const TEXTOS_ACCION: Record<AccionAuditoria, string> = {
  ALTA: 'Alta',
  MODIFICACION: 'Modificación',
  BAJA_LOGICA: 'Baja lógica',
  BAJA_FISICA: 'Baja física',
};

/** Columnas de una dirección guardada con prefijo (`direccion_fiscal_calle`): «Dirección fiscal, calle». */
function camposDeDireccion(prefijo: string, nombre: string): Record<string, string> {
  const campos: Record<string, string> = {
    calle: 'calle',
    numero: 'número',
    piso: 'piso',
    departamento: 'departamento',
    codigo_postal: 'código postal',
    localidad: 'localidad',
    provincia: 'provincia',
  };
  return Object.fromEntries(
    Object.entries(campos).map(([columna, texto]) => [
      `${prefijo}_${columna}`,
      `${nombre}, ${texto}`,
    ]),
  );
}

/** Nombres legibles de las columnas auditadas. Una columna sin texto se muestra con su nombre técnico. */
const TEXTOS_CAMPO: Record<string, string> = {
  nombre: 'Nombre',
  descripcion: 'Descripción',
  activo: 'Activo',
  padre_id: 'Categoría padre',
  permisos: 'Permisos',
  nombre_usuario: 'Nombre de usuario',
  email: 'Correo electrónico',
  rol_id: 'Rol',
  hash_contrasena: 'Contraseña',
  razon_social: 'Razón social',
  cuit: 'CUIT',
  telefono: 'Teléfono',
  plazo_entrega_dias: 'Plazo de entrega en días',
  metodos_pago: 'Métodos de pago',
  condicion_tributaria: 'Condición tributaria',
  monto_minimo_compra: 'Monto mínimo de compra',
  stock_minimo: 'Stock mínimo',
  codigo_interno: 'Código interno',
  peso_unitario: 'Peso unitario',
  tamanio_por_capacidad: 'Tamaño por capacidad',
  categoria_id: 'Categoría',
  producto_id: 'Producto',
  codigo_sku: 'SKU',
  color: 'Color',
  material: 'Material',
  tamanio: 'Tamaño',
  es_principal: 'Variante principal',
  alto_cm: 'Alto en cm',
  ancho_cm: 'Ancho en cm',
  largo_cm: 'Largo en cm',
  email_facturacion: 'Correo electrónico de facturación',
  limite_credito: 'Límite de crédito',
  plazo_pago_default: 'Plazo de pago en días',
  usuario_id: 'Usuario',
  cantidad_cuotas: 'Cantidad de cuotas',
  dias_primera_cuota: 'Días hasta la primera cuota',
  dias_entre_cuotas: 'Días entre cuotas',
  tipo: 'Tipo',
  usa_tolerancia_base: 'Usa las tolerancias generales',
  tolerancia_precio_porcentaje: 'Tolerancia de precio',
  tolerancia_cantidad_porcentaje: 'Tolerancia de cantidad',
  tolerancia_total_porcentaje: 'Tolerancia del total',
  tasa_interes_mora_anual: 'Interés por mora anual',
  numero_orden: 'Número de orden',
  fecha_emision: 'Fecha de emisión',
  fecha_entrega_estimada: 'Entrega estimada',
  estado: 'Estado',
  monto_total: 'Monto total',
  observaciones: 'Observaciones',
  motivo_cierre: 'Motivo del cierre',
  fecha_cierre: 'Fecha del cierre',
  proveedor_id: 'Proveedor',
  condicion_pago_id: 'Condición de pago',
  numero_cuota: 'Número de cuota',
  fecha_vencimiento: 'Fecha de vencimiento',
  plazo_pago_dias: 'Plazo de pago en días',
  motivo_reclamo: 'Motivo del reclamo',
  factura_id: 'Factura',
  ...camposDeDireccion('direccion_fiscal', 'Dirección fiscal'),
  ...camposDeDireccion('direccion_entrega', 'Dirección de entrega'),
};

const SEPARADOR_ANTERIOR = '_FROM_';
const SEPARADOR_NUEVO = '_TO_';

/** Lista de textos guardada como JSON (por ejemplo, los permisos de un rol), o `null` si el valor no lo es. */
function lista(valor: string): string[] | null {
  if (!valor.startsWith('[')) return null;
  try {
    const datos: unknown = JSON.parse(valor);
    return Array.isArray(datos) && datos.every((d) => typeof d === 'string') ? datos : null;
  } catch {
    return null;
  }
}

function valorLegible(valor: string): string {
  if (valor === 'NULL') return 'Sin valor';
  if (valor === 'true') return 'Sí';
  if (valor === 'false') return 'No';
  const elementos = lista(valor);
  if (elementos) return elementos.length ? elementos.join(', ') : 'Sin valor';
  return valor;
}

/**
 * Interpreta el motivo de un registro de auditoría. Devuelve `null` si el texto no tiene el formato esperado; la
 * pantalla muestra entonces el motivo completo.
 */
export function leerMotivo(accion: AccionAuditoria, motivo: string): CambioAuditado | null {
  const prefijo = `${accion}_`;
  if (!motivo.startsWith(prefijo)) return null;
  const resto = motivo.slice(prefijo.length);

  const inicioAnterior = resto.indexOf(SEPARADOR_ANTERIOR);
  if (inicioAnterior === -1) {
    return { campo: textoDeCampo(resto), anterior: null, nuevo: null };
  }
  const valores = resto.slice(inicioAnterior + SEPARADOR_ANTERIOR.length);
  const inicioNuevo = valores.indexOf(SEPARADOR_NUEVO);
  if (inicioNuevo === -1) return null;
  return {
    campo: textoDeCampo(resto.slice(0, inicioAnterior)),
    anterior: valorLegible(valores.slice(0, inicioNuevo)),
    nuevo: valorLegible(valores.slice(inicioNuevo + SEPARADOR_NUEVO.length)),
  };
}

function textoDeCampo(columna: string): string {
  return TEXTOS_CAMPO[columna] ?? columna;
}
