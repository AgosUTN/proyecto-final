# Modelo de dominio

Transcripción del modelo conceptual de datos del Bazar Champagne Florentina (diagrama de StarUML, versión final de la Entrega 3). Este documento es la única fuente para entidades, atributos y relaciones. Si algo no figura acá, no forma parte del modelo: se consulta antes de inventarlo.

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
- **Pedidos y envíos**: `PEDIDO`, `BULTO`
- **Compras y proveedores**: `PROVEEDOR`, `ORDEN_COMPRA`, `LINEA_ORDEN_COMPRA`, `RECEPCIÓN_MERCADERÍA`, `LINEA_RECEPCIÓN`, `COMPROMISO_PAGO`, `PAGO_PROVEEDOR`, `CUENTA_CORRIENTE_PROVEEDOR`
- **Usuarios, clientes y auditoría**: `USUARIO`, `ROL`, `CLIENTE_MINORISTA`, `CLIENTE_MAYORISTA`, `OBJETO_AUDITORIA`

## Catálogo y precios

### CATEGORÍA

Clasificación jerárquica de productos. Permite análisis ABC y filtrado en catálogo.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | String | sí | Ej: Artículos de Cocina |
| `descripcion` | String | sí |  |
| `activo` | Boolean | sí | Baja lógica: falso cuando se elimina una categoría referenciada por algún producto |

**Relaciones**

- `DESCUENTO`: cada `CATEGORÍA` se asocia con 0..N `DESCUENTO`; cada `DESCUENTO` se asocia con 0..1 `CATEGORÍA`.
- `PRODUCTO`: cada `CATEGORÍA` se asocia con 0..N `PRODUCTO`; cada `PRODUCTO` se asocia con 1 `CATEGORÍA`.
- Consigo misma (reflexiva): un extremo en el rol «Subcateogria» con multiplicidad 0..N y otro extremo sin rol con multiplicidad 0..1. Es decir, cada `CATEGORÍA` tiene 0..1 categoría padre y 0..N subcategorías.

**Reglas**

- Un producto solo se asocia a una categoría hoja (sin subcategorías) y activa (RNS-CAT-06/07). Por eso no se crea
  una subcategoría bajo una categoría que ya tiene productos, ni se mueve una categoría debajo de ella.
- RNS-CAT-10: una categoría con productos no se borra; queda inactiva (baja lógica). La Entrega 3 y el documento «DER y
  Anotaciones» dicen que la baja se rechaza; el equipo decidió la baja lógica de este modelo.

### PRODUCTO

Bien físico disponible para la venta. Objeto central del negocio.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | String | sí |  |
| `descripcion` | Text | sí | Para catálogo online |
| `stock_minimo` | Integer | sí | Umbral para alerta de reposición. De 0 en adelante |
| `codigo_interno` | String | sí | Único (RNS-STK-10). Letras sin tilde, números y guiones, en mayúsculas. No se edita después del alta, porque forma parte de los SKU |
| `peso_unitario` | Decimal | no | En kilogramos (RNS-STK-17) |
| `tamaño_por_capacidad` | Boolean | no | Si el tamaño de sus variantes es una capacidad (RNS-STK-14) |
| `activo` | Boolean | sí | Se crea inactivo: se activa cuando su variante principal tiene foto (RNS-STK-03) |
| `/stock_total` | Integer | — | Suma de `cantidad_disponible` de sus variantes |
| `/dias_sin_movimiento` | Integer | — |  |

**Reglas**

- Se da de alta con al menos una variante (RNS-STK-01), un precio y un costo iniciales vigentes desde el alta, una
  categoría hoja activa y uno o más proveedores activos (RNS-OC-10).
- Los precios y costos nuevos se registran con su fecha de vigencia; no puede haber dos con la misma (CUU9.2).
- Baja: física mientras ninguna venta, compra ni movimiento de stock lo referencie; baja lógica si alguno lo hace. Al
  borrarse arrastra sus variantes, precios, costos, fotos y stock.
- Se activa con la acción «Activar producto», solo si su variante principal tiene al menos una foto (RNS-STK-03).
  Activarlo o desactivarlo aplica también a todas sus variantes; una variante agregada a un producto activo nace activa
  (decisión del equipo).
- Se audita (RNS-AUD-02).
- No tiene marca: la Entrega 3 (CUU9.1) la menciona, pero el modelo no tiene la entidad.

**Relaciones**

- `PRODUCTO_PRECIO`: cada `PRODUCTO` se asocia con 1..N `PRODUCTO_PRECIO`; cada `PRODUCTO_PRECIO` se asocia con 1 `PRODUCTO`.
- `PRODUCTO_COSTO`: cada `PRODUCTO` se asocia con 1..N `PRODUCTO_COSTO`; cada `PRODUCTO_COSTO` se asocia con 1 `PRODUCTO`.
- `PRODUCTO_VARIANTE`: cada `PRODUCTO` se asocia con 1..N `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 1 `PRODUCTO`. Compuesta: `PRODUCTO` es el todo.
- `DESCUENTO`: cada `PRODUCTO` se asocia con 0..N `DESCUENTO`; cada `DESCUENTO` se asocia con 0..1 `PRODUCTO`.
- `CATEGORÍA`: cada `PRODUCTO` se asocia con 1 `CATEGORÍA`; cada `CATEGORÍA` se asocia con 0..N `PRODUCTO`.
- `PROVEEDOR`: cada `PRODUCTO` se asocia con 1..N `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..N `PRODUCTO`.

### PRODUCTO_VARIANTE

Versión específica de un producto (color, talla, etc). Entidad débil de PRODUCTO.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `codigo_sku` | String | sí | Generado y único (RNS-STK-11 a 14): `CODIGO-COLOR-MATERIAL-TAMAÑO`, omitiendo los atributos vacíos. Ej: BAZ-001-AZU-250 |
| `color` | String | no |  |
| `material` | String | no |  |
| `tamaño` | String | no | Con número si el producto tiene `tamaño_por_capacidad` |
| `es_principal` | Boolean | sí | La primera variante creada (RNS-STK-02) |
| `alto_cm` | Decimal | no |  |
| `ancho_cm` | Decimal | no |  |
| `largo_cm` | Decimal | no |  |
| `activo` | Boolean | sí | Se crea inactiva; se activa y se desactiva junto con su producto |

**Reglas**

- Código de cada atributo: las primeras tres letras en mayúsculas y sin tildes (Ámbar → AMB). El tamaño de un producto
  con `tamaño_por_capacidad` usa su número (250 ml → 250).
- La combinación de color, material y tamaño no se repite dentro del producto (CUU9.4). Si dos variantes generan el
  mismo SKU, se rechaza y deben diferenciarse.
- No se elimina la variante principal. Al crearse, se crea su `STOCK_DISPONIBLE` en 0 (RNS-MOV-09): el stock entra
  por compras o ajustes.
- Se audita (RNS-AUD-02).

**Relaciones**

- `VARIANTE_FOTO`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `VARIANTE_FOTO`; cada `VARIANTE_FOTO` se asocia con 1 `PRODUCTO_VARIANTE`.
- `PRODUCTO`: cada `PRODUCTO_VARIANTE` se asocia con 1 `PRODUCTO`; cada `PRODUCTO` se asocia con 1..N `PRODUCTO_VARIANTE`. Compuesta: `PRODUCTO` es el todo.
- `STOCK_DISPONIBLE`: cada `PRODUCTO_VARIANTE` se asocia con 1 `STOCK_DISPONIBLE`; cada `STOCK_DISPONIBLE` se asocia con 1 `PRODUCTO_VARIANTE`.
- `MOVIMIENTO_STOCK`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `MOVIMIENTO_STOCK`; cada `MOVIMIENTO_STOCK` se asocia con 0..1 `PRODUCTO_VARIANTE`.
- `DESCUENTO`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `DESCUENTO`; cada `DESCUENTO` se asocia con 0..1 `PRODUCTO_VARIANTE`.
- `LINEA_VENTA`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_VENTA`; cada `LINEA_VENTA` se asocia con 1 `PRODUCTO_VARIANTE`.
- `LINEA_RECEPCIÓN`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 1 `PRODUCTO_VARIANTE`.
- `LINEA_ORDEN_COMPRA`: cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_ORDEN_COMPRA`; cada `LINEA_ORDEN_COMPRA` se asocia con 1 `PRODUCTO_VARIANTE`.

### VARIANTE_FOTO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `url` | String | sí | Dirección desde la que se muestra la imagen |
| `orden` | Integer | sí | Desde 1; la de orden 1 se muestra primero (RNS-STK-06) |

**Reglas**

- Una variante tiene de 0 a 10 fotos; la principal necesita al menos una para activar el producto (RNS-STK-03/04).
- Una variante sin fotos propias muestra las de la variante principal (RNS-STK-05).
- Formatos JPG, PNG y WebP, de hasta 5 MB cada foto (decisión del equipo).
- Al eliminar una foto se reordenan las restantes. Si era la última de la variante principal de un producto activo, el
  producto y sus variantes pasan a inactivos (decisión del equipo).
- Los archivos se guardan en la base de datos; el almacenamiento es configurable (convenciones de la API, sección 7.6).

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `VARIANTE_FOTO` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `VARIANTE_FOTO`.

### PRODUCTO_PRECIO

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `precioDesde` | Timestamp | sí |  |
| `valor` | Decimal | sí |  |

**Relaciones**

- `PRODUCTO`: cada `PRODUCTO_PRECIO` se asocia con 1 `PRODUCTO`; cada `PRODUCTO` se asocia con 1..N `PRODUCTO_PRECIO`.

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
| `/cantidad_reservada` | Integer | — | Vendido en ventas completadas cuyo pedido no se despachó (RNS-MOV-07) |
| `/cantidad_pendiente` | Integer | — | Pedido a proveedores y todavía no recibido (RNS-MOV-07) |

**Reglas**

- Cada variante tiene exactamente un registro, que se crea en 0 con la variante (RNS-MOV-09).
- `cantidad_disponible` nunca es negativa (RNS-MOV-02) y es igual a la suma de los movimientos de la variante
  (RNS-MOV-05). Solo la modifica un movimiento de stock (RNS-MOV-01).
- `cantidad_reservada` y `cantidad_pendiente` se calculan con pedidos y órdenes de compra; hasta que esas entidades se
  implementen, valen 0 (decisión del equipo).
- Una variante se informa «sin stock» con `cantidad_disponible` en 0 y «stock bajo» cuando la suma de las variantes de
  su producto es menor que `PRODUCTO.stock_minimo` (decisión del equipo).

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `STOCK_DISPONIBLE` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 1 `STOCK_DISPONIBLE`.

### MOVIMIENTO_STOCK

Registro de cada cambio de stock (entrada, venta, devolución). Auditoría completa.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tipo_movimiento` | Enum | sí | ENTRADA_COMPRA \| VENTA_MOSTRADOR \| VENTA_ML \| VENTA_ECOMMERCE \| DEVOLUCIÓN \| AJUSTE_INVENTARIO \| PÉRDIDA \| REVERSION_VENTA (RNS-MOV-06) |
| `cantidad` | Integer | sí | Positiva o negativa, según el tipo |
| `fecha_movimiento` | Timestamp | sí |  |
| `motivo` | String | no | Obligatorio en `AJUSTE_INVENTARIO` y `PÉRDIDA` (RNS-MOV-03) |

**Reglas**

- El tipo define el signo de la cantidad (RNS-MOV-06): positiva en ENTRADA_COMPRA, DEVOLUCIÓN y REVERSION_VENTA;
  negativa en las ventas y en PÉRDIDA; positiva o negativa, nunca 0, en AJUSTE_INVENTARIO. REVERSION_VENTA revierte
  los movimientos de una venta cancelada.
- El ajuste manual (CUU9.5) registra un AJUSTE_INVENTARIO o una PÉRDIDA, con motivo. La cantidad se ingresa como
  diferencia o como cantidad contada; en ese caso, el sistema calcula la diferencia con el stock registrado (decisión
  del equipo).
- Registra el usuario que lo generó; los movimientos automáticos, como las ventas de Mercado Libre, no tienen usuario
  (RNS-MOV-04).
- Es inmutable: no se modifica ni se elimina. Como evento de negocio, no se audita (RNS-AUD-05).
- Una variante con movimientos está utilizada: su baja es lógica (convenciones de la API, sección 7.2).

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `MOVIMIENTO_STOCK` se asocia con 0..1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `MOVIMIENTO_STOCK`.
- `USUARIO`: cada `MOVIMIENTO_STOCK` se asocia con 0..1 `USUARIO`, el que lo registró; cada `USUARIO` se asocia con 0..N `MOVIMIENTO_STOCK` (RNS-MOV-04, decisión del equipo).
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
| `nombre` | Enum | sí | MOSTRADOR \| MERCADO_LIBRE \| ECOMMERCE_PROPIO \| REDES_SOCIALES \| VENTA_MANUAL_MAYORISTA. Lista fija: las filas se crean al arrancar y solo se editan |
| `comision_porcentaje` | Decimal | sí | 0% mostrador, 15-20% ML, 0% ecommerce |
| `es_automatizado` | Boolean | sí | ¿Genera pedido automático? |
| `requiere_envio` | Boolean | sí |  |

**Relaciones**

- `VENTA`: cada `CANAL_VENTA` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 1 `CANAL_VENTA`.

### MEDIO_PAGO

[CATÁLOGO] Forma de pago en una venta. Análisis de distribución y conciliación.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `nombre` | Enum | sí | EFECTIVO \| DEBITO \| CREDITO \| TRANSFERENCIA. Lista fija: las filas se crean al arrancar y solo se editan |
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
| `dias_hasta_sin_motivo` | Integer | sí | De 0 a 365. Registro único: se crea al arrancar con 10 días y solo se edita |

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

## Compras y proveedores

### PROVEEDOR

Abastecedor de mercadería. Núcleo del proceso de compra.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `razon_social` | String | sí |  |
| `cuit` | String | sí | 11 dígitos, sin guiones, con dígito verificador válido. Único entre los proveedores |
| `email` | String | sí | Se guarda en minúsculas |
| `telefono` | String | sí |  |
| `plazo_entrega_dias` | Integer | sí | Ej: 3-5 días. De 0 a 365 |
| `metodos_pago` | Lista | sí | Al menos uno de TRANSFERENCIA \| CHEQUE \| EFECTIVO (los valores de `PAGO_PROVEEDOR.metodo_pago`) |
| `condicion_tributaria` | Enum | sí | IVA \| MONOTRIBUTO \| EXENTO |
| `monto_minimo_compra` | Decimal | sí | Mayor o igual a 0 |
| `activo` | Boolean | sí | Baja lógica: falso cuando se elimina un proveedor asignado a productos o con órdenes de compra |

**Reglas**

- El CUIT identifica al proveedor: no puede repetirse, aunque el proveedor esté inactivo.
- No se emiten órdenes de compra a un proveedor inactivo; las ya emitidas continúan su curso (RNS-OC-09).
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Asignado a algún producto o con al menos una orden de compra: baja lógica (`activo` en falso).
- Sin productos ni órdenes de compra: baja física.
- Un proveedor inactivo puede reactivarse.

**Relaciones**

- `ORDEN_COMPRA`: cada `PROVEEDOR` se asocia con 0..N `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 1 `PROVEEDOR`.
- `CUENTA_CORRIENTE_PROVEEDOR`: cada `PROVEEDOR` se asocia con 1 `CUENTA_CORRIENTE_PROVEEDOR`; cada `CUENTA_CORRIENTE_PROVEEDOR` se asocia con 1 `PROVEEDOR`.
- `PRODUCTO`: cada `PROVEEDOR` se asocia con 0..N `PRODUCTO`; cada `PRODUCTO` se asocia con 1..N `PROVEEDOR`.

### ORDEN_COMPRA

Solicitud formal de compra a proveedor. Trazabilidad de compras.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `numero_orden` | String | sí | Secuencial (OC-2026-001) |
| `fecha_emision` | Date | sí |  |
| `fecha_entrega_estimada` | Date | sí | Derivado del plazo default |
| `estado` | Enum | sí | BORRADOR \| ENVIADA \| CONFIRMADA \| PARCIALMENTE_RECIBIDA \| COMPLETADA \| CANCELADA |
| `monto_total` | Decimal | sí | Suma de líneas |
| `observaciones` | Text | sí |  |

**Relaciones**

- `PROVEEDOR`: cada `ORDEN_COMPRA` se asocia con 1 `PROVEEDOR`; cada `PROVEEDOR` se asocia con 0..N `ORDEN_COMPRA`.
- `LINEA_ORDEN_COMPRA`: cada `ORDEN_COMPRA` se asocia con 1..N `LINEA_ORDEN_COMPRA`; cada `LINEA_ORDEN_COMPRA` se asocia con 1 `ORDEN_COMPRA`. Compuesta: `ORDEN_COMPRA` es el todo.
- `RECEPCIÓN_MERCADERÍA`: cada `ORDEN_COMPRA` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 1 `ORDEN_COMPRA`.
- `COMPROMISO_PAGO`: cada `ORDEN_COMPRA` se asocia con 0..1 `COMPROMISO_PAGO`; cada `COMPROMISO_PAGO` se asocia con 1 `ORDEN_COMPRA`.

### LINEA_ORDEN_COMPRA

Item específico en orden de compra. Entidad débil de ORDEN_COMPRA.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad_solicitada` | Integer | sí |  |
| `cantidad_recibida_total` | Integer | no | Derivado: suma de recepciones |
| `precio_unitario` | Decimal | sí |  |
| `subtotal` | Decimal | sí |  |

**Relaciones**

- `ORDEN_COMPRA`: cada `LINEA_ORDEN_COMPRA` se asocia con 1 `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 1..N `LINEA_ORDEN_COMPRA`. Compuesta: `ORDEN_COMPRA` es el todo.
- `PRODUCTO_VARIANTE`: cada `LINEA_ORDEN_COMPRA` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_ORDEN_COMPRA`.

### RECEPCIÓN_MERCADERÍA

Registro de llegada de mercadería. Puede ser parcial, documentando diferencias.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `numero_remito_proveedor` | String | sí | Documento de entrada |
| `fecha_recepcion` | Date | sí |  |
| `estado` | Enum | sí | CONFORME \| NO_CONFORME \| PARCIAL |
| `observaciones_generales` | Text | sí | Daños detectados, etc |
| `remito_pdf` | String | sí |  |

**Relaciones**

- `ORDEN_COMPRA`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 1 `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `USUARIO`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 1..N `USUARIO`; cada `USUARIO` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`.
- `LINEA_RECEPCIÓN`: cada `RECEPCIÓN_MERCADERÍA` se asocia con 1..N `LINEA_RECEPCIÓN`; cada `LINEA_RECEPCIÓN` se asocia con 1 `RECEPCIÓN_MERCADERÍA`. Compuesta: `RECEPCIÓN_MERCADERÍA` es el todo.

### LINEA_RECEPCIÓN

Item recibido en una recepción. Diferencia cantidad recibida vs solicitada.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `cantidad_solicitada` | Integer | sí | Copia de orden |
| `cantidad_recibida` | Integer | sí |  |
| `diferencia` | Integer | sí | Derivado: recibida - solicitada |
| `estado_producto` | Enum | sí | CONFORME \| DAÑADO \| INCORRECTO |
| `observaciones_linea` | Text | sí |  |
| `fecha_entrega_comprometida` | Date | no |  |
| `resolucion` | Enum | no | ESPERAR_REPOSICION, NOTA_CREDITO_PROVEEDOR, DEVOLUCION_AL_PROVEEDOR, ACEPTADO |

**Relaciones**

- `PRODUCTO_VARIANTE`: cada `LINEA_RECEPCIÓN` se asocia con 1 `PRODUCTO_VARIANTE`; cada `PRODUCTO_VARIANTE` se asocia con 0..N `LINEA_RECEPCIÓN`.
- `RECEPCIÓN_MERCADERÍA`: cada `LINEA_RECEPCIÓN` se asocia con 1 `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 1..N `LINEA_RECEPCIÓN`. Compuesta: `RECEPCIÓN_MERCADERÍA` es el todo.
- `MOVIMIENTO_STOCK`: cada `LINEA_RECEPCIÓN` se asocia con 0..1 `MOVIMIENTO_STOCK`; cada `MOVIMIENTO_STOCK` se asocia con una cantidad sin definir de `LINEA_RECEPCIÓN`.

### COMPROMISO_PAGO

Deuda registrada a proveedor. Gestión de flujo, alertas, intereses.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `monto_total` | Decimal | sí | Deuda inicial |
| `monto_pagado_parcial` | Decimal | sí | Suma de pagos registrados |
| `monto_pendiente` | Decimal | sí | Derivado: total - pagado |
| `fecha_emision_factura` | Date | sí | Fecha documento fiscal |
| `fecha_vencimiento` | Date | sí | Fecha pactada |
| `plazo_pago_dias` | Integer | sí | Ej: 30, 45 |
| `numero_factura_proveedor` | String | sí |  |
| `tasa_interes_mora_anual` | Decimal | sí | Porcentaje TNA |
| `estado` | Enum | sí | VIGENTE \| PARCIALMENTE_PAGADO \| CANCELADO \| VENCIDO \| EN_RECLAMO |

**Relaciones**

- `ORDEN_COMPRA`: cada `COMPROMISO_PAGO` se asocia con 1 `ORDEN_COMPRA`; cada `ORDEN_COMPRA` se asocia con 0..1 `COMPROMISO_PAGO`.
- `PAGO_PROVEEDOR`: cada `COMPROMISO_PAGO` se asocia con 0..N `PAGO_PROVEEDOR`; cada `PAGO_PROVEEDOR` se asocia con 1 `COMPROMISO_PAGO`.

### PAGO_PROVEEDOR

Comprobante de pago efectivo. Auditoría de caja, conciliación bancaria.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `monto_pagado` | Decimal | sí |  |
| `fecha_pago` | Date | sí |  |
| `metodo_pago` | Enum | sí | TRANSFERENCIA \| CHEQUE \| EFECTIVO |
| `numero_comprobante` | String | sí | Cheque, referencia transferencia, etc |
| `numero_cuenta_bancaria` | String | sí | Si es transferencia |
| `observaciones` | Text | sí |  |

**Relaciones**

- `COMPROMISO_PAGO`: cada `PAGO_PROVEEDOR` se asocia con 1 `COMPROMISO_PAGO`; cada `COMPROMISO_PAGO` se asocia con 0..N `PAGO_PROVEEDOR`.

### CUENTA_CORRIENTE_PROVEEDOR

Resumen de deuda acumulada. Vista agregada para decisiones comerciales.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `saldo_deudor` | Decimal | sí | Suma compromisos vigentes - pagos |
| `antigedad_deuda_dias` | Integer | sí | Días del compromiso más antiguo |
| `cantidad_comprobantes_vencidos` | Integer | sí | Derivado |
| `interes_acumulado_mora` | Decimal | sí | Calculado automáticamente |
| `ultima_actualizacion` | Timestamp | sí |  |

**Relaciones**

- `PROVEEDOR`: cada `CUENTA_CORRIENTE_PROVEEDOR` se asocia con 1 `PROVEEDOR`; cada `PROVEEDOR` se asocia con 1 `CUENTA_CORRIENTE_PROVEEDOR`.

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

**Reglas**

- `nombre_usuario` y `email` son únicos, sin distinguir mayúsculas ni tildes (RNS-USU-03). El email se guarda en
  minúsculas.
- Contraseña de los empleados (RNS-USU-03): el administrador la define al dar de alta al usuario (8 a 72 caracteres) y
  puede restablecerla en cualquier momento. El cambio de la propia contraseña por parte de cada usuario queda para una
  etapa posterior. Los usuarios cliente (RNS-USU-02) quedan fuera hasta definir la sesión de cliente.
- Solo se asignan roles activos. Un usuario inactivo no inicia sesión.
- Un usuario no puede eliminar ni desactivar su propia cuenta.
- Ninguna operación sobre usuarios puede dejar al sistema sin al menos un usuario activo cuyo rol activo otorgue
  `usuarios:administrar` (misma protección que la baja de `ROL`).
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Usuario utilizado: con al menos un inicio de sesión registrado (`ultimo_acceso` no nulo), porque desde ese momento
  sus acciones pueden quedar referenciadas en otros registros. Baja lógica (`activo` en falso).
- Usuario sin utilizar (nunca inició sesión): baja física.
- Un usuario inactivo se reactiva solo si su rol está activo.

**Relaciones**

- `EVALUACION`: cada `USUARIO` se asocia con 0..N `EVALUACION`; cada `EVALUACION` se asocia con 1 `USUARIO`.
- `ROL`: cada `USUARIO` se asocia con 1 `ROL`; cada `ROL` se asocia con 0..N `USUARIO`.
- `OBJETO_AUDITORIA`: cada `USUARIO` se asocia con 0..N `OBJETO_AUDITORIA`; cada `OBJETO_AUDITORIA` se asocia con 1 `USUARIO`.
- `RECEPCIÓN_MERCADERÍA`: cada `USUARIO` se asocia con 0..N `RECEPCIÓN_MERCADERÍA`; cada `RECEPCIÓN_MERCADERÍA` se asocia con 1..N `USUARIO`.
- `VENTA`: cada `USUARIO` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 0..1 `USUARIO` en el rol «Cliente».
- `CLIENTE_MAYORISTA`: cada `USUARIO` se asocia con 0..1 `CLIENTE_MAYORISTA`; cada `CLIENTE_MAYORISTA` se asocia con 1 `USUARIO`.
- `CLIENTE_MINORISTA`: cada `USUARIO` se asocia con 0..1 `CLIENTE_MINORISTA`; cada `CLIENTE_MINORISTA` se asocia con 1 `USUARIO`.
- `VENTA`: cada `USUARIO` se asocia con 0..N `VENTA`; cada `VENTA` se asocia con 0..1 `USUARIO` en el rol «Vendedor».
- `PEDIDO`: cada `USUARIO` se asocia con 0..N `PEDIDO`; cada `PEDIDO` se asocia con 0..1 `USUARIO` en el rol «Empleado_Despacho».

### ROL

Maestro administrable: el administrador crea cada rol con el nombre y los permisos que decide. La autorización de
cada endpoint verifica si el usuario tiene el permiso que la ruta exige, nunca el nombre del rol.

| Atributo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `id_rol` | Integer | sí | [PK] |
| `nombre` | String | sí | Definido por el administrador. Único, sin distinguir mayúsculas ni tildes |
| `descripcion` | String | sí |  |
| `permisos` | JSON | sí | Array de códigos del catálogo de permisos del sistema (los que exigen los endpoints). Al menos uno |
| `activo` | Boolean | sí | Baja lógica: falso cuando se elimina un rol cuyos usuarios están todos inactivos |

**Relaciones**

- `USUARIO`: cada `ROL` se asocia con 0..N `USUARIO`; cada `USUARIO` se asocia con 1 `ROL`.

**Baja**

- Sin usuarios: baja física.
- Solo con usuarios inactivos: baja lógica (`activo` en falso).
- Con al menos un usuario activo: la baja se rechaza; primero se reasignan esos usuarios a otro rol.
- El último rol activo con el permiso `usuarios:administrar` que tenga usuarios activos no se da de baja ni pierde ese
  permiso, para que el sistema no quede sin administrador.
- Un rol inactivo no se asigna a usuarios y no otorga permisos. Puede reactivarse.

**Otras reglas**

- RNS-ROL-01 de la Entrega 3 enumera seis roles fijos. El sistema no los fija: son la configuración de referencia de
  los roles iniciales y cada rol tiene los permisos que le asigna el administrador.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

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
| `motivo_sistema` | String | sí | Generado por el sistema con el formato `ACCION_CAMPO_FROM_VALOR_ANTERIOR_TO_VALOR_NUEVO` (RNS-AUD-04) |
| `entidad` | String | sí | Nombre de la entidad auditada: `CATEGORIA`, `ROL`, `USUARIO`… (RNS-AUD-01) |
| `id_entidad` | Integer | sí | Identificador del registro auditado |
| `accion` | Enum | sí | ALTA \| MODIFICACION \| BAJA_LOGICA \| BAJA_FISICA |

**Relaciones**

- `USUARIO`: cada `OBJETO_AUDITORIA` se asocia con 1 `USUARIO`; cada `USUARIO` se asocia con 0..N `OBJETO_AUDITORIA`.

**Reglas**

- Un registro por campo modificado (RNS-AUD-03 y RNS-AUD-04). El registro es inmutable: no se edita ni se elimina.
- Entidades auditadas: las de RNS-AUD-02 (`CATEGORÍA`, `PRODUCTO`, `PRODUCTO_VARIANTE`, `DESCUENTO`, `PROVEEDOR`,
  `CLIENTE_MAYORISTA`, `PEDIDO`, `ORDEN_COMPRA` y `COMPROMISO_PAGO`), más `ROL` y `USUARIO`, que registran quién otorga
  qué permisos a quién. Los eventos de negocio no se auditan (RNS-AUD-05).
- `id_entidad` no es una clave foránea: el registro se conserva aunque el auditado se elimine (baja física).

## Tipos de dato

### Direccion

calle, número, piso, departamento, código postal, localidad y provincia. Tienen que ir separados en un objeo, para facilitar la integración con la API de Andreani.

## Observaciones abiertas

Puntos del diagrama que quedaron incompletos o inconsistentes. En las secciones anteriores se transcriben tal cual. Antes de implementar una entidad afectada, el equipo define la resolución y actualiza este documento.

1. **`CLIENTE_MAYORISTA.estado`**: la nota del propio modelo indica que el estado SUSPENDIDO se infiere de un pago atrasado y que el atributo debería reemplazarse por `activo`.
2. **Enumeraciones incompletas**: `DESCUENTO.tipo_descuento` termina en `|` (`MEDIO_PAGO.nombre` quedó definido con cuatro valores). No tienen valores definidos `LINEA_VENTA.estado`, `DEVOLUCIÓN.motivo`, `DEVOLUCIÓN.metodo_devolucion` ni `DEVOLUCIÓN.estado`. `PEDIDO.tipo_documento` solo indica «CUIT para mayoristas, DNI para minoristas como mínimo».
3. **`PEDIDO`**: `nombre_destinatario` figura dos veces; `observaciones` no tiene tipo (la multiplicidad quedó escrita dentro del nombre); `telefono_contacto` y `telefono_destinatario` se superponen.
4. **`MOVIMIENTO_STOCK` — `LINEA_RECEPCIÓN`**: falta la multiplicidad del lado de `LINEA_RECEPCIÓN`.
5. **`COMPROBANTE` reflexiva**: tal como está, cada comprobante se asocia con exactamente un «Comprobante_Devolucion», lo que obligaría a que toda factura tenga una nota de crédito. Lo esperable es que una nota de crédito refiera a 1 comprobante original y que un comprobante original tenga 0..N notas de crédito; los roles parecen invertidos.
6. **`RECEPCIÓN_MERCADERÍA` — `USUARIO` [1..N]**: una recepción se asocia con uno o más usuarios. Confirmar si es intencional o si corresponde 1 (el empleado que recibe).
7. **Nombres**: errores de tipeo en el rol «Subcateogria» y en `antigedad_deuda_dias`; mezcla de camelCase (`precioDesde`, `fechaDesde`, `fechaCancelacion`) con snake_case; nombres con tilde o ñ (`CATEGORÍA`, `DEVOLUCIÓN`, `tamaño`). En el código conviene usar un único estilo y nombres sin tilde ni ñ.
8. **Archivo de StarUML**: tres líneas del diagrama (`DESCUENTO`–`PRODUCTO`, `DESCUENTO`–`PRODUCTO_VARIANTE` y `PRODUCTO_VARIANTE`–`LINEA_ORDEN_COMPRA`) reutilizan internamente otra asociación (`CATEGORÍA`–`DESCUENTO` y `LINEA_RECEPCIÓN`–`PRODUCTO_VARIANTE`). Este documento sigue lo dibujado. Además, el archivo conserva clases y atributos ocultos de versiones anteriores (`PAGO_CLIENTE`, `DOCUMENTO_DIGITALIZADO`, una segunda `CANAL_VENTA` y otra `DEVOLUCIÓN`) que no forman parte del modelo vigente.
