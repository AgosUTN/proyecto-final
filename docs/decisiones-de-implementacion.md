# Decisiones de implementación

Decisiones que tomó el equipo donde la Entrega 3 no define nada: unicidad, validaciones, bajas, catálogos fijos y
alcance. Complementan a las reglas de negocio (RNS) de la Entrega 3 y al modelo de dominio
([`modelo-dominio.md`](modelo-dominio.md)); no los reemplazan.

## Cómo se registra una decisión

- Una sección por entidad, con el nombre que tiene en el modelo de dominio y en el mismo orden.
- Subsecciones «Reglas» y «Baja». Cada línea cita la RNS que complementa, si existe.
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

- Se da de alta con al menos una variante (RNS-STK-01), un precio y un costo iniciales vigentes desde el alta, una
  categoría hoja activa y uno o más proveedores activos (RNS-OC-10).
- `codigo_interno`: único (RNS-STK-10); letras sin tilde, números y guiones, en mayúsculas. No se edita después del
  alta, porque forma parte de los SKU.
- `stock_minimo`: de 0 en adelante. `peso_unitario`: en kilogramos (RNS-STK-17).
- `tamaño_por_capacidad` indica que el tamaño de sus variantes es una capacidad (RNS-STK-14).
- `/stock_total` es la suma de `cantidad_disponible` de sus variantes.
- Se crea inactivo. Se activa con la acción «Activar producto», solo si su variante principal tiene al menos una foto
  (RNS-STK-03). Activarlo o desactivarlo aplica también a todas sus variantes; una variante agregada a un producto
  activo nace activa.
- No tiene marca: la Entrega 3 (CUU9.1) la menciona, pero el modelo de dominio no tiene esa entidad.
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
- Al crearse, se crea su `STOCK_DISPONIBLE` en 0 (RNS-MOV-09): el stock entra por compras o ajustes.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Variante con movimientos de stock: baja lógica (`activo` en falso). Sin movimientos: baja física.

## VARIANTE_FOTO

**Reglas**

- Una variante tiene de 0 a 10 fotos; la principal necesita al menos una para activar el producto (RNS-STK-03/04).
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

## STOCK_DISPONIBLE

**Reglas**

- Cada variante tiene exactamente un registro, que se crea en 0 con la variante (RNS-MOV-09).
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
- No se crea `CUENTA_CORRIENTE_PROVEEDOR`: sus atributos se calculan a partir de los compromisos de pago y los pagos
  (RNS-CCP-01), que todavía no existen.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- Proveedor utilizado: con al menos una orden de compra, en cualquier estado, o al menos un producto que suministra
  (RNS-OC-10). Baja lógica (`activo` en falso). Los compromisos y pagos dependen de las órdenes, por lo que quedan
  cubiertos.
- Proveedor sin utilizar: baja física.
- Un proveedor inactivo puede reactivarse sin condiciones. No recibe nuevas órdenes de compra; las ya emitidas
  continúan su curso (RNS-OC-09).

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
