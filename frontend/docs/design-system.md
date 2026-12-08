# Sistema de diseño "Parte comercial"

Fuente de verdad de la identidad visual del ERP de Bazar Champagne Florentina. Complementa a
[`arquitectura-frontend.md`](./arquitectura-frontend.md), que define cómo se construye el frontend;
este documento define cómo se ve. Los textos de interfaz siguen las reglas de `CLAUDE.md` (raíz).

- Guía viva con todos los componentes: `npm start` y abrir `/sistema` (solo en desarrollo); el formulario completo
  está en `/sistema/formulario`.
- Mockups de referencia por tipo de pantalla: [`docs/mockups/`](./mockups/README.md).

## Concepto

Cada pantalla se lee como el parte diario de una casa de comercio: un título, una oración que
dice cómo están las cosas (la _bajada_, con datos reales) y, debajo, los datos para actuar.
La bajada reemplaza a la grilla de tarjetas estadísticas.

**Una sola identidad.** Lo que cambia entre pantallas es la organización de la información,
nunca los colores, la tipografía ni los componentes. Una tabla de productos y una de clientes
son el mismo componente con distintas columnas.

## Color

| Token                                            | Uso                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| `--botella-700` `#22493D`                        | Primario: botones principales, enlaces, foco, sección activa        |
| `--botella-800/900`                              | Hover y presionado del primario                                     |
| `--botella-100` / `--botella-50`                 | Fila seleccionada / hover de fila y botón terciario                 |
| `--champagne-600` `#9C7C42`                      | Acento: filete del título, marca de sección activa. **Nunca texto** |
| `--vidrio`                                       | Fondo de la navegación lateral                                      |
| `--carbon-900/700/600/500`                       | Texto principal / bajadas / secundario / placeholders               |
| `--lienzo` / `--superficie` / `--arena`          | Fondo app / paneles y campos / encabezados de tabla y solo lectura  |
| `--borde` / `--borde-fuerte` / `--borde-control` | Separadores / bajo encabezados / campos y botones (3,4:1)           |

Estados: cinco familias para todas las máquinas de estado. El color dice qué hacer:

| Tono     | Significado       | Ejemplos                                            |
| -------- | ----------------- | --------------------------------------------------- |
| `exito`  | Terminado         | Pagada, Entregado, Activo, Autorizado               |
| `adv`    | Requiere atención | Stock bajo, Pago pendiente, Completada con faltante |
| `error`  | Problema          | No entregado, Cuota vencida, Rechazada              |
| `info`   | En curso          | Por despachar, Preparado, Emitida                   |
| `neutro` | Sin acción        | Borrador, Anulada, Discontinuado                    |

`marca` (`--botella-100`) se reserva para atributos del cliente, como "Mayorista".
Todo texto cumple 4,5:1 sobre su fondo.

## Tipografía

- **Newsreader** (serif editorial, eje óptico): títulos de página y de sección, bajadas, cifras destacadas.
- **IBM Plex Sans** 400/500/600: toda la interfaz operativa. Cifras tabulares.
- Alojadas en `public/fonts` (SIL OFL), subconjunto latin.
- Nunca mayúsculas sostenidas: etiquetas y encabezados en minúscula inicial.
- Cifras en tablas y campos: alineadas a la derecha, `tabular-nums` (clase `.num`, `appInput="num"`).

Estilos de texto: `.t-display`, `.t-titulo`, `.t-seccion`, `.t-bajada`, `.t-cifra`, `.t-panel`,
`.t-etiqueta`, `.t-peq`, `.t-sec`.

## Espacio, forma y movimiento

- Base 4 px: `--esp-1` (4) … `--esp-16` (64).
- Controles: 32 / 36 (estándar) / 44 (táctil). Los formularios (`.formulario`) usan 32 en escritorio y 44 en
  teléfono; listados y filtros, 36. Barra superior 56. Barra de acciones del formulario 64. Lateral 248. Contenido
  máx. 1280, también para los formularios.
- Radios: `xs` 2 (sellos), `sm` 4 (controles), `md` 6 (paneles). Nada más redondeado.
- Sombras solo en lo que flota (`--sombra-pop`: menús; `--sombra-overlay`: modales, drawers, toasts).
  Los paneles se separan con borde.
- Movimiento: 120 / 180 / 240 ms, una curva. Nada se anima solo; se respeta `prefers-reduced-motion`.
- Breakpoints (`@use 'mixins' as m; @include m.hasta(md)`): sm 640, md 960, lg 1280, xl 1600.

## Arquitectura de estilos

```
src/styles/
  _tokens.scss      variables CSS (:root) — única fuente de valores
  _mixins.scss      breakpoints y foco
  _fonts.scss       @font-face
  _base.scss        reset, tipografía base, foco, reduced-motion
  _utilities.scss   .t-*, .num, .sin-corte, .sr-only, .filete
  components/       estilos globales de los componentes compartidos
```

Excepción acordada a la regla de estilos encapsulados de la arquitectura: los componentes de
`shared/ui` tienen sus estilos en `styles/components` (globales), por el presupuesto de 4 kB por
componente de `angular.json` y para que no existan dos versiones del mismo estilo. Las features y
el layout usan estilos encapsulados con su layout particular, siempre con tokens.

## Componentes (`src/app/shared/ui`)

| Componente                                                     | Uso                                                                                                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `[appBoton]`                                                   | `primario` · `secundario` · `terciario` · `peligro` · `neutro`; `tamanio`, `soloIcono`, `cargando`. Un solo primario por vista |
| `app-campo` + `[appInput]`                                     | Etiqueta, control, ayuda, error. El input toma id y aria del campo. `etiquetaOculta` deja la etiqueta solo para lectores de pantalla cuando el título del bloque ya nombra el campo (proveedores del producto) |
| `app-autocompletar`                                            | Combobox con lista; el filtrado lo hace quien lo usa (`busqueda`). Compatible con formularios reactivos                       |
| `app-tabla`                                                    | Tabla única: columnas, orden, selección, fila activa (`activable`, `[(activa)]`), cargando, vacío, slots. `densidad="compacta"` para listados densos (filas de 36 px y menos relleno lateral). Con `grupoFila`, las filas consecutivas del mismo grupo van bajo una fila de grupo con sus templates `appCeldaGrupo` (producto y variantes). Las columnas `secundaria` no se muestran en teléfono. En móvil se apila |
| `app-paginador`                                                | Paginación del servidor, en el slot `tabla-pie`                                                                               |
| `app-cabecera`                                                 | Filete + título + bajada + acciones. Abre todas las pantallas; `compacta` en los formularios                                                                 |
| `app-panel`                                                    | Superficie base; `variante="seccion"` para formularios                                                                        |
| `app-panel-detalle` + `.listado-detalle`                       | Detalle del registro activo junto a la tabla; bloques `.panel-detalle__seccion`. Debajo de 960 px, a pantalla completa      |
| `.detalle` + `.datos`                                         | Detalle de un registro: `.detalle__principal` y `.detalle__lateral`, con un `app-panel sinRelleno` por grupo de datos y sus pares en `dl.datos` (un `div` por par). El estado del grupo va como `app-sello` en `panel-acciones`. Debajo de 960 px la columna lateral pasa debajo. Con `.detalle--amplio`, para tablas anchas en la columna principal, pasa debajo desde 1280 px y sus paneles se ubican en dos columnas hasta 960 px |
| `app-cifras`                                                   | Indicadores tipográficos en una fila, no tarjetas                                                                             |
| `app-totales`                                                  | Totales de una operación: renglones (subtotal, descuentos, envío) y el total destacado, con una nota opcional. Los importes llegan formateados |
| `.linea-venta__*`                                              | Campos de una fila editable dentro de `app-tabla` compacta: `__cantidad`, `__precio`, `__descuento` y `__fecha` fijan su ancho; `__falta` y `__falta-texto` marcan una cantidad mayor que el stock disponible (mostrador, venta mayorista) |
| `app-atajos`, `app-tecla`                                      | Atajos de teclado de una pantalla operativa: `app-tecla` junto al control que acciona y `app-atajos` como leyenda. Los atiende la pantalla |
| `app-sello`                                                    | Estado con una de las cinco familias                                                                                          |
| `app-alerta`                                                   | Contexto en línea                                                                                                             |
| `app-menu-acciones`                                            | Botón «…» de cada fila con el menú del CDK; acciones por input, las destructivas con `peligro`. Va en `appAccionesFila`       |
| `app-barra-acciones`                                           | Fija al pie de la ventana y superpuesta al formulario, con espacio reservado debajo del último campo: aviso de campos a corregir, «Sección anterior/siguiente» y botones (Cancelar, secundaria, principal) |
| `app-secciones-formulario` + `app-seccion-formulario`          | Formulario por pestañas: una sección por pestaña, con campos con error, ✓ de sección completa o cantidad. Pestañas fijas bajo la barra superior. Con `pestanas="telefono"`, las pestañas solo aparecen debajo de 640 px: en escritorio y tablet las secciones se ven todas como bloques con su `titulo`; una sección `ancha` ocupa las dos columnas y una `columna` apila sus bloques en una celda. `distribucion="principal"` hace la primera columna más ancha (7 a 5). Lo marcado con `seccion-cabecera` va junto al título |
| `.bloque-formulario`                                           | Bloque con título (`.bloque-formulario__cabecera`, `__titulo`) dentro de una sección; una sección sin `titulo` agrupa varios (dirección fiscal y de entrega). `__resumen` (sello y `__meta`) se ubica junto al título |
| `.formulario__valores`                                         | Valores vigentes de solo lectura como cifras (`__valor`, `__valor-nota`): precio, costo y margen del producto |
| `.grilla-campos`                                               | Grilla de campos de cuatro columnas (dos debajo de 960 px, una en teléfono), con `.ocupa-2`, `.ocupa-3` y `.ocupa-todo` |
| `ToastService`                                                 | Confirma una acción repitiendo su verbo ("Crear producto" → "Producto creado.")                                               |
| `DialogoService`                                               | `confirmar()` para acciones difíciles de deshacer; `abrirDrawer()` con `app-drawer`                                           |
| `app-estado-vacio`                                             | Invitación a actuar, no lamento                                                                                               |
| `app-pestanas`, `app-segmentado`, `app-chip-filtro`, `.filtro` | Filtros y vistas. Cada opción del segmentado puede llevar su cantidad, en tono `error` o `adv` (nivel de stock). Con `completo`, el segmentado ocupa todo el ancho (medio de pago del mostrador) |
| `app-icono`                                                    | Íconos lineales funcionales. Nunca decorativos                                                                                |
| `PaginaPendiente`                                              | Pantalla provisoria de una feature sin implementar (título y descripción desde `data` de la ruta)                             |

## Patrones de pantalla

| Patrón | Mockup | Composición |
| --- | --- | --- |
| Tablero | `01-panel.png` | `app-cabecera` + `app-cifras` + paneles en grilla + `app-tabla` |
| Listado | `02-productos-listado.png` | `app-cabecera` + `app-pestanas` + `app-tabla` (herramientas, masiva, `app-paginador`, `app-menu-acciones` por fila) |
| Listado con detalle | `26-stock-escritorio.png`, `27-stock-notebook.png`, `28-stock-telefono.png` | Listado con `app-tabla activable` compacta dentro de `.listado-detalle` + `app-panel-detalle` del registro activo; las acciones abren un drawer (`13`, `14`). En escritorio se abre con el detalle del primer registro. Si los registros pertenecen a otro (variantes de un producto), se agrupan bajo él |
| Formulario | `03-producto-nuevo.png`, `16-formulario-telefono.png`, `17-formulario-pantalla-baja.png` | `app-cabecera compacta` + `app-secciones-formulario` (con dos o más secciones; con una, una `.ficha`) + `.grilla-campos` + `app-barra-acciones`. Al guardar con errores, se muestra la primera sección con errores y se enfoca su primer campo |
| Formulario que entra en pantalla | `18-cliente-escritorio.png`, `19-cliente-tablet.png`, `20-cliente-telefono.png` | Formulario con `pestanas="telefono"`: en escritorio, bloques en dos columnas; en tablet, apilados; en teléfono, pestañas. Sin pestañas, la barra no muestra «Sección anterior/siguiente». Se usa en todos los formularios con secciones (proveedor, rol, cliente mayorista, producto), verificados en 1366 × 768. Para que entren se compacta: grilla de cuatro columnas, ayudas breves, filas editables |
| Formulario con columna principal | `21-producto-escritorio.png` a `25-producto-fotos.png` | Formulario con `pestanas="telefono"` y `distribucion="principal"`: datos generales a la izquierda, una sección `columna` con bloques breves a la derecha y una sección `ancha` con una fila editable por elemento (variantes), que pasa a tarjetas cuando no entra. Las fotos se administran en un drawer |
| Detalle | `04-venta-detalle.png`, `95-venta-detalle-envio-escritorio.png` a `97-venta-detalle-telefono.png` | `app-cabecera` con `app-sello` y las acciones del registro + `.detalle`: en la columna principal, `app-tabla` con el título en sus herramientas y `app-totales` al pie; en la lateral, paneles de datos (`dl.datos`) |
| Punto de venta | `50-mostrador-escritorio.png` a `54-mostrador-telefono.png`, `67-venta-mayorista-escritorio.png` a `71-venta-mayorista-telefono.png`, `90-redes-sociales-escritorio.png` a `94-redes-sociales-venta-registrada.png` | `app-cabecera compacta` + `app-tabla` compacta con el buscador en sus herramientas y una línea editable por fila + panel de cobro con `app-totales`, `app-segmentado` y el botón principal con su `app-tecla`. Debajo de 1280 px el cobro pasa debajo del ticket; en teléfono solo se consulta. La venta mayorista usa la misma tabla de líneas sobre la disposición `.detalle--amplio`, con una segunda tabla editable para las cuotas pactadas y los paneles de crédito y de venta en la columna lateral. La venta por redes sociales usa esa misma disposición, con el panel de entrega (`app-segmentado` y `.grilla-campos`) debajo de las líneas y el panel de cobro en la columna lateral |
| Teléfono | `05-productos-movil.png` | La tabla se apila como lista; acciones a 44 px |

La columna lateral del detalle se arma con `.detalle`, `app-panel` y `dl.datos` (detalle de venta); las demás
pantallas de detalle reutilizan esas piezas. Las pestañas del formulario son `app-secciones-formulario` y la barra de
acciones, `app-barra-acciones`.

## Formatos

- Montos y fechas en formato argentino (`es-AR`): `$1.284.600`, `14/11/2026`. Se resuelven con los
  pipes de `core/formatters` (arquitectura, sección 5.2), nunca con formato manual en la plantilla.
- Importe en un campo editable: con separador de miles y sin el signo de pesos, que va como prefijo del campo
  (`14.900`). En un formulario reactivo se resuelve con la directiva `appImporte` (`core/formatters/importe.directive.ts`),
  que entrega al control un número y normaliza el texto al salir del campo. En una fila editable se muestra con el pipe
  `importe` y se lee con `leerImporte` (`core/formatters/importe.ts`).
- CUIT con guiones: `20-12345678-6`, con el pipe `cuit`. La API lo guarda y lo devuelve con 11 dígitos.
- Cifras en tablas: alineadas a la derecha, `tabular-nums`. Cifras destacadas: `.t-cifra`.

## Rutas, menú y migas

Se definen en cada feature (`<feature>.feature.ts`, arquitectura 5.4). Lo visual que depende de eso:

- El menú lateral agrupa por `grupo` del `NavItem` y no usa íconos.
- La primera miga es el grupo de la feature, no navegable. Las migas siguientes salen de
  `data.breadcrumb` de cada ruta (`core/navigation/breadcrumbs.ts`): un texto o una función
  (`(r) => \`Venta ${r.data['venta'].numero}\``). La última miga es la página actual y no es navegable.
- En el detalle de un registro, la última miga lo nombra: «Venta V-00412», el nombre del producto, la razón social del
  cliente. La página lo informa con `nombrarMiga` al cargarlo; mientras tanto se muestra la etiqueta de la ruta.
- El título de la pestaña sale de `title` de cada ruta: «Productos | Champagne Florentina».
