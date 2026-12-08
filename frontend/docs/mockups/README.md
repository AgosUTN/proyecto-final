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

## Advertencias

- Los datos son ilustrativos: no se copian como datos de prueba.
- La búsqueda global, las notificaciones y el bloque de usuario del menú lateral requieren API y autenticación;
  no se implementan hasta que existan.
- Pantallas sin mockup propio: venta en mostrador, evaluación de devoluciones y tienda online. Requieren una propuesta
  visual antes de implementarse.
- Pantallas de compras que se arman con mockups existentes: listados de órdenes, recepciones y facturas (02); nota de
  crédito (44, con el tipo «Nota de crédito»); detalle de una recepción y resolución de sus incidencias (40 en solo
  lectura y drawer de acción 13); cuenta corriente del proveedor (26, con las cuotas agrupadas por factura) con
  registrar pago y reclamo en drawers de acción (13 y 14); tolerancias de compra en parámetros (11).
- Ante una diferencia entre un mockup y `../design-system.md`, rige el documento.
- 29 a 40 se armaron sobre la aplicación con datos simulados. El selector de referencia, la lista completa, la ficha
  en un modal y el modo lectura todavía no son componentes de `src/app/shared/ui`: se incorporan con la primera feature
  que los use.
