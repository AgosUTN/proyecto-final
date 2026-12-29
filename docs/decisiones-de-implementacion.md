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
    - El alta de un servicio no lleva precio, variantes, stock mínimo, peso ni tamaño por capacidad: el sistema le crea
      la variante principal. Como el formulario de edición no lleva el tipo, la edición de un servicio rechaza un stock
      mínimo distinto de 0, un peso o el tamaño por capacidad (`PRODUCTO_SERVICIO_SIN_STOCK`), y más de una variante o
      una variante con atributos o medidas (`PRODUCTO_SERVICIO_VARIANTE_UNICA`), con el campo afectado.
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
      formulario las muestra en solo lectura. Es el valor con el que se crea el producto. Las tolerancias propias llegan
      en nulo: un valor se rechaza en el campo.
    - `usa_tolerancia_base` en no: `tolerancia_precio_porcentaje` y `tolerancia_cantidad_porcentaje` son obligatorias y
      editables, de 0 a 100 con hasta dos decimales.
    - En un servicio, `tolerancia_cantidad_porcentaje` vale siempre 0 y se muestra en solo lectura, sin importar
      `usa_tolerancia_base`: se guarda en 0 también con la tolerancia base, y lo que llegue en ese campo se ignora. La
      de precio sigue la regla general.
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

## PUBLICACION_TIENDANUBE

Entidades que el modelo de dominio no enumera: el vínculo técnico entre el catálogo del sistema y la tienda online en
Tiendanube, que es el canal `ECOMMERCE_PROPIO` (sección `CANAL_VENTA y MEDIO_PAGO`), y la configuración de su
sincronización.

**Tablas técnicas**

- Como `acceso_arca`: `aplicacion_tiendanube` (una sola fila: los datos de la aplicación del negocio en el portal de
  socios de Tiendanube, con la clave secreta cifrada), `conexion_tiendanube` (una sola fila: la tienda vinculada y su
  credencial cifrada), `sincronizacion_tiendanube` (una sola fila: la configuración de la sincronización),
  `publicacion_tiendanube` (una por producto agregado), `variante_tiendanube` (una por variante), `foto_tiendanube`
  (una por foto) y `categoria_tiendanube` (una por categoría). Guardan el identificador que asigna Tiendanube, como
  texto. No se auditan.
- El vínculo de una variante se guarda por su identificador, nunca por el SKU, porque el SKU cambia al editar los
  atributos.

**Configuración**

- Se administra en Configuración › Integraciones › Tiendanube, con el permiso `parametros:editar`. Parámetros no tiene
  una pestaña de Tiendanube.
- Los datos de la aplicación (identificador, clave secreta, nombre y correo electrónico de contacto) se configuran ahí,
  no en el entorno. Cambiar el identificador desvincula la tienda, porque su credencial la otorgó la aplicación
  anterior.
- Las categorías de Tiendanube se importan desde la configuración: cada una se vincula con la categoría del sistema que
  tiene su nombre bajo la misma categoría superior o, si no existe, se crea con las reglas de las categorías (RNS-CAT).
  Las que esas reglas impiden crear, como una subcategoría de una categoría con productos (RNS-CAT-06), se informan con
  su motivo y no se importan. Sin descripción en Tiendanube, se crea con «Categoría importada de Tiendanube.».
- Los parámetros de la sincronización no tienen valores iniciales: la sincronización automática está desactivada, la
  frecuencia sin elegir, el stock de seguridad vacío y la hora de la actualización diaria vacía. El sistema no supone
  ninguno.
- La frecuencia es obligatoria para activar la sincronización automática (`TIENDANUBE_FRECUENCIA_REQUERIDA`). Es una
  sola y rige para todo: la importación de las compras y el envío de los productos. Valores admitidos: cada 1, 5, 15 o
  30 minutos, cada 1, 2, 4 u 8 horas y una vez por día.
- El stock de seguridad son unidades por variante que no se publican: el stock publicado es el disponible menos el
  stock de seguridad, nunca menor que 0. Vacío equivale a 0. Cambiarlo deja pendientes todos los productos publicados.
- Sin hora de actualización diaria, no hay actualización diaria.

**Productos agregados**

- Un producto se agrega a la integración desde su formulario («Agregar a integración», en la cabecera) o desde el
  listado de productos (acción de la fila y acción masiva), con el permiso `productos:editar`. Agregarlo no envía nada:
  queda en estado `SIN_ENVIAR`.
- Un servicio no se agrega (sección `PRODUCTO`): se informa con su motivo, como los demás productos omitidos.
- La primera publicación es siempre manual, desde Integraciones («Actualizar seleccionados» o «Actualizar todos»).
  Después, los cambios se envían solos si la sincronización automática está activa; si no, se envían desde
  Integraciones.
- Quitar un producto de la integración pide confirmación. Si el producto está en Tiendanube, se elimina de la tienda;
  si Tiendanube no lo elimina, el producto sigue agregado. Si ya no existía en Tiendanube, solo se quita. El producto se
  conserva en el sistema.
- **Precio en la tienda:** cada producto agregado puede tener un precio propio para la tienda, por ejemplo para cubrir
  la comisión del canal, con el permiso `precios:editar`. Vacío, se publica el precio de venta vigente. No modifica el
  precio de venta del mostrador ni su historial (sección `PRODUCTO_PRECIO y PRODUCTO_COSTO`), y el descuento vigente se
  aplica sobre él.

**Qué se publica**

- El sistema es la fuente de los datos que publica: nombre, descripción, categoría, variantes, precio, stock, peso,
  medidas y fotos. Un cambio de esos datos hecho en el panel de Tiendanube se reemplaza en el siguiente envío.
- Solo se publican bienes activos con un precio mayor que 0, el de la tienda o el de venta vigente.
- Se publican las variantes activas. Cada una lleva el precio del producto, con impuestos incluidos; como precio
  promocional, ese precio con el descuento vigente para una unidad (sección `LINEA_VENTA`), si lo tiene; su stock
  publicado, el peso del producto y sus medidas. Un producto sin peso o sin medidas se publica, con un aviso.
- Atributos: Tamaño, Color y Material, en ese orden, solo los que tiene alguna variante del producto. Una variante sin
  valor en un atributo publicado lo publica como «Único».
- La descripción se publica como texto, con cada línea en un párrafo.
- Fotos: primero las de la variante principal y después las de cada variante, en su orden. Cada variante se muestra
  con su primera foto, o con la de la principal si no tiene propias (RNS-STK-05).
- Categoría: se publica la del producto. La rama de categorías que falte se crea en Tiendanube, de la raíz a la hoja;
  una categoría de Tiendanube con el mismo nombre bajo la misma categoría superior se vincula en lugar de crear otra.
- Antes de publicar un producto por primera vez se busca en Tiendanube por el SKU de sus variantes. Si ya existe un
  producto con alguno de esos SKU, la publicación se rechaza (`TIENDANUBE_SKU_EXISTENTE`), para no duplicarlo.

**Estados**

- `SIN_ENVIAR` (agregado, nunca enviado), `PUBLICANDO`, `PUBLICADO`, `OCULTO` (el producto se desactivó o se dio de baja
  en el sistema), `ERROR` (con el motivo que informa Tiendanube) y `DESVINCULADO` (el producto ya no existe en
  Tiendanube).
- **Pendiente de envío:** un producto publicado con cambios que todavía no se enviaron. No es un estado propio: se
  muestra como «Pendiente de envío» y tiene su filtro en Integraciones.

**Sincronización**

- Dejan pendiente un producto publicado: la edición de sus datos, variantes o fotos, el registro de un precio, todo
  movimiento de stock de sus variantes (ventas, cancelaciones y ajustes, dentro de la misma transacción) y el cambio de
  su precio en la tienda. Un producto sin enviar no queda pendiente.
- El envío no se hace al registrar el cambio: un proceso del backend revisa cada 30 segundos los pendientes y los
  envía de a uno, sin una transacción abierta. Con la sincronización automática, envía los pendientes cuando pasó la
  frecuencia desde la sincronización automática anterior; sin ella, solo los que se solicitaron desde Integraciones,
  que no esperan la frecuencia ni postergan la siguiente sincronización automática.
- Si la importación de las compras está activa (sección `COMPRA_TIENDANUBE`), se realiza antes de todo envío,
  automático o solicitado, y de la verificación de la tienda, para que el stock publicado descuente lo vendido.
- Si llega un cambio mientras el producto se envía, queda pendiente para el envío siguiente.
- Si solo cambiaron el precio o el stock, se actualizan solo las variantes. Un envío sin cambios respecto del anterior
  no se repite.
- Ninguna solicitud a Tiendanube se hace con una transacción abierta: el estado se registra antes y después, cada vez
  en su propia transacción.
- Un rechazo de Tiendanube deja el producto en `ERROR`, con el motivo, hasta el próximo cambio o envío solicitado. Sin
  respuesta de Tiendanube, el producto queda en `ERROR` y pendiente, y se reintenta con una espera creciente: 1, 2, 4,
  8, 16, 32 y, desde entonces, 60 minutos.
- Desactivar o dar de baja un producto publicado lo oculta en Tiendanube; activarlo de nuevo lo publica con sus datos
  actuales. Se hace después de confirmar el cambio y sin demorarlo: si Tiendanube no responde, la publicación queda en
  `ERROR` y enviarla de nuevo reintenta ocultar el producto. Un producto que nunca se envió no genera solicitudes.
- **Actualización diaria:** a la hora configurada (hora de Argentina), todos los productos publicados quedan pendientes,
  para que rijan los precios programados y los descuentos del día, y se verifica la tienda.
- **Verificación de la tienda:** se ejecuta con la actualización diaria o desde la configuración. Recorre los
  productos de Tiendanube: el producto publicado que ya no existe en la tienda queda `DESVINCULADO`; el que tiene un
  precio, un precio promocional o un stock distinto del que corresponde se envía de nuevo, porque manda el sistema; y
  se informan los productos de la tienda sin vínculo con el sistema. Se conserva el resultado de la última
  verificación.

**Baja**

- Dar de baja en el sistema un producto publicado, lógica o física, lo oculta en Tiendanube y no lo elimina. Las filas
  de vínculo se eliminan con su producto, variante, foto o categoría.
- Un producto se elimina de Tiendanube solo al quitarlo de la integración.
- Un producto eliminado en Tiendanube sigue en el sistema: su publicación pasa a `DESVINCULADO`. Agregarlo de nuevo lo
  deja sin enviar.
- Desvincular la tienda elimina la credencial y conserva los vínculos como referencia.

## COMPRA_TIENDANUBE

Entidad técnica que el modelo de dominio no enumera: cada compra de la tienda online en Tiendanube que el sistema
importa como venta del canal `ECOMMERCE_PROPIO` (sección `VENTA`).

**Tabla técnica**

- `compra_tiendanube`: una fila por compra importada, con el identificador que asigna Tiendanube (texto), su número, el
  comprador y su documento, la forma de entrega, el medio de pago, el total, la venta registrada (0..1), el estado, el
  motivo de un problema y la diferencia de redondeo. No se audita.

**Importación**

- Se activa en Configuración › Integraciones › Tiendanube, con el día desde el que se importan las compras, obligatorio
  para activarla. Las compras anteriores a ese día no se importan.
- Requiere la tienda vinculada con el permiso de lectura de órdenes de Tiendanube (`read_orders`). Sin él, la
  importación no se realiza y la configuración lo advierte.
- Es parte de la sincronización automática y usa su frecuencia: no tiene una propia. Sin la sincronización automática,
  las compras se importan al solicitarlo desde su listado y antes de un envío de productos o de la verificación de la
  tienda. Lee las compras modificadas desde la importación anterior; no se usan notificaciones de Tiendanube.
- Procesar de nuevo una compra ya importada no registra otra venta: solo aplica su pago o su cancelación.

**Estados**

- PENDIENTE_PAGO: la venta está registrada y PENDIENTE, a la espera del pago.
- PAGADA: la venta está COMPLETADA o ENTREGADA.
- CON_PROBLEMA: la compra no se registró o su pago no se aplicó; el motivo lo indica.
- CANCELADA: la compra se canceló, se anuló o se abandonó en Tiendanube; su venta, si la tenía, se cancela.
- DESCARTADA: la compra se descartó desde el sistema.

**Reglas**

- La compra se registra como venta PENDIENTE al importarse, sin reservar stock (RNS-VMO-01), y la venta se completa
  cuando Tiendanube informa el pago (sección `VENTA`).
- Una compra que llega cancelada o anulada sin haberse registrado no genera una venta.
- La compra queda CON_PROBLEMA, sin venta, si uno de sus productos no está vinculado con una variante del sistema, si su
  total no coincide con los productos y el envío, si el documento del comprador no es un DNI ni un CUIT válido o si la
  dirección de entrega no se reconoce.
- El total de la compra se separa en productos y envío. El envío es el que pagó el comprador y se registra en
  `total_envio`. El descuento de la tienda, como el de un medio de pago, se aplica a los productos, con un porcentaje
  por línea. La factura incluye los dos conceptos y su total es el importe cobrado.
- Una compra con un retiro personalizado de la tienda se entrega en el local y no exige una dirección. La que se envía a
  un punto de retiro de un transportista, como la sucursal de un correo, es una venta con envío cuya dirección de entrega
  es la de ese punto.
- Si al registrarse el pago el stock no alcanza (RNS-VMO-03) o una variante está inactiva, la venta sigue PENDIENTE y
  la compra queda CON_PROBLEMA, con el producto en el motivo.
- Reintentar una compra con problema la lee de nuevo en Tiendanube y la procesa. Se reintenta después de resolver su
  motivo.
- Completar una compra con problema que no tiene venta, con el permiso de editar ventas: se indican las variantes del
  sistema que corresponden a sus productos, y se corrigen los datos del comprador y los de la entrega. La variante se
  elige solo para esa compra: no vincula el producto con la tienda. La venta se registra con el importe cobrado por la
  tienda, que no se modifica, y con su pago si Tiendanube ya lo informó.
- Una compra con problema cuya venta está PENDIENTE se resuelve editando la venta (sección `VENTA`) y reintentando la
  compra.
- Una compra que cambia en Tiendanube después de registrarse como venta (productos, importes, comprador o entrega) no
  modifica la venta: la compra conserva la fecha de ese cambio y lo informa en su listado y en el detalle de la venta. El
  pago, la cancelación y la anulación se siguen aplicando.
- Descartar una compra con problema, con el permiso de cancelar ventas, cancela su venta pendiente y deja de procesar la
  compra. La compra se conserva en Tiendanube, donde se cancela y se reintegra el pago. Es irreversible y registra quién
  la descartó.
- El listado de compras se consulta con el permiso de consultar las ventas o con `parametros:editar`; el detalle de la
  venta muestra su compra a quien consulta las ventas.

**Baja**

- No se elimina. Las filas se conservan aunque se desvincule la tienda.

## ENVIO_TIENDANUBE

Entidad técnica que el modelo de dominio no enumera: los avisos a Tiendanube de la preparación, el despacho y la entrega
de una compra de la tienda online, para que Tiendanube informe al comprador el estado de su compra.

**Tabla técnica**

- `aviso_envio_tiendanube`: una fila por aviso, con la compra, el tipo, el código de seguimiento informado, el momento
  del hecho, el momento en que Tiendanube lo aceptó, la cantidad de intentos, el motivo del último intento fallido y el
  momento del próximo. No se audita.
- `compra_tiendanube` suma el estado de las órdenes de envío en Tiendanube después del último aviso aceptado, y el
  momento y el usuario de la compra lista para retirar y de su retiro.

**Avisos**

| Hecho en el sistema                                   | Aviso a Tiendanube                              |
| ----------------------------------------------------- | ----------------------------------------------- |
| Pedido PREPARADO                                      | Compra empaquetada                              |
| Pedido DESPACHADO                                     | Compra despachada, con el código de seguimiento |
| Código de seguimiento modificado después del despacho | Código de seguimiento nuevo                     |
| Pedido NO_ENTREGADO                                   | Intento de entrega fallido                      |
| Nuevo despacho del pedido                             | Compra en camino                                |
| Pedido ENTREGADO                                      | Compra entregada                                |
| Compra lista para retirar en el local                 | Compra lista para retirar                       |
| Retiro en el local                                    | Compra entregada                                |

**Reglas**

- Se informan solo las compras de la tienda online pagadas. Cada aviso queda pendiente en la misma transacción del hecho
  y lo informa la sincronización con la tienda en su próxima revisión, con la sincronización automática activa o no.
  Ninguna solicitud a Tiendanube se hace dentro de la transacción del hecho.
- Una falla de Tiendanube, una credencial rechazada o la falta del permiso no impiden ni revierten el hecho en el
  sistema: el aviso queda pendiente con su motivo y se reintenta después de una espera creciente (1, 5, 15 y 60 minutos,
  y luego cada 6 horas). «Reintentar ahora» lo informa en el momento.
- Los avisos de una compra se informan en el orden en que ocurrieron: uno que falla detiene los siguientes de la misma
  compra.
- Se informan en todas las órdenes de envío de la compra en Tiendanube. Su estado solo avanza: un aviso que ya no
  corresponde (la orden ya entregada o en un estado posterior) se da por informado sin modificarla.
- Tiendanube avisa al comprador en cada cambio del estado de su compra. El código de seguimiento se informa sin la
  dirección para consultarlo, que queda para la integración con Andreani.
- Requiere la tienda vinculada con el permiso de escritura de las órdenes de envío (`write_fulfillment_orders`). Sin él,
  los avisos quedan pendientes y la configuración de la integración lo advierte.
- El pedido informa a quien gestiona los pedidos el estado de los avisos de su compra, con el motivo del que no se
  informó; el listado de las ventas de la tienda informa el estado de la entrega de cada compra.

**Retiro en el local**

- La venta de la tienda online que se retira en el local queda COMPLETADA al registrarse su pago y pasa a ENTREGADA al
  registrarse su retiro (RNS-VENTA-05).
- «Marcar lista para retirar», con el permiso de gestionar los pedidos o de registrar ventas: la mercadería quedó
  separada para el comprador. Se registra una vez, antes del retiro, con su usuario.
- «Registrar retiro», con los mismos permisos: el comprador retiró la compra. Se registra una vez, con su usuario, y no
  exige que la compra se haya marcado lista para retirar.
- Las dos acciones exigen la compra pagada y su venta COMPLETADA. No se aplican a una compra con envío, cuya entrega se
  registra en su pedido.

**Baja**

- No se elimina. Los avisos se conservan con su compra.

## PRODUCTO_PRECIO y PRODUCTO_COSTO

**Reglas**

- Los precios y costos nuevos se registran con su fecha de vigencia; no puede haber dos con la misma fecha (CUU9.2).
- Importes mayores que 0, con hasta dos decimales.
- Un servicio no tiene precios de venta, solo costos. Registrar un precio de un servicio se rechaza
  (`PRODUCTO_SERVICIO_SIN_PRECIO`).

## DESCUENTO

**Reglas**

- Promociones con alta, edición y cancelación (`descuentos:editar`). Se audita (sección `OBJETO_AUDITORIA`).
- `nombre`: de 1 a 100 caracteres. Puede repetirse, porque una promoción puede volver en otro período.
- `tipo_descuento`: PORCENTAJE o FIJO_MONTO (observación abierta 2). POR_VOLUMEN no se usa: el volumen se expresa con
  `cantidad_minima_compra` en cualquiera de los dos tipos.
- `valor`: con PORCENTAJE, de 0,01 a 100; con FIJO_MONTO, importe mayor que 0 que se descuenta de cada unidad. Ambos
  con hasta dos decimales.
- `aplicable_a` define la relación que lleva el descuento: ninguna con TODA_TIENDA, y solo `CATEGORÍA`, `PRODUCTO` o
  `PRODUCTO_VARIANTE` con CATEGORIA, PRODUCTO o PRODUCTO_VARIANTE.
- Un descuento de una categoría alcanza a los productos de esa categoría y de todas sus subcategorías.
- Un producto de tipo servicio, o una de sus variantes, no admite descuentos: un servicio no se vende (sección
  `LINEA_VENTA`).
- `fecha_inicio` y `fecha_fin` son días calendario de Argentina, inclusive. `fecha_fin` es igual o posterior a
  `fecha_inicio` y no es anterior al día del alta o de la edición.
- `fechaCancelacion` es opcional, aunque el modelo de dominio la indica obligatoria: queda vacía hasta que el descuento
  se cancela y, desde ese momento, el descuento no rige. La cancelación no se revierte.
- `cantidad_minima_compra`: desde 1. El descuento rige para la línea cuya cantidad es igual o mayor.
- Estado, derivado y no guardado: CANCELADO con fecha de cancelación; si no, PROGRAMADO antes de `fecha_inicio`,
  FINALIZADO después de `fecha_fin` y VIGENTE entre ambas.
- Un descuento cancelado o finalizado no se edita ni se cancela: queda como registro histórico. Las ventas ya
  registradas conservan el porcentaje que aplicaron (sección `LINEA_VENTA`).
- Superposición (inconsistencia 10.3 de la arquitectura del frontend): se descarta RN13 y los descuentos pueden
  superponerse. Si varios alcanzan a una línea, rige el de mayor beneficio
  (RNS-DESC-07), sin sumarse; así se arman las escalas por cantidad (por ejemplo, 5 % desde 1 unidad y 10 % desde 3).
  Con el mismo beneficio rige el de alcance más específico (variante, producto, categoría y toda la tienda, en ese
  orden) y, entre iguales, el creado más recientemente.
- El beneficio se compara como porcentaje de la línea: un importe fijo se expresa como porcentaje del precio por unidad,
  redondeado a dos decimales y hasta 100 (sección `LINEA_VENTA`).
- El alcance no admite condiciones de cliente, canal, medio de pago ni cupón. Rige en los canales donde la venta aplica
  descuentos vigentes (sección `LINEA_VENTA`).
- Promoción de liquidación (CUU8.2): desde el listado de stock sin rotación (sección `STOCK_DISPONIBLE`) se eligen
  variantes y se define un porcentaje, un nombre y una vigencia. Se crea un descuento por variante, con alcance
  PRODUCTO_VARIANTE, tipo PORCENTAJE y cantidad mínima 1, sin cambios en el modelo:
    - El nombre propuesto es «Liquidación» con el día del alta, y la vigencia propuesta va de hoy a 30 días después.
      Ambos se pueden cambiar, con las mismas reglas que el alta de un descuento.
    - Se crean todos los descuentos o ninguno, hasta 100 variantes por operación (una página del listado).
    - Exige `descuentos:editar`, además de `analisis:leer` para ver el listado.
    - El listado informa la promoción que ya rige para cada variante desde la primera unidad, al precio vigente, para
      no liquidar dos veces. Si se superponen, rige la de mayor beneficio.
    - Cada descuento creado se consulta y se cancela desde Configuración › Descuentos. La liquidación rige en los
      mismos canales que los demás descuentos; Mercado Libre se incorpora con su integración.

**Baja**

- No se elimina: se cancela. La categoría, el producto o la variante que son el alcance de un descuento quedan
  utilizados, y su baja es lógica.

## STOCK_DISPONIBLE

**Reglas**

- Cada variante de un bien tiene exactamente un registro, que se crea en 0 con la variante (RNS-MOV-09). La variante
  de un servicio no tiene registro: no figura en la consulta de stock, en su resumen ni en los filtros de nivel de
  stock, y su consulta y su ajuste responden 404.
- `cantidad_disponible` nunca es negativa (RNS-MOV-02) y es igual a la suma de los movimientos de la variante
  (RNS-MOV-05). Solo la modifica un movimiento de stock (RNS-MOV-01).
- `/cantidad_reservada` (vendido en ventas completadas cuyo pedido no se despachó) y `/cantidad_pendiente` (pedido a
  proveedores y todavía no recibido) se calculan con pedidos y órdenes de compra (RNS-MOV-07).
- `/cantidad_pendiente` es la suma, por variante, de la cantidad pendiente de sus líneas de órdenes de compra ENVIADA o
  PARCIALMENTE_RECIBIDA: la solicitada menos la recibida (sección `ORDEN_COMPRA`). Las órdenes canceladas, completadas
  o cerradas con faltante no suman.
- Unidades pendientes de pago: la suma de las cantidades de la variante en ventas PENDIENTE, que todavía no descontaron el
  stock. Es un dato informativo, que se calcula al consultarlo y acompaña al disponible en la consulta de stock y al
  cargar una venta. No reserva las unidades ni impide venderlas.
- Una variante se informa «sin stock» con `cantidad_disponible` en 0, y «stock bajo» cuando la suma de las variantes
  de su producto es menor que `PRODUCTO.stock_minimo`.
- No se registra la ubicación en depósito: CUU1.1 la devuelve en la consulta de stock, pero no figura en las reglas
  ni en el modelo de dominio.
- Stock sin rotación (CUU8.1, RN10): una variante está sin rotación cuando no tiene ventas en los últimos 30, 60 o
  90 días (30 por defecto). Se analiza por variante, agrupada bajo su producto:
    - Solo cuentan como movimiento las ventas que no están canceladas, en cualquier canal. Las entradas, los ajustes y
      las devoluciones no cuentan.
    - Los días se cuentan en días calendario de Argentina desde la última venta o, si la variante nunca se vendió,
      desde su alta.
    - Solo se analizan las variantes activas de bienes activos con `cantidad_disponible` mayor que 0.
    - `valor_inmovilizado` es `cantidad_disponible` por el costo vigente del producto (RNS-STK-18); sin costo vigente,
      vale 0. El total suma el de todas las variantes detectadas.

## MOVIMIENTO_STOCK

**Reglas**

- `tipo_movimiento` usa los valores de RNS-MOV-06: ENTRADA_COMPRA, VENTA_MOSTRADOR, VENTA_ML, VENTA_ECOMMERCE,
  DEVOLUCIÓN, AJUSTE_INVENTARIO, PÉRDIDA y REVERSION_VENTA. El diagrama nombra AJUSTE al ajuste de inventario y no
  incluye la reversión de una venta.
- Se agregan VENTA_REDES_SOCIALES y VENTA_MAYORISTA, con cantidad negativa: RNS-VMO-01 indica un tipo por canal y
  RNS-MOV-06 no tiene uno para REDES_SOCIALES ni para VENTA_MANUAL_MAYORISTA. Tipo de cada canal: MOSTRADOR,
  VENTA_MOSTRADOR; MERCADO_LIBRE, VENTA_ML; ECOMMERCE_PROPIO, VENTA_ECOMMERCE; REDES_SOCIALES, VENTA_REDES_SOCIALES;
  VENTA_MANUAL_MAYORISTA, VENTA_MAYORISTA.
- El tipo define el signo de la cantidad (RNS-MOV-06): positiva en ENTRADA_COMPRA, DEVOLUCIÓN y REVERSION_VENTA;
  negativa en las ventas y en PÉRDIDA; positiva o negativa, nunca 0, en AJUSTE_INVENTARIO. REVERSION_VENTA revierte
  los movimientos de una venta cancelada.
- Edición de una venta cobrada (sección `VENTA`): registra un movimiento por la diferencia de cada variante. Las unidades
  que se agregan llevan el tipo del canal de la venta y las que se quitan, REVERSION_VENTA, con el motivo «Edición de la
  venta» y su número. Los movimientos anteriores no se modifican, de modo que una línea puede tener más de dos. La
  edición se rechaza si el stock no alcanza para lo que se agrega (RNS-VMO-03).
- `motivo` es obligatorio en AJUSTE_INVENTARIO y PÉRDIDA (RNS-MOV-03).
- El ajuste manual (CUU9.5) registra un AJUSTE_INVENTARIO o una PÉRDIDA. La cantidad se ingresa como diferencia o como
  cantidad contada; en ese caso, el sistema calcula la diferencia con el stock registrado.
- Registra el usuario que lo generó (RNS-MOV-04): cada movimiento se asocia con 0..1 `USUARIO`, relación que el
  diagrama no dibuja. Los movimientos automáticos, como los de las ventas de Mercado Libre y de la tienda online, no
  tienen usuario, aunque un usuario solicite la importación que los origina.
- Los movimientos de una venta y los de su cancelación informan la venta que los originó, a través de su línea
  (RNS-MOV-08). El historial de movimientos muestra su número y admite filtrarlos por ella; el detalle de la venta los
  lista para quien consulta el stock.
- Es inmutable: no se modifica ni se elimina. Como evento de negocio, no se audita (RNS-AUD-05).
- RNS-ENV-13 indica que el ajuste manual previo al despacho queda «sujeto a auditoría», y RNS-AUD-05 excluye los
  movimientos manuales de la auditoría. Prevalece RNS-AUD-05: el registro del ajuste es el propio movimiento, inmutable,
  con usuario, fecha y motivo, consultable en el historial de movimientos. No genera `OBJETO_AUDITORIA`.

## VENTA

**Reglas**

- `estado` usa los seis valores y las transiciones de RNS-VENTA-05: PENDIENTE, COMPLETADA, ENTREGADA, CANCELADA,
  DEVOLUCION_PARCIAL y DEVOLUCION_TOTAL. El diagrama no incluye PENDIENTE ni ENTREGADA.
- Confirmación del cobro: con un medio de pago sin `requiere_procesamiento` (EFECTIVO y TRANSFERENCIA) la confirma el
  empleado al registrar la venta, que se completa en el mismo acto. Con un medio que lo requiere (DEBITO y CREDITO) la
  venta queda PENDIENTE hasta que el procesador de pagos informa el resultado, y pasa a COMPLETADA cuando el cobro se
  aprueba (RNS-MPG-01).
- Cobro rechazado por el procesador (CUU1.2, camino 2.a): la venta sigue PENDIENTE. Se elige otro medio de pago, que
  reemplaza al anterior (RNS-VENTA-03), o se cancela (PENDIENTE → CANCELADA).
- Atributo nuevo `estado_facturacion`, independiente de `estado`: FACTURADA (tiene una factura emitida),
  PENDIENTE_FACTURACION (su factura se emite más adelante) y SIN_FACTURAR (se registró sin factura). Resuelve la venta
  «pendiente de facturación» de CUU1.3 (camino 1.a), que no es un estado de RNS-VENTA-05.
- Facturación diferida: la factura de una venta se emite al registrarla o más adelante, de a una venta o de a varias
  en una misma operación (por ejemplo, todas las pendientes del día).
- Atributo nuevo y opcional `motivo_rechazo_factura`, de hasta 500 caracteres: el motivo del último rechazo de ARCA
  al emitir la factura de la venta, que la deja PENDIENTE_FACTURACION (sección `COMPROBANTE`). Se borra al
  facturarla.
- Al cargar una venta, el sistema propone PENDIENTE_FACTURACION si el total supera `monto_maximo_ticket` (sección
  `DATOS_FISCALES`) o si se informó el CUIT del receptor, y SIN_FACTURAR en los demás casos. El empleado puede cambiar
  la propuesta o emitir la factura en el mismo acto.
- Una venta cuyo total supera `monto_maximo_ticket` puede registrarse sin factura. El sistema lo advierte antes de
  registrarla.
- Una venta SIN_FACTURAR puede facturarse más adelante, a pedido del cliente.
- Atributos nuevos y opcionales `cuit_receptor`, `razon_social_receptor` y `condicion_iva_receptor`, con los valores
  de `COMPROBANTE.condicion_iva_receptor`: se informan al cargar la venta y la factura los toma de ahí, aunque se emita
  más adelante (RNS-CMP-05). En una venta mayorista se copian del cliente mayorista.
- Atributos nuevos y opcionales `tipo_documento_receptor` (DNI, CUIL, CDI o PASAPORTE) y `numero_documento_receptor`
  (hasta 20 caracteres): identifican al comprador que no tiene CUIT cuando la factura lo exige (sección
  `COMPROBANTE`). Se informan los dos o ninguno, y no se informan junto con `cuit_receptor`.
- El número de una venta es su identificador, sin atributo propio. Se muestra con el prefijo «V-» y al menos cinco
  dígitos: «V-00412».
- Relación nueva con 0..1 `CLIENTE_MAYORISTA`, que el diagrama no dibuja: es obligatoria en las ventas del canal
  VENTA_MANUAL_MAYORISTA (RNS-VENTA-06 y RNS-VENTA-09) y no existe en las demás. La relación «Cliente» con `USUARIO`
  no alcanza, porque un cliente mayorista puede no tener usuario (sección `CLIENTE_MAYORISTA`).
- IVA: la alícuota de cada línea es `alicuota_iva_general` (sección `DATOS_FISCALES`), porque el modelo de dominio no
  define una alícuota por producto. Queda guardada en la línea (sección `LINEA_VENTA`).
- Con `precios_incluyen_iva` en falso, los precios son netos y `total_impuestos` se suma al total, como indica
  RNS-VENTA-14.
- Reemplaza RNS-VENTA-14 cuando `precios_incluyen_iva` es verdadero: `total_impuestos` es el IVA contenido en los
  precios, que se informa y no se suma, y total_neto = total_bruto − total_descuentos + total_envio.
- El envío lleva `alicuota_iva_general`.
- `total_descuentos` es la suma de los importes descontados en las líneas, que se calculan con el porcentaje de cada
  una (sección `LINEA_VENTA`).
- Redondeo: el descuento y el IVA se calculan por línea y se redondean al centavo; el medio centavo redondea hacia
  arriba.
- Registro manual: un vendedor registra ventas de los canales MOSTRADOR y REDES_SOCIALES. La venta mayorista tiene su
  propio registro y las de ECOMMERCE_PROPIO y MERCADO_LIBRE ingresan por integración.
- El historial de ventas se filtra por vendedor. Se ofrecen como vendedores los usuarios que registraron al menos una
  venta, activos o no, y los consulta quien lee las ventas, sin el permiso de administrar usuarios.
- Precio puntual (RNS-ROL-01): al registrar la venta, el vendedor puede indicar el precio unitario de una línea, que
  reemplaza al precio vigente del producto. Sin indicarlo, rige el vigente (RNS-VENTA-10).
- No se registra una venta con una variante o un producto inactivos, con un producto sin precio vigente ni con total
  en cero. Una variante figura en una sola línea.
- Venta con envío (CUU12.1): en las ventas que registra un vendedor, la venta lleva pedido cuando se registra con sus
  datos de entrega; sin ellos, se retira en el local. `requiere_envio` del canal indica si esos datos se admiten
  (RNS-CAN-01). En la tienda online, la venta lleva pedido si la compra se envía a domicilio y se entrega en el local
  si se retira. En los demás canales, la venta lleva pedido si su canal tiene `requiere_envio`.
- Atributos nuevos y opcionales `nombre_destinatario` (hasta 150 caracteres), `telefono_contacto` (hasta 30
  caracteres, opcional) y `direccion_destino` (tipo `Direccion`): los datos de entrega de la venta con envío. Llevan
  los nombres de `PEDIDO`, que los copia al crearse cuando la venta se completa. El destinatario y la dirección se
  informan juntos.
- `total_envio` mayor que 0 solo se admite en una venta con datos de entrega (RNS-VENTA-12). El envío sin costo se
  registra con `total_envio` en 0. Hasta que existan las tarifas de envío, el importe lo informa quien registra la
  venta.
- Identificación del comprador: una venta que no queda SIN_FACTURAR y cuyo total alcanza
  `monto_identificacion_consumidor_final` se registra con el CUIT o el documento del receptor.
- Venta PENDIENTE con cobro en proceso: no descuenta stock; el stock se controla al iniciar el cobro y se descuenta
  cuando el cobro se aprueba (RNS-VMO-01). Si en ese momento el stock no alcanza (RNS-VMO-03), la venta sigue
  PENDIENTE: se cancela, y la cancelación reintegra el cobro aprobado.
- Mientras el cobro está en proceso no se cambia el medio de pago. Con el cobro rechazado, vencido o cancelado, la
  referencia del cobro se quita de la cuota (RNS-CUO-05) y la venta admite otro medio.
- Una venta que se completa sin pedido (regla «Venta con envío») pasa a ENTREGADA en el mismo acto (RNS-VENTA-05).
- Venta de contado: una única cuota por `total_neto`, con vencimiento el día de la venta en la zona horaria de
  Argentina (RNS-CUO-06).
- Venta mayorista (CUU7.4): la registra quien administra a los clientes mayoristas, siempre en el canal
  VENTA_MANUAL_MAYORISTA. El receptor es el cliente (CUIT, razón social y condición frente al IVA) y la venta queda
  PENDIENTE_FACTURACION.
- La venta mayorista se completa al registrarse: descuenta el stock y queda COMPLETADA o, sin pedido, ENTREGADA. El
  pago de sus cuotas se gestiona en las cuotas y no cambia su estado (RNS-VENTA-05).
- Reemplaza RNS-VENTA-12 en la venta mayorista: `total_envio` lo define quien la registra y se admite aunque el canal
  no tenga `requiere_envio` (RNS-VENTA-15).
- La venta mayorista no admite un medio de pago con `requiere_procesamiento`: sus cuotas las cobra el empleado y el
  procesador de pagos no interviene. El valor se cambia en el medio de pago, desde Parámetros.
- Límite de crédito (RNS-CLI-03 y RNS-VENTA-09; CUU7.2): la deuda del cliente más lo que la venta deja a crédito (sus
  cuotas no cobradas al registrarla) no supera `limite_credito`. Superarlo requiere la autorización expresa de quien
  registra la venta, que es quien administra a los clientes mayoristas. La autorización no se guarda: la venta conserva
  a su vendedor.
- Un cliente suspendido por mora no compra, con o sin autorización (RNS-CLI-05; CUU7.2).
- Venta de la tienda online (`ECOMMERCE_PROPIO`): ingresa con la importación de las compras de Tiendanube (sección
  `COMPRA_TIENDANUBE`). No tiene vendedor y su `fecha_venta` es la de la compra en la tienda. Queda PENDIENTE, sin
  reservar stock, hasta que Tiendanube informa el pago; entonces descuenta el stock (VENTA_ECOMMERCE), su cuota queda
  pagada y pasa a COMPLETADA. La que se retira en el local pasa a ENTREGADA al registrarse su retiro (sección
  `ENVIO_TIENDANUBE`).
- El cobro de la venta de la tienda online lo hace Tiendanube: el procesador de pagos no interviene, y en el sistema no
  se confirma el cobro ni se cambia el medio de pago.
- La venta de la tienda online queda PENDIENTE_FACTURACION. El receptor es consumidor final, identificado con el DNI o
  el CUIT que informó el comprador en la tienda.
- Los precios de sus líneas son los que cobró la tienda. Si los precios del negocio no incluyen el IVA
  (`DATOS_FISCALES`), se registran sin él.
- Es un evento de negocio: no se audita (RNS-AUD-05), salvo su edición (sección `OBJETO_AUDITORIA`).

**Arrepentimiento**

- Las ventas de redes sociales, de la tienda online y de Mercado Libre son ventas a distancia: el comprador las revoca sin
  indicar un motivo dentro del plazo de `POLITICA_DEVOLUCION`, contado en días corridos desde la entrega (Ley 24.240,
  artículo 34). Las ventas mayoristas no son relaciones de consumo y no tienen arrepentimiento.
- Atributo nuevo `dias_arrepentimiento`: el plazo vigente al registrar la venta, con un mínimo de 10 días. Un cambio
  posterior de la política no lo modifica.
- El plazo corre desde el cobro de la venta que se retira en el local, salvo en la de la tienda online, cuyo plazo corre
  desde el retiro (sección `ENVIO_TIENDANUBE`). El de una venta con pedido corre desde la `fecha_entrega` del pedido;
  mientras no se conozca la entrega o el retiro, se considera vigente.
- Un solo cálculo informa el plazo en el detalle de la venta, en la nota de crédito y en la solicitud de devolución
  (sección `DEVOLUCIÓN`). El comprobante de una venta con pedido se emite antes de la entrega: informa los días del
  plazo, sin su último día.
- La nota de crédito por arrepentimiento acredita también el envío, porque la revocación no tiene costo para el
  comprador.

**Datos del comprador**

- Atributo nuevo `domicilio_receptor`, de hasta 200 caracteres: domicilio comercial del comprador. Es obligatorio si su
  condición frente al IVA no es CONSUMIDOR_FINAL, porque la factura debe informarlo (RG 1415). La venta mayorista toma el
  domicilio fiscal del cliente.

**Edición**

- Reemplaza RNS-VENTA-07, RNS-VENTA-10 y RNS-VENTA-11 en la inmutabilidad de los importes: una venta registrada se
  edita para corregir lo que se cargó, mientras no esté facturada. Fuera de una edición, sus precios, subtotales y
  totales siguen congelados.
- Requiere el permiso `ventas:editar` y un motivo, obligatorio, de hasta 255 caracteres. La edición de una venta
  mayorista requiere además el permiso de administrar a los clientes mayoristas.
- Una venta se edita si no está FACTURADA, no está CANCELADA, no tiene devoluciones procesadas ni en curso y su pedido
  no se despachó: DESPACHADO, NO_ENTREGADO y ENTREGADO lo impiden, porque la mercadería ya salió. Con una factura
  pendiente de autorización, antes se anula la factura (sección `COMPROBANTE`).
- Esos impedimentos se informan en el detalle de la venta (`edicion.motivo`: PEDIDO_DESPACHADO, PEDIDO_ENTREGADO,
  DEVOLUCION_EN_CURSO, CON_DEVOLUCIONES) y se controlan otra vez al guardar, con la venta bloqueada: pedidos y
  devoluciones rechazan la edición desde su manejador del evento EDITADA.
- Plazo: una venta PENDIENTE se edita sin límite de tiempo, salvo que tenga un cobro en proceso. Una venta cobrada se
  edita dentro de las 72 horas desde que se completó, con cualquier medio de pago y en todos los canales. El atributo
  nuevo `fecha_completada` registra ese momento; en una venta anterior a ese atributo se considera la fecha de su pago
  o, sin ella, la de la venta.
- Se modifican los productos, sus cantidades, precios y descuentos, los datos del comprador y los de la entrega. El
  número, la fecha, el canal, el vendedor y el cliente mayorista no cambian.
- Medio de pago: se corrige salvo que el cobro lo haya hecho el procesador de pagos o la tienda online. Una venta ya
  cobrada no pasa a un medio que requiere procesamiento.
- Los importes se calculan como al registrar la venta. Cada línea que se conserva mantiene su `alicuota_iva`, y la
  venta, la forma en que se calculó su IVA. Un producto que se inactivó después de la venta se conserva, sin superar la
  cantidad registrada.
- Una venta que se edita queda PENDIENTE_FACTURACION si el nuevo total supera `monto_maximo_ticket` o si se informa el
  CUIT del comprador; en los demás casos conserva su `estado_facturacion`.
- Al agregar los datos de entrega, la venta cobrada pasa a COMPLETADA y lleva pedido; al quitarlos, pasa a ENTREGADA. El
  pedido se actualiza con la venta en la misma transacción (sección `PEDIDO`, «Edición de la venta»).
- Diferencia con lo cobrado: el sistema informa el importe a devolver o a cobrar en el detalle de esa venta y al
  editarla. No condiciona ninguna operación, no se muestra en otras pantallas y no se registra cómo se resolvió.
- Dos ediciones simultáneas no se pisan: la que se guarda en segundo lugar se rechaza (`VENTA_MODIFICADA`).
- Venta de la tienda online: se edita con las mismas reglas. La edición no se informa a Tiendanube y una importación
  posterior no la modifica (sección `COMPRA_TIENDANUBE`).
- Historial: la tabla técnica `edicion_venta` guarda de cada edición la venta, el usuario, la fecha, el motivo, el total
  anterior y el nuevo, y los datos modificados con sus valores. Se consulta en el detalle de la venta.

**Baja**

- No se elimina: se cancela según RNS-VENTA-16.
- Una venta PENDIENTE la cancela quien registra ventas (CUU1.2, camino 2.a). Cancelar una venta COMPLETADA o ENTREGADA
  requiere el permiso de cancelar ventas.
- Una venta ENTREGADA que lleva pedido (regla «Venta con envío») no se cancela y solo se revierte por devolución.
- Al cancelarse, todas sus líneas pasan a CANCELADA y sus cuotas se conservan.
- Reintegro: si el cobro lo hizo el procesador de pagos y está aprobado, la cancelación lo reintegra por lo
  efectivamente cobrado, aunque una edición haya modificado el importe de la cuota, menos lo que ya reintegraron sus
  notas de crédito. Si el procesador no lo reintegra, la venta no se cancela. La referencia del reintegro no se guarda:
  la conserva el procesador.
- Cobro en proceso: la cancelación de la venta cancela primero el cobro. Si el procesador informa que ya se aprobó, lo
  reintegra. Si no admite su cancelación y tampoco informa el resultado, la venta no se cancela.
- La venta de la tienda online no se cancela desde el sistema. Se cancela cuando su compra se cancela o se anula en
  Tiendanube, o cuando se descarta la compra (sección `COMPRA_TIENDANUBE`). La cancelación revierte el stock
  descontado y emite la nota de crédito de su comprobante, sin reintegrar el cobro, que se reintegra en Tiendanube.

## LINEA_VENTA

**Reglas**

- `estado`, sin valores en el modelo de dominio (observación abierta 2): VIGENTE, al registrarse la venta;
  DEVOLUCION_PARCIAL o DEVOLUCION_TOTAL, cuando una devolución procesada devuelve parte o toda su cantidad; y
  CANCELADA, cuando se cancela la venta.
- Reemplaza RNS-VENTA-08, RNS-VENTA-11 y RNS-VENTA-14 en el importe descontado: `descuento_aplicado` es un porcentaje
  de 0 a 100, como indica el modelo de dominio, y subtotal = precio_unitario_vendido × cantidad × (1 −
  descuento_aplicado / 100).
- Descuento vigente (`DESCUENTO`): en la venta en mostrador y por redes sociales, la línea que no indica un descuento
  lleva el vigente de su variante para esa cantidad; si no lo hay, ninguno. El descuento que indica quien registra la
  venta reemplaza al vigente, también cuando indica 0: no se suman. La venta mayorista no aplica descuentos vigentes:
  lleva el precio específico y el descuento que se indican (RNS-VENTA-09).
- El descuento vigente lo informa el módulo que administra las promociones, como porcentaje de la línea, de 0 a 100
  con hasta dos decimales: es lo que guarda `descuento_aplicado`. Un descuento de monto fijo se expresa como porcentaje
  del precio por unidad de la línea. Si varios alcanzan a una línea, ese módulo elige cuál rige (RNS-DESC-07). Mientras
  ese módulo no exista, ninguna línea tiene un descuento vigente.
- Una línea de un servicio se rechaza con `VENTA_VARIANTE_SERVICIO` en el campo `lineas.<i>.varianteId`, en todos los
  canales: un servicio solo se usa en compras (sección `PRODUCTO`). Por lo mismo, no tiene descuento vigente.
- Edición de la venta (sección `VENTA`): la línea que se conserva cambia su cantidad, su precio o su descuento. La que se
  quita de una venta PENDIENTE se elimina. La que se quita de una venta cobrada pasa a CANCELADA, con el atributo nuevo
  `quitada` en verdadero: conserva sus movimientos de stock y no forma parte de los importes, del detalle ni de los
  comprobantes. Una variante figura en una sola línea que no esté quitada.
- La línea no guarda qué promoción originó su descuento: `LINEA_VENTA` no tiene una relación con `DESCUENTO` en el
  modelo de dominio.
- Atributo nuevo `alicuota_iva`: porcentaje de IVA aplicado a la línea, de 0 a 100. Queda congelado al registrar la
  venta, como el precio y el subtotal (RNS-VENTA-10 y RNS-VENTA-11): la factura que se emite más adelante lo toma de
  ahí y discrimina el IVA por alícuota, aunque el producto o los datos fiscales hayan cambiado.
- Venta de la tienda online: las líneas de una misma variante se registran en una, con el precio unitario promedio. El
  descuento de la compra (cupones y promociones de Tiendanube) se reparte entre las líneas en proporción a su importe,
  como el porcentaje de cada una, con dos decimales. La diferencia de redondeo entre lo cobrado por Tiendanube y el
  total de la venta se informa en la compra (sección `COMPRA_TIENDANUBE`). No se aplican descuentos vigentes.

## CANAL_VENTA y MEDIO_PAGO

**Reglas**

- Lista fija: las filas se crean al arrancar y solo se editan. No tienen alta ni baja por la API.
- Valor inicial de `requiere_envio`: verdadero en MERCADO_LIBRE, ECOMMERCE_PROPIO y REDES_SOCIALES, y falso en
  MOSTRADOR y VENTA_MANUAL_MAYORISTA.
- ECOMMERCE_PROPIO es la tienda online en Tiendanube, que reemplaza a la tienda online propia (CUU2.1): el catálogo,
  el precio y el stock se publican desde el sistema (sección `PUBLICACION_TIENDANUBE`) y los pedidos ingresan por la
  integración (RNS-CAN-02).
- Reemplaza RNS-MPG-01: los medios de pago son los cuatro del modelo de dominio (EFECTIVO, DEBITO, CREDITO y
  TRANSFERENCIA). El cobro pasa por el procesador de pagos cuando el medio tiene `requiere_procesamiento` en
  verdadero; en los demás, lo confirma el empleado. Valores iniciales: verdadero en DEBITO y CREDITO, y falso en
  EFECTIVO y TRANSFERENCIA.
- Medio de pago de una venta de la tienda online, según el que informa Tiendanube: tarjeta de crédito, CREDITO; tarjeta
  de débito, DEBITO; efectivo, Rapipago y Pago Fácil, EFECTIVO; transferencia, incluida la transferencia manual que
  confirma el negocio, Pix, dinero en cuenta y cualquier otro medio, TRANSFERENCIA. La compra conserva el medio que
  informó Tiendanube, sin el código de una compra sin plataforma de pago (`not-provided`), que no nombra un medio: sin
  otro dato, se muestra el medio de la venta.
- Procesador de pagos simulado: sigue disponible para el desarrollo y las pruebas, sin comunicarse con ningún servicio.
  Rechaza los cobros cuyo importe termina en ,99, para poder probar el rechazo.
- D04 · Cobro presencial con Mercado Pago: el procesador de pagos es Mercado Pago, con Código QR en el modelo dinámico
  y sobre la API de Orders. Cada cobro tiene su propio código, de un solo uso.
    - Point (terminal) no se integra en esta entrega. Usa la misma API y se incorporaría como otro modo del mismo
      procesador.
    - DEBITO y CREDITO se cobran con el código QR. El comprador elige con qué paga en la aplicación de Mercado Pago
      (tarjeta, dinero en cuenta) y el sistema no lo controla: el medio de pago de la venta es el que se seleccionó al
      registrarla.
    - El cobro vence a los 10 minutos. Un cobro vencido o cancelado cuenta como rechazado: la venta sigue PENDIENTE y
      admite otro medio de pago o su cancelación (CUU1.2, camino 2.a).
    - Un cobro en proceso se cancela a pedido de quien registra ventas, y la venta queda PENDIENTE y sin cobro. Si el
      comprador ya pagó, el cobro no se cancela: se confirma y la venta se completa, o se cancela la venta, que lo
      reintegra.
    - Mercado Pago no avisa el resultado al sistema (sin webhook en esta entrega). El mostrador consulta el estado cada 3
      segundos mientras el código está en pantalla, y «Confirmar cobro» queda como respaldo.
    - El reintegro es total o parcial, según el importe. Un reintegro que Mercado Pago informa en proceso cuenta como
      realizado.

## CUOTA

**Reglas**

- Atributo nuevo `importe_cobrado`: lo cobrado de la cuota, de 0 a `importe`. Resuelve el cobro parcial de CUU7.5
  (camino 1.a): un cobro por menos del saldo se acumula y la cuota sigue sin `fecha_pago`; cuando lo cobrado alcanza
  el importe, se registra `fecha_pago` y la cuota queda pagada (RNS-CUO-04). En una cuota pagada es igual a `importe`,
  salvo que la venta se haya editado.
- Saldo de una cuota: lo que resta cobrar de su `importe`; 0 si tiene `fecha_pago`. La deuda del cliente mayorista
  (RNS-CLI-07) es la suma de los saldos de sus cuotas impagas, de modo que un cobro parcial la reduce.
- La cuota guarda el acumulado de lo cobrado. La fecha, el importe y el medio de cada cobro figuran en su recibo
  (sección `RECIBO`).
- Un cobro no supera el saldo de la cuota.
- Atributo nuevo `importe_acreditado`: lo que una nota de crédito descontó de una cuota con saldo, por cualquiera de los
  dos caminos de devolución (sección `DEVOLUCIÓN`). El saldo de la cuota es `importe` − `importe_cobrado` −
  `importe_acreditado`; cuando llega a 0, la cuota queda pagada, con la fecha del descuento. Reduce la deuda y libera
  crédito como un cobro, pero no es un cobro: no entró dinero, de modo que un recibo, la diferencia de cobro de una
  edición y el reintegro de una cancelación no lo cuentan.
- Orden del descuento: desde la última cuota hacia la primera, el que usaba el módulo de devoluciones. La nota directa
  guarda lo descontado de cada cuota para restituirlo si se anula. La cuota no recibe una `referencia_pago_externa`:
  ese dato identifica el cobro del procesador de pagos, que la cancelación reintegraría.
- Una cuota con un cobro parcial sigue vencida si pasó su vencimiento (RNS-CUO-04), y el cliente, suspendido
  (RNS-CLI-05).
- Solo se registran cobros sobre cuotas de ventas mayoristas no canceladas. Las cuotas de las demás ventas se pagan al
  confirmarse su cobro (RNS-CUO-06).
- Cuotas de una venta mayorista (RNS-CUO-08): hasta 36, en orden, cada una con su importe y su vencimiento. El
  vencimiento no es anterior al día de la venta ni al de la cuota anterior. Una cuota puede indicarse como cobrada al
  registrar la venta (anticipo o pago de contado): queda con `fecha_pago` y no consume crédito.
- Sin cuotas pactadas, la venta mayorista lleva una sola por el total, con vencimiento a `plazo_pago_default` días de
  la venta (RNS-CLI-04). Con el plazo en 0, la venta es de contado y su cuota queda pagada al registrarla (RNS-CUO-06).
- Atributos nuevos y opcionales `codigo_qr_cobro` (hasta 1000 caracteres) y `vencimiento_cobro`: el contenido del código
  QR del cobro en proceso y el momento en que vence. El procesador informa el código solo al crear el cobro, y se guarda
  para volver a mostrarlo. Se borran, junto con `referencia_pago_externa`, cuando el cobro se rechaza, vence o se
  cancela; con el cobro aprobado se borran y se conserva la referencia.
- Edición de una venta de contado (sección `VENTA`): `importe` toma el nuevo total (RNS-CUO-02) e `importe_cobrado`
  conserva lo que se cobró. La cuota pagada sigue pagada.
- Edición de una venta mayorista: las cuotas pagadas no cambian y las impagas se pactan de nuevo, de modo que la suma de
  todas sea el nuevo total. Una cuota con un cobro parcial no baja de lo cobrado.
    - Si lo que queda a crédito aumenta, rigen el límite de crédito y la suspensión por mora, con la autorización expresa
      que admite el registro (RNS-CLI-03 y RNS-CLI-05).
    - Si el nuevo total es menor que lo cobrado, no quedan cuotas impagas: el total se asigna a las cuotas cobradas, en
      orden, y la diferencia se informa como importe a devolver.

## COMPROBANTE

**Reglas**

- Reemplaza RNS-CMP-03 en las letras (A, B o X): `letra` usa los valores del modelo de dominio, que son A, B, C, E y
  NO APLICA. El TICKET lleva NO APLICA. La letra E, de exportación, no se emite.
- Letra de una factura, según la condición frente al IVA del negocio (sección `DATOS_FISCALES`) y la del receptor:
  - Negocio RESPONSABLE_INSCRIPTO y receptor RESPONSABLE_INSCRIPTO o MONOTRIBUTISTA: A, con los datos del receptor
    que exige RNS-CMP-05.
  - Negocio RESPONSABLE_INSCRIPTO y receptor CONSUMIDOR_FINAL, EXENTO o NO_RESPONSABLE: B.
  - Negocio MONOTRIBUTISTA o EXENTO: C, cualquiera sea el receptor.
- La factura A se emite en cualquier canal, incluido el mostrador, cuando el comprador informa su CUIT.
- Comprobante de una venta sin datos del receptor: TICKET hasta `monto_maximo_ticket`; por encima de ese importe,
  factura B, o C según la condición del negocio.
- Toda venta genera su TICKET al completarse (RNS-VENTA-04), también cuando la factura se emite en el mismo acto: en
  ese caso la venta tiene dos comprobantes. Una venta PENDIENTE todavía no tiene comprobantes. Imprimir el TICKET es
  opcional y se indica al cargar la venta.
- Se factura una venta COMPLETADA o ENTREGADA que todavía no tiene factura. La factura lleva la fecha del día en que
  se emite, aunque la venta sea anterior.
- Factura en el mismo acto: la venta se registra y, con el cobro confirmado, se emite su factura. Si la factura no
  puede emitirse, la venta queda PENDIENTE_FACTURACION (CUU1.3, camino 1.a).
- Al facturar a pedido del cliente una venta registrada sin sus datos, los datos del receptor se informan en ese
  momento y quedan en la venta.
- Importes del comprobante original (RNS-CMP-04): `importe_exento` es la suma de los subtotales de las líneas con
  alícuota 0 y `importe_neto`, el resto de `total_neto` menos `total_impuestos`.
- Numeración (RNS-CMP-07): el número siguiente es el mayor emitido más uno para el punto de venta, el tipo y la letra.
  Las notas con letra NO APLICA llevan su propia numeración.
- `tipo_autorizacion`: el TICKET y sus notas no lo llevan (RNS-CMP-06). Las facturas y sus notas llevan CAE desde que
  ARCA las autoriza; hasta entonces llevan SIN_AUTORIZACION, que indica un comprobante pendiente de autorización, y su
  archivo lo aclara. CAEA se conserva como valor, pero el sistema no lo solicita.
- Autorización al emitir: la factura o la nota se presenta ante ARCA en el momento de su emisión.
    - Si ARCA la autoriza, queda con su `codigo_autorizacion` y su `fecha_vencimiento_autorizacion`.
    - Si ARCA no responde, se emite igual y queda pendiente. La venta queda facturada.
    - Si ARCA la rechaza, no se emite: su número no se consume, la venta queda PENDIENTE_FACTURACION y se informa el
      motivo que dio ARCA, que la venta conserva (sección `VENTA`). La factura se solicita de nuevo con los mismos
      datos, sin registrar otra venta. Una venta no se cancela si ARCA rechaza su nota de crédito.
- Orden de autorización (RNS-CMP-07): ARCA autoriza cada numeración en orden. Un comprobante emitido mientras hay
  otro pendiente con un número anterior de su punto de venta, tipo y letra queda pendiente, sin presentarse. Una nota
  se presenta después de su comprobante original.
- Reintento: quien registra ventas solicita de nuevo la autorización de un comprobante pendiente. Antes se autorizan,
  en orden, los pendientes anteriores de su numeración y, en una nota, su comprobante original.
    - Un comprobante que se autoriza un día posterior al de su emisión toma ese día como `fecha_emision`.
    - Si ARCA lo rechaza, sigue pendiente y conserva el motivo en el atributo nuevo y opcional
      `motivo_rechazo_autorizacion`, de hasta 500 caracteres, que se borra cuando ARCA lo autoriza.
- Anulación de un comprobante pendiente: quien cancela ventas (`ventas:cancelar`) anula una factura o una nota que
  ARCA no autorizó, por ejemplo una que ARCA rechaza en cada reintento. Un comprobante autorizado no se anula: se
  emite una nota de crédito. Un TICKET tampoco, y una factura con notas exige anularlas antes.
    - Antes se consulta a ARCA esa numeración. Si ARCA autorizó ese mismo comprobante (mismo importe y mismo
      receptor), se registra su CAE y no se anula. Si tiene otro, o si no responde la consulta, tampoco se anula. Un
      certificado que ARCA no autoriza a facturar con el CUIT del comprobante no pudo autorizarlo.
    - Como ARCA no lo registró, el comprobante se elimina con su archivo y los pendientes posteriores de su punto de
      venta, tipo y letra toman el número anterior, para que ARCA reciba la numeración sin saltos (RNS-CMP-07).
    - La venta de una factura anulada vuelve a PENDIENTE_FACTURACION. Anulada la nota de crédito de una venta
      CANCELADA, quien cancela ventas la emite de nuevo por el saldo del comprobante original.
- Numeración ante ARCA: el punto de venta es de uso exclusivo del sistema. Antes de solicitar el CAE se consulta el
  último número que ARCA autorizó. Si el número del comprobante ya está autorizado con el mismo importe y el mismo
  receptor, se toma su CAE: es una solicitud anterior cuya respuesta se perdió. Si la numeración no coincide, se
  informa como un rechazo.
- CUIT del emisor ante ARCA: el comprobante se presenta con el CUIT de los datos fiscales, que debe ser el del
  certificado del negocio. Si no coincide, o si ARCA informa que el certificado no puede facturar con ese CUIT, se
  informa como un rechazo, con el motivo, y la credencial vigente se conserva: ARCA no otorga otra mientras rige.
- Se autorizan comprobantes en pesos y por el concepto de productos.
- Servicio de autorización: el simulado no se comunica con ARCA y otorga un código de prueba; los otros dos usan el
  entorno de homologación o el de producción de ARCA. Los códigos del simulador y los de homologación no tienen
  validez fiscal, y el archivo del comprobante lo indica.
- Reglas provisorias del simulador, para probar los demás resultados: rechaza los comprobantes cuyo importe termina
  en ,97 y no responde la primera solicitud de los que terminan en ,98, que el reintento autoriza.
- Nota de crédito parcial: la emite quien cancela ventas (`ventas:cancelar`) para los casos que se resuelven en el acto.
  Las devoluciones que requieren una solicitud y su evaluación se registran en el módulo de devoluciones, que emite la
  nota con el mismo servicio.
    - La admite una venta COMPLETADA, ENTREGADA o con una devolución anterior, mientras quede saldo sin acreditar. Se
      emite sobre la factura autorizada. Sobre el TICKET, solo si la venta no debe facturarse (SIN_FACTURAR): una venta
      PENDIENTE_FACTURACION se factura antes.
    - Acredita una devolución de productos (unidades de cada línea y, si corresponde, el envío) o un ajuste (descuento,
      bonificación, diferencia de precio u otro concepto, con su importe y su detalle). Toda nota indica su motivo.
    - Las unidades devueltas de una línea, entre las notas y las devoluciones en curso o procesadas, no superan las
      vendidas (RNS-DEV-01 y RNS-DEV-03; sección `DEVOLUCIÓN`). El importe de n unidades es lo que se pagó por la línea
      por n dividido su cantidad, y la última devolución, por cualquier camino, toma el resto. El envío se acredita una
      sola vez entre los dos caminos.
    - El total de las notas no supera el del comprobante original, menos lo comprometido por las devoluciones que
      todavía no tienen su nota. El IVA de una devolución es el de sus líneas; el de un
      ajuste, proporcional al del original. La nota por el saldo lleva lo que resta de cada importe, de modo que las notas
      suman exactamente el original.
    - De las unidades devueltas se indica cuántas vuelven al stock, con un movimiento DEVOLUCION. Se propone 0 si el
      motivo es un defecto de fabricación o un daño en el envío.
    - La línea y la venta pasan a DEVOLUCION_PARCIAL o DEVOLUCION_TOTAL según las unidades devueltas por las notas y por
      las devoluciones procesadas. Un ajuste no cambia el estado.
    - Reintegro (RNS-DEV-04): en efectivo, por transferencia, por el procesador de pagos si la venta se cobró con él, o en
      la tienda online, que cobró sus compras y es el único reintegro de una compra de Tiendanube. En una venta mayorista,
      la nota descuenta primero las cuotas sin cobrar, desde la última, como una devolución (sección `CUOTA`), y solo se
      devuelve lo que excede.
    - El procesador de pagos reintegra cuando la nota está autorizada. Si no lo concreta, la nota se conserva y su
      reintegro queda pendiente, hasta que se repite o se registra la devolución por otro medio. Una nota cuyo importe ya
      reintegró el procesador no se anula.
    - Una venta con una nota de crédito no se edita y, si la nota es sobre su TICKET, tampoco se factura. Su
      cancelación acredita el saldo restante.
    - Su detalle (motivo, unidades, forma y fecha de reintegro) se guarda en una tabla técnica, fuera del modelo de
      dominio.
- `archivo_pdf`: el archivo se genera la primera vez que se pide y queda guardado. El de un comprobante pendiente se
  genera de nuevo cuando ARCA lo autoriza; el de un comprobante autorizado lleva su CAE, el vencimiento del CAE y el
  código QR que exige ARCA. El TICKET va en tira de 80 mm; las facturas y todas las notas, en hoja A4. El mostrador
  imprime la factura en tira de 80 mm, con los mismos datos, para entregarla en el acto.
- Formato de las facturas y las notas (RG 1415 y RG 4540): la palabra «ORIGINAL»; el negocio con su domicilio comercial,
  condición frente al IVA, CUIT, Ingresos Brutos e inicio de actividades (sección `DATOS_FISCALES`); la letra con el
  código de ARCA; la numeración y la fecha; el receptor y la condición de venta.
    - La letra A muestra los importes sin IVA y lo discrimina por alícuota al pie. La letra B lleva el IVA incluido e
      informa al pie el «IVA Contenido» y los «Otros Impuestos Nacionales Indirectos», que son siempre 0, con la leyenda
      del Régimen de Transparencia Fiscal al Consumidor (Ley 27.743).
    - Una nota informa el comprobante asociado, con su fecha, y el motivo: la anulación total de la venta o una
      devolución parcial.
    - La nota de un TICKET lleva la letra X, sin código de ARCA, y la leyenda «DOCUMENTO NO VÁLIDO COMO FACTURA». La X es
      solo del archivo: la letra registrada es NO APLICA.
    - El receptor lleva su domicilio comercial (atributo nuevo y opcional `domicilio_receptor`, sección `VENTA`). Un
      consumidor final sin identificar figura como «A CONSUMIDOR FINAL».
    - El comprobante de una venta a distancia informa el plazo de arrepentimiento (sección `VENTA`).
    - Mientras falte un dato del negocio, el archivo se genera en cada pedido y no queda guardado.
- Plazo para facturar (RG 1415): una venta pendiente de facturación se factura hasta el último día del mes de su entrega.
  El listado de pendientes informa ese día y advierte las ventas fuera de plazo, que se facturan igual, con la fecha del
  día de emisión.
- Una factura B o C por un importe igual o mayor que `monto_identificacion_consumidor_final` exige identificar al
  comprador, según el importe que fija ARCA. Sin CUIT, se lo identifica con los atributos nuevos y opcionales
  `tipo_documento_receptor` y `numero_documento_receptor`, que la factura toma de la venta (sección `VENTA`).
- Edición de una venta con TICKET (sección `VENTA`): el TICKET conserva su número y su `fecha_emision`, toma los importes
  y el receptor nuevos y registra la corrección en el atributo nuevo y opcional `fecha_correccion`. Su archivo se genera
  de nuevo con la leyenda «Corregido el» y esa fecha. No se emite una nota de crédito: es un comprobante interno que no
  se informa a ARCA.
- Cancelación de una venta que solo tiene TICKET: se emite una NOTA_CREDITO que referencia el TICKET, con letra NO
  APLICA. Es un comprobante interno y no se informa a ARCA. Si la venta tiene factura, la nota referencia la factura.
- Cada nota referencia exactamente un comprobante original de la misma venta y lleva su letra; un comprobante
  original tiene 0..N notas (RNS-CMP-02). Así se implementa la relación reflexiva (observación abierta 5 del modelo
  de dominio).
- NOTA_DEBITO se conserva como valor de `tipo`, pero el sistema no la emite: ningún caso de uso la genera.
- El envío de comprobantes por correo electrónico queda fuera del alcance.

## RECIBO

No figura en el modelo de dominio. Documenta cada cobro de una cuota de una venta mayorista.

**Reglas**

- Todo cobro de una cuota registrado desde la cuenta corriente emite un recibo, en la misma operación. El cobro indica
  el medio de pago, EFECTIVO o TRANSFERENCIA, y admite una referencia de hasta 100 caracteres. Lo cobrado al registrar
  la venta consta en su comprobante y no lleva recibo.
- Guarda la fecha, el cliente, la venta, el número de cuota y la cantidad de cuotas, el vencimiento, el saldo anterior,
  el importe, el medio de pago, la referencia y quien lo registró. Su número es correlativo (`R-00031`).
- Es un documento interno: lleva la letra X, la leyenda «DOCUMENTO NO VÁLIDO COMO FACTURA» y el importe en letras. No se
  informa a ARCA. Requiere la razón social y el CUIT del negocio.
- Anulación: la cuota vuelve a adeudar el importe y el recibo se conserva, con la fecha y el usuario de la anulación. No
  se anula el de una venta cancelada ni uno cuyo importe ya reintegró una nota de crédito. Un recibo no se edita.

## DATOS_FISCALES

No figura en el modelo de dominio. Reúne los datos fiscales del negocio que usan las ventas y los comprobantes.

**Reglas**

- Registro único: se crea al arrancar y solo se edita, desde Parámetros. Todos sus atributos son editables.
- `cuit`: mismo formato y misma validación que en `PROVEEDOR`. Es el `cuit_emisor` de los comprobantes (RNS-CMP-05).
  Se crea vacío.
- `razon_social`: de 1 a 150 caracteres. Se crea vacía.
- No se registran ventas mientras `cuit` o `razon_social` estén vacíos.
- `domicilio_comercial` (hasta 150 caracteres), `ingresos_brutos` (hasta 30: el número de inscripción o la condición de
  no contribuyente) e `inicio_actividades` (fecha sin hora): figuran en las facturas y sus notas. Son opcionales, se
  crean vacíos y no condicionan el registro de ventas; Parámetros advierte los que faltan.
- `condicion_iva`: RESPONSABLE_INSCRIPTO, MONOTRIBUTISTA o EXENTO. Define la letra de las facturas (sección
  `COMPROBANTE`). Valor inicial: RESPONSABLE_INSCRIPTO.
- `punto_venta`: el de los comprobantes que emite el sistema (RNS-CMP-07). Valor inicial: 1.
- `alicuota_iva_general`: porcentaje de IVA de las ventas (sección `VENTA`). Valor inicial: 21.
- `precios_incluyen_iva`: indica si los precios de venta ya contienen el IVA (sección `VENTA`). Valor inicial:
  verdadero.
- `monto_maximo_ticket`: importe hasta el cual una venta sin datos del receptor lleva solo TICKET. Es opcional y se
  crea vacío: sin valor, no hay umbral y el sistema no propone facturar ni advierte por el importe.
- `monto_identificacion_consumidor_final`: importe desde el cual ARCA exige identificar al consumidor final. Valor
  inicial: 10.000.000.

## DEVOLUCIÓN

**Reglas**

- Cada devolución corresponde a una sola línea de venta (RNS-DEV-02). Una solicitud que abarca varias líneas se
  registra en una misma operación, con una devolución por línea, y cada una sigue su propio circuito: evaluación,
  recepción, reintegro y nota de crédito.
- La registra un empleado con `devoluciones:registrar` (CUU10.1). La solicitud iniciada por el propio cliente queda
  fuera del alcance.
- Solo se solicita sobre una venta ENTREGADA o en DEVOLUCION_PARCIAL (RNS-DEV-11).
- Dos caminos: la nota de crédito parcial desde el detalle de la venta (`ventas:cancelar`, sección `COMPROBANTE`) y el
  circuito de este módulo (`devoluciones:*`). Se conservan los dos, con una sola cuenta de unidades e importes por línea
  (`ventas-devueltas.ts`): las notas directas, las devoluciones en curso y las procesadas. Las rechazadas no cuentan.
  La misma unidad, el mismo importe y el mismo envío no se devuelven dos veces por ningún camino.
- `cantidad_devuelta`: de 1 en adelante. La suma de las cantidades de las devoluciones de la línea, sin contar las
  RECHAZADA ni las RECHAZADA_EN_RECEPCION, más las unidades de las notas directas, no supera la cantidad vendida
  (RNS-DEV-01 y RNS-DEV-03). La devolución que completa la línea lleva lo que no tomaron las demás ni las notas.
- La nota directa no toma las unidades ni el importe de una devolución en curso, ni siquiera con un ajuste: su saldo
  descuenta lo comprometido por las devoluciones que todavía no tienen nota.
- El estado de la línea y de la venta (RNS-VENTA-05) se calcula una sola vez con las unidades de las notas directas y
  de las devoluciones procesadas, también al anular una nota.
- Stock: la devolución lo registra en la recepción y la nota directa, al emitirse. Como no comparten unidades, no se
  registra dos veces.
- Las dos operaciones bloquean la venta antes que la devolución o la nota, de modo que dos solicitudes simultáneas
  sobre la misma línea se ordenan.
- `fecha_devolucion`: la fecha en que se registra la solicitud.
- El número de la devolución es su identificador, sin atributo propio, y es el código de gestión del trámite
  (CUU10.1). Se muestra con el prefijo «D-» y al menos cinco dígitos: «D-00012».
- `motivo`, sin valores en el modelo de dominio (observación abierta 2; RNS-DEV-06): DEFECTO_FABRICACION,
  PRODUCTO_EQUIVOCADO, DANADO_EN_ENVIO, CAMBIO_OPINION y OTRO. Los tres primeros son imputables al negocio
  (RNS-DEV-09, sección `EVALUACION`).
- Plazo (RNS-DEV-07): DEFECTO_FABRICACION, PRODUCTO_EQUIVOCADO y DANADO_EN_ENVIO no tienen límite. CAMBIO_OPINION y
  OTRO se solicitan, en una venta a distancia, dentro de su plazo de arrepentimiento (`dias_arrepentimiento`, sección
  `VENTA`) y, en las demás, la mayorista incluida, hasta `dias_hasta_sin_motivo` días (sección `POLITICA_DEVOLUCION`).
  Se cuentan en días corridos desde la entrega: la `fecha_entrega` del pedido o, en una venta sin pedido, el día en que
  se completó, en la zona horaria de Argentina.
- `estado`, sin valores en el modelo de dominio: los de RNS-DEV-06, con las transiciones de RNS-DEV-08.
    - La solicitud se registra SOLICITADA y pasa a PENDIENTE_APROBACION en el mismo acto, porque toda solicitud se deriva
      a evaluación (CUU10.4).
    - PENDIENTE_APROBACION pasa a APROBADA o RECHAZADA con la evaluación (sección `EVALUACION`).
    - APROBADA pasa a RECIBIDA o a RECHAZADA_EN_RECEPCION al recibir la mercadería.
    - RECIBIDA pasa a PROCESADA con el reintegro.
    - RECHAZADA, RECHAZADA_EN_RECEPCION y PROCESADA son finales. No hay anulación de una solicitud: se rechaza.
- Importe (RNS-DEV-05): el reembolso es exactamente lo que pagó el cliente por las unidades devueltas.
    - Atributo nuevo `importe_reembolso`: la proporción del subtotal de la línea que corresponde a la cantidad devuelta,
      redondeada al centavo, más su IVA cuando los precios no lo incluyen (sección `VENTA`). La devolución que completa
      la cantidad de la línea lleva el resto, de modo que las devoluciones de una línea suman exactamente lo cobrado.
    - `precio_unitario_reembolso`: `importe_reembolso` dividido por la cantidad devuelta, redondeado al centavo. Es
      informativo. No hay penalidades: el importe no difiere de lo pagado.
    - Atributo nuevo `importe_envio_reembolsado`: lo que la devolución reintegra del envío (sección `EVALUACION`). Es 0
      cuando no se reembolsa.
- `metodo_devolucion`, sin valores en el modelo de dominio: los de RNS-DEV-04 (DINERO_EFECTIVO, CREDITO_TIENDA,
  TRANSFERENCIA_BANCARIA, CUPON y MERCADO_LIBRE_REVERSAL) más REINTEGRO_PROCESADOR, el reintegro por el procesador de
  pagos al medio de pago original (CUU10.3).
    - Se ofrecen DINERO_EFECTIVO, TRANSFERENCIA_BANCARIA y REINTEGRO_PROCESADOR. MERCADO_LIBRE_REVERSAL se ofrece en las
      ventas del canal MERCADO_LIBRE, desde su integración.
    - Valor nuevo TIENDA_ONLINE: la compra de la tienda online (canal ECOMMERCE_PROPIO) la cobró Tiendanube, y es el
      único método que admite, como en la nota directa. El sistema no ejecuta nada en Tiendanube: indica que el reintegro
      se hace en la tienda y registra que se hizo, con su referencia opcional.
    - CREDITO_TIENDA y CUPON se conservan como valores, pero no se ofrecen: el sistema no registra saldos a favor de los
      clientes.
    - Valor inicial: TIENDA_ONLINE en una compra de la tienda online, REINTEGRO_PROCESADOR si la venta se cobró por el
      procesador de pagos y DINERO_EFECTIVO en los demás casos. Se cambia hasta que la devolución queda PROCESADA.
- Recepción (CUU10.2): quien tiene `devoluciones:verificar` registra la llegada de la mercadería de una devolución
  APROBADA, con los atributos nuevos `apto_reingreso` (si la mercadería vuelve a la venta) y `observaciones_recepcion`
  (opcional, hasta 500 caracteres; obligatorio si no es apta).
    - La devolución pasa a RECIBIDA y se registra un movimiento DEVOLUCIÓN por la cantidad devuelta (RNS-VMO-02). Si la
      mercadería no es apta, se registra además una PÉRDIDA por la misma cantidad, con el motivo.
    - El movimiento se asocia con la variante y no con la línea, que admite a lo sumo dos movimientos (RNS-VMO-04). Su
      `motivo` nombra la devolución: «Devolución D-00012».
    - Mercadería dañada por una causa no imputable a fábrica (CUU10.2, camino 1.a): quien tiene `devoluciones:evaluar`
      pasa la devolución a RECHAZADA_EN_RECEPCION, con observaciones obligatorias. No hay movimiento de stock ni
      reintegro (RNS-DEV-08).
- Inicio de la solicitud: desde el detalle de una venta ENTREGADA o en DEVOLUCION_PARCIAL, con sus líneas precargadas,
  o desde el listado de devoluciones, eligiendo la venta.
- Reintegro (CUU10.3): con la devolución RECIBIDA, quien tiene `devoluciones:registrar` reintegra `importe_reembolso`
  e `importe_envio_reembolsado` por el método elegido.
    - Una venta PENDIENTE_FACTURACION no se reintegra: se emite antes su factura, para que la nota de crédito la
      referencie y no al ticket.
    - Venta con cuotas pendientes (venta mayorista): el total de la devolución cancela primero el saldo de las cuotas
      pendientes, desde la última hacia la primera, y solo el sobrante se reintegra en dinero. Lo cancelado se acredita
      a cada cuota (`importe_acreditado`, sección `CUOTA`), sin figurar como cobrado; la que queda saldada toma la fecha
      de pago. Atributo nuevo `importe_imputado_cuotas`: lo que la devolución canceló de las cuotas.
    - Con REINTEGRO_PROCESADOR, el reintegro lo hace el procesador de pagos, y solo se ofrece si la venta se cobró por
      esa vía. Con los demás métodos, lo confirma el empleado.
    - Atributo nuevo `referencia_reintegro`, opcional y de hasta 100 caracteres: el número de la transferencia o del
      comprobante de caja que informa el empleado o, con REINTEGRO_PROCESADOR, la referencia que devuelve el
      procesador.
    - Atributo nuevo `fecha_procesamiento`: el momento en que la devolución queda PROCESADA.
    - Al procesarla, la devolución pasa a PROCESADA, se emite su nota de crédito (RNS-DEV-10) y la venta y la línea
      actualizan su estado (RNS-VENTA-05, sección `LINEA_VENTA`). Con REINTEGRO_PROCESADOR, el reintegro se pide después
      de confirmar la nota, como en la nota directa, porque no se revierte.
    - Reemplaza CUU10.3, camino 2.a: si el procesador no concreta el reintegro, la devolución queda PROCESADA, con su nota
      y el atributo nuevo `reintegro_pendiente`. Desde su detalle, quien tiene `devoluciones:registrar` lo solicita de
      nuevo o registra que se hizo por otro método, con su referencia.
- Nota de crédito (RNS-DEV-10): una por devolución, por `importe_reembolso` más `importe_envio_reembolsado`. Referencia
  el comprobante original de la venta, que es su factura o, si no la tiene, su TICKET (sección `COMPROBANTE`).
  Se emite por el total aunque una parte cancele cuotas pendientes. Si la nota, pendiente de autorización de ARCA, se
  anula, la devolución sigue PROCESADA y quien tiene `devoluciones:registrar` la emite nuevamente desde su detalle.
- Una venta con devoluciones en curso (ni rechazadas ni procesadas) no se cancela: se rechazan o se procesan antes,
  para que su importe no se reintegre dos veces. Una venta con devoluciones procesadas ya no admite la cancelación
  (RNS-VENTA-05).
- Es un evento de negocio: no se audita (RNS-AUD-05).

**Baja**

- No se elimina. Una solicitud que no procede se rechaza en la evaluación o en la recepción.

## EVALUACION

**Reglas**

- Una por devolución (RNS-EVAL-01). La registra quien tiene `devoluciones:evaluar` sobre una devolución
  PENDIENTE_APROBACION, y queda como su evaluador (RNS-EVAL-04).
- `devolucion_aprobada` decide el paso a APROBADA o RECHAZADA (RNS-EVAL-02).
- `observaciones`: hasta 500 caracteres; obligatorias si la devolución se rechaza (RNS-EVAL-03).
- `fecha_evaluacion`: el momento en que se registra.
- `reembolsa_envio` (RNS-DEV-09): se propone verdadero solo si con la devolución se devuelve toda la compra, por los dos
  caminos, y su motivo es imputable al negocio (sección `DEVOLUCIÓN`) o la venta es a distancia (arrepentimiento, sección
  `VENTA`). En los demás casos se propone falso. Quien evalúa puede cambiarlo en los dos sentidos. Es falso si la
  devolución se rechaza o si la venta no tiene envío.
- Envío reembolsado: la devolución que reembolsa el envío reintegra todo lo que queda sin devolver del envío de la venta,
  con su IVA, entre las devoluciones y las notas directas, de modo que entre todas no lo superan (RNS-DEV-09). Si no
  queda saldo, reintegra 0.
- Sin una evaluación aprobada no hay movimiento de stock ni reintegro (RNS-EVAL-05).
- Es un evento de negocio: no se audita (RNS-AUD-05).

**Baja**

- No se elimina ni se modifica.

## POLITICA_DEVOLUCION

**Reglas**

- Registro único: se crea al arrancar con 10 días y solo se edita.
- `dias_hasta_sin_motivo`: plazo de los motivos CAMBIO_OPINION y OTRO en las ventas que no son a distancia, la mayorista
  incluida, de 0 a 365 días (sección `DEVOLUCIÓN`). Con 0, toda devolución requiere un motivo imputable al negocio.
  Reemplaza RNS-DEV-07 en el máximo: el plazo lo define el negocio dentro de ese rango, en lugar de un máximo de 30.
- Atributo nuevo `dias_hasta_sin_motivo_distancia`: plazo de arrepentimiento de las ventas a distancia, de 10 a 365. El
  mínimo es el de la Ley 24.240 (artículo 34). Valor inicial: 10. Cada venta guarda el vigente al registrarse
  (`dias_arrepentimiento`, sección `VENTA`), que rige sus devoluciones en lugar de `dias_hasta_sin_motivo`.

## PEDIDO

**Reglas**

- Se crea al completarse una venta que lleva pedido (RNS-ENV-01; sección `VENTA`, regla «Venta con envío»), con el
  evento COMPLETADA de la venta. Nace PENDIENTE_PREPARACION.
- Atributos duplicados del diagrama (observación abierta 3): `nombre_destinatario` es uno solo, de hasta 150
  caracteres; queda `telefono_contacto`, de hasta 30 caracteres, y no se usa `telefono_destinatario`, porque se
  superponen; `observaciones` es texto opcional de hasta 500 caracteres.
- Destinatario y destino (RNS-ENV-04 a RNS-ENV-06): el pedido los copia de los datos de entrega de la venta al crearse
  y no cambian si cambian los datos del cliente. `direccion_destino` es obligatoria, con calle, número, código postal,
  localidad y provincia; piso y departamento son opcionales.
- La venta con envío suma a sus datos de entrega los atributos nuevos y opcionales `email_destinatario`,
  `tipo_documento` y `numero_documento`, con los nombres de `PEDIDO`, que los copia. `tipo_documento`, que el modelo de
  dominio no completa (observación abierta 2): DNI o CUIT. Se informan los dos o ninguno (RNS-ENV-06), y el número
  tiene hasta 20 caracteres.
- `fecha_entrega_estimada`: el día de la venta, en la zona horaria de Argentina, más los `dias_entrega` de la tarifa
  de la provincia de destino (sección `TARIFA_ENVIO`). Se modifica hasta el despacho.
- Transiciones (RNS-ENV-02), con `pedidos:gestionar`:
    - PENDIENTE_PREPARACION → PREPARADO, con al menos un bulto (RNS-ENV-08). Registra `fecha_fin_preparacion` y, como
      «Empleado_Despacho», al usuario que confirma la preparación (RNS-ENV-07).
    - PREPARADO → DESPACHADO, después de la verificación física de la mercadería (RNS-ENV-13, sección
      `MOVIMIENTO_STOCK`). Registra `fecha_despacho` y `operador_logistico`.
    - DESPACHADO → ENTREGADO, con `fecha_entrega`. La venta pasa a ENTREGADA en el mismo acto (RNS-ENV-16).
    - DESPACHADO → NO_ENTREGADO, cuando la entrega no se logra. NO_ENTREGADO → DESPACHADO, en cada reintento.
- Reemplaza RNS-ENV-14 en el operador: `operador_logistico` es PROPIO (reparto propio del negocio) o ANDREANI. Se asigna
  al despachar y queda vacío en PENDIENTE_PREPARACION y PREPARADO. Hasta la integración con Andreani, el seguimiento es
  manual: `codigo_seguimiento` se registra cuando el operador lo informa.
- `costo_envio_operador` (RNS-ENV-12): se registra desde el despacho, cuando se conoce. Es informativo y no modifica
  los totales de la venta.
- Cancelación (RNS-ENV-03 y RNS-ENV-17): la cancelación de la venta con el pedido PENDIENTE_PREPARACION o PREPARADO lo
  deja CANCELADO. Si estaba PREPARADO, el sistema avisa dentro de la aplicación a quien gestiona los pedidos para que
  deshaga los bultos. Los bultos y los datos del pedido cancelado se conservan.
- Reemplaza RNS-ENV-03 y RNS-VENTA-16 con el pedido NO_ENTREGADO: cuando la mercadería vuelve al negocio sin
  entregarse, la venta se cancela con `ventas:cancelar` y el pedido pasa a CANCELADO. Desde DESPACHADO o ENTREGADO, la
  venta sigue sin cancelarse.
- Edición de la venta (sección `VENTA`, «Edición»): el pedido se actualiza con el evento EDITADA, en la transacción de
  la edición, después de bloquear la venta.
    - DESPACHADO, NO_ENTREGADO o ENTREGADO: la edición se rechaza.
    - La venta deja de llevar envío: el pedido pasa a CANCELADO.
    - La venta cobrada pasa a llevar envío: se crea el pedido o, si tiene uno CANCELADO, se reactiva, porque hay uno por
      venta. El reactivado vuelve a PENDIENTE_PREPARACION, sin bultos ni datos del despacho anterior, con los datos de
      entrega nuevos y la fecha estimada desde el día de la venta.
    - Se copian el destinatario, el teléfono, el correo electrónico, el documento y la dirección. Si cambia la provincia,
      `fecha_entrega_estimada` se calcula de nuevo desde el día de la venta, con la tarifa de la nueva provincia.
    - Si cambian los productos, las cantidades o los precios, el pedido PREPARADO vuelve a PENDIENTE_PREPARACION y sus
      bultos se eliminan, para cargarlos de nuevo: su valor declarado no puede superar los subtotales nuevos
      (RNS-ENV-09). Si solo cambian los datos de entrega, conserva su estado y sus bultos.
- `cantidad_reservada` de `STOCK_DISPONIBLE` cuenta las líneas de las ventas COMPLETADAS cuyo pedido está
  PENDIENTE_PREPARACION o PREPARADO (RNS-MOV-07).
- El pedido de una compra de la tienda online informa a Tiendanube su preparación, su despacho y su entrega (sección
  `ENVIO_TIENDANUBE`). Una falla de ese aviso no impide la transición.
- Se audita (RNS-AUD-02, sección `OBJETO_AUDITORIA`).

**Baja**

- No se elimina: se cancela con su venta.

## BULTO

**Reglas**

- Precarga (RNS-ENV-15): al preparar el pedido, el sistema propone un bulto con el peso estimado (suma de
  `peso_unitario` × cantidad de las líneas), la mayor de cada medida entre las variantes de la venta y, como valor
  declarado, la suma de los subtotales de las líneas. Un dato sin valor en el catálogo queda vacío. Quien prepara el
  pedido corrige los datos, divide la mercadería en más bultos o los quita.
- `peso_kg`, `largo_cm`, `ancho_cm` y `alto_cm`: mayores que 0, con hasta dos decimales.
- `valor_declarado` (RNS-ENV-09): el subtotal de las líneas que contiene el bulto. La suma de los valores declarados del
  pedido no supera la suma de los subtotales de las líneas de la venta.
- Se agregan, modifican y quitan mientras el pedido está PENDIENTE_PREPARACION.
- `codigo_seguimiento` y `etiqueta_url` los informa el operador logístico; hasta la integración con Andreani quedan
  vacíos.

**Baja**

- Se elimina mientras el pedido está PENDIENTE_PREPARACION. Después se conserva con el pedido.

## TARIFA_ENVIO

**Reglas**

- Lista fija: una fila por provincia, que se crea al arrancar y solo se edita desde Parámetros (`parametros:editar`).
  No tiene alta ni baja por la API.
- `importe`: opcional y vacío al crearse. `dias_entrega`: de 0 a 60, con valor inicial 5.
- Reemplaza RNS-ENV-10 hasta la integración con Andreani: el envío no se cotiza por peso, medidas y código postal, sino
  con la tarifa de la provincia de destino.
- Importe del envío: al registrar una venta con envío por redes sociales, el sistema propone como `total_envio` el
  `importe` de la tarifa de la provincia de destino, y quien registra la venta lo puede cambiar. Si la tarifa no tiene
  importe, se informa a mano. Una vez registrada la venta, el importe no cambia (RNS-ENV-11).
- Envío gratuito (RNS-VENTA-15): atributo `monto_minimo_envio_gratis`, opcional, del registro único
  `CONFIGURACION_ENVIO`, que no figura en el modelo de dominio (como `DATOS_FISCALES`). Se crea vacío al arrancar y se
  edita con las tarifas. Sin valor, no hay envío gratuito. Cuando el total de la venta sin el envío lo
  alcanza, el sistema propone `total_envio` en 0.
- Venta mayorista: el sistema propone `total_envio` de la misma forma, con la tarifa de la provincia de la
  `direccion_entrega` del cliente mayorista y el envío gratuito, y quien registra la venta lo puede cambiar, como indica
  RNS-VENTA-15 (sección `VENTA`). Sin importe en la tarifa, se informa a mano.
- No se audita: RNS-AUD-02 no la incluye.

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
- No se crea `CUENTA_CORRIENTE_PROVEEDOR`: sus atributos se calculan a partir de las notas de crédito, los compromisos de
  pago y los pagos (RNS-CCP-01; sección `CUENTA_CORRIENTE_PROVEEDOR`).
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
- Sugerencia de reposición por reglas (CUU5.1). No se guarda: precarga el formulario de una orden nueva, que se puede
  editar antes de emitirla, y no crea un borrador.
    - Entran las variantes de bienes activas, de productos activos, que tienen al menos un proveedor activo y cuyo
      `cantidad_disponible` más su `/cantidad_pendiente` (sección `STOCK_DISPONIBLE`) es menor que el `stock_minimo` de
      su producto. Los servicios no entran, porque no tienen stock.
    - Demanda diaria: unidades vendidas de la variante en los últimos 90 días, hasta el momento de la consulta, dividido
      por 90. Cuentan las líneas de las ventas no canceladas de todos los canales.
    - Cantidad sugerida: `stock_minimo` + ⌈demanda diaria × (`plazo_entrega_dias` del proveedor + 30)⌉ −
      (`cantidad_disponible` + `/cantidad_pendiente`), con un mínimo de 1. Cubre 30 días de venta más lo que tarda el
      proveedor en entregar.
    - Baja confianza: la variante no tiene ventas en los 90 días. La cantidad solo repone lo que falta para llegar al
      stock mínimo, y la sugerencia lo informa con el aviso «Sin ventas en los últimos 90 días: la cantidad solo repone
      el stock mínimo.».
    - Una variante con varios proveedores activos aparece en la sugerencia de cada uno, con la cantidad calculada con el
      plazo de entrega de cada proveedor. Un proveedor inactivo no tiene sugerencias (RNS-OC-09).
    - La sugerencia de un proveedor informa, por variante, su stock disponible, lo pendiente de recibir, el stock mínimo,
      las unidades vendidas en los 90 días, la cantidad sugerida y el costo vigente del producto, que precarga el precio
      de la línea. La lista de proveedores con sugerencias informa cuántas variantes sugiere cada uno, para elegir por
      dónde empezar.
- Al guardar la orden:
    - Se controlan el monto mínimo de compra y que el proveedor esté activo (RNS-OC-09).
    - Se asigna `numero_orden` con el formato `OC-AAAA-NNNN` (`OC-2026-0001`): el año en que se guarda y un correlativo
      que vuelve a 0001 cada año.
    - Se asignan `fecha_emision` y `fecha_entrega_estimada`, que es `fecha_emision` más el `plazo_entrega_dias` del
      proveedor. Ninguna de las dos se edita.
    - Se graban la condición de pago y la tasa de mora (regla siguiente).
    - Se registra en `usuario_emision` el usuario de la sesión, que es quien la emite. Es obligatorio; las órdenes
      guardadas antes de registrarse este dato no lo informan.
- Condición de pago: obligatoria y activa. Se precarga con la habitual del proveedor. Al guardarse, la orden graba
  `cantidad_cuotas`, `dias_primera_cuota` y `dias_entre_cuotas` de la condición, y `tasa_interes_mora_anual` del
  proveedor. Desde entonces usa esos valores aunque después cambien la condición o el proveedor.
- `numero_orden` es único. Dos órdenes guardadas al mismo tiempo no reciben el mismo número.
- Una orden guardada no se edita. Para cambiarla, se cancela y se crea otra.
- `observaciones`: opcional, hasta 1000 caracteres.
- Líneas: de 1 a 100 por orden. Una variante aparece una sola vez por orden. `cantidad_solicitada` es un entero mayor
  que 0.
- Variantes elegibles: activas, de productos activos que tengan al proveedor de la orden entre sus proveedores
  (RNS-OC-10), y del mismo tipo (bien o servicio) que las demás líneas. Con proveedor elegido y líneas cargadas,
  cambiar el proveedor quita las líneas, previa confirmación, porque sus variantes dependen del proveedor.
- Al elegir una variante de bien se informan su `cantidad_disponible`, su `/cantidad_pendiente` (sección
  `STOCK_DISPONIBLE`) y el `stock_minimo` de su producto. Un servicio no tiene stock. El filtro «Solo bajo el stock
  mínimo» deja las variantes de bienes cuya `cantidad_disponible` más su `/cantidad_pendiente` es menor que el
  `stock_minimo` del producto. Compara cada variante, a diferencia del nivel «stock bajo» de `STOCK_DISPONIBLE`, que
  suma las variantes del producto y no cuenta lo pendiente.
- `precio_unitario`: se precarga con el costo vigente del producto y quien carga la orden lo puede cambiar. Mayor que
  0, con hasta dos decimales. `subtotal` es `cantidad_solicitada` × `precio_unitario` y `monto_total` es la suma de los
  `subtotal`.
- La única fecha de entrega es la de la cabecera (`fecha_entrega_estimada`): las líneas no llevan fecha.
- Cantidad pendiente de una línea: en una orden ENVIADA o PARCIALMENTE_RECIBIDA, `cantidad_solicitada` menos
  `cantidad_recibida_total` en un bien, y menos `/cantidad_facturada` en un servicio, nunca menor que 0. En los demás
  estados es 0. La cantidad pendiente del stock (RNS-MOV-07) suma la de las líneas de bienes.
- Cierre con faltante (RNS-OC-07): acción «Cerrar con faltante», solo con la orden en PARCIALMENTE_RECIBIDA, con el
  permiso `compras:gestionar` y un motivo obligatorio de hasta 500 caracteres. La orden pasa a COMPLETADA_CON_FALTANTE
  y guarda `motivo_cierre` y `fecha_cierre`. Desde entonces no admite remitos ni facturas, y lo no recibido deja de
  contar como pendiente. Lo ya recibido se factura igual, porque la factura se asocia con el remito y no con la orden.
  El cierre recalcula la imputación de las facturas de la orden (sección `COMPROBANTE_PROVEEDOR`).
- Todas las líneas de una orden son del mismo tipo de producto: una orden es de bienes o de servicios. Como cada factura
  corresponde a una sola orden, una factura es toda de bienes o toda de servicios. Una línea de servicio no se recibe ni
  genera stock, y no cuenta como cantidad pendiente (RNS-MOV-07).
- Consumo de la orden. El primer documento que llega para una línea, el remito o la factura, consume su cantidad. El
  documento que llega después se asocia con el primero y no consume la orden (secciones `RECEPCIÓN_MERCADERÍA` y
  `COMPROBANTE_PROVEEDOR`).
    - `/cantidad_consumida` es la suma de las cantidades de los remitos y las facturas que consumieron la línea. En un
      remito, cada ítem consume la mayor de su cantidad del remito y su cantidad recibida, menos lo que liberó la
      resolución ESPERAR_REPOSICION (sección `RECEPCIÓN_MERCADERÍA`).
    - Un remito registrado contra facturas consume solo lo que excede a lo facturado en la línea: para esas unidades es
      el primer documento. Lo que libera ESPERAR_REPOSICION se descuenta igual.
    - Un documento solo consume lo que le queda a la línea: la cantidad máxima según la tolerancia de cantidad (sección
      `TOLERANCIA_COMPRA`) menos `/cantidad_consumida`. La misma cantidad no se consume dos veces.
    - La orden admite documentos nuevos mientras alguna línea tenga cantidad por consumir.
    - Anular una factura libera la cantidad que había consumido. Una nota de crédito no la libera. Una recepción no se
      anula (sección `RECEPCIÓN_MERCADERÍA`): solo libera las unidades no recibidas que resuelve con ESPERAR_REPOSICION.
- `/cantidad_facturada` es la suma de las líneas de factura asociadas con la línea, menos las de sus notas de crédito.
- Reemplaza RNS-OC-05 y RNS-OC-08 en la mención a las «Recepciones CONFIRMADAS»: la recepción no tiene confirmación
  (sección `RECEPCIÓN_MERCADERÍA`).
    - `cantidad_recibida_total` acumula las unidades conformes o aceptadas de las recepciones registradas.
    - Orden de bienes: pasa a PARCIALMENTE_RECIBIDA o a COMPLETADA con las recepciones registradas. Una factura que
      llega antes que el remito consume la orden, pero no cambia su estado.
    - Orden de servicios: no tiene recepciones. Pasa a PARCIALMENTE_RECIBIDA cuando se factura una parte y a COMPLETADA
      cuando se factura todo. Al anularse una factura, su estado se recalcula con lo que queda facturado: vuelve a
      ENVIADA si no queda nada. Una orden cerrada con faltante conserva su estado.
- Reemplaza RNS-OC-08 en la condición para cancelar: una orden ENVIADA se cancela solo si no tiene recepciones ni
  facturas no anuladas.
- PDF de la orden: se descarga desde la orden emitida, en cualquier estado, y no se envía por correo electrónico. Se
  genera en cada pedido y no se guarda, porque refleja el estado de la orden: la cancelada lleva la leyenda «Orden
  cancelada» y la cerrada con faltante, «Cerrada con faltante» con su motivo. Lleva los datos fiscales del negocio, el
  proveedor, la condición de pago y el interés copiados en la orden, las líneas con su total, las observaciones y quien
  la emitió, y la leyenda «Documento no válido como factura.». Requiere el CUIT y la razón social del negocio.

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
- Asociaciones: una recepción se registra contra órdenes o contra facturas, nunca contra ambas, o sin ninguna con el
  permiso `compras:registrar-sin-orden`.
- Facturas asociadas: una o más facturas del mismo proveedor que la recepción, de bienes, en estado PENDIENTE, que
  llegaron antes que el remito (consumieron su orden) y con alguna cantidad sin cubrir. No se admiten las de una orden
  cerrada con faltante. Una OBSERVADA no espera remitos: se resuelve según la sección `COMPROBANTE_PROVEEDOR`. Cada
  factura asociada tiene al menos una línea en la recepción.
    - Precarga: al elegir una factura, cada una de sus líneas con cantidad sin cubrir genera una línea CONFORME con esa
      cantidad en `cantidad_remito` y `cantidad_recibida`. La cantidad sin cubrir de una factura es lo facturado, menos
      sus notas de crédito por unidades facturadas de más, menos lo que declaran los remitos que ya se le asociaron.
    - Cada línea corresponde a una línea de las facturas asociadas y toma su línea de orden. No se agregan variantes que
      no figuran en ellas.
    - No hay control de tolerancia ni aprobación. Si el remito declara más o menos que la factura, la diferencia queda en
      la imputación: menos, la factura espera otro remito; más, el remito espera otra factura.
    - Sobrante (se recibió más de lo que dice el remito): se admite si la cantidad recibida no supera lo que falta
      cubrir de las facturas más lo que le queda por consumir a la línea de orden.
    - Las unidades recibidas actualizan `cantidad_recibida_total` y el estado de las órdenes de las facturas, igual que
      en una recepción contra órdenes.
- Órdenes asociadas: una o más órdenes del mismo proveedor que la recepción, de bienes, en estado ENVIADA o
  PARCIALMENTE_RECIBIDA y con alguna línea con cantidad por consumir (sección `ORDEN_COMPRA`). Las órdenes de servicios
  no se reciben. Cada orden asociada tiene al menos una línea en la recepción.
- Proveedor: activo al registrar la recepción.
- Largos: `numero_remito_proveedor` de 1 a 50 caracteres, `observaciones_generales` hasta 1000 y
  `observaciones_linea` hasta 500. Líneas: de 1 a 200 por recepción.
- Precarga: al elegir una orden, cada línea de orden con cantidad por consumir genera una línea de recepción CONFORME,
  con `cantidad_remito` y `cantidad_recibida` iguales a lo que le queda por consumir sin contar la tolerancia
  (`cantidad_solicitada` menos `/cantidad_consumida`). Quien registra corrige lo que no coincide con el remito o con lo
  recibido. Quitar la orden quita sus líneas.
- Ítem del remito: las líneas de una misma línea de orden o, sin línea de orden, de una misma variante. Cada línea se
  identifica por su ítem y su `estado_producto`: la misma combinación no se repite en la recepción, de modo que un ítem
  tiene como máximo una línea por estado. La línea principal del ítem es la CONFORME o, si no la tiene, la primera no
  conforme; lleva la `cantidad_remito` del ítem (RNS-REC-08).
- `cantidad_solicitada` de la línea: copia de la `cantidad_solicitada` de su línea de orden; 0 en una línea sin línea de
  orden. `diferencia` (`cantidad_recibida` menos `cantidad_solicitada`) se calcula y no se guarda.
- Cantidades: enteros mayores o iguales a 0. Una línea tiene `cantidad_remito` o `cantidad_recibida` mayor que 0.
- Faltante y sobrante de un ítem: la diferencia entre su `cantidad_remito` y la suma de las `cantidad_recibida` de sus
  líneas, en todos los estados.
    - Faltante (se recibió menos de lo que dice el remito): queda para resolver en la línea principal.
    - Sobrante (se recibió más): se admite solo en un ítem con línea de orden y si su cantidad recibida no supera lo que
      le queda por consumir según la tolerancia de cantidad. Si la supera, la recepción no se registra, ni siquiera con
      el permiso para aprobar tolerancias. En una línea sin línea de orden no se admite.
- Consumo: cada ítem con línea de orden consume la mayor de su `cantidad_remito` y su cantidad recibida (sección
  `ORDEN_COMPRA`).
- Tolerancia superada (sección `TOLERANCIA_COMPRA`):
    - En un ítem con línea de orden, cuando su `cantidad_remito` supera lo que le queda por consumir: la cantidad máxima
      según la tolerancia menos `/cantidad_consumida`.
    - En una línea de una variante que no figura en las órdenes asociadas, siempre. La variante tiene que ser de un bien
      activo, de un producto activo del proveedor, y no puede figurar en las órdenes asociadas: en ese caso, la línea
      lleva su línea de orden.
    - Una recepción sin órdenes no controla la tolerancia de cantidad: alcanza el permiso para registrar sin orden.
    - Sin el permiso `compras:aprobar-tolerancia`, la recepción no se registra. El error informa cada línea que la
      supera, con su cantidad máxima y su exceso.
    - Con el permiso se registra con `motivo_aprobacion`, obligatorio y de hasta 500 caracteres; quedan registrados el
      usuario de la sesión como aprobador y `fecha_aprobacion`. Si ninguna línea supera la tolerancia, el motivo no se
      guarda.
- Registro: la recepción se guarda en una sola operación, con las líneas de orden involucradas bloqueadas para que dos
  recepciones simultáneas no consuman la misma cantidad. Al guardarse:
    - cada línea CONFORME con unidades genera su movimiento ENTRADA_COMPRA;
    - `cantidad_recibida_total` de cada línea de orden suma sus unidades conformes;
    - cada orden asociada pasa a COMPLETADA si todas sus líneas alcanzan su `cantidad_solicitada`, o a
      PARCIALMENTE_RECIBIDA si no.
- Incidencias: una línea DAÑADO o INCORRECTO, y una línea principal con faltante, quedan para resolver. Las resuelve
  quien tiene el permiso `recepciones:resolver`. Cada línea se resuelve una sola vez y la resolución no se edita; quedan
  registrados el usuario, la fecha y una observación opcional de hasta 500 caracteres.
- Resoluciones según la línea:
    - DAÑADO o INCORRECTO: ACEPTADO, NOTA_CREDITO_PROVEEDOR, DEVOLUCION_AL_PROVEEDOR o ESPERAR_REPOSICION. Si además es
      la línea principal de un ítem con faltante, la misma resolución cubre el faltante.
    - CONFORME con faltante: ESPERAR_REPOSICION, NOTA_CREDITO_PROVEEDOR o ACEPTADO. ACEPTADO acepta la diferencia y no
      ingresa nada al stock.
- ACEPTADO en una línea no conforme ingresa sus unidades al stock con un movimiento ENTRADA_COMPRA, suma esas unidades
  a la `cantidad_recibida_total` de su línea de orden y actualiza el estado de la orden como el registro de la
  recepción.
- ESPERAR_REPOSICION exige `fecha_entrega_comprometida`, no anterior al día de la resolución. Libera de la línea de orden
  las unidades no recibidas, para que otro remito las consuma: las de la línea no conforme y el faltante del ítem. No
  cambia el estado de la orden.
- NOTA_CREDITO_PROVEEDOR y DEVOLUCION_AL_PROVEEDOR solo registran la resolución. La incidencia resuelta con
  NOTA_CREDITO_PROVEEDOR espera la línea de la nota de crédito que la cubre (sección `COMPROBANTE_PROVEEDOR`): tiene una
  sola, y vuelve a esperarla si esa nota se anula.
- Una orden con unidades que no van a llegar (no conformes devueltas o con nota de crédito, faltantes aceptados) queda
  PARCIALMENTE_RECIBIDA y se cierra con faltante (sección `ORDEN_COMPRA`). La incidencia informa si su orden puede
  cerrarse.
- Archivo del remito: PDF, JPG, PNG o WebP, validado por su contenido, de hasta 10 MB. Se adjunta una sola vez,
  después de registrar la recepción, y no se reemplaza.
- Una recepción guardada no se edita ni se anula. Si se cargó por error, un usuario con el permiso
  `compras:registrar-sin-orden` registra el remito correcto sin orden y el stock se corrige con un ajuste manual
  (CUU9.5). Se acepta la pérdida de trazabilidad por tratarse de un caso excepcional.

## COMPROBANTE_PROVEEDOR y LINEA_COMPROBANTE_PROVEEDOR

**Reglas**

- Reemplaza el registro del compromiso de CUU6.1 y CUU5.3: el encargado de compras registra la factura del proveedor
  (`compras:gestionar`) y los compromisos nacen de ella (sección `COMPROMISO_PAGO`).
- Datos fiscales:
    - Único por proveedor, `tipo`, `letra`, `punto_venta` y `numero`. Cuentan también los anulados: un número anulado no se
      vuelve a registrar.
    - `letra`: se propone C si el proveedor es MONOTRIBUTO o EXENTO. Si es IVA, A cuando el bazar es responsable
      inscripto y B en los demás casos (datos fiscales del negocio). Quien registra puede cambiarla para que coincida con
      la del comprobante recibido.
    - `importe_total` es la suma de `importe_neto`, `importe_iva`, `importe_exento` e `importe_percepciones`. La suma
      de los `subtotal` de las líneas es igual a `importe_neto` más `importe_exento`.
    - `subtotal` es `cantidad` × `precio_unitario`. Importes mayores o iguales a 0, con hasta dos decimales.
    - `importe_neto`, `importe_exento`, `importe_iva` e `importe_percepciones` se copian del comprobante. El sistema no
      calcula el IVA por alícuota: solo controla las sumas anteriores. `importe_total` es mayor que 0.
    - `fecha_emision` no es posterior a la fecha de registro. `cae` (14 dígitos) y su vencimiento se copian del
      comprobante, si los tiene; el vencimiento se informa solo con el `cae`.
    - `punto_venta` va de 1 a 99999 y `numero`, de 1 a 99999999. La denominación del comprobante es el tipo, la letra,
      el punto de venta con al menos cuatro dígitos y el número con ocho: «FA-A 0001-00001234» en una factura y «NC-A
      0001-00001234» en una nota de crédito.
- `archivo`: PDF, JPG, PNG o WebP de hasta 10 MB, con las mismas reglas que el archivo del remito: se adjunta una sola
  vez, después de registrar el comprobante, y no se reemplaza.
- Registrador: el comprobante guarda el usuario de la sesión que lo registró.
- Proveedor: activo al registrar una factura. Las notas de crédito, las anulaciones y los pagos se registran también con
  el proveedor inactivo, para poder cerrar su cuenta.
- Líneas: de 1 a 200 por comprobante. En una factura, la cantidad es un entero mayor que 0 y cada línea de orden, o cada
  variante sin orden, figura una sola vez.
- Una factura corresponde a una sola orden: todas sus líneas con línea de orden son de la misma orden.
- Asociaciones de la factura, según qué documento llegó primero:
    - Si la factura llega antes que el remito, se asocia con su orden y consume sus líneas (sección `ORDEN_COMPRA`).
    - Si el remito llegó antes, se asocia con uno o más remitos del mismo proveedor y no consume la orden. Solo cubre
      los ítems de esos remitos que corresponden a su orden: una línea que no figura en ellos se rechaza. Cada remito
      asociado tiene al menos una línea en la factura.
    - La orden asociada (`ORDEN_COMPRA`) es la que consume. Una factura asociada con remitos no la tiene: su orden es la
      de las líneas de orden que cubre.
    - Orden que admite una factura: del mismo proveedor, en estado ENVIADA o PARCIALMENTE_RECIBIDA y con alguna línea con
      cantidad por consumir. Una variante que no figura en la orden supera la tolerancia de cantidad, igual que en el
      remito.
    - Precarga: desde la orden, cada línea con cantidad por consumir, con esa cantidad sin contar la tolerancia y el
      precio de la orden. Desde los remitos, cada ítem sin factura, con esa cantidad y el precio de su línea de orden.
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
    - Se recalcula también al cerrar una orden con faltante y al resolver una incidencia con ESPERAR_REPOSICION.
    - Orden de la imputación: en cada línea, las cantidades de los remitos cubren primero a las facturas IMPUTADAS y
      después a las demás, por orden de registro. Queda OBSERVADA la factura que excede, y no las registradas antes.
    - Servicios: la factura de una orden de servicios se imputa al registrarse, porque su cantidad ya se controló contra
      la orden. Una factura de servicios sin orden también.
    - Reposición: las unidades que un remito repone (liberadas por ESPERAR_REPOSICION en un remito anterior de la misma
      línea de orden) no se facturan de nuevo. La factura se imputa contra el primer remito por lo que declara, y el
      remito de reposición cuenta por lo que declara menos lo que repone. Lo que repone es, como máximo, lo liberado que
      falta reponer y, como mínimo, lo que la suma de los remitos excede a la `cantidad_solicitada`. Entre ambos valores,
      la línea se considera cubierta.
- `estado` de una factura:
    - PENDIENTE: registrada, con cantidades que todavía esperan su remito o su factura.
    - OBSERVADO: factura más de lo que puede llegar. Pasa cuando llegó después del remito y factura más que los remitos
      asociados, o cuando la línea de orden se cerró con faltante (RNS-OC-07) y lo facturado supera lo recibido, que se
      mide con la `cantidad_remito` de sus remitos, como el resto de la imputación. No se imputa, ni siquiera con
      permisos de gerente: se resuelve con una nota de crédito o anulando la factura.
    - IMPUTADO: todas sus líneas están cubiertas. Al imputarse se generan sus compromisos de pago.
    - ANULADO: no admite cambios. Una factura con algún compromiso pagado no se anula; al anularla se eliminan sus
      compromisos.
- Anulación de una factura (`compras:gestionar`). Además de no tener compromisos pagados:
    - No tiene notas de crédito vigentes: primero se anulan las notas, cada una con su control de saldo a favor.
    - No tiene remitos registrados contra ella, porque la mercadería ya recibida quedaría sin consumir la orden. En ese
      caso se corrige solo con notas de crédito. Los remitos que la propia factura invocó no la impiden.
- Anulación de una nota de crédito (`compras:gestionar`): solo si el saldo a favor disponible del proveedor es mayor o
  igual que su `importe_total`. Recalcula la imputación del grupo de su factura; si la factura ya está IMPUTADA, no
  cambia.
- Notas de crédito:
    - Referencian una factura del mismo proveedor, no anulada, con la misma letra. La suma de sus `importe_total` no
      supera el `importe_total` de la factura.
    - Una línea con cantidad descuenta unidades facturadas de su línea de orden, o de su variante sin orden, y cuenta
      para la imputación. Una línea con cantidad 0 ajusta solo el importe y su `subtotal` es ese importe; su
      `precio_unitario` es 0.
    - Una línea puede cubrir una incidencia resuelta con NOTA_CREDITO_PROVEEDOR de un remito asociado con la factura, de
      la misma línea de orden o variante. Se vincula con ella (`LINEA_RECEPCIÓN`), su cantidad no supera las unidades de
      la incidencia y no cuenta para la imputación: el remito declaró esas unidades y el descuento va al saldo a favor.
    - Cada línea corresponde a una línea de la factura. Las unidades acreditadas de una línea, sumadas las de todas sus
      notas vigentes, no superan las facturadas.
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
- Compromiso como título a pagar. Cada compromiso se identifica con la denominación de su factura y su cuota: «FA-A
  0001-00001234 · 2/3». El identificador se calcula y no se guarda. Tiene su ficha, figura en el listado de compromisos
  y su pago es su baja: un título pagado sale de los pendientes y queda para consulta.
- Vencimientos (CUU6.2). Un compromiso está «por vencer» si no tiene pago y vence entre la fecha actual y la cantidad de
  días de `dias_anticipacion_vencimientos`, inclusive (sección `CONFIGURACION_VENCIMIENTOS`). Está «vencido» según la
  regla anterior. Ninguno de los dos se guarda. Un compromiso EN_RECLAMO también vence, porque la mora sigue corriendo.
    - La agenda muestra los compromisos vencidos y por vencer agrupados por día de vencimiento, con el total de cada día.
    - El aviso dentro de la aplicación informa la cantidad de vencidos y por vencer a quien tiene `compras:gestionar`. No
      se envían correos electrónicos.
- Reclamo (RNS-CPG-06):
    - Lo abre y lo resuelve un usuario con el permiso `compras:gestionar`. Se abre sobre un compromiso PENDIENTE, con un
      motivo obligatorio, de hasta 500 caracteres, que se guarda en `motivo_reclamo`.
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
- Solo se paga un compromiso PENDIENTE, con el permiso `compras:gestionar`. Uno EN_RECLAMO no se paga hasta resolver el
  reclamo.
- `fecha_pago`: por defecto, la del día. No es futura ni anterior a la `fecha_emision` de la factura.
- `metodo_pago`: uno de los que acepta el proveedor (`PROVEEDOR.metodos_pago`).
- `numero_comprobante` y `numero_cuenta_bancaria`: hasta 50 caracteres. `observaciones`: opcional, hasta 1000.
- Registrador: el pago guarda el usuario de la sesión que lo registró.
- Un pago no se edita ni se anula.

## CUENTA_CORRIENTE_PROVEEDOR

**Reglas**

- Complementa RNS-CCP-01. `/saldo_a_favor` es la suma de las notas de crédito no anuladas del proveedor menos los
  `monto_saldo_a_favor` de sus pagos. `saldo_deudor` es la suma de los pendientes de sus compromisos menos el saldo a
  favor. Se calcula y no se guarda (sección `PROVEEDOR`).
- Complementa RNS-CPG-05. `interes_acumulado_mora` es la suma de los intereses por mora de las cuotas vencidas sin pago
  del proveedor, calculados a la fecha actual (sección `COMPROMISO_PAGO`). No se guarda.
- Se consulta con el permiso `compras:gestionar`. Informa los saldos, los compromisos agrupados por factura y los
  movimientos: facturas, notas de crédito y pagos no anulados, por fecha. Una factura sin imputar figura con su estado,
  pero no suma deuda: la deuda nace con sus compromisos.
- `antigedad_deuda_dias` son los días desde la `fecha_emision` de la factura más antigua con cuotas sin pago, y 0 sin
  deuda. `cantidad_comprobantes_vencidos` son las facturas con alguna cuota vencida sin pago. Ninguno se guarda.

## CONFIGURACION_VENCIMIENTOS

**Reglas**

- Registro único con `dias_anticipacion_vencimientos`: entero de 0 a 60, por defecto 7. Con 0, solo está por vencer lo que
  vence en el día. Se crea al arrancar y se edita en parámetros (`parametros:editar`). Lo consulta también quien tiene
  `compras:gestionar`.
- Es un registro propio y no un atributo de `TOLERANCIA_COMPRA`. Las tolerancias definen qué documentos requieren
  aprobación, se auditan por ese motivo y las consulta el formulario de producto; los días de anticipación solo definen
  cuándo se avisa un vencimiento y no cambian ninguna operación. Por lo mismo, no se audita.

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
  (`parametros:editar`). Lo consultan también quienes tienen `productos:leer`, porque el formulario de producto muestra
  las tolerancias generales.
- Se audita (sección `OBJETO_AUDITORIA`).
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
  fijos (sección `ROL`): el rol de referencia «Gerente» los recibe al crearse, y el administrador los asigna a otros roles.

## USUARIO

**Reglas**

- `nombre_usuario` y `email` son únicos, sin distinguir mayúsculas ni tildes (RNS-USU-03). El email se guarda en
  minúsculas.
- Contraseña de los empleados (RNS-USU-03): el administrador la define al dar de alta al usuario (8 a 72 caracteres) y
  puede restablecerla en cualquier momento. Los usuarios cliente (RNS-USU-02) quedan fuera hasta definir la sesión de
  cliente.
- Cambio de la propia contraseña: cada usuario la cambia desde su perfil con la contraseña actual, un código de
  verificación (sección `CODIGO_VERIFICACION`) y una contraseña nueva, distinta de la actual. El código se envía a su
  correo electrónico; quien activó la aplicación de autenticador puede usar en su lugar un código de la aplicación. El
  cambio se informa al usuario por correo electrónico.
- Al cambiar o restablecer una contraseña, las sesiones del usuario iniciadas antes dejan de ser válidas
  (`sesiones_validas_desde`). Quien cambia su propia contraseña conserva la sesión en curso.
- Verificación en dos pasos: es opcional y la decide cada usuario desde su perfil. Se activa con una aplicación de
  autenticador (códigos de 6 dígitos que cambian cada 30 segundos): el usuario ingresa su contraseña, registra en la
  aplicación la clave que el sistema le muestra como código QR y confirma con un código de la aplicación. Mientras está
  activa, el inicio de sesión exige, después de la contraseña, un código de la aplicación o, como alternativa, un código
  enviado al correo electrónico del usuario.
- Un código de la aplicación se acepta una sola vez (`autenticador_ultimo_paso`) y se admite el del intervalo anterior o
  el siguiente, por la diferencia de hora entre el teléfono y el servidor.
- La verificación en dos pasos se desactiva de dos maneras: el propio usuario, con su contraseña y un código (de la
  aplicación o del correo electrónico); o un usuario con `usuarios:administrar`, desde Usuarios y roles, para quien
  perdió el teléfono y no accede a su correo electrónico. En ambos casos se elimina la clave registrada.
- Atributos que el modelo de dominio no enumera: `secreto_autenticador` (clave de la aplicación de autenticador,
  guardada cifrada; nunca se devuelve en una consulta y se audita sin sus valores), `autenticador_activo_desde` (fecha
  de activación, nula si no está activa; una clave sin esta fecha es una activación sin confirmar),
  `autenticador_ultimo_paso` (último intervalo aceptado; no se audita) y `sesiones_validas_desde` (no se audita).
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

## CODIGO_VERIFICACION

Entidad que el modelo de dominio no enumera: código de un solo uso que el sistema envía al correo electrónico de un
usuario para confirmar una operación sobre su cuenta.

**Reglas**

- Atributos: usuario, `proposito` (`CAMBIO_CONTRASENA`, `INICIO_SESION` o `DESACTIVAR_AUTENTICADOR`), `hash_codigo`,
  `vence`, `intentos` y `usado`. El código no se guarda: solo su hash.
- El código tiene 6 dígitos, vence a los 10 minutos y se acepta una sola vez. Solo sirve para el propósito con el que
  se emitió.
- Un usuario tiene, como máximo, un código vigente por propósito: al emitir uno nuevo, el anterior deja de servir.
- Después de 5 intentos fallidos, el código deja de servir y se solicita otro.
- Entre dos envíos del mismo propósito a un usuario pasa, al menos, un minuto.
- Un código incorrecto, vencido, agotado o ya utilizado recibe la misma respuesta, sin indicar el motivo.
- No se audita y no tiene pantalla ni rutas propias: lo usan el inicio de sesión y el perfil del usuario.
- Correo electrónico: el sistema solo envía los códigos de verificación y el aviso de contraseña modificada. El servicio
  es configurable; sin un servidor de correo configurado, los mensajes no se envían y quedan en el registro del backend.
  El envío de comprobantes por correo electrónico sigue fuera del alcance (sección `COMPROBANTE`).

**Baja**

- Los códigos de un usuario se eliminan con él. El código nuevo de un propósito reemplaza al anterior.

## ROL

**Reglas**

- La autorización de cada endpoint verifica si el usuario tiene el permiso que la ruta exige, nunca el nombre del rol.
- `nombre` es único, sin distinguir mayúsculas ni tildes.
- `permisos` tiene al menos un código del catálogo de permisos del sistema.
- RNS-ROL-01 de la Entrega 3 enumera seis roles fijos. El sistema no los fija: cada rol tiene los permisos que le
  asigna el administrador.
- Roles de referencia: junto con el administrador inicial, es decir, solo en una base sin usuarios, el sistema crea los
  roles Gerente, Vendedor, Operario de depósito y Administrativo con los permisos de la tabla de referencia
  (arquitectura del frontend, sección 5.6). El gerente recibe todos los permisos del catálogo, incluidos los de
  compras. No se crea un rol cuyo nombre ya existe, y uno modificado o dado de baja no se vuelve a crear al reiniciar.
- Los perfiles de cliente de RNS-ROL-01 no tienen rol de referencia hasta que se defina la sesión de cliente.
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
  se guarda: se infiere de las cuotas vencidas sin pagar (RNS-CLI-05).
- La relación con `USUARIO` es opcional mientras no esté definida la sesión de cliente: el gerente da de alta clientes
  sin cuenta de acceso. Si se indica un usuario, debe existir, estar activo y no estar asociado con otro cliente
  mayorista. El formulario ofrece solo los usuarios que cumplen esa condición
  (`GET /api/clientes-mayoristas/usuarios-disponibles`, con `usuarios:administrar`).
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
- Atributo nuevo `condicion_iva`, con los valores de `COMPROBANTE.condicion_iva_receptor`: define la letra de la
  factura de sus ventas (sección `COMPROBANTE`) y se copia a cada venta del cliente (sección `VENTA`). Es obligatorio
  en el alta y en la edición. Un cliente cargado antes de que existiera el atributo no lo tiene: se completa al
  editarlo y, mientras falte, no se le registran ventas.
- Deuda, crédito disponible y suspensión se calculan al consultarlos y no se guardan (RNS-CLI-05 y RNS-CLI-07). El
  crédito disponible es `limite_credito` menos la deuda, con mínimo 0.
- Cuenta corriente (CUU7.3): informa el límite, la deuda, el crédito disponible, la suspensión y las cuotas impagas del
  cliente. Sus compras se consultan en el listado de ventas, filtrado por cliente.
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
  qué permisos a quién, y `TOLERANCIA_COMPRA`, que define qué documentos de compra requieren aprobación. Los eventos de
  negocio no se auditan (RNS-AUD-05).
- Reemplaza RNS-AUD-05 en la edición de una venta: los cambios que una edición hace en `VENTA`, `LINEA_VENTA` y `CUOTA` se
  auditan, uno por campo. El registro de la venta, su cobro, su facturación y su cancelación siguen sin auditarse.
- `id_entidad` no es una clave foránea: el registro se conserva aunque el auditado se elimine (baja física).
