# Mockups de referencia

Propuesta visual aprobada del ERP. Cubren los tipos de pantalla del sistema: cada feature se arma con uno de
estos patrones y con los componentes de `src/app/shared/ui` (ver `../design-system.md`, «Patrones de pantalla»).

| Archivo | Patrón | Referencia para |
| --- | --- | --- |
| `00-sistema-visual.png` | Fundamentos y componentes | Colores, tipografía, botones, campos, sellos, tablas y mensajes |
| `01-panel.png` | Tablero | Panel del día |
| `02-productos-listado.png` | Listado | Productos, stock, historial de ventas, órdenes de compra, proveedores, mayoristas |
| `03-producto-nuevo.png` | Formulario por pestañas | Alta y edición de cualquier entidad (`form-page`): pestañas por sección, campos compactos y barra de acciones fija al pie |
| `04-venta-detalle.png` | Detalle con columna lateral | Venta, orden de compra, pedido, cliente mayorista |
| `05-productos-movil.png` | Listado en teléfono | Comportamiento responsive de los listados |
| `06-auditoria-escritorio.png` | Listado con filtros | Auditoría: filtros por entidad, usuario, acción y fechas |
| `07-auditoria-telefono.png` | Listado en teléfono | Auditoría apilada como lista |
| `08-parametros-canales-escritorio.png` | Listado con pestañas de ruta | Parámetros: canales de venta |
| `09-parametros-medio-drawer-escritorio.png` | Drawer de edición | Edición de un medio de pago |
| `10-parametros-medios-telefono.png` | Listado en teléfono | Parámetros: medios de pago |
| `11-parametros-politica-escritorio.png` | Formulario de un registro | Parámetros: política de devolución |
| `12-stock-escritorio.png` | Listado con panel de detalle | Stock por variante: fila activa y panel lateral con existencias y últimos movimientos |
| `13-stock-ajuste.png` | Drawer de acción | Ajuste manual de stock por cantidad contada (CUU9.5) |
| `14-stock-perdida.png` | Drawer de acción con error | Pérdida que dejaría el stock negativo (RNS-MOV-02) |
| `15-stock-telefono.png` | Listado con detalle en teléfono | Listado apilado y detalle a pantalla completa |
| `16-formulario-telefono.png` | Formulario por pestañas en teléfono | Controles táctiles de 44 px y barra de acciones a todo el ancho |
| `17-formulario-pantalla-baja.png` | Formulario en una ventana baja | Barra fija superpuesta al formulario y espacio reservado para el último campo |
| `18-cliente-escritorio.png` | Formulario con pestañas solo en teléfono | Cliente mayorista: todas las secciones a la vista, en dos columnas de bloques |
| `19-cliente-tablet.png` | Formulario con pestañas solo en teléfono | Cliente mayorista en tablet: bloques apilados, sin pestañas |
| `20-cliente-telefono.png` | Formulario con pestañas solo en teléfono | Cliente mayorista en teléfono: tres pestañas, con errores y una sección con dos bloques |

## Advertencias

- Los datos son ilustrativos: no se copian como datos de prueba.
- La búsqueda global, las notificaciones y el bloque de usuario del menú lateral requieren API y autenticación;
  no se implementan hasta que existan.
- Pantallas sin mockup propio: venta en mostrador, recepción de mercadería, evaluación de devoluciones y tienda
  online. Requieren una propuesta visual antes de implementarse.
- Ante una diferencia entre un mockup y `../design-system.md`, rige el documento.
