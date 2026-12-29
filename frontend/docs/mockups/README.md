# Mockups de referencia

Propuesta visual aprobada del ERP. Cubren los tipos de pantalla del sistema: cada feature se arma con uno de
estos patrones y con los componentes de `src/app/shared/ui` (ver `../design-system.md`, «Patrones de pantalla»).

| Archivo | Patrón | Referencia para |
| --- | --- | --- |
| `00-sistema-visual.png` | Fundamentos y componentes | Colores, tipografía, botones, campos, sellos, tablas y mensajes |
| `01-panel.png` | Tablero | Panel del día |
| `02-productos-listado.png` | Listado | Productos, stock, historial de ventas, órdenes de compra, proveedores, mayoristas |
| `03-producto-nuevo.png` | Formulario por pestañas | Pestañas por sección, campos compactos y barra de acciones fija al pie. El formulario de producto pasó a 21 a 25 |
| `04-venta-detalle.png` | Detalle con columna lateral | Venta, orden de compra, pedido, cliente mayorista |
| `05-productos-movil.png` | Listado en teléfono | Comportamiento responsive de los listados |
| `06-auditoria-escritorio.png` | Listado con filtros | Auditoría: filtros por entidad, usuario, acción y fechas |
| `07-auditoria-telefono.png` | Listado en teléfono | Auditoría apilada como lista |
| `08-parametros-canales-escritorio.png` | Listado con pestañas de ruta | Parámetros: canales de venta |
| `09-parametros-medio-drawer-escritorio.png` | Drawer de edición | Edición de un medio de pago |
| `10-parametros-medios-telefono.png` | Listado en teléfono | Parámetros: medios de pago |
| `11-parametros-politica-escritorio.png` | Formulario de un registro | Parámetros: política de devolución |
| `12-stock-escritorio.png` | Listado con panel de detalle | Primera versión del stock por variante; la reemplazan 26 a 28 |
| `13-stock-ajuste.png` | Drawer de acción | Ajuste manual de stock por cantidad contada (CUU9.5) |
| `14-stock-perdida.png` | Drawer de acción con error | Pérdida que dejaría el stock negativo (RNS-MOV-02) |
| `15-stock-telefono.png` | Listado con detalle en teléfono | Primera versión del stock en teléfono; la reemplaza 28 |
| `16-formulario-telefono.png` | Formulario por pestañas en teléfono | Controles táctiles de 44 px y barra de acciones a todo el ancho |
| `17-formulario-pantalla-baja.png` | Formulario en una ventana baja | Barra fija superpuesta al formulario y espacio reservado para el último campo |
| `18-cliente-escritorio.png` | Formulario con pestañas solo en teléfono | Cliente mayorista: todas las secciones a la vista, en dos columnas de bloques |
| `19-cliente-tablet.png` | Formulario con pestañas solo en teléfono | Cliente mayorista en tablet: bloques apilados, sin pestañas |
| `20-cliente-telefono.png` | Formulario con pestañas solo en teléfono | Cliente mayorista en teléfono: tres pestañas, con errores y una sección con dos bloques |
| `21-producto-escritorio.png` | Formulario con columna principal | Producto en escritorio: datos generales, columna de precio y proveedores, y variantes con medidas, fotos y stock en una fila cada una |
| `22-producto-notebook.png` | Formulario con columna principal | Producto en una notebook de 1366 × 768: el formulario completo a la vista |
| `23-producto-tablet.png` | Formulario con columna principal | Producto en tablet: bloques apilados y variantes como tarjetas |
| `24-producto-telefono.png` | Formulario con pestañas solo en teléfono | Producto en teléfono: tres pestañas y variantes como tarjetas |
| `25-producto-fotos.png` | Drawer de acción | Fotos de una variante: agregar, ordenar y eliminar |
| `26-stock-escritorio.png` | Listado agrupado con detalle | Stock: filtro de nivel con cantidades, variantes agrupadas por producto y detalle compacto |
| `27-stock-notebook.png` | Listado agrupado con detalle | Stock en una notebook de 1366 × 768 |
| `28-stock-telefono.png` | Listado agrupado en teléfono | Stock apilado por producto, sin las columnas secundarias |
| `29-selector-autocompletar.png` | Selector de referencia | Campo que referencia a otro registro: autocompletado por código o nombre, lupa para la lista completa y «Ver» junto a la etiqueta cuando hay un valor elegido |
| `30-selector-lista-completa.png` | Selector de referencia: lista completa | Modal con búsqueda y grilla reducida del maestro, solo registros activos; Cancelar, Ver y Seleccionar |
| `31-selector-telefono.png` | Selector de referencia en teléfono | Autocompletado, lista completa a pantalla completa con «Ver» por fila y ficha en solo lectura |
| `32-proveedores-accion-ver.png` | Listado con acción Ver | Menú de cada fila: Ver, Editar y la baja. Rige para todos los listados de maestros |
| `33-proveedor-solo-lectura.png` | Ficha en solo lectura | El formulario de alta con los valores en solo lectura, sin ayudas de carga ni casillas sin marcar; «Editar» en la barra |
| `34-orden-compra-nueva.png` | Cabecera, líneas y totales | Orden de compra: cabecera con selectores de referencia, una fila editable por línea con su selector de variante y pie con los totales |
| `35-orden-compra-errores.png` | Cabecera, líneas y totales con errores | Errores por línea, mínimo de compra del proveedor no alcanzado y aviso en la barra |
| `36-orden-compra-notebook.png` | Cabecera, líneas y totales | Orden de compra en una notebook de 1366 × 768 |
| `37-orden-compra-telefono.png` | Cabecera, líneas y totales en teléfono | Pestañas Orden y Líneas; las líneas pasan a tarjetas |
| `38-orden-compra-seleccion-variante.png` | Selector de referencia en una línea | Lista completa de variantes con filtros; las que ya figuran en la orden no se pueden elegir |
| `39-orden-compra-ver-proveedor.png` | Ver desde un formulario | Ficha del proveedor en un modal, sin salir de la orden. Un solo nivel: desde la ficha no se abre otra |
| `40-orden-compra-solo-lectura.png` | Cabecera, líneas y totales en solo lectura | Orden emitida: condiciones copiadas, pedido, recibido y facturado por línea, y sus remitos y facturas |
| `41-recepcion-nueva.png` | Recepción de mercadería | Remito contra una o más órdenes: líneas agrupadas por orden, una por variante y estado, diferencias con el remito y resumen de lo que entra al stock y lo que queda para resolver |
| `42-recepcion-tolerancia.png` | Documento que supera una tolerancia | La línea indica el máximo que admite la orden; se registra con el permiso para aprobar tolerancias y un motivo |
| `43-recepcion-telefono.png` | Recepción en teléfono | Pestañas Remito y Líneas; tarjetas compactas y la variante dividida por estado |
| `44-factura-proveedor-nueva.png` | Factura de proveedor | Datos fiscales, asociación con la orden o los remitos, control de precio, cantidad y total contra la orden, importes fiscales y las cuotas que generará |
| `45-factura-proveedor-observada.png` | Documento observado | Imputación por línea contra el remito, la diferencia que la observa y las acciones para resolverla |
| `50-mostrador-escritorio.png` | Punto de venta | Venta en mostrador: búsqueda, líneas editables del ticket y panel de cobro con totales, medio de pago y comprobante |
| `51-mostrador-notebook.png` | Punto de venta | Mostrador en una notebook de 1366 × 768, con factura y datos del comprador: el cobro completo a la vista |
| `52-mostrador-cobro-rechazado.png` | Punto de venta con error | Venta pendiente con el cobro rechazado: otro medio de pago o cancelación (CUU1.2, camino 2.a) |
| `53-mostrador-tablet.png` | Punto de venta | Mostrador en tablet apaisada: el cobro pasa debajo del ticket, en dos columnas |
| `54-mostrador-telefono.png` | Consulta en teléfono | Mostrador en teléfono: solo consulta de precio y stock |
| `55-historial-escritorio.png` | Listado con filtros | Historial de ventas: filtros por estado, facturación, canal, medio de pago y fechas |
| `56-historial-telefono.png` | Listado en teléfono | Historial de ventas apilado como lista |
| `57-facturacion-comprobantes-escritorio.png` | Listado con pestañas de ruta | Facturación: comprobantes emitidos con su receptor, su venta y su autorización de ARCA (autorizado con su CAE, pendiente, rechazado con su motivo o sin autorización requerida) |
| `58-facturacion-pendientes-escritorio.png` | Listado con acción masiva | Facturación: ventas pendientes de facturación, con selección y emisión en lote |
| `59-facturacion-telefono.png` | Listado en teléfono | Comprobantes apilados como lista |
| `60-datos-fiscales-escritorio.png` | Formulario de un registro | Parámetros: datos fiscales del negocio |
| `61-datos-fiscales-telefono.png` | Formulario de un registro en teléfono | Datos fiscales en teléfono: dos campos por renglón y la acción a todo el ancho |
| `62-cuenta-corriente-escritorio.png` | Detalle con columna lateral | Ficha del cliente mayorista: cuotas pendientes de cobro, compras, crédito y datos fiscales |
| `63-cuenta-corriente-notebook.png` | Detalle con columna lateral | Ficha del cliente mayorista en una notebook de 1366 × 768 |
| `64-cuenta-corriente-tablet.png` | Detalle amplio | Ficha en tablet: las tablas a todo el ancho y los paneles debajo, en dos columnas |
| `65-cuenta-corriente-telefono.png` | Detalle en teléfono | Ficha en teléfono: una pestaña para las cuotas, las compras y el crédito |
| `66-cuenta-corriente-cobro.png` | Drawer de acción | Cobro total o parcial de una cuota (CUU7.5) |
| `67-venta-mayorista-escritorio.png` | Punto de venta sobre el detalle | Venta mayorista: líneas con precio específico y descuento, cuota según el plazo del cliente, crédito y totales con envío |
| `68-venta-mayorista-cuotas.png` | Punto de venta sobre el detalle | Venta mayorista con cuotas pactadas: importes, vencimientos y una cuota cobrada al registrar (RNS-CUO-08) |
| `69-venta-mayorista-credito.png` | Punto de venta con advertencia | Venta que supera el crédito disponible: autorización expresa antes de registrarla (RNS-CLI-03) |
| `70-venta-mayorista-tablet.png` | Punto de venta sobre el detalle | Venta mayorista en tablet: líneas y cuotas a todo el ancho, crédito y venta debajo |
| `71-venta-mayorista-telefono.png` | Punto de venta en teléfono | Venta mayorista en teléfono: una tarjeta por línea |
| `90-redes-sociales-escritorio.png` | Punto de venta sobre el detalle | Venta por redes sociales con envío a domicilio: líneas con la promoción vigente, destinatario, dirección y costo de envío, y cobro en la columna lateral |
| `91-redes-sociales-notebook.png` | Punto de venta sobre el detalle | Venta por redes sociales en una notebook de 1366 × 768, con envío a domicilio y datos del comprador |
| `92-redes-sociales-tablet.png` | Punto de venta sobre el detalle | Venta por redes sociales en tablet: líneas y entrega a todo el ancho, cobro debajo |
| `93-redes-sociales-telefono.png` | Punto de venta en teléfono | Venta por redes sociales en teléfono: pestaña Productos, con una tarjeta por línea |
| `94-redes-sociales-venta-registrada.png` | Punto de venta con confirmación | Venta registrada con envío pendiente de despacho: acceso al comprobante y a la venta |
| `95-venta-detalle-envio-escritorio.png` | Detalle con columna lateral | Venta por redes sociales: líneas, totales con envío, movimientos de stock, comprador, entrega y factura autorizada por ARCA con su CAE |
| `96-venta-detalle-rechazo-arca.png` | Detalle con columna lateral | Venta con una factura rechazada por ARCA: motivo informado y reintento de la autorización |
| `97-venta-detalle-telefono.png` | Detalle en teléfono | Detalle de venta en teléfono: los paneles repartidos en pestañas |
| `98-sesion-codigo-escritorio.png` | Inicio de sesión | Segundo paso del inicio de sesión: código de la aplicación de autenticador |
| `99-sesion-codigo-correo.png` | Inicio de sesión | Segundo paso con un código enviado por correo electrónico |
| `100-sesion-codigo-telefono.png` | Inicio de sesión en teléfono | Segundo paso del inicio de sesión en teléfono |
| `101-perfil-escritorio.png` | Detalle de un registro | Perfil: contraseña y verificación en dos pasos sin activar |
| `102-perfil-notebook.png` | Detalle de un registro | Perfil en una notebook de 1366 × 768 |
| `103-perfil-telefono.png` | Detalle en teléfono | Perfil en teléfono |
| `104-perfil-cambiar-contrasena.png` | Drawer de acción | Cambio de la propia contraseña: contraseña actual, nueva, repetición y código de verificación por correo electrónico |
| `105-perfil-activar-contrasena.png` | Drawer de acción | Activación de la verificación en dos pasos: confirmación con la contraseña |
| `106-perfil-activar-qr.png` | Drawer de acción | Activación de la verificación en dos pasos: código QR, clave para ingreso manual y código de la aplicación |
| `107-perfil-activar-qr-notebook.png` | Drawer de acción | Código QR de la activación en una notebook de 1366 × 768 |
| `108-perfil-activar-qr-telefono.png` | Drawer de acción en teléfono | Código QR de la activación en teléfono |
| `109-perfil-activa-escritorio.png` | Detalle de un registro | Perfil con la verificación en dos pasos activa |
| `110-perfil-activa-telefono.png` | Detalle en teléfono | Perfil con la verificación activa en teléfono |
| `111-perfil-activa-desactivar.png` | Drawer de acción | Desactivación de la verificación en dos pasos: contraseña y código |
| `112-perfil-activa-cambiar-contrasena.png` | Drawer de acción | Cambio de contraseña con la verificación activa: código de la aplicación o del correo electrónico |
| `113-usuarios-verificacion.png` | Listado con menú de acciones | Usuarios: columna de la verificación en dos pasos y su desactivación por un administrador |
| `114-usuarios-verificacion-telefono.png` | Listado en teléfono | Usuarios apilados como lista, con el estado de la verificación |
| `115-perfil-menu-alto.png` | Estructura | Menú lateral completo con el bloque del usuario fijo al pie, acceso al perfil |
| `116-perfil-menu-telefono.png` | Estructura en teléfono | Menú lateral como drawer en teléfono, con el bloque del usuario al pie |
| `117-parametros-tiendanube-escritorio.png` | Formulario de parámetros | Parámetros › Tiendanube: datos de la aplicación, dirección de redirección y tienda vinculada |
| `118-parametros-tiendanube-categorias.png` | Formulario de parámetros | Importación de las categorías de la tienda, con las creadas, las vinculadas y las omitidas con su motivo |
| `119-parametros-tiendanube-telefono.png` | Formulario en teléfono | Parámetros › Tiendanube en teléfono |
| `120-productos-tienda-listado.png` | Listado | Productos con la columna del estado de la publicación en Tiendanube |
| `121-productos-tienda-masiva.png` | Listado con acción masiva | Publicación en Tiendanube de los productos seleccionados, con el motivo de cada uno que no se publicó |
| `122-producto-tienda-publicado.png` | Formulario con columna principal | Bloque «Tienda online» del producto publicado, con la última sincronización y «Actualizar en la tienda» |
| `123-producto-tienda-error.png` | Formulario con columna principal | Producto cuya última solicitud a Tiendanube se rechazó, con el motivo informado |
| `124-producto-tienda-oculto.png` | Formulario con columna principal | Producto inactivo oculto en la tienda |
| `125-integraciones-tiendanube-escritorio.png` | Listado con estado | Configuración › Integraciones › Tiendanube: estado de la integración, filtros por estado con su cantidad y productos agregados |
| `126-integraciones-tiendanube-notebook.png` | Listado con estado | Integraciones en notebook (1366 × 768) |
| `127-integraciones-tiendanube-errores.png` | Listado con estado | Filtro «Con error», con el motivo de cada rechazo de Tiendanube |
| `128-integraciones-tiendanube-sin-enviar.png` | Listado con estado | Productos agregados que todavía no se enviaron, con «Actualizar seleccionados» |
| `129-integraciones-tiendanube-actualizar-todos.png` | Diálogo de confirmación | Confirmación de «Actualizar todos» |
| `130-integraciones-tiendanube-en-curso.png` | Listado con estado | Actualización en curso, con el avance del envío |
| `131-integraciones-tiendanube-sin-vincular.png` | Estado vacío | Integración sin la tienda vinculada, con «Configurar Tiendanube» |
| `132-integraciones-tiendanube-configuracion.png` | Formulario que entra en pantalla | Configuración de Tiendanube: aplicación, tienda y sincronización, en escritorio |
| `133-integraciones-tiendanube-verificacion.png` | Formulario que entra en pantalla | Resultado de la verificación de la tienda: desvinculados, corregidos y sin vínculo |
| `134-integraciones-tiendanube-telefono.png` | Teléfono | Integraciones en teléfono, con la tabla apilada |
| `135-producto-agregar-integracion.png` | Formulario con columna principal | Menú «Agregar a integración» de un producto sin agregar |
| `136-producto-agregado-a-tiendanube.png` | Formulario con columna principal | Producto recién agregado a Tiendanube, con la notificación y «Ir a Integraciones» |
| `137-producto-integraciones-menu.png` | Formulario con columna principal | Menú de un producto agregado: estado, fecha, «Ver en Integraciones» y «Quitar de Tiendanube» |
| `138-productos-agregar-integracion.png` | Listado con acción masiva | «Agregar a integración» de los productos seleccionados |
| `139-integraciones-precio-en-la-tienda.png` | Drawer de acción | Precio en la tienda: precio de venta o precio propio, con la diferencia |
| `140-integraciones-precio-en-la-tienda-telefono.png` | Drawer en teléfono | Precio en la tienda en teléfono |
| `141-integraciones-tiendanube-tablet.png` | Listado con estado | Integraciones en tablet |
| `142-integraciones-tiendanube-configuracion-telefono.png` | Formulario en teléfono | Configuración en teléfono: pestaña Sincronización |
| `143-integraciones-tiendanube-sin-sincronizacion.png` | Listado con estado | Integración vinculada con la sincronización automática desactivada |
| `144-integraciones-tiendanube-configuracion-telefono-aplicacion.png` | Formulario en teléfono | Configuración en teléfono: pestaña Aplicación |
| `145-integraciones-tiendanube-configuracion-telefono-tienda.png` | Formulario en teléfono | Configuración en teléfono: pestaña Tienda |
| `146-integraciones-tiendanube-configuracion-notebook.png` | Formulario que entra en pantalla | Configuración en notebook (1366 × 768) |
| `147-integraciones-tiendanube-configuracion-tablet.png` | Formulario que entra en pantalla | Configuración en tablet |
| `148-tiendanube-compras-escritorio.png` | Listado con estado | Integraciones › Tiendanube › Compras de la tienda: filtros por estado con su cantidad, comprador, entrega, medio de pago, venta registrada y estado con su motivo |
| `149-tiendanube-compras-notebook.png` | Listado con estado | Compras de la tienda en notebook (1366 × 768) |
| `150-tiendanube-compras-con-problema.png` | Listado con estado | Compras con problema: aviso y menú de la fila con «Reintentar» y «Descartar compra» |
| `151-tiendanube-compras-descartar.png` | Listado con estado | Confirmación para descartar una compra con problema |
| `152-tiendanube-compras-tablet.png` | Listado con estado | Compras de la tienda en tablet |
| `153-tiendanube-compras-telefono.png` | Teléfono | Compras de la tienda en teléfono |
| `154-tiendanube-compras-sin-importar.png` | Listado con estado | Importación de compras desactivada: invitación a configurarla |
| `155-tiendanube-productos-con-pestanas.png` | Listado con estado | Productos agregados con las secciones de Tiendanube |
| `156-tiendanube-configuracion-compras.png` | Formulario que entra en pantalla | Configuración con el bloque «Compras de la tienda» |
| `157-tiendanube-configuracion-sin-permiso.png` | Formulario que entra en pantalla | Tienda vinculada sin el permiso de lectura de órdenes |
| `158-tiendanube-configuracion-compras-telefono.png` | Formulario en teléfono | Configuración en teléfono: pestaña Sincronización con las compras de la tienda |
| `159-venta-tienda-online-escritorio.png` | Detalle | Venta de la tienda online: compra en Tiendanube, cobro en la tienda y movimientos automáticos, sin «Cancelar venta» |
| `160-venta-tienda-online-telefono.png` | Detalle | Venta de la tienda online en teléfono |
| `161-tiendanube-compras-importadas.png` | Listado con estado | Notificación del resultado de la importación de compras |
| `162-venta-editar-escritorio.png` | Punto de venta sobre el detalle | Edición de una venta no facturada: líneas con la cantidad registrada, comprador, medio de pago, motivo e importe a devolver |
| `163-venta-editar-notebook.png` | Punto de venta sobre el detalle | Edición de una venta en una notebook de 1366 × 768 |
| `164-venta-editar-tablet.png` | Punto de venta sobre el detalle | Edición de una venta en tablet |
| `165-venta-editar-telefono.png` | Punto de venta en teléfono | Edición de una venta en teléfono, con una pestaña por sección |
| `166-venta-editada-detalle.png` | Detalle con columna lateral | Venta editada: historial de cambios con su motivo y diferencia con lo cobrado |
| `167-venta-editada-detalle-telefono.png` | Detalle en teléfono | Pestaña Historial de una venta editada |
| `168-venta-mayorista-editar.png` | Punto de venta sobre el detalle | Edición de una venta mayorista: precios, cuotas impagas y crédito |
| `169-compra-completar-escritorio.png` | Punto de venta sobre el detalle | Registro como venta de una compra de la tienda con un producto sin vincular |
| `170-tiendanube-compras-completar.png` | Listado con estado | Menú de una compra con problema, con «Completar compra» |
| `171-mostrador-pendiente-de-pago.png` | Punto de venta | Aviso de una cantidad que incluye unidades de ventas pendientes de pago |
| `172-redes-sociales-telefono-entrega.png` | Punto de venta en teléfono | Pestaña Comprador y entrega de la venta por redes sociales |
| `173-venta-mayorista-editar-telefono.png` | Punto de venta en teléfono | Pestaña Cuotas de la edición de una venta mayorista |
| `174-compra-completar-telefono.png` | Punto de venta en teléfono | Registro de una compra de la tienda en teléfono |
| `175-nota-devolucion-escritorio.png` | Nota de crédito | Nota de crédito por la devolución de productos, en escritorio |
| `176-nota-devolucion-notebook.png` | Nota de crédito | Nota de crédito por la devolución de productos, en una notebook de 1366 × 768 |
| `177-nota-devolucion-tablet.png` | Nota de crédito | Nota de crédito por la devolución de productos, en tablet |
| `178-nota-devolucion-telefono.png` | Nota de crédito | Nota de crédito por la devolución de productos, en teléfono |
| `179-nota-devolucion-importe-telefono.png` | Nota de crédito | Pestaña Importe y reintegro de una devolución |
| `180-nota-ajuste-escritorio.png` | Nota de crédito | Nota de crédito por un descuento o ajuste, en escritorio |
| `181-nota-ajuste-notebook.png` | Nota de crédito | Nota de crédito por un descuento o ajuste, en una notebook de 1366 × 768 |
| `182-nota-ajuste-tablet.png` | Nota de crédito | Nota de crédito por un descuento o ajuste, en tablet |
| `183-nota-ajuste-telefono.png` | Nota de crédito | Nota de crédito por un descuento o ajuste, en teléfono |
| `184-nota-mayorista-escritorio.png` | Nota de crédito | Nota de crédito de una venta mayorista, con el descuento de sus cuotas, en escritorio |
| `185-nota-mayorista-notebook.png` | Nota de crédito | Nota de crédito de una venta mayorista, con el descuento de sus cuotas, en una notebook de 1366 × 768 |
| `186-nota-mayorista-tablet.png` | Nota de crédito | Nota de crédito de una venta mayorista, con el descuento de sus cuotas, en tablet |
| `187-nota-mayorista-telefono.png` | Nota de crédito | Nota de crédito de una venta mayorista, con el descuento de sus cuotas, en teléfono |
| `188-nota-mayorista-cuotas-telefono.png` | Nota de crédito | Pestaña Importe y cuotas de una venta mayorista |
| `189-venta-con-nota-escritorio.png` | Detalle con columna lateral | Venta con una devolución parcial: nota, saldo sin acreditar y reintegro, en escritorio |
| `190-venta-con-nota-notebook.png` | Detalle con columna lateral | Venta con una devolución parcial: nota, saldo sin acreditar y reintegro, en una notebook de 1366 × 768 |
| `191-venta-con-nota-tablet.png` | Detalle con columna lateral | Venta con una devolución parcial: nota, saldo sin acreditar y reintegro, en tablet |
| `192-venta-con-nota-telefono.png` | Detalle con columna lateral | Venta con una devolución parcial: nota, saldo sin acreditar y reintegro, en teléfono |
| `193-comprobantes-menu-escritorio.png` | Listado con estado | Menú de una factura autorizada, con «Emitir nota de crédito» |
| `194-mostrador-factura-escritorio.png` | Punto de venta | Mostrador con factura a un consumidor final, en escritorio |
| `195-mostrador-factura-notebook.png` | Punto de venta | Mostrador con factura a un consumidor final, en una notebook de 1366 × 768 |
| `196-mostrador-factura-tablet.png` | Punto de venta | Mostrador con factura a un consumidor final, en tablet |
| `197-mostrador-factura-a-escritorio.png` | Punto de venta | Mostrador con factura A y el domicilio comercial del comprador, en escritorio |
| `198-mostrador-factura-a-notebook.png` | Punto de venta | Mostrador con factura A y el domicilio comercial del comprador, en una notebook de 1366 × 768 |
| `199-mostrador-factura-a-tablet.png` | Punto de venta | Mostrador con factura A y el domicilio comercial del comprador, en tablet |
| `200-redes-sociales-factura-a-escritorio.png` | Punto de venta sobre el detalle | Venta por redes sociales con factura A y el domicilio comercial del comprador, en escritorio |
| `201-redes-sociales-factura-a-notebook.png` | Punto de venta sobre el detalle | Venta por redes sociales con factura A y el domicilio comercial del comprador, en una notebook de 1366 × 768 |
| `202-redes-sociales-factura-a-tablet.png` | Punto de venta sobre el detalle | Venta por redes sociales con factura A y el domicilio comercial del comprador, en tablet |
| `203-redes-sociales-factura-a-telefono.png` | Punto de venta sobre el detalle | Venta por redes sociales con factura A y el domicilio comercial del comprador, en teléfono |
| `204-pendientes-plazo-escritorio.png` | Listado con filtros | Pendientes de facturación con el plazo de cada venta, en escritorio |
| `205-pendientes-plazo-notebook.png` | Listado con filtros | Pendientes de facturación con el plazo de cada venta, en una notebook de 1366 × 768 |
| `206-pendientes-plazo-tablet.png` | Listado con filtros | Pendientes de facturación con el plazo de cada venta, en tablet |
| `207-pendientes-plazo-telefono.png` | Listado con filtros | Pendientes de facturación con el plazo de cada venta, en teléfono |
| `208-mayorista-cobros-escritorio.png` | Detalle con columna lateral | Ficha del cliente mayorista con sus cobros y recibos, en escritorio |
| `209-mayorista-cobros-notebook.png` | Detalle con columna lateral | Ficha del cliente mayorista con sus cobros y recibos, en una notebook de 1366 × 768 |
| `210-mayorista-cobros-tablet.png` | Detalle con columna lateral | Ficha del cliente mayorista con sus cobros y recibos, en tablet |
| `211-mayorista-cobros-telefono.png` | Detalle con columna lateral | Ficha del cliente mayorista con sus cobros y recibos, en teléfono |
| `212-mayorista-registrar-cobro-escritorio.png` | Drawer de acción | Cobro de una cuota con su medio de pago y su recibo, en escritorio |
| `213-mayorista-registrar-cobro-notebook.png` | Drawer de acción | Cobro de una cuota con su medio de pago y su recibo, en una notebook de 1366 × 768 |
| `214-mayorista-registrar-cobro-tablet.png` | Drawer de acción | Cobro de una cuota con su medio de pago y su recibo, en tablet |
| `215-mayorista-registrar-cobro-telefono.png` | Drawer de acción | Cobro de una cuota con su medio de pago y su recibo, en teléfono |
| `216-politica-devolucion-escritorio.png` | Formulario de un registro | Política de devolución: plazo en el local y a distancia, en escritorio |
| `217-politica-devolucion-notebook.png` | Formulario de un registro | Política de devolución: plazo en el local y a distancia, en una notebook de 1366 × 768 |
| `218-politica-devolucion-tablet.png` | Formulario de un registro | Política de devolución: plazo en el local y a distancia, en tablet |
| `219-politica-devolucion-telefono.png` | Formulario de un registro | Política de devolución: plazo en el local y a distancia, en teléfono |
| `220-pdf-nota-de-credito-parcial.png` | Documento | Archivo de una nota de crédito parcial |
| `221-pdf-factura-b-80mm.png` | Documento | Factura B en tira de 80 mm |
| `222-pdf-recibo.png` | Documento | Recibo de un cobro |
| `223-menu-grupos-escritorio.png` | Navegación | Menú lateral con las opciones frecuentes, los grupos en orden alfabético y el grupo de la página actual desplegado, en escritorio |
| `224-menu-busqueda-escritorio.png` | Navegación | Búsqueda en el menú sin distinguir acentos, con el grupo de cada opción y la coincidencia resaltada, en escritorio |
| `225-menu-grupos-notebook.png` | Navegación | Menú lateral con los grupos plegados y el aviso sumado de un grupo cerrado, en una notebook de 1366 × 768 |
| `226-menu-telefono.png` | Navegación | Menú lateral en el drawer de teléfono |
| `227-historial-tienda-online.png` | Listado con filtros | Historial de ventas, pestaña Tienda online: las ventas que ingresaron desde Tiendanube |
| `228-catalogo-tienda-online.png` | Listado con filtros | Catálogo › Tienda online: los productos agregados a Tiendanube con su precio y su estado |
| `229-configuracion-integraciones.png` | Formulario de un registro | Configuración › Integraciones: aplicación, tienda y sincronización de Tiendanube |
| `230-nueva-venta-mayorista.png` | Formulario de un registro | Nueva venta a un cliente mayorista, con su condición frente al IVA, su crédito y sus cuotas vencidas |
| `231-nueva-venta-redes.png` | Formulario de un registro | Nueva venta por redes sociales |
| `232-pedido-tienda-informado.png` | Detalle con columna lateral | Pedido de la tienda online despachado, con lo informado a Tiendanube |
| `233-pedido-tienda-despacho.png` | Drawer de acción | Despacho de un pedido de la tienda: el código de seguimiento se informa a Tiendanube |
| `234-pedido-tienda-no-informado.png` | Detalle con columna lateral | Aviso a Tiendanube que no se concretó, con «Reintentar ahora» |
| `235-venta-tienda-retiro-pendiente.png` | Detalle con columna lateral | Venta de la tienda para retirar en el local, por preparar |
| `236-venta-tienda-retiro-lista.png` | Detalle con columna lateral | Venta de la tienda lista para retirar, con «Registrar retiro» |
| `237-historial-tienda-online-entregas.png` | Listado con filtros | Ventas de la tienda con el paso de la entrega debajo de su forma |
| `238-configuracion-envios-sin-permiso.png` | Formulario de un registro | Configuración de Tiendanube: envíos de la tienda sin el permiso |
| `239-pedido-tienda-telefono.png` | Detalle en teléfono | Pedido de la tienda despachado, con la tienda online primero |

## Advertencias

- Los datos son ilustrativos: no se copian como datos de prueba.
- La búsqueda global, las notificaciones y el bloque de usuario del menú lateral requieren API y autenticación;
  no se implementan hasta que existan.
- Pantalla sin mockup propio: evaluación de devoluciones. Requiere una propuesta visual antes de implementarse.
- Los mockups 50 a 54 son la propuesta visual del mostrador, armada con los estilos del sistema. Aprobada el
  08/12/2026.
- Los mockups 55 a 71 y 90 a 124 son capturas de las pantallas implementadas, con datos ilustrativos servidos por una
  API simulada. Los mockups 55 a 65, 67, 70, 71, 90 a 93, 95, 97 y 101 a 103 se actualizaron con la disposición que
  reduce el desplazamiento (`../design-system.md`, «Desplazamiento»).
- Los mockups 162 a 174 son capturas de las pantallas implementadas, sobre la propuesta visual de la edición de ventas
  aprobada el 12/12/2026.
- Los mockups 175 a 219 son capturas de las pantallas implementadas, sobre la propuesta visual de la reglamentación de
  ventas aprobada el 13/12/2026. Los mockups 220 a 222 son la propuesta de sus documentos.
- En los mockups 68, 69, 96, 109, 110 y 148 a 161, la disposición de los paneles y la cantidad de filas son las
  anteriores a esa actualización.
- Los mockups 125 a 147 son la propuesta visual de Configuración › Integraciones, aprobada el 12/12/2026. Reemplazan a
  117 a 119 (Parámetros › Tiendanube) y a los bloques «Tienda online» del producto de 121 a 124, que se conservan como
  registro de la primera versión.
- Los mockups 148 a 161 son la propuesta visual de las compras de la tienda online, aprobada el 12/12/2026.
- Los mockups 223 a 231 son la propuesta de la navegación aprobada el 28/12/2026: menú con grupos desplegables y
  buscador, y las pantallas que cambian de lugar. Las compras de la tienda (148 a 161) pasan a la pestaña Tienda online
  del historial de ventas (227); los productos agregados (125 a 131), a Catálogo › Tienda online (228), e Integraciones
  queda con la configuración (229). En los mockups anteriores, el menú y las pestañas de Integraciones son los de antes
  de ese cambio.
- Los mockups 232 a 239 son el seguimiento del envío en Tiendanube aprobado el 29/12/2026: los avisos de la
  preparación, el despacho y la entrega del pedido de la tienda, y el retiro en el local de la venta de la tienda.
- Los números 72 a 89 quedan libres para las pantallas de los módulos pendientes.
- Pantallas de compras que se arman con mockups existentes: listados de órdenes, recepciones y facturas (02); nota de
  crédito (44, con el tipo «Nota de crédito»); órdenes por recibir en la lista completa del selector de una recepción
  (02); detalle de una recepción (40 en solo lectura) y resolución de sus incidencias (drawer de acción 13); bandeja
  de incidencias de recepción (02, con las filas de grupo del 41 y el drawer del 13); cuenta corriente del proveedor
  (26, con las cuotas agrupadas por factura) con registrar pago y reclamo en drawers de acción (13 y 14); tolerancias
  de compra en parámetros (11).
- Ante una diferencia entre un mockup y `../design-system.md`, rige el documento.
- 29 a 40 se armaron sobre la aplicación con datos simulados. El selector de referencia, la lista completa, la ficha
  en un modal y el modo lectura ya son componentes de `src/app/shared/ui` (`../design-system.md`, «Componentes»); la
  fila editable de líneas se incorpora con la orden de compra.
