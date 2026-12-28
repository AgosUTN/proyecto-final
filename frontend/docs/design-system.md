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
- Lo fijo del contenido (barra de acciones) empieza en `--ancho-lateral-efectivo`, que el shell lleva a 0 al ocultar
  la navegación lateral y debajo de 960 px, y acompaña su transición.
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
  components/       estilos globales de los componentes compartidos (_reference.scss: selector de referencia,
                    lista completa y ficha en un modal; el modo lectura, en _form.scss; las líneas de un
                    documento, en _lines.scss)
```

Excepción acordada a la regla de estilos encapsulados de la arquitectura: los componentes de
`shared/ui` tienen sus estilos en `styles/components` (globales), por el presupuesto de 4 kB por
componente de `angular.json` y para que no existan dos versiones del mismo estilo. Las features y
el layout usan estilos encapsulados con su layout particular, siempre con tokens.

## Componentes (`src/app/shared/ui`)

| Componente                                                     | Uso                                                                                                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `[appBoton]`                                                   | `primario` · `secundario` · `terciario` · `peligro` · `neutro`; `tamanio`, `soloIcono`, `cargando`. Un solo primario por vista |
| `app-campo` + `[appInput]`                                     | Etiqueta, control, ayuda, error. El input toma id y aria del campo. `etiquetaOculta` deja la etiqueta solo para lectores de pantalla cuando el título del bloque ya nombra el campo (proveedores del producto). Lo marcado con `campo-accion` va junto a la etiqueta, a la derecha («Ver»). `valorLectura` reemplaza el control por la cifra formateada en solo lectura (`$150.000`, `36 %`); con `lecturaTexto`, el valor es un texto y se alinea a la izquierda (tipo de la orden de compra). Un `textarea` no se redimensiona: su alto (`rows`) es proporcional al largo de la columna (3 filas para 255 caracteres) |
| `app-autocompletar`                                            | Combobox con lista; el filtrado lo hace quien lo usa (`busqueda`). Compatible con formularios reactivos                       |
| `app-selector-referencia`                                      | Campo que elige un registro de otra entidad (mockups 29, 31, 34 y 38; sección «Referencias a otros registros»). Lleva su etiqueta. `FuenteReferencia`: nombre de la entidad, búsqueda, columnas, `noElegible`, `paginada` y clave de la `ficha`. Variantes `tamanio="sm"`, `etiquetaOculta`, `soloLectura` y `multiple` (chips, `maximo`). Valor: la clave del registro; `actual` informa el registro para mostrar su nombre. Filtros de la lista con `ng-template appFiltrosReferencia`, informados en `filtros` de la fuente; al cambiar un filtro, la lista vuelve a la primera página |
| `ListaReferencia`                                              | Lista completa del selector, en un modal (mockups 30, 31 y 38). La abre la lupa o «Abrir la lista completa»; no se usa sola |
| `FichasReferencia` + `app-ficha-modal`                         | Ficha de un registro en solo lectura en un modal (mockups 31 y 39): el formulario de la entidad en modo `ficha`. Las fichas las registra cada feature (arquitectura, sección 5.4) |
| `app-tabla`                                                    | Tabla única: columnas, orden, selección, fila activa (`activable`, `[(activa)]`), cargando, vacío, slots. `densidad="compacta"` para listados densos (filas de 36 px y menos relleno lateral). Con `grupoFila`, las filas consecutivas del mismo grupo van bajo una fila de grupo con sus templates `appCeldaGrupo` (producto y variantes). Las columnas `secundaria` no se muestran en teléfono, y las `ocultaEnTablet`, en tablet (de 640 a 959 px), para que la tabla entre en el ancho. En móvil se apila; con `enPares`, cada fila apilada ubica sus datos en dos columnas. Los filtros van en `.tabla-herramientas`; con `--pares`, de a dos por renglón en teléfono |
| `app-paginador`                                                | Paginación del servidor, en el slot `tabla-pie`                                                                               |
| `app-cabecera`                                                 | Filete + título + bajada + acciones. Abre todas las pantallas; `compacta` en los formularios                                                                 |
| `app-panel`                                                    | Superficie base; `variante="seccion"` para formularios                                                                        |
| `app-panel-detalle` + `.listado-detalle`                       | Detalle del registro activo junto a la tabla; bloques `.panel-detalle__seccion`. Debajo de 960 px, a pantalla completa      |
| `.detalle` + `.datos`                                         | Detalle de un registro: `.detalle__principal` y `.detalle__lateral`, con un `app-panel sinRelleno` por grupo de datos y sus pares en `dl.datos` (un `div` por par). El estado del grupo va como `app-sello` en `panel-acciones`. Debajo de 960 px la columna lateral pasa debajo. Con `.detalle--amplio`, para tablas anchas en la columna principal, pasa debajo desde 1280 px y sus paneles se ubican en dos columnas hasta 640 px. `.datos--en-linea` ubica la etiqueta y el valor en el mismo renglón |
| `app-cifras`                                                   | Indicadores tipográficos en una fila, no tarjetas                                                                             |
| `app-totales`                                                  | Totales de una operación: renglones (subtotal, descuentos, envío) y el total destacado, con una nota opcional. Los importes llegan formateados |
| `.lineas`                                                      | Líneas de un documento (mockups 34 a 37): `.lineas__tabla` con `.lineas__encabezado` y una `.lineas__fila` por línea, con las columnas en `--lineas-columnas`. Celdas `__numero`, `__cifra` (subtotal), `__quitar` y `__celda--ancha`; `__aviso` debajo de la línea; pie con `__agregar` y `__totales`. `.lineas__grupo` (`__grupo-titulo`, `__grupo-meta`) encabeza las líneas de otro registro, y `.lineas__fila--adv` marca la que requiere atención, con su aviso (recepción, mockup 41). Las etiquetas de los controles quedan para lectores de pantalla y, cuando el contenedor mide menos de 640 px, cada línea pasa a una tarjeta con sus etiquetas visibles (orden de compra, recepción) |
| `.linea-venta__*`                                              | Campos de una fila editable dentro de `app-tabla` compacta: `__cantidad`, `__precio`, `__descuento` y `__fecha` fijan su ancho; `__falta` y `__falta-texto` marcan una cantidad mayor que el stock disponible (mostrador, venta mayorista) |
| `app-atajos`, `app-tecla`                                      | Atajos de teclado de una pantalla operativa: `app-tecla` junto al control que acciona y `app-atajos` como leyenda. Los atiende la pantalla |
| `app-sello`                                                    | Estado con una de las cinco familias                                                                                          |
| `app-alerta`                                                   | Contexto en línea                                                                                                             |
| `app-menu-acciones`                                            | Botón «…» de cada fila con el menú del CDK; acciones por input, las destructivas con `peligro`. Va en `appAccionesFila`. Con `texto`, es un botón secundario con su nombre y una flecha («Agregar a integración», en la cabecera o en la acción masiva; `tamanio="sm"`). Cada acción admite `detalle` (segunda línea), `sello` (estado), `marcada` (casilla con check, para lo que ya está agregado) y `separada` (separador antes) |
| `app-barra-acciones`                                           | Fija al pie de la ventana y superpuesta al formulario, con espacio reservado debajo del último campo: aviso de campos a corregir, «Sección anterior/siguiente» y botones (Cancelar, secundaria, principal) |
| `app-secciones-formulario` + `app-seccion-formulario`          | Formulario por pestañas: una sección por pestaña, con campos con error, ✓ de sección completa o cantidad. Pestañas fijas bajo la barra superior. Con `pestanas="telefono"`, las pestañas solo aparecen debajo de 640 px: en escritorio y tablet las secciones se ven todas como bloques con su `titulo`; una sección `ancha` ocupa las dos columnas y una `columna` apila sus bloques en una celda. `distribucion="principal"` hace la primera columna más ancha (7 a 5). Lo marcado con `seccion-cabecera` va junto al título |
| `app-secciones-pagina` + `[appSeccionPagina]`                  | Pestañas de una página con varios paneles (detalle, punto de venta, ficha, perfil), solo en teléfono: en escritorio y tablet los paneles quedan todos a la vista. Cada panel indica su `seccion`; los de las demás siguen en el DOM, ocultos. La pestaña muestra la cantidad de elementos o de campos con error, y `irA` la activa |
| `.bloque-formulario`                                           | Bloque con título (`.bloque-formulario__cabecera`, `__titulo`) dentro de una sección; una sección sin `titulo` agrupa varios (dirección fiscal y de entrega). `__resumen` (sello y `__meta`) se ubica junto al título |
| `.formulario__valores`                                         | Valores vigentes de solo lectura como cifras (`__valor`, `__valor-nota`): precio, costo y margen del producto |
| `.formulario--lectura`                                         | Modo lectura del formulario (mockups 33 y 40): controles deshabilitados con fondo `--arena` y texto `--carbon-900`, sin asteriscos ni ayudas, y de las casillas solo las marcadas, con un check |
| `.grilla-campos`                                               | Grilla de campos de cuatro columnas (dos debajo de 960 px, una en teléfono), con `.ocupa-2`, `.ocupa-3` y `.ocupa-todo`. `--breves`, para campos cortos (una dirección, los datos fiscales): cuatro columnas también en tablet y dos en teléfono |
| `ToastService`                                                 | Confirma una acción repitiendo su verbo ("Crear producto" → "Producto creado.")                                               |
| `DialogoService`                                               | `confirmar()` para acciones difíciles de deshacer; `abrirDrawer()` con `app-drawer`; `abrirModal()` para un modal con un componente propio (lista completa, ficha), a pantalla completa en teléfono |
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
| Detalle | `04-venta-detalle.png`, `95-venta-detalle-envio-escritorio.png` a `97-venta-detalle-telefono.png`, `166`, `167` | `app-cabecera` con `app-sello` y las acciones del registro + `.detalle`: en la columna principal, `app-tabla` con el título en sus herramientas y `app-totales` al pie; en la lateral, paneles de datos (`dl.datos`) |
| Punto de venta | `50-mostrador-escritorio.png` a `54-mostrador-telefono.png`, `67-venta-mayorista-escritorio.png` a `71-venta-mayorista-telefono.png`, `90-redes-sociales-escritorio.png` a `94-redes-sociales-venta-registrada.png` | `app-cabecera compacta` + `app-tabla` compacta con el buscador de variantes en sus herramientas (`app-selector-referencia`, con la lista completa en un modal) y una línea editable por fila + panel de cobro con `app-totales`, `app-segmentado` y el botón principal con su `app-tecla`. El cobro con código QR abre un drawer con la imagen, el importe, el tiempo restante y las acciones «Cancelar cobro» y «Confirmar cobro». Debajo de 1280 px el cobro pasa debajo del ticket; en teléfono solo se consulta. La venta mayorista usa la misma tabla de líneas sobre la disposición `.detalle--amplio`, con una segunda tabla editable para las cuotas pactadas y los paneles de crédito y de venta en la columna lateral. La edición de una venta y el registro de una compra de la tienda (`162` a `169`) usan esa disposición con `app-barra-acciones`, y las cantidades y los precios registrados debajo de los que cambian. La venta por redes sociales usa esa misma disposición, con los paneles del comprador y de la entrega (`app-segmentado` y `.grilla-campos`) debajo de las líneas y el panel de cobro en la columna lateral |
| Nota de crédito | `175` a `188` | Disposición `.detalle--amplio` con `app-barra-acciones`: en la columna principal, `app-segmentado` con la clase de nota y una línea editable por producto, o los campos del ajuste; en la lateral, `app-totales`, los saldos del comprobante y el reintegro o las cuotas que se descuentan. En teléfono, dos pestañas |
| Teléfono | `05-productos-movil.png` | La tabla se apila como lista; acciones a 44 px |
| Selector de referencia | `29` a `31`, `38` | `app-selector-referencia`: autocompletado, lupa con la lista completa en un modal y «Ver» con la ficha en solo lectura (sección «Referencias a otros registros») |
| Ficha en solo lectura | `32`, `33`, `39`, `40`, `45` | El formulario de alta en modo lectura (`.formulario--lectura`), en su página (`:id/ver`) o en un modal desde «Ver» (`app-ficha-modal`; sección «Ver y solo lectura») |
| Cabecera, líneas y totales | `34` a `37`, `40` a `45` | Cabecera en `.grilla-campos`, una fila editable por línea que pasa a tarjetas y pie con totales y controles del documento (sección «Documentos con líneas») |

La columna lateral del detalle se arma con `.detalle`, `app-panel` y `dl.datos` (detalle de venta); las demás
pantallas de detalle reutilizan esas piezas. Las pestañas del formulario son `app-secciones-formulario` y la barra de
acciones, `app-barra-acciones`. El selector de referencia, la lista completa, la ficha en un modal y el modo lectura
están en `shared/ui`; la fila editable de líneas es `.lineas` (`styles/components/_lines.scss`).

## Desplazamiento

Cada pantalla muestra lo necesario para operar sin recorrerla: se reubican las secciones antes que agregar altura.

- **Escritorio y tablet:** los paneles breves van uno junto al otro (columna lateral; dos columnas en tablet) y no quedan
  mitades en blanco. Los campos cortos comparten renglón.
- **Teléfono:** una página con varios paneles usa `app-secciones-pagina`, y un formulario, `pestanas="telefono"`. La
  primera pestaña es la de la tarea principal; ante un error se activa la que lo contiene.
- **Listados:** `app-cabecera compacta`, `densidad="compacta"`, `enPares`, `.tabla-herramientas--pares` y 10 filas por
  página. En teléfono, las columnas `secundaria` no se muestran: se consultan en el detalle del registro.

## Referencias a otros registros

Mockups `29` a `31`, `38` y `39`.

- Todo campo que elige un registro de otra entidad, sea maestro o no, usa el selector de referencia. Los catálogos
  fijos y los enums (condición tributaria, provincia, estado de una línea) siguen como `select` o segmentado.
- Autocompletado: busca por código y por nombre (SKU o nombre, CUIT o razón social, número de orden) y muestra hasta
  cinco coincidencias, con lo escrito resaltado. Al pie, «Abrir la lista completa» con la cantidad total.
- Lupa dentro del control, a la derecha: abre la lista completa en un modal con búsqueda, filtros propios del
  formulario, grilla compacta con las columnas que identifican al registro y paginación del servidor cuando el maestro
  la necesita. Pie: resumen, Cancelar, Ver y Seleccionar. Doble clic o Enter eligen la fila; Escape cierra y el foco
  vuelve al campo. En teléfono ocupa la pantalla completa, como lista con «Ver» por fila.
- Solo se ofrecen registros activos y, si el formulario lo restringe, los que corresponden (las variantes de los
  productos del proveedor). Los que una regla del formulario impide elegir (una variante que ya está en la orden) se
  muestran deshabilitados, con un sello que dice por qué.
- «Ver» junto a la etiqueta, cuando hay un valor elegido y el usuario tiene permiso para ver esa entidad: abre la
  ficha del registro en solo lectura en un modal, sin salir del formulario ni perder lo cargado. Un solo nivel: dentro
  de esa ficha, las referencias no muestran «Ver».
- En una fila de líneas, el selector va en tamaño chico y con la etiqueta oculta; el campo muestra el nombre y debajo
  va el código.
- Una fuente de solo lectura, que nombra los registros asociados y abre su ficha sin buscarlos (las recepciones de una
  orden), se define con `fuenteDeConsulta`; la que busca entre registros ya cargados en la pantalla usa `buscarEnLista`.
- Con varios valores (proveedores del producto, órdenes de una recepción, remitos de una factura), cada elegido se
  agrega como chip debajo del campo. El nombre del chip abre la ficha del registro (con permiso) y la cruz lo quita.
- Solo lectura: sin lupa ni autocompletado; «Ver» se conserva. Con varios valores, solo los chips, sin la cruz.
- Si la sesión no puede consultar la entidad referida (la condición de pago habitual sin `compras:gestionar`), el campo
  queda en solo lectura con el valor actual y la ayuda lo explica.
- Implementación: `app-selector-referencia` con una `FuenteReferencia` de la feature; la lista completa y la ficha las
  abre el propio selector. Accesibilidad: patrón combobox ARIA; la lupa se anuncia como «Buscar en la lista completa
  de <entidad>»; en la lista, las flechas recorren las filas que se pueden elegir desde la búsqueda.

## Ver y solo lectura

Mockups `32`, `33`, `39`, `40` y `45`.

- En los listados de maestros, «Ver» es la primera acción del menú de fila, con el permiso del listado. Abre la ruta
  `:id/ver`; `:id` sigue siendo la edición.
- En los maestros que se editan en un drawer (condiciones de pago, medios de pago, canales de venta), «Ver» abre el
  mismo drawer en solo lectura, con «Cerrar» y, con permiso de edición, «Editar», que pasa ese drawer a la edición.
- La ficha en solo lectura es el mismo formulario de alta:
    - título con el nombre del registro y su sello de estado;
    - controles con fondo `--arena` y texto `--carbon-900`, no el aspecto deshabilitado;
    - sin asteriscos ni ayudas de carga; de las casillas, solo las marcadas;
    - montos y cifras con su formato, nunca el número crudo de un campo numérico;
    - barra con «Volver» y, con permiso de edición, «Editar <entidad>» como acción principal.
    - bajada breve con el dato que identifica al registro (CUIT, rol, código) y la indicación de solo lectura;
    - sin las acciones de carga: copiar datos, quitar, agregar filas, registrar vigencias o activar.
- Un formulario sin permiso de edición (producto sin `productos:editar`) se muestra igual.
- La ficha en un modal (mockups 31 y 39) muestra el formulario sin su cabecera ni su barra: encima, la entidad, el
  nombre y el sello; al pie, «Solo lectura. Para modificarlo, ir a <pantalla>.» y «Cerrar».
- Implementación: el `form-page` de la entidad con `modo` `lectura` o `ficha` y la clase `.formulario--lectura`; las
  cifras, con `valorLectura` de `app-campo` (arquitectura, sección 5.9).
- Los documentos emitidos (orden de compra, recepción, factura) no se editan: su vista es la ficha en solo lectura.
  Las acciones de negocio (cancelar, anular, registrar una nota de crédito) van en la cabecera solo si el estado las
  permite; si no, la bajada dice por qué.

## Documentos con líneas

Mockups `34` a `37` y `40` a `45`.

- Cabecera: los datos del documento en `.grilla-campos`. Lo que se copia de otro registro (condición de pago, interés
  por mora) se muestra en solo lectura, con su origen en la ayuda.
- Líneas: una fila editable por línea, con controles de 32 px y las etiquetas solo para lectores de pantalla; cuando
  no entran, pasan a tarjetas (como las variantes del producto). Las líneas pueden agruparse bajo una fila de grupo
  (las órdenes de una recepción). Las cifras derivadas (stock, desvío, subtotal) van alineadas a la derecha; los avisos
  de una línea, debajo de ella.
- Pie de las líneas: a la izquierda, «Agregar línea» y qué se puede agregar; a la derecha, los totales, con el total
  en `.t-cifra`, y los controles del documento (mínimo de compra, tolerancias, cuotas que va a generar).
- Un documento que supera una tolerancia muestra en la línea el máximo admitido, un aviso y el campo «Motivo de la
  aprobación», y la acción principal pasa a «Registrar con aprobación». Sin el permiso, el aviso lo explica y el
  documento no se registra.
- En teléfono, una pestaña por sección (`pestanas="telefono"`).
- Implementación: `.lineas` para la fila editable y las tarjetas, `app-selector-referencia` chico con la etiqueta
  oculta en cada fila y `app-totales` en el pie (orden de compra, `compras/ordenes`). La recepción
  (`inventario/recepciones`) agrega `.lineas__grupo` por orden, el menú de la línea («Dividir por estado», «Quitar
  línea») y, en lugar de totales en dinero, lo que entra al stock, lo que queda para resolver y lo pendiente.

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

- El menú lateral no usa íconos en sus opciones (mockups 223 a 226). Arriba, el buscador «Buscar en el menú», con la
  tecla `/` indicada a la derecha; debajo, las opciones frecuentes sin grupo (Inicio y Mostrador) y los grupos en orden
  alfabético, con sus opciones también en orden alfabético y sangradas bajo el nombre del grupo.
- Cada grupo se despliega o se pliega desde su nombre, con la flecha `chevron-derecha`, que gira al abrirse. El grupo
  de la página actual se abre al navegar; plegado, muestra un punto `--champagne-600` junto a su nombre.
- La opción activa lleva fondo `--superficie`, texto `--botella-700` y la marca champagne de 3 px a la izquierda.
- Mientras se busca, el menú muestra solo los resultados, con su grupo debajo y la coincidencia resaltada con
  `--champagne-300`, y la cantidad de coincidencias para lectores de pantalla.
- Un ítem puede llevar un aviso numérico a la derecha (`contador` del `NavItem`), en tono `error` o `adv`, con su
  descripción para lectores de pantalla. Sin registros que requieran atención, no se muestra. Un grupo plegado suma los
  avisos de sus opciones.
- La primera miga es el grupo de la feature, no navegable. Las migas siguientes salen de
  `data.breadcrumb` de cada ruta (`core/navigation/breadcrumbs.ts`): un texto o una función
  (`(r) => \`Venta ${r.data['venta'].numero}\``). La última miga es la página actual y no es navegable.
- En el detalle de un registro, la última miga lo nombra: «Venta V-00412», el nombre del producto, la razón social del
  cliente. La página lo informa con `nombrarMiga` al cargarlo; mientras tanto se muestra la etiqueta de la ruta.
- En una ficha en solo lectura (`:id/ver`), la última miga es el nombre del registro.
- En teléfono solo se muestran las dos últimas migas, sin separador antes de la primera.
- El título de la pestaña sale de `title` de cada ruta: «Productos | Champagne Florentina».
