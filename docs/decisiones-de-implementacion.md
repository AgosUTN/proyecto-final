# Decisiones de implementación

Decisiones que tomó el equipo donde la Entrega 3 no define nada: unicidad, validaciones, bajas, catálogos fijos y
alcance. Complementan a las reglas de negocio (RNS) de la Entrega 3 y al modelo de dominio
([`modelo-dominio.md`](modelo-dominio.md)). Cuando el equipo cambia una RNS, la decisión lo indica.

## Cómo se registra una decisión

- Una sección por entidad, con el nombre que tiene en el modelo de dominio y en el mismo orden.
- Subsecciones «Reglas» y «Baja». Cada línea cita la RNS que complementa, si existe. Si la decisión cambia una RNS de la
  Entrega 3, la línea empieza con «Reemplaza RNS-…».
- Se escribe antes de implementar la entidad, o en el mismo commit. El modelo de dominio no se modifica para registrar
  una decisión: solo cambia si cambian entidades, atributos o relaciones.

## CATEGORÍA

**Reglas**

- Un producto solo se asocia a una categoría hoja (sin subcategorías) y activa (RNS-CAT-06/07). Por eso no se crea
  una subcategoría bajo una categoría que ya tiene productos, ni se mueve una categoría debajo de ella.

**Baja**

- `activo` en falso: baja lógica cuando se elimina una categoría referenciada por algún producto (RNS-CAT-10). La
  Entrega 3 y el documento «DER y Anotaciones» indican que la baja se rechaza; el equipo adoptó la baja lógica.

## PRODUCTO

**Reglas**

- Se da de alta con al menos una variante (RNS-STK-01), un costo inicial vigente desde el alta, una categoría hoja
  activa y uno o más proveedores activos (RNS-OC-10). Un bien lleva también un precio inicial vigente desde el alta.
- `tipo`: BIEN o SERVICIO. No se edita después del alta. Un servicio es algo que se contrata a un proveedor (un flete,
  una reparación) y se da de alta como producto para poder incluirlo en órdenes de compra y facturas:
    - Tiene una sola variante, la principal, sin color, material ni tamaño.
    - No genera stock: el formulario lo muestra en un campo de solo lectura. No tiene `STOCK_DISPONIBLE` ni movimientos,
      su `stock_minimo` es 0 y no tiene peso ni medidas.
    - No tiene precio de venta: solo costos.
    - Solo se usa en compras. No aparece en ventas, en el mostrador, en Mercado Libre, en descuentos, en la consulta de
      stock ni en sin rotación.
- `codigo_interno`: único (RNS-STK-10); letras sin tilde, números y guiones, en mayúsculas. No se edita después del
  alta, porque forma parte de los SKU.
- `stock_minimo`: de 0 en adelante. `peso_unitario`: en kilogramos (RNS-STK-17).
- `tamaño_por_capacidad` indica que el tamaño de sus variantes es una capacidad (RNS-STK-14).
- `/stock_total` es la suma de `cantidad_disponible` de sus variantes.
- Se crea inactivo. Se activa con la acción «Activar producto», solo si su variante principal tiene al menos una foto
  (RNS-STK-03). Un servicio se activa sin fotos. Activarlo o desactivarlo aplica también a todas sus variantes; una variante agregada a un producto
  activo nace activa.
- No tiene marca: la Entrega 3 (CUU9.1) la menciona, pero el modelo de dominio no tiene esa entidad.
- Tolerancias de compra (sección `TOLERANCIA_COMPRA`), que valen para todas sus variantes:
    - `usa_tolerancia_base` en sí: el producto no guarda tolerancias propias y usa las de `TOLERANCIA_COMPRA`. El
      formulario las muestra en solo lectura. Es el valor con el que se crea el producto.
    - `usa_tolerancia_base` en no: `tolerancia_precio_porcentaje` y `tolerancia_cantidad_porcentaje` son obligatorias y
      editables, de 0 a 100 con hasta dos decimales.
    - En un servicio, `tolerancia_cantidad_porcentaje` vale siempre 0 y se muestra en solo lectura, sin importar
      `usa_tolerancia_base`. La de precio sigue la regla general.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Producto utilizado: referenciado por alguna venta, compra o movimiento de stock. Baja lógica (`activo` en falso).
- Producto sin utilizar: baja física, que arrastra sus variantes, precios, costos, fotos y stock.

## PRODUCTO_VARIANTE

**Reglas**

- `codigo_sku` lo genera el sistema y es único (RNS-STK-11 a 14): `CODIGO-COLOR-MATERIAL-TAMAÑO`, sin los atributos
  vacíos (BAZ-001-AZU-250). Cada atributo aporta sus primeras tres letras en mayúsculas y sin tildes (Ámbar → AMB); el
  tamaño de un producto con `tamaño_por_capacidad` aporta su número (250 ml → 250).
- La combinación de color, material y tamaño no se repite dentro del producto (CUU9.4). Si dos variantes generan el
  mismo SKU, se rechaza y deben diferenciarse.
- `es_principal`: la primera variante creada (RNS-STK-02). La variante principal no se elimina.
- Se crea inactiva; se activa y se desactiva junto con su producto.
- Al crearse la variante de un bien, se crea su `STOCK_DISPONIBLE` en 0 (RNS-MOV-09): el stock entra por compras o
  ajustes. La variante de un servicio no tiene stock.
- La variante de un servicio no tiene color, material ni tamaño: su SKU es el `codigo_interno` del producto.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Variante con movimientos de stock: baja lógica (`activo` en falso). Sin movimientos: baja física.

## VARIANTE_FOTO

**Reglas**

- Una variante tiene de 0 a 10 fotos; la principal necesita al menos una para activar el producto (RNS-STK-03/04),
  salvo en un servicio.
- `orden` empieza en 1; la foto de orden 1 se muestra primero (RNS-STK-06). Una variante sin fotos propias muestra las
  de la variante principal (RNS-STK-05).
- Formatos JPG, PNG y WebP, de hasta 5 MB cada foto.
- Los archivos se guardan en la base de datos; el almacenamiento es configurable (convenciones de la API, sección 7.6).

**Baja**

- Al eliminar una foto se reordenan las restantes. Si era la última de la variante principal de un producto activo,
  el producto y sus variantes pasan a inactivos.

## PRODUCTO_PRECIO y PRODUCTO_COSTO

**Reglas**

- Los precios y costos nuevos se registran con su fecha de vigencia; no puede haber dos con la misma fecha (CUU9.2).
- Importes mayores que 0, con hasta dos decimales.
- Un servicio no tiene precios de venta, solo costos.

## STOCK_DISPONIBLE

**Reglas**

- Cada variante de un bien tiene exactamente un registro, que se crea en 0 con la variante (RNS-MOV-09). La variante
  de un servicio no tiene registro.
- `cantidad_disponible` nunca es negativa (RNS-MOV-02) y es igual a la suma de los movimientos de la variante
  (RNS-MOV-05). Solo la modifica un movimiento de stock (RNS-MOV-01).
- `/cantidad_reservada` (vendido en ventas completadas cuyo pedido no se despachó) y `/cantidad_pendiente` (pedido a
  proveedores y todavía no recibido) se calculan con pedidos y órdenes de compra (RNS-MOV-07). Hasta que esas
  entidades se implementen, valen 0.
- Una variante se informa «sin stock» con `cantidad_disponible` en 0, y «stock bajo» cuando la suma de las variantes
  de su producto es menor que `PRODUCTO.stock_minimo`.
- No se registra la ubicación en depósito: CUU1.1 la devuelve en la consulta de stock, pero no figura en las reglas
  ni en el modelo de dominio.

## MOVIMIENTO_STOCK

**Reglas**

- `tipo_movimiento` usa los valores de RNS-MOV-06: ENTRADA_COMPRA, VENTA_MOSTRADOR, VENTA_ML, VENTA_ECOMMERCE,
  DEVOLUCIÓN, AJUSTE_INVENTARIO, PÉRDIDA y REVERSION_VENTA. El diagrama nombra AJUSTE al ajuste de inventario y no
  incluye la reversión de una venta.
- El tipo define el signo de la cantidad (RNS-MOV-06): positiva en ENTRADA_COMPRA, DEVOLUCIÓN y REVERSION_VENTA;
  negativa en las ventas y en PÉRDIDA; positiva o negativa, nunca 0, en AJUSTE_INVENTARIO. REVERSION_VENTA revierte
  los movimientos de una venta cancelada.
- `motivo` es obligatorio en AJUSTE_INVENTARIO y PÉRDIDA (RNS-MOV-03).
- El ajuste manual (CUU9.5) registra un AJUSTE_INVENTARIO o una PÉRDIDA. La cantidad se ingresa como diferencia o como
  cantidad contada; en ese caso, el sistema calcula la diferencia con el stock registrado.
- Registra el usuario que lo generó (RNS-MOV-04): cada movimiento se asocia con 0..1 `USUARIO`, relación que el
  diagrama no dibuja. Los movimientos automáticos, como las ventas de Mercado Libre, no tienen usuario.
- Es inmutable: no se modifica ni se elimina. Como evento de negocio, no se audita (RNS-AUD-05).
- RNS-ENV-13 indica que el ajuste manual previo al despacho queda «sujeto a auditoría», y RNS-AUD-05 excluye los
  movimientos manuales de la auditoría. Prevalece RNS-AUD-05: el registro del ajuste es el propio movimiento, inmutable,
  con usuario, fecha y motivo, consultable en el historial de movimientos. No genera `OBJETO_AUDITORIA`.

## CANAL_VENTA y MEDIO_PAGO

**Reglas**

- Lista fija: las filas se crean al arrancar y solo se editan. No tienen alta ni baja por la API.

## POLITICA_DEVOLUCION

**Reglas**

- Registro único: se crea al arrancar con 10 días y solo se edita.
- `dias_hasta_sin_motivo`: de 0 a 365.

## PROVEEDOR

**Reglas**

- `cuit` se acepta con o sin guiones (`20-12345678-6` o `20123456786`) y se guarda con 11 dígitos. Es único entre
  todos los proveedores, activos o inactivos: un proveedor dado de baja lógica se reactiva en lugar de crearse de nuevo.
- Dígito verificador del `cuit`: pesos 5, 4, 3, 2, 7, 6, 5, 4, 3, 2 sobre los diez primeros dígitos; resto de la suma
  dividida por 11; verificador igual a 11 menos el resto. Un resultado de 11 equivale a 0 y uno de 10 hace inválido
  al CUIT. Es una validación de formato: se controla también en el formulario, antes de enviar.
- `razon_social`: de 1 a 150 caracteres. No es única.
- `email`: formato de correo electrónico válido, hasta 254 caracteres. Se guarda en minúsculas y no es único.
- `telefono`: texto libre de 6 a 30 caracteres.
- `metodos_pago`: uno o más de TRANSFERENCIA, CHEQUE y EFECTIVO, los valores de `PAGO_PROVEEDOR.metodo_pago`. Se
  guardan en el texto del atributo como códigos separados por comas, sin repetir y en ese orden
  (`TRANSFERENCIA,CHEQUE`); el modelo de dominio no cambia.
- `plazo_entrega_dias`: entero de 0 a 365. Cero indica entrega inmediata.
- `monto_minimo_compra`: mayor o igual a 0, con hasta dos decimales. Cero indica que no hay mínimo (RNS-OC-09).
- `tasa_interes_mora_anual`: porcentaje de 0 a 100, con hasta dos decimales. Es la tasa de mora de las deudas con el
  proveedor (RNS-CPG-05); las órdenes y facturas la copian (sección `ORDEN_COMPRA`).
- La condición de pago habitual es opcional y debe estar activa. Se precarga en las órdenes nuevas del proveedor.
- No se crea `CUENTA_CORRIENTE_PROVEEDOR`: sus atributos se calculan a partir de los compromisos de pago y los pagos
  (RNS-CCP-01), que todavía no existen.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Proveedor utilizado: con al menos una orden de compra, recepción o comprobante, en cualquier estado, o al menos un
  producto que suministra (RNS-OC-10). Baja lógica (`activo` en falso). Los compromisos y pagos dependen de los
  comprobantes, por lo que quedan cubiertos.
- Proveedor sin utilizar: baja física.
- Un proveedor inactivo puede reactivarse sin condiciones. No recibe nuevas órdenes de compra; las ya guardadas
  continúan su curso (RNS-OC-09).

## ORDEN_COMPRA y LINEA_ORDEN_COMPRA

**Reglas**

- Reemplaza RNS-OC-08 en lo que respecta a BORRADOR: la orden no tiene borrador. Se carga en un formulario y al
  guardarla queda emitida, en estado ENVIADA.
- `estado`: ENVIADA, PARCIALMENTE_RECIBIDA, COMPLETADA, COMPLETADA_CON_FALTANTE y CANCELADA. El diagrama incluía
  BORRADOR y CONFIRMADA y no incluía COMPLETADA_CON_FALTANTE.
- La sugerencia de reposición (CUU5.1) precarga el formulario de una orden nueva; no crea un borrador.
- Al guardar la orden:
    - Se controlan el monto mínimo de compra y que el proveedor esté activo (RNS-OC-09).
    - Se asigna `numero_orden` con el formato `OC-AAAA-NNNN` (`OC-2026-0001`): el año en que se guarda y un correlativo
      que vuelve a 0001 cada año.
    - Se asignan `fecha_emision` y `fecha_entrega_estimada`, que es `fecha_emision` más el `plazo_entrega_dias` del
      proveedor. Ninguna de las dos se edita.
    - Se graban la condición de pago y la tasa de mora (regla siguiente).
- Condición de pago: obligatoria y activa. Se precarga con la habitual del proveedor. Al guardarse, la orden graba
  `cantidad_cuotas`, `dias_primera_cuota` y `dias_entre_cuotas` de la condición, y `tasa_interes_mora_anual` del
  proveedor. Desde entonces usa esos valores aunque después cambien la condición o el proveedor.
- Una orden guardada no se edita. Para cambiarla, se cancela y se crea otra.
- `observaciones`: opcional, hasta 1000 caracteres.
- Todas las líneas de una orden son del mismo tipo de producto: una orden es de bienes o de servicios. Como cada factura
  corresponde a una sola orden, una factura es toda de bienes o toda de servicios. Una línea de servicio no se recibe ni
  genera stock, y no cuenta como cantidad pendiente (RNS-MOV-07).
- Consumo de la orden. El primer documento que llega para una línea, el remito o la factura, consume su cantidad. El
  documento que llega después se asocia con el primero y no consume la orden (secciones `RECEPCIÓN_MERCADERÍA` y
  `COMPROBANTE_PROVEEDOR`).
    - `/cantidad_consumida` es la suma de las cantidades de los remitos y las facturas que consumieron la línea.
    - Un documento solo consume lo que le queda a la línea: la cantidad máxima según la tolerancia de cantidad (sección
      `TOLERANCIA_COMPRA`) menos `/cantidad_consumida`. La misma cantidad no se consume dos veces.
    - La orden admite documentos nuevos mientras alguna línea tenga cantidad por consumir.
    - Anular una factura libera la cantidad que había consumido. Una recepción no se anula (sección
      `RECEPCIÓN_MERCADERÍA`), por lo que no libera lo que consumió.
- `/cantidad_facturada` es la suma de las líneas de factura asociadas con la línea, menos las de sus notas de crédito.
- Reemplaza RNS-OC-05 y RNS-OC-08 en la mención a las «Recepciones CONFIRMADAS»: la recepción no tiene confirmación
  (sección `RECEPCIÓN_MERCADERÍA`).
    - `cantidad_recibida_total` acumula las unidades conformes o aceptadas de las recepciones registradas.
    - Orden de bienes: pasa a PARCIALMENTE_RECIBIDA o a COMPLETADA con las recepciones registradas. Una factura que
      llega antes que el remito consume la orden, pero no cambia su estado.
    - Orden de servicios: no tiene recepciones. Pasa a PARCIALMENTE_RECIBIDA cuando se factura una parte y a COMPLETADA
      cuando se factura todo.
- Reemplaza RNS-OC-08 en la condición para cancelar: una orden ENVIADA se cancela solo si no tiene recepciones ni
  facturas no anuladas.

**Baja**

- Una orden guardada no se elimina: solo se cancela, según la regla anterior.

## RECEPCIÓN_MERCADERÍA y LINEA_RECEPCIÓN

**Reglas**

- Reemplaza RNS-REC-02. La recepción no tiene estados: se registra en una sola operación, con su cabecera y sus líneas,
  y queda definitiva al guardarse. CUU4.3 («confirmar recepción») se cumple al guardar. En ese momento consume la orden
  o queda asociada con la factura, según qué documento llegó primero (regla siguiente). El atributo `estado` del
  diagrama (CONFORME, NO_CONFORME, PARCIAL) sale del modelo.
- Reemplaza RNS-REC-01. Una recepción registra un remito de un proveedor y se asocia según qué documento llegó primero:
    - Si el remito llega antes que la factura, se asocia con una o más órdenes de ese proveedor y consume sus líneas.
    - Si la factura llegó antes, se asocia con una o más facturas de ese proveedor y no consume la orden. Cada línea
      toma la línea de orden de la línea de factura que cubre.
- Un remito puede quedar cubierto por varias facturas, pero cada uno de sus ítems tiene que estar cubierto al menos por
  una. Como cada factura corresponde a una sola orden, un remito con mercadería de dos órdenes necesita al menos dos
  facturas.
- Sin el permiso `compras:registrar-sin-orden`, la recepción se asocia al menos con una orden o con una factura. Con
  ese permiso se puede registrar un remito sin orden ni factura; sus líneas no tienen línea de orden.
- La recepción se asocia con un solo usuario, el que recibe, en el rol «Receptor» (observación abierta 6 del modelo de
  dominio). El diagrama indicaba 1..N.
- `numero_remito_proveedor`: único por proveedor.
- `remito_pdf` (archivo del remito) y `observaciones_generales`: opcionales.
- `observaciones_linea`: obligatoria en las líneas DAÑADO o INCORRECTO, para que compras resuelva la no conformidad sin
  ver la mercadería (RNS-REC-05 y RNS-REC-06). En las líneas CONFORME es opcional.
- `fecha_recepcion`: por defecto, la del día. No puede ser futura.
- `cantidad_remito` es la cantidad que declara el remito para la variante. Si la variante llega en más de un estado
  (RNS-REC-08), se informa en la línea CONFORME y en las demás vale 0; si no hay unidades conformes, se informa en la
  primera línea no conforme.
- Tolerancia de cantidad: cuando el remito llega primero, por cada línea de orden su `cantidad_remito` no puede superar
  lo que le queda por consumir (sección `TOLERANCIA_COMPRA`). Solo cuenta el exceso: una cantidad menor es una entrega
  parcial (RNS-OC-06).
- Una línea de una variante que no figura en las órdenes asociadas (RNS-REC-04) no tiene línea de orden y supera la
  tolerancia de cantidad.
- Cuando el remito llega después de la factura no hay tolerancia: debe coincidir con la factura (imputación, sección
  `COMPROBANTE_PROVEEDOR`).
- Reemplaza RNS-REC-03. Al guardarse la recepción entran al stock las unidades conformes, con un movimiento
  ENTRADA_COMPRA por línea. Las no conformes no entran: esperan la resolución del encargado de compras (CUU4.4).
    - ACEPTADO: entran al registrarse la resolución, con su propio movimiento ENTRADA_COMPRA.
    - NOTA_CREDITO_PROVEEDOR o DEVOLUCION_AL_PROVEEDOR: no entran nunca.
    - ESPERAR_REPOSICION: no entran. Lo faltante llega en otro remito.
- Las diferencias entre `cantidad_remito` y `cantidad_recibida` y las no conformidades se resuelven con RNS-REC-06. La
  resolución NOTA_CREDITO_PROVEEDOR se vincula con la línea de la nota de crédito que la cubre.
- Los productos de tipo servicio no se reciben.
- Una recepción guardada no se edita ni se anula. Si se cargó por error, un usuario con el permiso
  `compras:registrar-sin-orden` registra el remito correcto sin orden y el stock se corrige con un ajuste manual
  (CUU9.5). Se acepta la pérdida de trazabilidad por tratarse de un caso excepcional.

## COMPROBANTE_PROVEEDOR y LINEA_COMPROBANTE_PROVEEDOR

**Reglas**

- Reemplaza el registro del compromiso de CUU6.1 y CUU5.3: el encargado de compras registra la factura del proveedor
  (`compras:gestionar`) y los compromisos nacen de ella (sección `COMPROMISO_PAGO`).
- Datos fiscales:
    - Único por proveedor, `tipo`, `letra`, `punto_venta` y `numero`.
    - `letra`: se propone C si el proveedor es MONOTRIBUTO o EXENTO. Si es IVA, A cuando el bazar es responsable
      inscripto y B en los demás casos (datos fiscales del negocio). Quien registra puede cambiarla para que coincida con
      la del comprobante recibido.
    - `importe_total` es la suma de `importe_neto`, `importe_iva`, `importe_exento` e `importe_percepciones`. La suma
      de los `subtotal` de las líneas es igual a `importe_neto` más `importe_exento`.
    - `subtotal` es `cantidad` × `precio_unitario`. Importes mayores o iguales a 0, con hasta dos decimales.
    - `importe_neto`, `importe_exento`, `importe_iva` e `importe_percepciones` se copian del comprobante. El sistema no
      calcula el IVA por alícuota: solo controla las sumas anteriores.
    - `fecha_emision` no es posterior a la fecha de registro. `cae` y su vencimiento se copian del comprobante, si los
      tiene.
- Una factura corresponde a una sola orden: todas sus líneas con línea de orden son de la misma orden.
- Asociaciones de la factura, según qué documento llegó primero:
    - Si la factura llega antes que el remito, se asocia con su orden y consume sus líneas (sección `ORDEN_COMPRA`).
    - Si el remito llegó antes, se asocia con uno o más remitos del mismo proveedor y no consume la orden. Solo cubre
      los ítems de esos remitos que corresponden a su orden.
    - Las líneas de servicio no tienen remito: siempre consumen su línea de orden.
    - Sin el permiso `compras:registrar-sin-orden`, la factura se asocia con una orden o con al menos un remito.
- Con el permiso `compras:registrar-sin-orden`:
    - Una factura asociada solo con remitos sin orden se imputa contra esos remitos, sin control de precios.
    - Una factura sin orden ni remito se admite solo si todas sus líneas son de servicios. Para bienes siempre hace falta
      el remito.
- Condición de pago de una factura:
    - Con orden: copia `cantidad_cuotas`, `dias_primera_cuota`, `dias_entre_cuotas` y `tasa_interes_mora_anual` de la
      orden. No se editan.
    - Sin orden: quien la registra elige una condición activa. La factura copia sus valores y la tasa del proveedor.
    - Las notas de crédito no tienen condición de pago.
- Tolerancias contra la orden, en las líneas que tienen línea de orden (sección `TOLERANCIA_COMPRA`):
    - Cantidad: si la factura llega primero, igual que el remito.
    - Precio unitario: siempre, llegue primera o segunda.
    - Total: siempre, aunque todas las líneas estén dentro de su tolerancia.
- Imputación. Se hace sobre el grupo de facturas y remitos asociados entre sí. Por cada línea de orden, o por variante
  en los documentos sin orden, la cantidad facturada menos la de las notas de crédito es igual a la suma de
  `cantidad_remito` de los remitos registrados. No hay tolerancia: se compara contra lo que dice el remito, para no
  pagar lo que no se entregó. Las líneas de servicio se imputan contra su línea de orden. Se recalcula al registrar un
  documento del grupo o al anular un comprobante del grupo. Mientras una factura del grupo esté OBSERVADA, las demás
  facturas PENDIENTES del grupo esperan. Una factura ya IMPUTADA no cambia: conserva su estado y sus compromisos.
- `estado` de una factura:
    - PENDIENTE: registrada, con cantidades que todavía esperan su remito o su factura.
    - OBSERVADO: factura más de lo que puede llegar. Pasa cuando llegó después del remito y factura más que los remitos
      asociados, o cuando la línea de orden se cerró con faltante (RNS-OC-07) y lo facturado supera lo recibido. No
      se imputa, ni siquiera con permisos de gerente: se resuelve con una nota de crédito o anulando la factura.
    - IMPUTADO: todas sus líneas están cubiertas. Al imputarse se generan sus compromisos de pago.
    - ANULADO: no admite cambios. Una factura con algún compromiso pagado no se anula; al anularla se eliminan sus
      compromisos.
- Notas de crédito:
    - Referencian una factura del mismo proveedor, no anulada, con la misma letra. La suma de sus `importe_total` no
      supera el `importe_total` de la factura.
    - Una línea con cantidad descuenta unidades facturadas de su línea de orden, o de su variante sin orden, y cuenta
      para la imputación. Una línea con cantidad 0 ajusta solo el importe y su `subtotal` es ese importe.
    - No consumen la orden, no tienen compromisos y quedan IMPUTADAS al registrarse.
    - No modifican ningún compromiso: su `importe_total` suma saldo a favor en la cuenta corriente del proveedor (sección
      `CUENTA_CORRIENTE_PROVEEDOR`).
- La aprobación de una tolerancia superada queda en el propio documento (aprobador, `fecha_aprobacion` y
  `motivo_aprobacion`). El comprobante no se audita: RNS-AUD-02 no lo incluye.

## COMPROMISO_PAGO

**Reglas**

- Reemplaza RNS-CPG-01. Un compromiso es una cuota de una factura. Al quedar IMPUTADA, la factura genera un compromiso
  por cada cuota de su condición de pago. Antes de eso tienen que estar la orden, el remito y la factura; en las líneas
  de servicio, la orden y la factura. Una orden puede originar compromisos de varias facturas.
- Reemplaza RNS-CPG-03. La cuota n vence a los `dias_primera_cuota` + (n − 1) × `dias_entre_cuotas` días de la
  `fecha_emision` de la factura; ese número se guarda en `plazo_pago_dias`.
- Reemplaza RNS-CPG-04. `monto_total` es el `importe_total` de la factura dividido en partes iguales, redondeado a dos
  decimales; la última cuota absorbe la diferencia. Las unidades no conformes se descuentan con notas de crédito del
  proveedor (RNS-REC-06), que van al saldo a favor.
- `tasa_interes_mora_anual` se copia de la factura. El compromiso no referencia la condición de pago: graba sus
  valores, que no cambian aunque después se edite la condición.
- Reemplaza RNS-CPG-02. Una cuota se paga una sola vez y por el total: tiene como máximo un pago y no hay pagos
  parciales. `monto_pendiente` es `monto_total` mientras no tiene pago y 0 después.
- Reemplaza RNS-CPG-06. `estado` guarda PENDIENTE, PAGADO o EN_RECLAMO. No existe PARCIALMENTE_PAGADO, porque no hay
  pagos parciales: el compromiso pasa de PENDIENTE a PAGADO al registrarse su pago. VENCIDO no se guarda: se infiere
  cuando `fecha_vencimiento` es anterior a la fecha actual y la cuota no tiene pago. Estos valores reemplazan a los del
  diagrama (VIGENTE, CANCELADO, VENCIDO y EN_RECLAMO).
- Reclamo (RNS-CPG-06):
    - Lo abre y lo resuelve un usuario con el permiso `compras:gestionar`. Se abre sobre un compromiso PENDIENTE, con un
      motivo obligatorio que se guarda en `motivo_reclamo`.
    - Mientras el compromiso está EN_RECLAMO no se puede pagar.
    - Al resolverse el reclamo, vuelve a PENDIENTE y `motivo_reclamo` se borra. El historial queda en la auditoría del
      compromiso.
    - La mora sigue corriendo durante el reclamo.
- Mora (complementa RNS-CPG-05). No se guarda ni depende de tareas programadas: el interés de una cuota vencida sin pago
  se calcula al consultarla.
    - Interés: `monto_total` × `tasa_interes_mora_anual` / 100 × días de atraso / 365, redondeado a dos decimales. Los
      días de atraso se cuentan desde `fecha_vencimiento` hasta la fecha actual.
    - La tasa es la que guardó el compromiso.
    - Al pagar una cuota atrasada, el interés se calcula hasta `fecha_pago` y queda registrado en el pago (sección
      `PAGO_PROVEEDOR`).
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`): cada cambio de estado queda registrado.

## PAGO_PROVEEDOR

**Reglas**

- Reemplaza RNS-CPG-07. `monto_pagado` más `monto_saldo_a_favor` es igual al `monto_total` del compromiso más
  `monto_interes_mora`.
- `monto_interes_mora`: interés por mora de la cuota, calculado como indica la sección `COMPROMISO_PAGO` con los días de
  atraso hasta `fecha_pago`. Es 0 si la cuota se paga en término.
- `monto_saldo_a_favor`: de 0 al saldo a favor disponible del proveedor. Descuenta ese saldo.
- Si `monto_pagado` es 0, todo se cubre con saldo a favor y `metodo_pago`, `numero_comprobante` y
  `numero_cuenta_bancaria` quedan vacíos. Si es mayor que 0, `metodo_pago` y `numero_comprobante` son obligatorios, y
  `numero_cuenta_bancaria` lo es en las transferencias.

## CUENTA_CORRIENTE_PROVEEDOR

**Reglas**

- Complementa RNS-CCP-01. `/saldo_a_favor` es la suma de las notas de crédito no anuladas del proveedor menos los
  `monto_saldo_a_favor` de sus pagos. `saldo_deudor` es la suma de los pendientes de sus compromisos menos el saldo a
  favor. Se calcula y no se guarda (sección `PROVEEDOR`).
- Complementa RNS-CPG-05. `interes_acumulado_mora` es la suma de los intereses por mora de las cuotas vencidas sin pago
  del proveedor, calculados a la fecha actual (sección `COMPROMISO_PAGO`). No se guarda.

## CONDICION_PAGO

**Reglas**

- Maestro con alta y edición (`compras:gestionar`). Se crea al arrancar «Contado»: 1 cuota a 0 días.
- `nombre`: único, sin distinguir mayúsculas ni tildes, de 1 a 100 caracteres.
- `cantidad_cuotas`: de 1 a 36. `dias_primera_cuota`: de 0 a 365. `dias_entre_cuotas`: de 1 a 365 si hay más de una
  cuota; con una sola cuota vale 0.
- Editarla no afecta a las órdenes guardadas ni a las facturas registradas, que grabaron sus valores.

**Baja**

- No se elimina. `activo` se edita en el formulario: una condición inactiva no se elige en órdenes nuevas, en facturas
  sin orden ni como habitual de un proveedor.

## TOLERANCIA_COMPRA

**Reglas**

- Registro único: se crea al arrancar con las tres tolerancias en 0 y solo se edita en parámetros
  (`parametros:editar`).
- Porcentajes de 0 a 100, con hasta dos decimales.
- Tolerancia que usa cada control:
    - Precio y cantidad: la del producto si su `usa_tolerancia_base` está en no; si no, la de este registro. En un
      servicio, la de cantidad es 0.
    - Total: siempre la de este registro. No existe por producto.
- Solo cuenta el exceso: una cantidad mayor a la pedida, o un precio o un total mayor que el de la orden. Un valor menor
  no supera la tolerancia.
- Cálculos:
    - Cantidad: la cantidad máxima de una línea de orden es `cantidad_solicitada` × (1 + tolerancia / 100), redondeada
      hacia abajo.
    - Precio: (precio de la factura − precio de la orden) / precio de la orden × 100.
    - Total: (`importe_neto` de la factura − valuación) / valuación × 100, donde la valuación es la suma de las
      cantidades facturadas por el precio de la orden, en las líneas que tienen línea de orden.
- Dónde se aplica: la de cantidad, en el primer documento que llega, sea remito o factura; la de precio y la total, en la
  factura, siempre. Entre el remito y la factura no hay tolerancia.
- Un documento que supera alguna tolerancia solo se registra con el permiso `compras:aprobar-tolerancia` y un motivo
  obligatorio.
- Permisos que se agregan al catálogo: `compras:aprobar-tolerancia` (registrar documentos que superan una tolerancia) y
  `compras:registrar-sin-orden` (registrar remitos o facturas sin orden, según las secciones anteriores). No hay roles
  fijos (sección `ROL`): el administrador crea el rol de gerente y le asigna estos permisos.

## USUARIO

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

## ROL

**Reglas**

- La autorización de cada endpoint verifica si el usuario tiene el permiso que la ruta exige, nunca el nombre del rol.
- `nombre` es único, sin distinguir mayúsculas ni tildes.
- `permisos` tiene al menos un código del catálogo de permisos del sistema.
- RNS-ROL-01 de la Entrega 3 enumera seis roles fijos. El sistema no los fija: son la configuración de referencia de
  los roles iniciales y cada rol tiene los permisos que le asigna el administrador.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Sin usuarios: baja física.
- Solo con usuarios inactivos: baja lógica (`activo` en falso).
- Con al menos un usuario activo: la baja se rechaza; primero se reasignan esos usuarios a otro rol.
- El último rol activo con el permiso `usuarios:administrar` que tenga usuarios activos no se da de baja ni pierde ese
  permiso, para que el sistema no quede sin administrador.
- Un rol inactivo no se asigna a usuarios y no otorga permisos. Puede reactivarse.

## CLIENTE_MAYORISTA

**Reglas**

- `estado` se reemplaza por `activo` (observación abierta 1 del modelo de dominio). La suspensión por pagos atrasados no
  se guarda: se calculará a partir de las cuotas vencidas cuando existan.
- La relación con `USUARIO` es opcional mientras no esté definida la sesión de cliente: el gerente da de alta clientes
  sin cuenta de acceso. Si se indica un usuario, debe existir, estar activo y no estar asociado con otro cliente
  mayorista.
- `cuit` sigue el mismo formato y la misma validación del dígito verificador que en `PROVEEDOR`. Es único entre todos
  los clientes mayoristas, activos o inactivos: un cliente dado de baja lógica se reactiva en lugar de crearse de nuevo.
- `razon_social`: de 1 a 150 caracteres. No es única.
- `email_facturacion`: formato de correo electrónico válido, hasta 254 caracteres. Se guarda en minúsculas y no es
  único.
- `telefono`: texto libre de 6 a 30 caracteres.
- `limite_credito`: mayor o igual a 0, con hasta dos decimales. Cero indica que el cliente no opera a crédito.
- `plazo_pago_default`: entero de 0 a 365 días. Cero indica pago de contado.
- `direccion_fiscal` y `direccion_entrega` usan el tipo `Direccion` del modelo, con sus campos separados. Ambas son
  obligatorias y pueden coincidir.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Cliente utilizado: con al menos una venta, en cualquier estado. Baja lógica (`activo` en falso). Las cuotas dependen
  de las ventas, por lo que quedan cubiertas.
- Cliente sin utilizar: baja física.
- Un cliente inactivo puede reactivarse sin condiciones.

## Direccion

**Reglas**

- `calle`: de 1 a 100 caracteres.
- `numero`: de 1 a 10 caracteres, para admitir valores como «S/N».
- `piso` y `departamento`: opcionales, hasta 10 caracteres cada uno.
- `codigo_postal`: código de 4 dígitos o código postal argentino (CPA) de 8 caracteres, como `X5000ABC`. Se guarda en
  mayúsculas.
- `localidad`: de 1 a 100 caracteres.
- `provincia`: una de las 24 jurisdicciones de la República Argentina (enum `Provincia`).

## OBJETO_AUDITORIA

**Reglas**

- `motivo_sistema` lo genera el sistema con el formato `ACCION_CAMPO_FROM_VALOR_ANTERIOR_TO_VALOR_NUEVO` (RNS-AUD-04).
- `entidad` guarda el nombre de la entidad auditada: `CATEGORIA`, `ROL`, `USUARIO`… (RNS-AUD-01).
- Un registro por campo modificado (RNS-AUD-03 y RNS-AUD-04). El registro es inmutable: no se edita ni se elimina.
- Entidades auditadas: las de RNS-AUD-02 (`CATEGORÍA`, `PRODUCTO`, `PRODUCTO_VARIANTE`, `DESCUENTO`, `PROVEEDOR`,
  `CLIENTE_MAYORISTA`, `PEDIDO`, `ORDEN_COMPRA` y `COMPROMISO_PAGO`), más `ROL` y `USUARIO`, que registran quién otorga
  qué permisos a quién. Los eventos de negocio no se auditan (RNS-AUD-05).
- `id_entidad` no es una clave foránea: el registro se conserva aunque el auditado se elimine (baja física).
