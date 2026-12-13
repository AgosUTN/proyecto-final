# Modelo de dominio

Transcripción del modelo conceptual de datos del Bazar Champagne Florentina (diagrama de StarUML, versión final de la Entrega 3), con los cambios que el equipo aprobó después (sección «Cambios posteriores a la Entrega 3»). Este documento es la única fuente para entidades, atributos y relaciones. Si algo no figura acá, no forma parte del modelo: se consulta antes de inventarlo.

Este documento no incluye reglas de negocio. Las reglas (RNS) están en la Entrega 3, y las decisiones que el equipo toma donde la Entrega 3 no define nada (unicidad, validaciones, bajas, catálogos fijos) están en [`decisiones-de-implementacion.md`](decisiones-de-implementacion.md).

## Cómo leer este documento

- **Obligatorio**: «sí» cuando el diagrama no indica multiplicidad; «no» cuando indica `[0..1]`.
- **Derivado**: los atributos marcados con `/` se calculan y no se almacenan (columna Obligatorio con «—»).
- **Identificadores y claves foráneas**: el diagrama no los muestra (salvo `ROL.id_rol`). Cada entidad tiene su `id` y las claves foráneas surgen de las relaciones.
- **Relaciones**: se toman de las líneas dibujadas en el diagrama. «Cada A se asocia con N B» indica cuántos B corresponden a un A. «Compuesta» indica que la parte no existe sin el todo (se da de alta y de baja con él).
- **Enumeraciones**: los valores posibles figuran en la columna Notas, tal como están en el diagrama. Una lista que termina en `|` quedó incompleta en el diagrama (ver «Observaciones abiertas»).

## Atributos comunes (`BaseEntity`)

En el diagrama figura como clase suelta, sin generalizaciones dibujadas. Sus atributos se aplican a todas las entidades.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `fecha_creacion` | Timestamp | sí | |
| `fecha_ultima_modificacion` | Timestamp | sí | |

## Índice

- **Catálogo y precios**: `CATEGORÍA`, `PRODUCTO`, `PRODUCTO_VARIANTE`, `VARIANTE_FOTO`, `PRODUCTO_PRECIO`, `PRODUCTO_COSTO`, `DESCUENTO`
- **Stock**: `STOCK_DISPONIBLE`, `MOVIMIENTO_STOCK`
- **Ventas y facturación**: `VENTA`, `LINEA_VENTA`, `CANAL_VENTA`, `MEDIO_PAGO`, `CUOTA`, `COMPROBANTE`
- **Devoluciones**: `DEVOLUCIÓN`, `EVALUACION`, `POLITICA_DEVOLUCION`
- **Pedidos y envíos**: `PEDIDO`, `BULTO`, `TARIFA_ENVIO`
- **Compras y proveedores**: `PROVEEDOR`, `ORDEN_COMPRA`, `LINEA_ORDEN_COMPRA`, `RECEPCIÓN_MERCADERÍA`, `LINEA_RECEPCIÓN`, `COMPROBANTE_PROVEEDOR`, `LINEA_COMPROBANTE_PROVEEDOR`, `COMPROMISO_PAGO`, `PAGO_PROVEEDOR`, `CUENTA_CORRIENTE_PROVEEDOR`, `CONFIGURACION_VENCIMIENTOS`, `CONDICION_PAGO`, `TOLERANCIA_COMPRA`
- **Usuarios, clientes y auditoría**: `USUARIO`, `ROL`, `CLIENTE_MINORISTA`, `CLIENTE_MAYORISTA`, `OBJETO_AUDITORIA`

## Catálogo y precios

### CATEGORÍA

Clasificación jerárquica de productos. Permite análisis ABC y filtrado en catálogo.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | String | sí | Ej: Artículos de Cocina |
| `descripcion` | String | sí |  |
| `activo` | Boolean | sí |  |

**Relaciones**

- `DESCUENTO`: cada `CATEGORÍA` se asocia con 0..N `DESCUENTO`; cada `DESCUENTO` se asocia con 0..1 `CATEGORÍA`.
- `PRODUCTO`: cada `CATEGORÍA` se asocia con 0..N `PRODUCTO`; cada `PRODUCTO` se asocia con 1 `CATEGORÍA`.
- Consigo misma (reflexiva): un extremo en el rol «Subcateogria» con multiplicidad 0..N y otro extremo sin rol con multiplicidad 0..1. Es decir, cada `CATEGORÍA` tiene 0..1 categoría padre y 0..N subcategorías.

### PRODUCTO

Bien físico disponible para la venta, o servicio que se contrata a un proveedor. Objeto central del negocio.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tipo` | Enum | sí | BIEN \| SERVICIO |
| `nombre` | String | sí |  |
| `descripcion` | Text | sí | Para catálogo online |
| `stock_minimo` | Integer | sí | Umbral para alerta de reposición |
| `codigo_interno` | String | sí |  |
| `peso_unitario` | Decimal | no |  |
| `tamaño_por_capacidad` | Boolean | no |  |
| `activo` | Boolean | sí |  |
| `usa_tolerancia_base` | Boolean | sí | Toma las tolerancias de `TOLERANCIA_COMPRA` |
| `tolerancia_precio_porcentaje` | Decimal | no | Porcentaje |
| `tolerancia_cantidad_porcentaje` | Decimal | no | Porcentaje |
| `/stock_total` | Integer | — |  |
| `/dias_sin_movimiento` | Integer | — |  |

**Relaciones**

- `PRODUCTO_PRECIO`: cada `PRODUCTO` se asocia con 0..N `PRODUCTO_PRECIO`; cada `PRODUCTO_PRECIO` se asocia con 1 `PRODUCTO`.
- `PRODUCTO_COSTO`: cada `PRODUCTO` se asocia con 1..N `PRODUCTO_COSTO`; cada `PRODUCTO_COSTO` se asocia con 1 `PRODUCTO`.
- `PRODUCTO_VARIANTE`: cada `PRODUCTO` se asocia con 1..N `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 1 `PRODUCTO`. Compuesta: `PRODUCTO` es el todo.
- `DESCUENTO`: cada `PRODUCTO` se asocia con 0..N `DESCUENTO`; cada `DESCUENTO` se asocia con 0..1 `PRODUCTO`.
- `CATEGORÍA`: cada `PRODUCTO` se asocia con 1 `CATEGORÍA`; cada `CATEGORÍA` se asocia con 0..N `PRODUCTO`.
- `PROVEEDOR`: cada `PRODUCTO` se asocia con 1..N `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..N `PRODUCTO`.

### PRODUCTO_VARIANTE

Versión específica de un producto (color, talla, etc). Entidad débil de PRODUCTO.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `codigo_sku` | String | sí | BAZ-001-AZUL-250 |
| `color` | String | no |  |
| `material` | String | no |  |
| `tamaño` | String | no |  |
| `es_principal` | Boolean | sí |  |
| `alto_cm` | Decimal | no |  |
| `ancho_cm` | Decimal | no |  |
| `largo_cm` | Decimal | no |  |
| `activo` | Boolean | sí |  |

**Relaciones**

- `VARIANTE_FOTO`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `VARIANTE_FOTO`; cada `VARIANTE_FOTO` se asocia con 1 `PRODUCTO_VARIANTE`.
- `PRODUCTO`: cada `PRODUCTO_VARIANTE` se asocia con 1 `PRODUCTO`; cada `PRODUCTO` se asocia con 1..N `PRODUCTO_VARIANTE`. Compuesta: `PRODUCTO` es el todo.
- `STOCK_DISPONIBLE`: cada `PRODUCTO_VARIANTE` se asocia con 0..1 `STOCK_DISPONIBLE`; cada `STOCK_DISPONIBLE` se asocia con 1 `PRODUCTO_VARIANTE`.
- `MOVIMIENTO_STOCK`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `MOVIMIENTO_STOCK`; cada `MOVIMIENTO_STOCK` se asocia con 0..1 `PRODUCTO_VARIANTE`.
- `DESCUENTO`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `DESCUENTO`; cada `DESCUENTO` se asocia con 0..1 `PRODUCTO_VARIANTE`.
- `LINEA_VENTA`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_VENTA`; cada `LINEA_VENTA` se asocia con 1 `PRODUCTO_VARIANTE`.
- `LINEA_RECEPCIÓN`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 1 `PRODUCTO_VARIANTE`.
- `LINEA_ORDEN_COMPRA`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_ORDEN_COMPRA`; cada `LINEA_ORDEN_COMPRA` se asocia con 1 `PRODUCTO_VARIANTE`.
- `LINEA_COMPROBANTE_PROVEEDOR`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_COMPROBANTE_PROVEEDOR`; cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 1 `PRODUCTO_VARIANTE`.

### VARIANTE_FOTO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `url` | String | sí |  |
| `orden` | Integer | sí |  |

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `VARIANTE_FOTO` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `VARIANTE_FOTO`.

### PRODUCTO_PRECIO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `precioDesde` | Timestamp | sí |  |
| `valor` | Decimal | sí |  |

**Relaciones**

- `PRODUCTO`: cada `PRODUCTO_PRECIO` se asocia con 1 `PRODUCTO`; cada `PRODUCTO` se asocia con 0..N `PRODUCTO_PRECIO`.

### PRODUCTO_COSTO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `fechaDesde` | Timestamp | sí |  |
| `valor` | Decimal | sí |  |

**Relaciones**

- `PRODUCTO`: cada `PRODUCTO_COSTO` se asocia con 1 `PRODUCTO`; cada `PRODUCTO` se asocia con 1..N `PRODUCTO_COSTO`.

### DESCUENTO

Política o aplicación de descuentos. Análisis de efectividad de promociones.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | String | sí | Ej: Black Friday 2026 |
| `tipo_descuento` | Enum | sí | FIJO_MONTO \| PORCENTAJE \| POR_VOLUMEN \| |
| `valor` | Decimal | sí | Monto o porcentaje |
| `aplicable_a` | Enum | sí | TODA_TIENDA \| CATEGORIA \| PRODUCTO \| PRODUCTO_VARIANTE |
| `fecha_inicio` | Date | sí |  |
| `fecha_fin` | Date | sí |  |
| `fechaCancelacion` | Date | sí |  |
| `cantidad_minima_compra` | Integer | sí | Descuento a partir de... |

**Relaciones**

- `PRODUCTO`: cada `DESCUENTO` se asocia con 0..1 `PRODUCTO`; cada `PRODUCTO` se asocia con 0..N `DESCUENTO`.
- `PRODUCTO_VARIANTE`: cada `DESCUENTO` se asocia con 0..1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `DESCUENTO`.
- `CATEGORÍA`: cada `DESCUENTO` se asocia con 0..1 `CATEGORÍA`; cada `CATEGORÍA` se asocia con 0..N `DESCUENTO`.

## Stock

### STOCK_DISPONIBLE

Snapshot en tiempo real del inventario. Desnormalizado por performance.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad_disponible` | Integer | sí | Stock real hoy |
| `ultima_actualizacion` | Timestamp | sí |  |
| `/cantidad_reservada` | Integer | — |  |
| `/cantidad_pendiente` | Integer | — |  |

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `STOCK_DISPONIBLE` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..1 `STOCK_DISPONIBLE`.

### MOVIMIENTO_STOCK

Registro de cada cambio de stock (entrada, venta, devolución). Auditoría completa.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tipo_movimiento` | Enum | sí | ENTRADA_COMPRA \| VENTA_MOSTRADOR \| VENTA_ML \| VENTA_ECOMMERCE \| DEVOLUCIÓN \| AJUSTE \| PÉRDIDA |
| `cantidad` | Integer | sí | Positiva o negativa |
| `fecha_movimiento` | Timestamp | sí |  |
| `motivo` | String | no |  |

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `MOVIMIENTO_STOCK` se asocia con 0..1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `MOVIMIENTO_STOCK`.
- `LINEA_VENTA`: cada `MOVIMIENTO_STOCK` se asocia con 0..1 `LINEA_VENTA`; cada `LINEA_VENTA` se asocia con 0..2 `MOVIMIENTO_STOCK`.
- `LINEA_RECEPCIÓN`: cada `MOVIMIENTO_STOCK` se asocia con una cantidad sin definir de `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 0..1 `MOVIMIENTO_STOCK`.

## Ventas y facturación

### VENTA

Transacción de venta. Evento central del negocio.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `fecha_venta` | Timestamp | sí |  |
| `total_bruto` | Decimal | sí |  |
| `total_descuentos` | Decimal | sí |  |
| `total_impuestos` | Decimal | sí |  |
| `total_neto` | Decimal | sí | Total cobrado |
| `estado` | Enum | sí | COMPLETADA \| CANCELADA \| DEVOLUCION_PARCIAL \| DEVOLUCION_TOTAL |
| `total_envio` | Decimal | sí |  |

**Relaciones**

- `LINEA_VENTA`: cada `VENTA` se asocia con 1..N `LINEA_VENTA`; cada `LINEA_VENTA` se asocia con 1 `VENTA`. Compuesta: `VENTA` es el todo.
- `COMPROBANTE`: cada `VENTA` se asocia con 1..N `COMPROBANTE`; cada `COMPROBANTE` se asocia con 1 `VENTA`.
- `CUOTA`: cada `VENTA` se asocia con 1..N `CUOTA`; cada `CUOTA` se asocia con 1 `VENTA`.
- `CANAL_VENTA`: cada `VENTA` se asocia con 1 `CANAL_VENTA`; cada `CANAL_VENTA` se asocia con 0..N `VENTA`.
- `MEDIO_PAGO`: cada `VENTA` se asocia con 1 `MEDIO_PAGO`; cada `MEDIO_PAGO` se asocia con 0..N `VENTA`.
- `USUARIO` en el rol «Cliente»: cada `VENTA` se asocia con 0..1 `USUARIO`; cada `USUARIO` se asocia con 0..N `VENTA`.
- `USUARIO` en el rol «Vendedor»: cada `VENTA` se asocia con 0..1 `USUARIO`; cada `USUARIO` se asocia con 0..N `VENTA`.
- `PEDIDO`: cada `VENTA` se asocia con 0..1 `PEDIDO`; cada `PEDIDO` se asocia con 1 `VENTA`.

### LINEA_VENTA

Item individual dentro de una venta. Entidad débil de VENTA.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad` | Integer | sí |  |
| `precio_unitario_vendido` | Decimal | sí | Puede diferir del público |
| `descuento_aplicado` | Decimal | sí | 0-100% |
| `subtotal` | Decimal | sí | cantidad × precio - descuento |
| `estado` | Enum | sí |  |

**Relaciones**

- `VENTA`: cada `LINEA_VENTA` se asocia con 1 `VENTA`; cada `VENTA` se asocia con 1..N `LINEA_VENTA`. Compuesta: `VENTA` es el todo.
- `PRODUCTO_VARIANTE`: cada `LINEA_VENTA` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_VENTA`.
- `DEVOLUCIÓN`: cada `LINEA_VENTA` se asocia con 0..N `DEVOLUCIÓN`; cada `DEVOLUCIÓN` se asocia con 1 `LINEA_VENTA`.
- `MOVIMIENTO_STOCK`: cada `LINEA_VENTA` se asocia con 0..2 `MOVIMIENTO_STOCK`; cada `MOVIMIENTO_STOCK` se asocia con 0..1 `LINEA_VENTA`.

### CANAL_VENTA

[CATÁLOGO] Clasifica y agrupa ventas por origen. Análisis de rentabilidad por canal.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | Enum | sí | MOSTRADOR \| MERCADO_LIBRE \| ECOMMERCE_PROPIO \| REDES_SOCIALES \| VENTA_MANUAL_MAYORISTA |
| `comision_porcentaje` | Decimal | sí | 0% mostrador, 15-20% ML, 0% ecommerce |
| `es_automatizado` | Boolean | sí | ¿Genera pedido automático? |
| `requiere_envio` | Boolean | sí |  |

**Relaciones**

- `VENTA`: cada `CANAL_VENTA` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 1 `CANAL_VENTA`.

### MEDIO_PAGO

[CATÁLOGO] Forma de pago en una venta. Análisis de distribución y conciliación.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | Enum | sí | EFECTIVO \| DEBITO \| CREDITO \| TRANSFERENCIA |
| `requiere_procesamiento` | Boolean | sí | ¿Necesita reconciliación posterior? |
| `comision_porcentaje` | Decimal | sí | Tarjeta 2%, ML 15%, etc |

**Relaciones**

- `VENTA`: cada `MEDIO_PAGO` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 1 `MEDIO_PAGO`.

### CUOTA

Si se paga la totalidad, hay 1 sola cuota.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `numero_cuota` | Integer | sí |  |
| `importe` | Decimal | sí |  |
| `fecha_vencimiento` | Date | sí |  |
| `fecha_pago` | Timestamp | no |  |
| `referencia_pago_externa` | String | no |  |

**Relaciones**

- `VENTA`: cada `CUOTA` se asocia con 1 `VENTA`; cada `VENTA` se asocia con 1..N `CUOTA`.

### COMPROBANTE

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tipo` | Enum | sí | FACTURA \| NOTA_CREDITO \| NOTA_DEBITO \| TICKET |
| `letra` | Enum | sí | A \| B \| C \| E \| NO APLICA |
| `fecha_emision` | Timestamp | sí |  |
| `cuit_emisor` | String | sí |  |
| `archivo_pdf` | String | no |  |
| `punto_venta` | Integer | sí | Punto de venta: identifica desde qué punto/sistema de emisión se generó el comprobante. |
| `numero` | Integer | sí | Número: número correlativo del comprobante dentro de ese punto de venta y tipo correspondiente. |
| `importe_neto` | Decimal | sí |  |
| `importe_exento` | Decimal | sí |  |
| `importe_iva` | Decimal | sí |  |
| `importe_total` | Decimal | sí |  |
| `moneda` | Enum | sí | ARS |
| `cotizacion` | Decimal | sí | Si moneda = ARS --> cotizacion = 1 |
| `cuit_receptor` | String | no |  |
| `razon_social_receptor` | String | no |  |
| `condicion_iva_receptor` | Enum | no | RESPONSABLE_INSCRIPTO \| MONOTRIBUTISTA \| CONSUMIDOR_FINAL \| EXENTO \| NO_RESPONSABLE |
| `tipo_autorizacion` | Enum | no | CAE \| CAEA \| SIN_AUTORIZACION |
| `codigo_autorizacion` | String | no |  |
| `fecha_vencimiento_autorizacion` | Date | no |  |

**Relaciones**

- `VENTA`: cada `COMPROBANTE` se asocia con 1 `VENTA`; cada `VENTA` se asocia con 1..N `COMPROBANTE`.
- Consigo misma (reflexiva): un extremo en el rol «Comprobante_Original» con multiplicidad 0..N y otro extremo en el rol «Comprobante_Devolucion» con multiplicidad 1.
- `DEVOLUCIÓN`: cada `COMPROBANTE` se asocia con 0..1 `DEVOLUCIÓN`; cada `DEVOLUCIÓN` se asocia con 0..1 `COMPROBANTE`.

## Devoluciones

### DEVOLUCIÓN

Item devuelto en una devolución. Puede ser devolución parcial.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad_devuelta` | Integer | sí |  |
| `precio_unitario_reembolso` | Decimal | sí | Puede diferir si hay penalidad |
| `motivo` | Enum | sí |  |
| `fecha_devolucion` | Timestamp | sí |  |
| `metodo_devolucion` | Enum | sí |  |
| `estado` | Enum | sí |  |

**Relaciones**

- `LINEA_VENTA`: cada `DEVOLUCIÓN` se asocia con 1 `LINEA_VENTA`; cada `LINEA_VENTA` se asocia con 0..N `DEVOLUCIÓN`.
- `EVALUACION`: cada `DEVOLUCIÓN` se asocia con 0..1 `EVALUACION`; cada `EVALUACION` se asocia con 1 `DEVOLUCIÓN`.
- `COMPROBANTE`: cada `DEVOLUCIÓN` se asocia con 0..1 `COMPROBANTE`; cada `COMPROBANTE` se asocia con 0..1 `DEVOLUCIÓN`.

### EVALUACION

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `fecha_evaluacion` | Timestamp | sí |  |
| `devolucion_aprobada` | Boolean | sí |  |
| `reembolsa_envio` | Boolean | sí |  |
| `observaciones` | String | no |  |

**Relaciones**

- `USUARIO`: cada `EVALUACION` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..N `EVALUACION`.
- `DEVOLUCIÓN`: cada `EVALUACION` se asocia con 1 `DEVOLUCIÓN`; cada `DEVOLUCIÓN` se asocia con 0..1 `EVALUACION`.

### POLITICA_DEVOLUCION

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `dias_hasta_sin_motivo` | Integer | sí |  |

## Pedidos y envíos

### PEDIDO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre_destinatario` | String | sí |  |
| `direccion_destino` | Direccion | sí |  |
| `telefono_contacto` | String | no |  |
| `operador_logistico` | Enum | no | PROPIO o ANDREANI |
| `codigo_seguimiento` | String | no |  |
| `fecha_fin_preparacion` | Timestamp | no |  |
| `fecha_despacho` | Timestamp | no |  |
| `fecha_entrega` | Timestamp | no |  |
| `observaciones[0...1]` | — | sí |  |
| `costo_envio_operador` | Decimal | no |  |
| `estado` | Enum | sí | PENDIENTE_PREPARACION → PREPARADO → DESPACHADO → ENTREGADO. NO_ENTREGADO (vuelve a DESPACHADO en un reintento). CANCELADO. |
| `nombre_destinatario` | String | sí |  |
| `email_destinatario` | String | no |  |
| `telefono_destinatario` | String | no |  |
| `tipo_documento` | Enum | no | CUIT para mayoristas, DNI para minoristas como mínimo. |
| `numero_documento` | String | no |  |
| `fecha_entrega_estimada` | Date | sí |  |

**Relaciones**

- `VENTA`: cada `PEDIDO` se asocia con 1 `VENTA`; cada `VENTA` se asocia con 0..1 `PEDIDO`.
- `USUARIO` en el rol «Empleado_Despacho»: cada `PEDIDO` se asocia con 0..1 `USUARIO`; cada `USUARIO` se asocia con 0..N `PEDIDO`.
- `BULTO`: cada `PEDIDO` se asocia con 1..N `BULTO`; cada `BULTO` se asocia con 1 `PEDIDO`. Compuesta: `PEDIDO` es el todo.

### BULTO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `peso_kg` | Decimal | sí |  |
| `largo_cm` | Decimal | sí |  |
| `ancho_cm` | Decimal | sí |  |
| `alto_cm` | Decimal | sí |  |
| `valor_declarado` | Decimal | sí |  |
| `codigo_seguimiento` | String | no |  |
| `etiqueta_url` | String | no |  |

**Relaciones**

- `PEDIDO`: cada `BULTO` se asocia con 1 `PEDIDO`; cada `PEDIDO` se asocia con 1..N `BULTO`. Compuesta: `PEDIDO` es el todo.

### TARIFA_ENVIO

[CATÁLOGO] Tarifa fija de envío por provincia de destino, hasta la cotización del operador logístico.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `provincia` | Enum | sí | Las 24 jurisdicciones del tipo `Direccion` |
| `importe` | Decimal | no | Importe que se cobra al comprador |
| `dias_entrega` | Integer | sí | Días corridos hasta la entrega estimada |

## Compras y proveedores

### PROVEEDOR

Abastecedor de mercadería. Núcleo del proceso de compra.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `razon_social` | String | sí |  |
| `cuit` | String | sí |  |
| `email` | String | sí |  |
| `telefono` | String | sí |  |
| `plazo_entrega_dias` | Integer | sí | Ej: 3-5 días |
| `metodos_pago` | String | sí | Transferencia, cheque, efectivo |
| `condicion_tributaria` | Enum | sí | IVA \| MONOTRIBUTO \| EXENTO |
| `monto_minimo_compra` | Decimal | sí |  |
| `tasa_interes_mora_anual` | Decimal | sí | Porcentaje TNA |
| `activo` | Boolean | sí |  |

**Relaciones**

- `ORDEN_COMPRA`: cada `PROVEEDOR` se asocia con 0..N `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 1 `PROVEEDOR`.
- `COMPROBANTE_PROVEEDOR`: cada `PROVEEDOR` se asocia con 0..N `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 1 `PROVEEDOR`.
- `RECEPCIÓN_MERCADERÍA`: cada `PROVEEDOR` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 1 `PROVEEDOR`.
- `CUENTA_CORRIENTE_PROVEEDOR`: cada `PROVEEDOR` se asocia con 1 `CUENTA_CORRIENTE_PROVEEDOR`; cada `CUENTA_CORRIENTE_PROVEEDOR` se asocia con 1 `PROVEEDOR`.
- `PRODUCTO`: cada `PROVEEDOR` se asocia con 0..N `PRODUCTO`; cada `PRODUCTO` se asocia con 1..N `PROVEEDOR`.
- `CONDICION_PAGO` en el rol «Condicion_Habitual»: cada `PROVEEDOR` se asocia con 0..1 `CONDICION_PAGO`; cada `CONDICION_PAGO` se asocia con 0..N `PROVEEDOR`.

### ORDEN_COMPRA

Solicitud formal de compra a proveedor. Trazabilidad de compras.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `numero_orden` | String | sí | Secuencial (OC-2026-0001) |
| `fecha_emision` | Date | sí |  |
| `fecha_entrega_estimada` | Date | sí | Derivado del plazo default |
| `estado` | Enum | sí | ENVIADA \| PARCIALMENTE_RECIBIDA \| COMPLETADA \| COMPLETADA_CON_FALTANTE \| CANCELADA |
| `monto_total` | Decimal | sí | Suma de líneas |
| `observaciones` | Text | no |  |
| `cantidad_cuotas` | Integer | sí | Copia de la condición de pago al guardar |
| `dias_primera_cuota` | Integer | sí | Copia de la condición de pago al guardar |
| `dias_entre_cuotas` | Integer | sí | Copia de la condición de pago al guardar |
| `tasa_interes_mora_anual` | Decimal | sí | Copia del proveedor al guardar |
| `motivo_cierre` | Text | no | Motivo del cierre con faltante |
| `fecha_cierre` | Timestamp | no | Fecha del cierre con faltante |

**Relaciones**

- `PROVEEDOR`: cada `ORDEN_COMPRA` se asocia con 1 `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..N `ORDEN_COMPRA`.
- `LINEA_ORDEN_COMPRA`: cada `ORDEN_COMPRA` se asocia con 1..N `LINEA_ORDEN_COMPRA`; cada `LINEA_ORDEN_COMPRA` se asocia con 1 `ORDEN_COMPRA`. Compuesta: `ORDEN_COMPRA` es el todo.
- `RECEPCIÓN_MERCADERÍA`: cada `ORDEN_COMPRA` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 0..N `ORDEN_COMPRA`.
- `COMPROBANTE_PROVEEDOR`: cada `ORDEN_COMPRA` se asocia con 0..N `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 0..1 `ORDEN_COMPRA`.
- `CONDICION_PAGO`: cada `ORDEN_COMPRA` se asocia con 1 `CONDICION_PAGO`; cada `CONDICION_PAGO` se asocia con 0..N `ORDEN_COMPRA`.
- `USUARIO`: cada `ORDEN_COMPRA` se asocia con 1 `USUARIO` en el rol «Emisor» (`usuario_emision`); cada `USUARIO` se asocia con 0..N `ORDEN_COMPRA`.

### LINEA_ORDEN_COMPRA

Item específico en orden de compra. Entidad débil de ORDEN_COMPRA.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad_solicitada` | Integer | sí |  |
| `cantidad_recibida_total` | Integer | no | Derivado: suma de recepciones |
| `precio_unitario` | Decimal | sí |  |
| `subtotal` | Decimal | sí |  |
| `/cantidad_consumida` | Integer | — | Cantidad tomada por los remitos o facturas asociados a la orden |
| `/cantidad_facturada` | Integer | — | Facturas menos notas de crédito |

**Relaciones**

- `ORDEN_COMPRA`: cada `LINEA_ORDEN_COMPRA` se asocia con 1 `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 1..N `LINEA_ORDEN_COMPRA`. Compuesta: `ORDEN_COMPRA` es el todo.
- `PRODUCTO_VARIANTE`: cada `LINEA_ORDEN_COMPRA` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_ORDEN_COMPRA`.
- `LINEA_RECEPCIÓN`: cada `LINEA_ORDEN_COMPRA` se asocia con 0..N `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 0..1 `LINEA_ORDEN_COMPRA`.
- `LINEA_COMPROBANTE_PROVEEDOR`: cada `LINEA_ORDEN_COMPRA` se asocia con 0..N `LINEA_COMPROBANTE_PROVEEDOR`; cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 0..1 `LINEA_ORDEN_COMPRA`.

### RECEPCIÓN_MERCADERÍA

Registro de llegada de mercadería con su remito. Puede ser parcial, documentando diferencias.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `numero_remito_proveedor` | String | sí | Documento de entrada |
| `fecha_recepcion` | Date | sí |  |
| `observaciones_generales` | Text | no | Daños detectados, etc |
| `remito_pdf` | String | no |  |
| `fecha_aprobacion` | Timestamp | no | Aprobación de una tolerancia superada |
| `motivo_aprobacion` | Text | no |  |

**Relaciones**

- `PROVEEDOR`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 1 `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `ORDEN_COMPRA`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 0..N `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `COMPROBANTE_PROVEEDOR`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 0..N `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `USUARIO` en el rol «Receptor»: cada `RECEPCIÓN_MERCADERÍA` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `USUARIO` en el rol «Aprobador»: cada `RECEPCIÓN_MERCADERÍA` se asocia con 0..1 `USUARIO`; cada `USUARIO` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `LINEA_RECEPCIÓN`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 1..N `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 1 `RECEPCIÓN_MERCADERÍA`. Compuesta: `RECEPCIÓN_MERCADERÍA` es el todo.

### LINEA_RECEPCIÓN

Item recibido en una recepción. Diferencia cantidad recibida vs solicitada.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad_solicitada` | Integer | sí | Copia de orden |
| `cantidad_remito` | Integer | sí | Cantidad que declara el remito |
| `cantidad_recibida` | Integer | sí |  |
| `diferencia` | Integer | sí | Derivado: recibida - solicitada |
| `estado_producto` | Enum | sí | CONFORME \| DAÑADO \| INCORRECTO |
| `observaciones_linea` | Text | no |  |
| `fecha_entrega_comprometida` | Date | no |  |
| `resolucion` | Enum | no | ESPERAR_REPOSICION, NOTA_CREDITO_PROVEEDOR, DEVOLUCION_AL_PROVEEDOR, ACEPTADO |
| `fecha_resolucion` | Timestamp | no | Fecha en que se registró la resolución |
| `observacion_resolucion` | Text | no |  |

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `LINEA_RECEPCIÓN` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_RECEPCIÓN`.
- `RECEPCIÓN_MERCADERÍA`: cada `LINEA_RECEPCIÓN` se asocia con 1 `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 1..N `LINEA_RECEPCIÓN`. Compuesta: `RECEPCIÓN_MERCADERÍA` es el todo.
- `LINEA_ORDEN_COMPRA`: cada `LINEA_RECEPCIÓN` se asocia con 0..1 `LINEA_ORDEN_COMPRA`; cada `LINEA_ORDEN_COMPRA` se asocia con 0..N `LINEA_RECEPCIÓN`.
- `LINEA_COMPROBANTE_PROVEEDOR` (nota de crédito): cada `LINEA_RECEPCIÓN` se asocia con 0..1 `LINEA_COMPROBANTE_PROVEEDOR`; cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 0..1 `LINEA_RECEPCIÓN`.
- `MOVIMIENTO_STOCK`: cada `LINEA_RECEPCIÓN` se asocia con 0..1 `MOVIMIENTO_STOCK`; cada `MOVIMIENTO_STOCK` se asocia con una cantidad sin definir de `LINEA_RECEPCIÓN`.
- `USUARIO` en el rol «Resolutor»: cada `LINEA_RECEPCIÓN` se asocia con 0..1 `USUARIO`, quien registró la resolución; cada `USUARIO` se asocia con 0..N `LINEA_RECEPCIÓN`.

### COMPROBANTE_PROVEEDOR

Factura o nota de crédito que emite un proveedor. Origen de la deuda con el proveedor.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tipo` | Enum | sí | FACTURA \| NOTA_CREDITO |
| `letra` | Enum | sí | A \| B \| C |
| `punto_venta` | Integer | sí | Punto de venta del proveedor |
| `numero` | Integer | sí |  |
| `fecha_emision` | Date | sí | Fecha del documento fiscal |
| `importe_neto` | Decimal | sí |  |
| `importe_iva` | Decimal | sí |  |
| `importe_exento` | Decimal | sí |  |
| `importe_percepciones` | Decimal | sí |  |
| `importe_total` | Decimal | sí |  |
| `cae` | String | no | Copiado del comprobante |
| `fecha_vencimiento_cae` | Date | no |  |
| `archivo` | String | no | Imagen o PDF del comprobante |
| `estado` | Enum | sí | PENDIENTE \| OBSERVADO \| IMPUTADO \| ANULADO |
| `cantidad_cuotas` | Integer | no | Solo facturas: copia de la orden o de la condición elegida |
| `dias_primera_cuota` | Integer | no | Solo facturas |
| `dias_entre_cuotas` | Integer | no | Solo facturas |
| `tasa_interes_mora_anual` | Decimal | no | Solo facturas: copia de la orden o del proveedor |
| `fecha_aprobacion` | Timestamp | no | Aprobación de una tolerancia superada |
| `motivo_aprobacion` | Text | no |  |

**Relaciones**

- `PROVEEDOR`: cada `COMPROBANTE_PROVEEDOR` se asocia con 1 `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..N `COMPROBANTE_PROVEEDOR`.
- `LINEA_COMPROBANTE_PROVEEDOR`: cada `COMPROBANTE_PROVEEDOR` se asocia con 1..N `LINEA_COMPROBANTE_PROVEEDOR`; cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 1 `COMPROBANTE_PROVEEDOR`. Compuesta: `COMPROBANTE_PROVEEDOR` es el todo.
- `ORDEN_COMPRA`: cada `COMPROBANTE_PROVEEDOR` se asocia con 0..1 `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 0..N `COMPROBANTE_PROVEEDOR`.
- `CONDICION_PAGO`: cada `COMPROBANTE_PROVEEDOR` se asocia con 0..1 `CONDICION_PAGO`; cada `CONDICION_PAGO` se asocia con 0..N `COMPROBANTE_PROVEEDOR`.
- `RECEPCIÓN_MERCADERÍA`: cada `COMPROBANTE_PROVEEDOR` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 0..N `COMPROBANTE_PROVEEDOR`.
- Consigo misma (reflexiva): un extremo en el rol «Factura_Original» con multiplicidad 0..1 y otro extremo en el rol «Nota_Credito» con multiplicidad 0..N. Cada nota de crédito se asocia con 0..1 factura original; cada factura se asocia con 0..N notas de crédito.
- `COMPROMISO_PAGO`: cada `COMPROBANTE_PROVEEDOR` se asocia con 0..N `COMPROMISO_PAGO`; cada `COMPROMISO_PAGO` se asocia con 1 `COMPROBANTE_PROVEEDOR`.
- `USUARIO` en el rol «Registrador»: cada `COMPROBANTE_PROVEEDOR` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..N `COMPROBANTE_PROVEEDOR`.
- `USUARIO` en el rol «Aprobador»: cada `COMPROBANTE_PROVEEDOR` se asocia con 0..1 `USUARIO`; cada `USUARIO` se asocia con 0..N `COMPROBANTE_PROVEEDOR`.

### LINEA_COMPROBANTE_PROVEEDOR

Item de una factura o nota de crédito de proveedor. Entidad débil de COMPROBANTE_PROVEEDOR.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad` | Integer | sí |  |
| `precio_unitario` | Decimal | sí | Neto de IVA |
| `subtotal` | Decimal | sí |  |

**Relaciones**

- `COMPROBANTE_PROVEEDOR`: cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 1 `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 1..N `LINEA_COMPROBANTE_PROVEEDOR`. Compuesta: `COMPROBANTE_PROVEEDOR` es el todo.
- `PRODUCTO_VARIANTE`: cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_COMPROBANTE_PROVEEDOR`.
- `LINEA_ORDEN_COMPRA`: cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 0..1 `LINEA_ORDEN_COMPRA`; cada `LINEA_ORDEN_COMPRA` se asocia con 0..N `LINEA_COMPROBANTE_PROVEEDOR`.
- `LINEA_RECEPCIÓN`: cada `LINEA_COMPROBANTE_PROVEEDOR` se asocia con 0..1 `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 0..1 `LINEA_COMPROBANTE_PROVEEDOR`.

### COMPROMISO_PAGO

Cuota de la deuda con un proveedor por una factura. Gestión de flujo, alertas, intereses.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `numero_cuota` | Integer | sí | 1 a la cantidad de cuotas de la factura |
| `monto_total` | Decimal | sí | Importe de la cuota |
| `monto_pendiente` | Decimal | sí | Derivado: total - pago |
| `fecha_vencimiento` | Date | sí | Fecha pactada |
| `plazo_pago_dias` | Integer | sí | Días desde la emisión de la factura |
| `tasa_interes_mora_anual` | Decimal | sí | Porcentaje TNA, copiado de la factura |
| `estado` | Enum | sí | PENDIENTE \| PAGADO \| EN_RECLAMO |
| `motivo_reclamo` | Text | no |  |

**Relaciones**

- `COMPROBANTE_PROVEEDOR` (factura): cada `COMPROMISO_PAGO` se asocia con 1 `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 0..N `COMPROMISO_PAGO`.
- `PAGO_PROVEEDOR`: cada `COMPROMISO_PAGO` se asocia con 0..1 `PAGO_PROVEEDOR`; cada `PAGO_PROVEEDOR` se asocia con 1 `COMPROMISO_PAGO`.

### PAGO_PROVEEDOR

Comprobante de pago efectivo. Auditoría de caja, conciliación bancaria.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `monto_pagado` | Decimal | sí | Parte pagada con dinero |
| `monto_saldo_a_favor` | Decimal | sí | Parte cubierta con saldo a favor |
| `monto_interes_mora` | Decimal | sí | Interés por mora de la cuota |
| `fecha_pago` | Date | sí |  |
| `metodo_pago` | Enum | no | TRANSFERENCIA \| CHEQUE \| EFECTIVO. Vacío si todo se cubre con saldo a favor |
| `numero_comprobante` | String | no | Cheque, referencia transferencia, etc |
| `numero_cuenta_bancaria` | String | no | Solo si es transferencia |
| `observaciones` | Text | no |  |

**Relaciones**

- `COMPROMISO_PAGO`: cada `PAGO_PROVEEDOR` se asocia con 1 `COMPROMISO_PAGO`; cada `COMPROMISO_PAGO` se asocia con 0..1 `PAGO_PROVEEDOR`.
- `USUARIO` en el rol «Registrador»: cada `PAGO_PROVEEDOR` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..N `PAGO_PROVEEDOR`.

### CUENTA_CORRIENTE_PROVEEDOR

Resumen de deuda acumulada. Vista agregada para decisiones comerciales.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `saldo_deudor` | Decimal | sí | Suma de las cuotas sin pagar menos el saldo a favor |
| `/saldo_a_favor` | Decimal | — | Notas de crédito menos lo usado en pagos |
| `antigedad_deuda_dias` | Integer | sí | Días del compromiso más antiguo |
| `cantidad_comprobantes_vencidos` | Integer | sí | Derivado |
| `interes_acumulado_mora` | Decimal | sí | Calculado automáticamente |
| `ultima_actualizacion` | Timestamp | sí |  |

**Relaciones**

- `PROVEEDOR`: cada `CUENTA_CORRIENTE_PROVEEDOR` se asocia con 1 `PROVEEDOR`; cada `PROVEEDOR` se asocia con 1 `CUENTA_CORRIENTE_PROVEEDOR`.

### CONFIGURACION_VENCIMIENTOS

Parámetro de los avisos de vencimiento de los compromisos de pago. Registro único, sin relaciones.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `dias_anticipacion_vencimientos` | Integer | sí | De 0 a 60; por defecto, 7 |

### CONDICION_PAGO

Plan de pago acordado con un proveedor: cantidad de cuotas y sus vencimientos.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | String | sí | Ej: Contado, 3 cuotas a 30 días |
| `cantidad_cuotas` | Integer | sí |  |
| `dias_primera_cuota` | Integer | sí | Desde la emisión de la factura |
| `dias_entre_cuotas` | Integer | sí |  |
| `activo` | Boolean | sí |  |

**Relaciones**

- `ORDEN_COMPRA`: cada `CONDICION_PAGO` se asocia con 0..N `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 1 `CONDICION_PAGO`.
- `COMPROBANTE_PROVEEDOR`: cada `CONDICION_PAGO` se asocia con 0..N `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 0..1 `CONDICION_PAGO`.
- `PROVEEDOR` en el rol «Condicion_Habitual»: cada `CONDICION_PAGO` se asocia con 0..N `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..1 `CONDICION_PAGO`.

### TOLERANCIA_COMPRA

Tolerancias base para el control de remitos y facturas contra la orden de compra.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tolerancia_precio_porcentaje` | Decimal | sí | Porcentaje |
| `tolerancia_cantidad_porcentaje` | Decimal | sí | Porcentaje |
| `tolerancia_total_porcentaje` | Decimal | sí | Porcentaje |

## Usuarios, clientes y auditoría

### USUARIO

Credencial de acceso. Auditoría, permisos, trazabilidad.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre_usuario` | String | sí | Login único |
| `email` | String | sí |  |
| `hash_contrasena` | String | no | Jamás plaintext |
| `activo` | Boolean | sí |  |
| `ultimo_acceso` | Timestamp | no | Nulo hasta el primer inicio de sesión |

**Relaciones**

- `EVALUACION`: cada `USUARIO` se asocia con 0..N `EVALUACION`; cada `EVALUACION` se asocia con 1 `USUARIO`.
- `ROL`: cada `USUARIO` se asocia con 1 `ROL`; cada `ROL` se asocia con 0..N `USUARIO`.
- `OBJETO_AUDITORIA`: cada `USUARIO` se asocia con 0..N `OBJETO_AUDITORIA`; cada `OBJETO_AUDITORIA` se asocia con 1 `USUARIO`.
- `ORDEN_COMPRA`: cada `USUARIO` se asocia con 0..N `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 1 `USUARIO` en el rol «Emisor».
- `RECEPCIÓN_MERCADERÍA`: cada `USUARIO` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 1 `USUARIO` en el rol «Receptor».
- `RECEPCIÓN_MERCADERÍA`: cada `USUARIO` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 0..1 `USUARIO` en el rol «Aprobador».
- `LINEA_RECEPCIÓN`: cada `USUARIO` se asocia con 0..N `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 0..1 `USUARIO` en el rol «Resolutor».
- `COMPROBANTE_PROVEEDOR`: cada `USUARIO` se asocia con 0..N `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 0..1 `USUARIO` en el rol «Aprobador».
- `VENTA`: cada `USUARIO` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 0..1 `USUARIO` en el rol «Cliente».
- `CLIENTE_MAYORISTA`: cada `USUARIO` se asocia con 0..1 `CLIENTE_MAYORISTA`; cada `CLIENTE_MAYORISTA` se asocia con 1 `USUARIO`.
- `CLIENTE_MINORISTA`: cada `USUARIO` se asocia con 0..1 `CLIENTE_MINORISTA`; cada `CLIENTE_MINORISTA` se asocia con 1 `USUARIO`.
- `VENTA`: cada `USUARIO` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 0..1 `USUARIO` en el rol «Vendedor».
- `PEDIDO`: cada `USUARIO` se asocia con 0..N `PEDIDO`; cada `PEDIDO` se asocia con 0..1 `USUARIO` en el rol «Empleado_Despacho».
- `COMPROBANTE_PROVEEDOR` en el rol «Registrador»: cada `USUARIO` se asocia con 0..N `COMPROBANTE_PROVEEDOR`; cada `COMPROBANTE_PROVEEDOR` se asocia con 1 `USUARIO`.
- `PAGO_PROVEEDOR` en el rol «Registrador»: cada `USUARIO` se asocia con 0..N `PAGO_PROVEEDOR`; cada `PAGO_PROVEEDOR` se asocia con 1 `USUARIO`.

### ROL

Maestro administrable: el administrador define el nombre y los permisos de cada rol.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `id_rol` | Integer | sí | [PK] |
| `nombre` | String | sí | Definido por el administrador |
| `descripcion` | String | sí |  |
| `permisos` | JSON | sí | Array de códigos del catálogo de permisos del sistema (los que exigen los endpoints) |
| `activo` | Boolean | sí |  |

**Relaciones**

- `USUARIO`: cada `ROL` se asocia con 0..N `USUARIO`; cada `USUARIO` se asocia con 1 `ROL`.

### CLIENTE_MINORISTA

Cliente de compra puntual o recurrente (online/presencial). Base para marketing.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | String | sí |  |
| `telefono` | String | sí |  |
| `direccion` | String | sí | Entrega a domicilio |
| `ciudad` | String | sí | Análisis geográfico |
| `fecha_primer_compra` | Date | sí |  |

**Relaciones**

- `USUARIO`: cada `CLIENTE_MINORISTA` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..1 `CLIENTE_MINORISTA`.

### CLIENTE_MAYORISTA

Cliente corporativo con datos fiscales, límite de crédito, precios diferenciados.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `razon_social` | String | sí | Nombre fiscal |
| `cuit` | String | sí | Identificador fiscal argentino |
| `email_facturacion` | String | sí |  |
| `limite_credito` | Decimal | sí | Límite individual de deuda |
| `plazo_pago_default` | Integer | sí | Ej: 30, 45, 60 días |
| `estado` | Enum | sí | ACTIVO \| INACTIVO \| SUSPENDIDO Igual ojo. El estado suspendido debería ser inferible de un pago atrasado. Por ende, no deberia haber un atributo de estado. Solo un atributo de activo. |
| `telefono` | String | sí |  |
| `direccion_fiscal` | String | sí |  |
| `direccion_entrega` | String | sí |  |

**Relaciones**

- `USUARIO`: cada `CLIENTE_MAYORISTA` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..1 `CLIENTE_MAYORISTA`.

### OBJETO_AUDITORIA

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `fecha_hora` | Timestamp | sí |  |
| `motivo_sistema` | String | sí |  |
| `entidad` | String | sí | Nombre de la entidad auditada |
| `id_entidad` | Integer | sí | Identificador del registro auditado |
| `accion` | Enum | sí | ALTA \| MODIFICACION \| BAJA_LOGICA \| BAJA_FISICA |

**Relaciones**

- `USUARIO`: cada `OBJETO_AUDITORIA` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..N `OBJETO_AUDITORIA`.

## Tipos de dato

### Direccion

calle, número, piso, departamento, código postal, localidad y provincia. Tienen que ir separados en un objeo, para facilitar la integración con la API de Andreani.

## Cambios posteriores a la Entrega 3

Cambios a entidades, atributos y relaciones que el equipo aprobó después de la Entrega 3. Las reglas que los acompañan están en [`decisiones-de-implementacion.md`](decisiones-de-implementacion.md). El diagrama de StarUML se actualiza con cada cambio.

| Fecha | Cambio | Entidades |
|---|---|---|
| 2026-12-06 | Circuito de compra con factura de proveedor: la deuda nace de la factura y no de la orden; una factura corresponde a una sola orden; los remitos se asocian a varias órdenes y a varias facturas; notas de crédito de proveedor y saldo a favor. | `COMPROBANTE_PROVEEDOR`, `LINEA_COMPROBANTE_PROVEEDOR` (nuevas), `ORDEN_COMPRA`, `LINEA_ORDEN_COMPRA`, `RECEPCIÓN_MERCADERÍA`, `LINEA_RECEPCIÓN`, `CUENTA_CORRIENTE_PROVEEDOR`, `PROVEEDOR`, `USUARIO` |
| 2026-12-06 | Condiciones de pago en cuotas: un compromiso por cuota, pagado una sola vez y por el total; la tasa de mora pasa al proveedor. | `CONDICION_PAGO` (nueva), `PROVEEDOR`, `ORDEN_COMPRA`, `COMPROBANTE_PROVEEDOR`, `COMPROMISO_PAGO`, `PAGO_PROVEEDOR` |
| 2026-12-06 | Tolerancias de compra: base general y tolerancia propia por producto. | `TOLERANCIA_COMPRA` (nueva), `PRODUCTO` |
| 2026-12-06 | Productos de tipo servicio: sin stock y sin precio de venta. | `PRODUCTO`, `PRODUCTO_VARIANTE`, `PRODUCTO_PRECIO`, `STOCK_DISPONIBLE` |
| 2026-12-06 | Estados y registro del circuito de compra: la orden de compra no tiene borrador y nace ENVIADA (sin BORRADOR ni CONFIRMADA y con COMPLETADA_CON_FALTANTE) y sus observaciones son opcionales; la recepción no tiene estado, la registra un solo usuario en el rol «Receptor» y el archivo del remito y sus observaciones son opcionales; el compromiso de pago guarda PENDIENTE, PAGADO o EN_RECLAMO y el motivo del reclamo; el pago registra el interés por mora; el saldo deudor de la cuenta corriente es la suma de las cuotas sin pagar menos el saldo a favor. | `ORDEN_COMPRA`, `RECEPCIÓN_MERCADERÍA`, `USUARIO`, `COMPROMISO_PAGO`, `PAGO_PROVEEDOR`, `CUENTA_CORRIENTE_PROVEEDOR` |
| 2026-12-11 | Tarifas de envío: una tarifa fija por provincia de destino, que propone el importe del envío y la fecha de entrega estimada del pedido hasta la cotización del operador logístico. | `TARIFA_ENVIO` (nueva) |
| 2026-12-12 | Cierre con faltante de la orden de compra: la orden guarda el motivo y la fecha del cierre. | `ORDEN_COMPRA` |
| 2026-12-12 | Resolución de las incidencias de una recepción: la línea guarda quién registró la resolución, su fecha y una observación. La aprobación de una tolerancia superada sigue en la recepción (aprobador, `fecha_aprobacion` y `motivo_aprobacion`). | `LINEA_RECEPCIÓN`, `USUARIO` |
| 2026-12-13 | Comprobantes y pagos a proveedores: el comprobante y el pago guardan quién los registró, en el rol «Registrador»; el número de cuenta bancaria y las observaciones del pago son opcionales; parámetro con los días de anticipación de los avisos de vencimiento. | `COMPROBANTE_PROVEEDOR`, `PAGO_PROVEEDOR`, `USUARIO`, `CONFIGURACION_VENCIMIENTOS` (nueva) |

## Observaciones abiertas

Puntos del diagrama que quedaron incompletos o inconsistentes. En las secciones anteriores se transcriben tal cual. Antes de implementar una entidad afectada, el equipo define la resolución y actualiza este documento.

1. **`CLIENTE_MAYORISTA.estado`**: la nota del propio modelo indica que el estado SUSPENDIDO se infiere de un pago atrasado y que el atributo debería reemplazarse por `activo`.
2. **Enumeraciones incompletas**: `DESCUENTO.tipo_descuento` termina en `|` (`MEDIO_PAGO.nombre` quedó definido con cuatro valores). No tienen valores definidos `LINEA_VENTA.estado`, `DEVOLUCIÓN.motivo`, `DEVOLUCIÓN.metodo_devolucion` ni `DEVOLUCIÓN.estado`. `PEDIDO.tipo_documento` solo indica «CUIT para mayoristas, DNI para minoristas como mínimo». Resueltas en las decisiones de implementación las de `DEVOLUCIÓN` y `PEDIDO.tipo_documento` (secciones `DEVOLUCIÓN` y `PEDIDO`).
3. **`PEDIDO`** (resuelta): `nombre_destinatario` figura dos veces; `observaciones` no tiene tipo (la multiplicidad quedó escrita dentro del nombre); `telefono_contacto` y `telefono_destinatario` se superponen. Resuelta en las decisiones de implementación (`PEDIDO`).
4. **`MOVIMIENTO_STOCK` — `LINEA_RECEPCIÓN`**: falta la multiplicidad del lado de `LINEA_RECEPCIÓN`.
5. **`COMPROBANTE` reflexiva**: tal como está, cada comprobante se asocia con exactamente un «Comprobante_Devolucion», lo que obligaría a que toda factura tenga una nota de crédito. Lo esperable es que una nota de crédito refiera a 1 comprobante original y que un comprobante original tenga 0..N notas de crédito; los roles parecen invertidos.
6. **`RECEPCIÓN_MERCADERÍA` — `USUARIO` [1..N]** (resuelta): el diagrama asociaba cada recepción con uno o más usuarios. Corresponde 1, el empleado que recibe, en el rol «Receptor», y la relación ya figura así. Resuelta en las decisiones de implementación (`RECEPCIÓN_MERCADERÍA`).
7. **Nombres**: errores de tipeo en el rol «Subcateogria» y en `antigedad_deuda_dias`; mezcla de camelCase (`precioDesde`, `fechaDesde`, `fechaCancelacion`) con snake_case; nombres con tilde o ñ (`CATEGORÍA`, `DEVOLUCIÓN`, `tamaño`). En el código conviene usar un único estilo y nombres sin tilde ni ñ.
8. **Archivo de StarUML**: tres líneas del diagrama (`DESCUENTO`–`PRODUCTO`, `DESCUENTO`–`PRODUCTO_VARIANTE` y `PRODUCTO_VARIANTE`–`LINEA_ORDEN_COMPRA`) reutilizan internamente otra asociación (`CATEGORÍA`–`DESCUENTO` y `LINEA_RECEPCIÓN`–`PRODUCTO_VARIANTE`). Este documento sigue lo dibujado. Además, el archivo conserva clases y atributos ocultos de versiones anteriores (`PAGO_CLIENTE`, `DOCUMENTO_DIGITALIZADO`, una segunda `CANAL_VENTA` y otra `DEVOLUCIÓN`) que no forman parte del modelo vigente.
