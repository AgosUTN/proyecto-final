# Arquitectura del frontend — Champagne Florentina

Documento de referencia para todo el equipo de desarrollo. Define cómo se construye el frontend Angular del
sistema de gestión: estructura, reglas de dependencia, manejo de datos, seguridad, interfaz y convenciones.

Toda decisión que se aparte de este documento se discute primero y, si se aprueba, se actualiza acá antes de
implementarla.

| Dato | Valor |
|---|---|
| Versión | 1.8 — 29/12/2026 (seguimiento del envío y retiro en el local de las compras de la tienda online; 1.7: navegación: grupos en orden alfabético y desplegables, buscador del menú, opción activa por prefijo, Nueva venta, ventas de la tienda en el historial y Catálogo › Tienda online) |
| Framework | Angular 22 (standalone, zoneless, signals) |
| Guía visual obligatoria | [`design-system.md`](./design-system.md) y mockups de [`docs/mockups/`](./mockups/README.md) |
| Referencia analizada | [AgosUTN/App-web](https://github.com/AgosUTN/App-web) (`Front_V2`, Angular 21) |
| Fuentes funcionales | Entrega 1, Entrega 2 y Etapa 3 del proyecto final |

---

## Índice

1. [Contexto del proyecto](#1-contexto-del-proyecto)
2. [Análisis de la referencia (App-web)](#2-análisis-de-la-referencia-app-web)
3. [Qué se conserva de la referencia](#3-qué-se-conserva-de-la-referencia)
4. [Mejoras incorporadas](#4-mejoras-incorporadas)
5. [Arquitectura propuesta](#5-arquitectura-propuesta)
6. [Features del sistema](#6-features-del-sistema)
7. [Plantilla de una feature](#7-plantilla-de-una-feature)
8. [Convenciones](#8-convenciones)
9. [Testing](#9-testing)
10. [Inconsistencias detectadas en la documentación](#10-inconsistencias-detectadas-en-la-documentación)
11. [Referencias](#11-referencias)

---

## 1. Contexto del proyecto

### 1.1 Negocio

Champagne Florentina es un bazar con 30 años de trayectoria, local céntrico, venta por Mercado Libre y redes
sociales, y control de stock en papel. Los problemas que el sistema resuelve (Entrega 1):

- **Stock desactualizado entre canales:** se venden productos que ya no existen o se rechazan ventas con stock.
- **Compras intuitivas:** capital inmovilizado en productos sin rotación y quiebres en productos clave.
- **Vencimientos con proveedores** gestionados a mano, con intereses por mora.
- **Sin datos históricos** para decidir.

### 1.2 Stack

| Capa | Tecnología |
|---|---|
| Frontend ERP | Angular 22 |
| API de negocio | Node.js + Express + MikroORM (`backend/`) |
| API de ciencia de datos | FastAPI (`ds-api/`) |
| Base de datos | MySQL 8.4 |
| Infraestructura | Docker Compose; build de producción del frontend servido por nginx |
| Autenticación | JWT en cookie httpOnly |

### 1.3 Alcance de esta entrega

**El modelo de dominio completo** ([`docs/modelo-dominio.md`](../../docs/modelo-dominio.md)) **y las integraciones
externas que figuran en la tabla.** Mercado Pago se detalla en la sección 5.13.

| Módulo | Casos de uso (Etapa 3) |
|---|---|
| Seguridad: usuarios, roles, acceso de empleados y clientes | — |
| Catálogo: categorías, productos, variantes, precios, descuentos | CUU9.1 a 9.5 |
| Stock: consulta, movimientos, ajustes, sin rotación | CUU1.1, CUU9.5, CUU8.1, CUU8.2 |
| Ventas: mostrador, redes sociales, mayoristas, cuotas, comprobantes | CUU1.1 a 1.3, CUU12.1, CUU7.1 a 7.5 |
| Tienda online en Tiendanube: publicación del catálogo, el precio y el stock | CUU2.1 |
| Cuenta del cliente | CUU2.3 |
| Pedidos y envíos | CUU2.2 |
| Compras: órdenes, recepción, compromisos y pagos a proveedores | CUU4.1 a 4.4, CUU5.1 a 5.3, CUU6.1 a 6.3 |
| Devoluciones | CUU10.1 a 10.4 |
| Dashboard, pronóstico de demanda (`ds-api`), auditoría, reportes | CUU11.1, CUU11.2 |
| Cobro y reintegro con Mercado Pago | CUU1.2, CUU2.1, CUU10.3 |
| Publicación y ventas en Mercado Libre | — |
| Facturación electrónica con ARCA | — |
| Envíos con Andreani | CUU2.2 |

Integraciones externas dentro del alcance: Mercado Pago (sección 5.13), Mercado Libre, Tiendanube, ARCA y Andreani. Mientras
una integración no esté implementada, su función se resuelve dentro del sistema (seguimiento de envíos manual) y las
pantallas quedan preparadas para mostrar sus datos: canal Mercado Libre en las ventas, operador y seguimiento en los
pedidos. La autorización de comprobantes ante ARCA está implementada: el backend la resuelve con un servicio simulado
o con los servicios web de ARCA, según su configuración (convenciones de la API, sección 7.11), y las pantallas no
cambian entre uno y otro.

La tienda online es Tiendanube, el canal `ECOMMERCE_PROPIO` (decisiones de implementación, `PUBLICACION_TIENDANUBE`):
el sistema publica el catálogo, el precio y el stock, y no tiene una tienda propia con rutas públicas. La conexión de
la tienda y la publicación se resuelven con un servicio simulado o con la API de Tiendanube, según la configuración del
backend (convenciones de la API, sección 7.12).

Fuera de alcance: OCR, envío de comprobantes y avisos por correo electrónico, y chatbot. Sus funciones se
resuelven dentro del sistema: documentos cargados a mano y avisos visibles en la aplicación. El correo electrónico se
usa solo para la seguridad de la cuenta: los códigos de verificación y el aviso de contraseña modificada (sección 5.6).

### 1.4 Roles

Los roles no son fijos: el administrador los crea con un nombre y los permisos que elige (modelo de dominio, `ROL`).
El frontend solo conoce el catálogo de permisos (`core/auth/permisos.ts`) y los permisos del usuario, que llegan en
`/api/auth/me`.

Los perfiles de RNS-ROL-01 (Etapa 3) sirven de referencia para configurar los roles iniciales:

| Perfil | Descripción |
|---|---|
| Gerente | Acceso total, autoriza operaciones especiales, consulta reportes |
| Vendedor | Registra ventas, modifica precios puntuales, sin acceso a finanzas |
| Operario de depósito | Stock, recepción, movimientos, preparación y despacho de pedidos |
| Administrativo | Compras, pagos, documentos, reportes operacionales |
| Cliente minorista | Consulta el estado de sus pedidos (fuera del alcance actual) |
| Cliente mayorista | Consulta historial, pagos pendientes y crédito (fuera del alcance actual) |

La configuración de permisos sugerida para cada perfil está en la sección 5.6.

### 1.5 Reglas de negocio que impactan en la interfaz

| Regla | Efecto en el frontend |
|---|---|
| RNS-STK-01/02 | Un producto tiene al menos una variante y exactamente una principal; la primera creada es la principal |
| RNS-STK-03 | La variante principal no se activa sin al menos una foto: el formulario lo indica y bloquea la activación |
| RNS-STK-07/08 | Atributos de variante: solo Tamaño, Color y Material, todos opcionales |
| RNS-STK-11 a 14 | El SKU de la variante lo genera el sistema; se muestra como dato de solo lectura |
| RNS-STK-15/16/18 | Precio y costo se definen por producto, con fecha de vigencia e historial consultable |
| RNS-MOV-02 | El stock nunca es negativo: el ajuste manual valida antes de enviar y muestra el rechazo del backend |
| RNS-MOV-03 | El ajuste manual exige motivo |
| RNS-VENTA-05 | Estados de venta con `<app-sello>` y su familia de color (design-system.md, «Color»); transiciones solo las permitidas |
| RNS-VENTA-07/10/11 | Los totales y precios de una venta registrada son de solo lectura |
| RNS-MPG-01 | Medios de pago: efectivo, débito, crédito y transferencia |

---

## 2. Análisis de la referencia (App-web)

### 2.1 Estructura

```
Front_V2/src/app/
├─ core/        layout (sidenav, toolbar, breadcrumb), guards, interceptors,
│               servicios singleton (auth, caché, socket, menú, viewport), login y páginas de error
├─ shared/      clases base (BaseCrudService, BasePagedComponent), confirm dialog,
│               directivas, validadores, modelos de respuesta, constantes
└─ features/<entidad>/
   ├─ components/  create · read · update · readDialog
   ├─ models/      DTOs por caso de uso (Create, Read, Update, Table, Detail)
   └─ services/    <entidad>-service.ts extends BaseCrudService
```

### 2.2 Flujo de una petición

```
Componente ──► XService extends BaseCrudService<Create, Read, Update, Table>
                 │
                 ▼
            HttpClient ──► CredentialsInterceptor ──► ErrorInterceptor ──► CacheInterceptor ──► API
                                (withCredentials)       (status + code)      (GET paginados)
```

### 2.3 Piezas destacadas

- **`BasePagedComponent`:** paginación, orden y filtro del lado del servidor, con filas esqueleto mientras carga.
- **Metadatos en las rutas:** `data: { breadcrumb, rol, crud }` alimenta las migas, el guard y la caché.
- **Caché HTTP en memoria** invalidada al navegar a otro CRUD y por eventos de socket.io emitidos por la API.
- **DTOs separados por caso de uso** en lugar de un modelo único por entidad.
- **Vista mobile** con tarjetas y **stepper** para el préstamo de varios libros.

---

## 3. Qué se conserva de la referencia

| Práctica | Motivo |
|---|---|
| División `core` / `shared` / `features` | Separa lo global, lo reutilizable y el negocio |
| Servicio CRUD genérico y tipado | Evita repetir las operaciones básicas por entidad |
| DTOs por caso de uso | Cada pantalla recibe solo lo que usa |
| Manejo de errores HTTP en un interceptor | Un único punto para el tratamiento transversal |
| JWT en cookie httpOnly (`withCredentials`) | El token no es accesible desde JavaScript |
| Filas esqueleto durante la carga | `app-tabla` en estado `cargando` |

---

## 4. Mejoras incorporadas

Cada mejora cita el archivo de App-web que la motiva.

| # | Problema en App-web | Evidencia | Mejora adoptada |
|---|---|---|---|
| 1 | Todas las rutas importan sus componentes de forma directa: un solo paquete y un único archivo de rutas | `app.routes.ts` | Cada feature define `<feature>.routes.ts` y se carga con `loadChildren` |
| 2 | Uso de `cdr.detectChanges()` y `markForCheck()` en casi todos los componentes | `libros-read.ts`, `libros-create.ts`, `prestamos-create.ts` | Estado en `signal` y `computed`; lecturas con `httpResource`. Angular 22 es zoneless por defecto, así que esta mejora es obligatoria |
| 3 | Herencia entre componentes: `LibrosUpdate extends LibrosCreate` redefine el formulario y usa el template del padre | `libros-update.ts`, `basePagedComponent.ts` | Composición: un `form-page` por entidad con modo alta o edición según la ruta; el estado de tabla es una función componible |
| 4 | El guard confía en `localStorage('rol')`, editable por el usuario; parpadeo al vencer el token | `auth.guard.ts`, `auth-service.ts` | `AuthStore` con el usuario en un signal, cargado desde `/api/auth/me` al iniciar; permisos por acción |
| 5 | Roles repetidos en las rutas, en `MenuService` y en `isAdmin()`; íconos como strings de SVG | `menu-service.ts`, `app.routes.ts` | Cada feature declara sus rutas y sus ítems de menú, con el permiso que exige cada uno, en un solo archivo (`<feature>.feature.ts`); `core` los reúne. Sin listas repetidas ni archivos centrales que todos editen |
| 6 | `shared` importa diálogos de las features | `dialog-service.ts` | Reglas de dependencia explícitas (sección 5.3), controladas en la revisión de cada cambio |
| 7 | Cada componente repite su `switch (status)` para traducir errores | `libros-create.ts`, `step2-component.ts` | Catálogo único `code → mensaje` y helper `applyServerErrors(form, error)` |
| 8 | Errores 0, 400 y 500 redirigen a `/error/:code` | `error.interceptor.ts` | Aviso dentro del panel afectado con acción «Reintentar»; página de error solo para rutas inexistentes o sin permiso |
| 9 | El HTML de cada listado está duplicado para escritorio y celular; breakpoint repetido en dos lugares | `libros-read.html`, `viewport-service.ts`, `main-layout-component.ts` | `<app-tabla>` que resuelve ambas vistas (en teléfono apila las filas); breakpoints únicos en `styles/_mixins.scss` y, si hace falta en TypeScript, `BreakpointObserver` del CDK |
| 10 | SVG copiado en cada botón y esqueleto escrito celda por celda | `libros-read.html`, `iconPaths.ts` | Componentes de `shared/ui` y `<app-icono>` con un registro propio de íconos, sin dependencias |
| 11 | `any` en interceptors, `!` en formularios, interfaces de respuesta duplicadas, constantes copiadas de la API | `cache.interceptor.ts`, `apiResponseGet.model.ts`, `crudNames.config.ts` | `Respuesta<T>` y `Paginado<T>` únicos, formularios tipados y tipos generados desde el OpenAPI del backend |
| 12 | Paginación con cinco parámetros sueltos; el estado no queda en la URL | `baseCrudService.ts` | Objeto `PageQuery` sincronizado con los query params |
| 13 | Caché global acoplada al router; se borra completa | `cache-service.ts`, `crud-tracking-service.ts` | Sin caché al inicio; cuando haga falta, caché por recurso invalidada por etiqueta |
| 14 | IP fija en el entorno (`192.168.100.8`) y carpeta `enviroments` mal escrita | `enviroment.ts` | URLs relativas `/api` y `/ds-api`, con `proxy.conf.json` en desarrollo y nginx en producción |
| 15 | Tema de Angular Material con Inter y colores escritos en los componentes | `styles.scss`, `_variables.scss` | Tokens de `design-system.md`, Newsreader e IBM Plex Sans alojadas en el proyecto, CDK sin tema visual |
| 16 | Archivos de test generados sin contenido | `*.spec.ts` | Estrategia mínima definida (sección 9) |

---

## 5. Arquitectura propuesta

### 5.1 Principios

1. **Standalone, zoneless y signals.** Sin `NgModule`, sin `zone.js`, sin `ChangeDetectorRef`.
2. **Control de flujo nuevo:** `@if`, `@for`, `@switch`. No se importa `CommonModule`.
3. **`ChangeDetectionStrategy.OnPush`** en todos los componentes.
4. **`inject()`** en lugar de inyección por constructor.
5. **Feature-first:** cada módulo de negocio es autocontenido y se carga bajo demanda.
6. **Composición sobre herencia:** no hay clases base de componentes.
7. **Contrato tipado** con el backend.
8. **El sistema de diseño es obligatorio:** ningún color, fuente o espaciado fuera de los tokens de `design-system.md`.

### 5.2 Estructura de carpetas

```
frontend/src/
├─ styles/                    ← ver design-system.md, «Arquitectura de estilos»
│  ├─ _tokens.scss             ← única fuente de colores, tipos, espacios, radios, sombras y movimiento
│  ├─ _mixins.scss · _fonts.scss · _base.scss · _utilities.scss
│  └─ components/              ← estilos globales de shared/ui
├─ styles.scss                 ← solo imports de styles/
└─ app/
   ├─ app.config.ts
   ├─ app.features.ts          ← lista de features (una línea por feature)
   ├─ app.routes.ts            ← arma las rutas desde app.features.ts, más las rutas de error
   │
   ├─ core/                    ← singletons; sin pantallas de negocio
   │  ├─ auth/                 auth.store.ts · auth.api.ts · auth.guard.ts · permission.guard.ts
   │  │                        permisos.ts · can.directive.ts
   │  ├─ http/                 api-base.interceptor.ts · credentials.interceptor.ts · error.interceptor.ts
   │  │                        api-error.ts · error-catalog.ts · descargas.ts (archivos que genera la API, con el
   │  │                        nombre de `Content-Disposition`) · generated/ (tipos del contrato, `npm run contrato`)
   │  ├─ navigation/           feature.types.ts · navegacion.ts · breadcrumbs.ts · fichas.ts
   │  ├─ formatters/           ars.pipe.ts · importe.ts · importe.directive.ts · porcentaje.pipe.ts · fecha.pipe.ts (es-AR) · cuit.pipe.ts
   │  │                        cantidad.ts (cantidad de un movimiento de stock con su signo) · direccion.ts (domicilio
   │  │                        y localidad de una dirección, cada uno en una línea) · dia.ts (día calendario de hoy y
   │  │                        suma de días) · texto.ts (cantidades con su unidad y nombre de una variante)
   │  ├─ estados/              estados.ts (estado backend → texto y tono de <app-sello>) · nombres.ts (texto de
   │  │                        canales, medios de pago, condiciones frente al IVA, tipos de comprobante, tipos de
   │  │                        movimiento de stock y provincias)
   │  ├─ compras/              documento.ts (importes, subtotales, plan de cuotas y documento escaneado; lo usan la orden de
   │  │                        compra, la recepción y la factura de proveedor)
   │  └─ ventas/               ticket.ts (líneas, promoción e importes de una venta en curso, con el mismo cálculo que la API;
   │                           lo usan el mostrador, la venta por redes sociales y la venta mayorista) · receptor.ts
   │                           (datos del comprador de una factura y sus controles; lo usan el mostrador, la venta
   │                           por redes sociales y el detalle de venta) · envio.ts (costo de envío que propone la
   │                           tarifa de la provincia; lo usan la venta por redes sociales y la venta mayorista) ·
   │                           envio-tienda.ts (textos del seguimiento de la entrega de una compra de la tienda online y
   │                           de lo informado a Tiendanube; lo usan el pedido, el detalle de venta y sus ventas de la tienda)
   │
   ├─ layout/                  shell interno (con barra superior) · sidebar (con menu-estado y sidebar-usuario) · breadcrumbs · errores/
   │                           shell público de la tienda (pendiente)
   │
   ├─ shared/
   │  ├─ ui/                   boton · campo · autocompletar · tabla · paginador · estructura
   │  │                        (cabecera, panel, cifras) · estados (sello, alerta, estado-vacio,
   │  │                        skeleton) · selectores · dialogo · toast · icono · pagina-pendiente
   │  │                        menu-acciones · barra-acciones · totales · atajos · referencia (selector de
   │  │                        referencia, lista completa, ficha en un modal)
   │  ├─ data-access/          api.types.ts (Respuesta, Paginado, Baja) · crud-api.ts · page-query.ts
   │  │                        rango-fechas.ts (filtros Desde y Hasta de un listado) · vencimientos.ts (texto
   │  │                        de los vencimientos de un plan de cuotas: condiciones de pago y órdenes de compra)
   │  └─ forms/                server-errors.ts · validators/ (decimales, cuit)
   │
   └─ features/
      ├─ auth/                 login de empleados y de clientes
      ├─ panel/                panel del día (dashboard ejecutivo)
      ├─ ventas/
      │  ├─ mostrador/         POS
      │  ├─ nueva-venta/       elección de la venta por redes sociales o a un cliente mayorista
      │  ├─ redes-sociales/    venta manual por redes sociales
      │  ├─ historial/         listado, detalle y cancelación de ventas; ventas de la tienda online
      │  ├─ pedidos/           preparación, despacho y entrega
      │  ├─ mayoristas/        clientes mayoristas, ventas, cuotas y cobros
      │  └─ devoluciones/      solicitudes, evaluación y nota de crédito
      ├─ inventario/
      │  ├─ productos/         alta, edición, variantes, precios, fotos
      │  ├─ stock/             consulta, movimientos y ajuste manual
      │  ├─ sin-rotacion/      detección y promoción de liquidación
      │  └─ recepciones/       recepción de mercadería contra la orden de compra o la factura que llegó antes
      ├─ compras/
      │  ├─ ordenes/           órdenes de compra y sugerencias de reposición
      │  ├─ facturas/          facturas y notas de crédito de proveedores
      │  ├─ compromisos/       títulos a pagar, pagos, reclamos y agenda de vencimientos
      │  └─ proveedores/       proveedores, cuenta corriente y condiciones de pago
      ├─ analisis/
      │  ├─ prediccion/        pronóstico de demanda (ds-api)
      │  └─ reportes/          reportes de los requerimientos de análisis
      ├─ auditoria/            consulta de cambios
      ├─ config/
      │  ├─ usuarios/          usuarios y roles
      │  ├─ categorias/        árbol de categorías
      │  ├─ descuentos/        promociones y descuentos
      │  ├─ parametros/        canales, medios de pago, política de devolución, tarifas de envío
      │  └─ integraciones/     Tiendanube: configuración (Integraciones) y productos agregados (Catálogo › Tienda online)
      ├─ mi-cuenta/            portal del cliente: pedidos, devoluciones, cuenta corriente (mayoristas)
      ├─ perfil/               cuenta propia: datos, cambio de contraseña y verificación en dos pasos
      └─ sistema/              guía viva de los componentes de shared/ui (solo en desarrollo)
```

Las rutas son las de la sección 6. La cabecera de página (`app-cabecera`) vive en `shared/ui` y no en `layout/`,
porque las features la usan y no pueden importar `layout` (sección 5.3). Las notificaciones son `ToastService`,
en `shared/ui`. Por la misma regla, las formas comunes de respuesta (`Respuesta`, `Paginado`, `Baja`) viven en
`shared/data-access`, donde las usa `crudApi`; y `applyServerErrors` recibe un tipo estructural mínimo que el
`ApiError` de `core/http` cumple sin que `shared` lo importe.

Estructura interna de cada feature:

```
features/<feature>/
├─ <feature>.feature.ts       rutas e ítems de menú de la feature, con su permiso (registro distribuido)
├─ <feature>.routes.ts
├─ data-access/
│  ├─ <feature>.api.ts         llamadas HTTP tipadas
│  ├─ <feature>.store.ts       estado de la feature con signals (solo si hace falta)
│  └─ models/                  DTOs por caso de uso: *-tabla.dto.ts, *-detalle.dto.ts, *-alta.dto.ts…
├─ pages/                      componentes de ruta: leen la URL, usan la API, componen la pantalla
└─ components/                 presentacionales: solo input() y output(), sin servicios
```

### 5.3 Reglas de dependencia

```
                ┌──────────┐
                │ features │──────────────┐
                └────┬─────┘              │
                     │                    ▼
┌────────┐      ┌────▼─────┐        ┌──────────┐
│ layout │─────►│  shared  │◄───────│   core   │
└───┬────┘      └──────────┘        └──────────┘
    └──────────────────────────────────▲
```

| Desde | Puede importar | No puede importar |
|---|---|---|
| `features/a` | `shared`, `core` | `features/b`, `layout` |
| `layout` | `shared`, `core` | `features` |
| `core` | `shared/ui` (solo para notificaciones o diálogos genéricos) | `features`, `layout` |
| `shared` | nada del proyecto, salvo otros archivos de `shared` | `core`, `features`, `layout` |

- Si dos features necesitan lo mismo, se sube a `shared` (si es genérico) o a `core` (si es un singleton).
- Aliases en `tsconfig.json`: `@core/*`, `@shared/*`, `@features/*`, `@layout/*`. No se usan rutas `../../../`.
- El proyecto no tiene ESLint configurado: estas reglas se controlan en la revisión de cada cambio. Incorporar
  `eslint-plugin-boundaries` requiere acordar la dependencia.

### 5.4 Registro distribuido de features

Cada feature se describe a sí misma en un único archivo. Así, sumar una feature no obliga a editar listas de rutas
o de menú que el resto del equipo también modifica: el único archivo compartido es `app.features.ts`, con una línea
por feature, y sus conflictos son triviales.

Los permisos que exige una feature se declaran en cada `NavItem`, en el `permissionGuard` de sus rutas y en cada
`FichaDef`. Qué permisos tiene cada rol no se define en el frontend: lo decide el administrador (sección 5.6).

```ts
// core/navigation/feature.types.ts
export interface FeatureDef {
  ruta: string;                    // segmento base: 'inventario/stock'
  rutas: () => Promise<Routes>;    // carga diferida (loadChildren)
  nav?: NavItem[];                 // ítems del menú lateral
  grupo?: GrupoNav;                // miga de una feature sin ítem de menú o cuyo ítem no tiene grupo
  publica?: boolean;               // true en la tienda: usa el shell público
  fichas?: FichaDef[];             // fichas de sus entidades, para los «Ver» de otros formularios
}

export interface FichaDef {
  clave: string;                   // la que usan las fuentes de los selectores: 'proveedor'
  entidad: string;                 // sobre el título del modal: 'Proveedor'
  permiso?: PermisoExigido;        // para ver la entidad; con una lista, alcanza uno
  componente: () => Promise<Type<FichaIncrustable>>;   // el formulario de la entidad (sección 5.9)
  ubicacion?: string;              // por defecto, grupo y etiqueta del primer NavItem: 'Compras › Proveedores'
}

export interface NavItem {
  ruta: string;
  etiqueta: string;
  grupo?: GrupoNav;                // uno de GRUPOS_NAV; sin grupo: opción frecuente, arriba del menú
  permiso: PermisoExigido;         // un permiso o una lista, de la que alcanza uno
  orden: number;                   // solo ordena las opciones sin grupo; las de un grupo van por etiqueta
  contador?: () => Signal<ContadorNav | null>;   // aviso junto a la etiqueta: cuotas vencidas y por vencer
}
// GRUPOS_NAV = ['Análisis', 'Catálogo', 'Compras', 'Configuración', 'Depósito', 'Ventas'], en orden alfabético.
// Sin ícono: el menú lateral es solo texto (design-system.md).
// La lista de features llega a layout/ por el token FEATURES, provisto en app.config.ts.
```

**Fichas.** Un formulario elige registros de otras entidades con el selector de referencia, cuyo «Ver» abre la ficha
del registro en un modal (`design-system.md`, «Referencias a otros registros»). Como una feature no puede importar a
otra (sección 5.3), cada una declara las fichas de sus entidades en `fichas`; `core/navigation/fichas.ts` las reúne
por clave, con el permiso de cada una, y las provee con el token `REGISTRO_FICHAS` de `shared/ui` (`provideFichas()`
en `app.config.ts`). El selector solo conoce la clave (`ficha: 'proveedor'` en su fuente).

```ts
// features/inventario/stock/stock.feature.ts
export const stockFeature: FeatureDef = {
  ruta: 'inventario/stock',
  rutas: () => import('./stock.routes').then((m) => m.default),
  nav: [
    { ruta: '/inventario/stock', etiqueta: 'Stock', grupo: 'Depósito', permiso: 'stock:leer', orden: 20 },
  ],
};
```

```ts
// app.features.ts — único archivo compartido: una línea por feature
export const FEATURES_APP: FeatureDef[] = [
  panelFeature,
  mostradorFeature,
  stockFeature,
  productosFeature,
  // …
];
```

```ts
// app.routes.ts — se arma a partir de FEATURES_APP
export const routes: Routes = [
  { path: 'login', canActivate: [invitadoGuard], loadChildren: () => import('@features/auth/auth.routes') },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'panel' },
      // Ordenadas de la más específica a la más general ('ventas/mostrador' antes que 'ventas').
      // Cada ruta lleva como miga el grupo de su NavItem, no navegable.
      ...internas.map(rutaDeFeature),
      { path: 'sin-permiso', loadComponent: () => import('@layout/errores/sin-permiso-page') },
      { path: '**', loadComponent: () => import('@layout/errores/no-encontrado-page') },
    ],
  },
];
```

El login no es una feature del registro: tiene su ruta propia, fuera del shell. Las páginas de error van dentro
del shell, para que conserven el menú. El shell público de la tienda (features con `publica: true`) se agrega
junto con la tienda.

Las rutas internas de cada feature siguen en su `<feature>.routes.ts`. Con varios permisos,
`permissionGuard('ventas:leer', 'ventas:registrar')` deja pasar a quien tenga al menos uno, como `requirePermission`
en la API:

```ts
// features/inventario/stock/stock.routes.ts
export default [
  {
    path: '',
    canActivate: [permissionGuard('stock:leer')],
    loadComponent: () => import('./pages/stock-page'),
    title: 'Stock',
  },
] satisfies Routes;
```

### 5.5 Navegación

`core/navigation/navegacion.ts` reúne los `nav` de todas las features y los filtra según los permisos del usuario
(`AuthStore.puede`). De ahí sale el menú lateral. No existe una lista central de ítems.

- **Orden.** Arriba, las opciones frecuentes, sin grupo (Inicio y Mostrador), por `orden`. Debajo, los grupos de
  `GRUPOS_NAV`, en orden alfabético, y dentro de cada uno sus opciones por etiqueta (`localeCompare('es')`). Una
  feature nueva no elige su posición: alcanza con su grupo y su etiqueta.
- **Grupos desplegables.** Cada grupo se despliega o se pliega desde su encabezado (`aria-expanded`). Los abiertos los
  recuerda `layout/menu-estado.ts` (`localStorage`, `shell:menu-grupos`), compartido por el menú fijo y el drawer de
  teléfono. Al navegar se abre el grupo de la página actual. Un grupo plegado suma los avisos de sus opciones y, si
  contiene la página actual, lo marca.
- **Buscador.** «Buscar en el menú» filtra las opciones de todos los grupos sin distinguir acentos ni mayúsculas
  (`buscarEnMenu`), con el grupo de cada resultado y la coincidencia resaltada. La tecla `/` lo enfoca si el foco no
  está en un campo; `Esc` lo vacía sin llegar a la pantalla (el mostrador usa `Esc`); las flechas recorren los
  resultados y `Enter` abre el primero.
- **Opción activa.** `opcionActiva` elige la opción cuya ruta es el prefijo más largo de la URL: «Historial de ventas»
  queda marcada también en `/ventas/412` y en `/ventas/tienda-online`.
- **Rutas anteriores.** Una pantalla que cambia de lugar conserva su URL anterior como redirección, en `app.routes.ts`
  (`/compras/condiciones-de-pago`, `/config/integraciones/tiendanube` y `/config/integraciones/tiendanube/compras`).

Las migas (`core/navigation/breadcrumbs.ts`) se arman desde el árbol de rutas activo: el grupo de la feature como
primera miga no navegable y luego `data.breadcrumb` de cada ruta (texto o función de la ruta). La última miga es la
página actual. En el detalle de un registro, la página la nombra con `nombrarMiga` cuando carga el dato («Venta
V-00412», el nombre del producto, la razón social del cliente); hasta entonces se muestra su `data.breadcrumb`. La
ficha en solo lectura (`:id/ver`) también reemplaza así la miga de la ruta («Proveedor») por el nombre del registro.
Detalle visual en `design-system.md`.

### 5.6 Seguridad: autenticación y permisos

**Flujo:**

1. El login envía las credenciales; el backend responde con la cookie httpOnly y los datos del usuario, con sus
   permisos. Si el usuario activó la verificación en dos pasos, la respuesta no trae la sesión
   (`segundoFactor: true`): la misma pantalla pide el código de la aplicación de autenticador o, como alternativa, uno
   enviado por correo electrónico, y recién entonces `AuthStore.verificarInicio` carga el usuario.
2. Al iniciar la aplicación, `provideAppInitializer` consulta `/api/auth/me` y carga el `AuthStore`.
   Sin sesión válida, el usuario queda como anónimo y el guard redirige a `/login?volver=<ruta>`.
3. Los guards y el menú leen el `AuthStore`. **Nunca** `localStorage`.
4. Un 401 durante el uso limpia el store y redirige al login conservando la ruta. Un 403 lleva a `/sin-permiso`.

**Cuenta propia.** `/perfil` es la única ruta interna sin `permissionGuard`: solo exige sesión, porque cada usuario
opera sobre su propia cuenta (como `/api/auth` en el backend). No tiene ítem de menú: se accede desde el nombre del
usuario, al pie del menú lateral. Desde ahí se cambia la propia contraseña (contraseña actual y código de
verificación) y se activa o desactiva la verificación en dos pasos. Un código rechazado llega como 409, no como 401,
para que no se trate como una sesión vencida.

```ts
// core/auth/auth.store.ts
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly _usuario = signal<UsuarioSesion | null>(null);
  readonly usuario = this._usuario.asReadonly();
  readonly autenticado = computed(() => this._usuario() !== null);
  readonly permisos = computed(() => new Set(this._usuario()?.permisos ?? []));   // los de /api/auth/me
  puede(permiso: Permiso): boolean { return this.permisos().has(permiso); }
  // iniciar(), cerrarSesion(), cargarSesion()…
}
```

**Permisos por acción.** Los componentes, los guards y el menú preguntan por permisos, nunca por roles. Los permisos
del usuario son los de su rol y llegan en `/api/auth/me`: el frontend no los deduce. Un rol inactivo llega con la
lista vacía. El catálogo de códigos se define en el backend (`backend/src/shared/auth/permisos.ts`). En el frontend,
el tipo `Permiso` de `core/auth/permisos.ts` se deriva del contrato generado (sección 5.10): un permiso nuevo llega
al regenerar los tipos, sin copiarlo a mano.

**Roles iniciales de referencia.** La tabla resume los perfiles de RNS-ROL-01. El backend crea estos cuatro roles una
sola vez, junto con el administrador inicial (`ROLES_DE_REFERENCIA`, `modules/roles/roles.service.ts`); después se
editan o se dan de baja desde la pantalla de usuarios y roles, como cualquier otro rol. El frontend no los conoce: cada
rol tiene los permisos que le asigna el administrador.

| Permiso | Gerente | Vendedor | Operario de depósito | Administrativo |
|---|:-:|:-:|:-:|:-:|
| `panel:leer` | ✔ | ✔ | ✔ | ✔ |
| `ventas:registrar` (mostrador y redes sociales) | ✔ | ✔ | | |
| `ventas:leer` | ✔ | ✔ | | ✔ |
| `ventas:cancelar` | ✔ | | | |
| `ventas:editar` (venta no facturada y compras de la tienda con un problema) | ✔ | | | |
| `mayoristas:administrar` (clientes, ventas, cobros) | ✔ | | | |
| `devoluciones:registrar` (solicitud y reintegro) / `devoluciones:verificar` (recepción) | ✔ | ✔ | ✔ | |
| `devoluciones:evaluar` (evaluación y rechazo en la recepción) | ✔ | | | |
| `pedidos:gestionar` (preparación y despacho) | ✔ | | ✔ | |
| `stock:leer` | ✔ | ✔ | ✔ | ✔ |
| `stock:ajustar` | ✔ | | ✔ | |
| `productos:leer` | ✔ | ✔ | ✔ | ✔ |
| `productos:editar` / `precios:editar` | ✔ | | | |
| `descuentos:editar` (promociones y liquidación) | ✔ | | | |
| `recepciones:registrar` | ✔ | | ✔ | |
| `recepciones:resolver` (incidencias) | ✔ | | | ✔ |
| `compras:gestionar` (órdenes de compra) | ✔ | | | ✔ |
| `compras:aprobar-tolerancia` / `compras:registrar-sin-orden` | ✔ | | | |
| `proveedores:gestionar` (proveedores, compromisos, pagos) | ✔ | | | ✔ |
| `analisis:leer` (pronóstico, sin rotación, reportes) | ✔ | | | ✔ |
| `auditoria:leer` | ✔ | | | |
| `usuarios:administrar` / `parametros:editar` | ✔ | | | |

> Configuración a partir de RNS-ROL-01 y de los actores de los casos de uso. El gerente recibe todos los permisos del
> catálogo vigente al crearse.

**Panel.** El panel muestra cada sección según el permiso de sus datos: por ejemplo, las cifras de ventas con
`ventas:leer` y los vencimientos con `proveedores:gestionar`. Un perfil sin acceso a finanzas ve así un panel reducido,
sin que haga falta un permiso propio para el panel completo.

**Clientes.** Los perfiles de cliente acceden solo a la tienda y a `mi-cuenta`: el minorista consulta sus pedidos y
solicita devoluciones; el mayorista consulta su historial, sus cuotas pendientes y su crédito disponible.
**Pendiente:** definir cómo se reconoce una sesión de cliente sin roles fijos (un permiso propio o la asociación del
usuario con `CLIENTE_MINORISTA` o `CLIENTE_MAYORISTA`). Se resuelve junto con la tienda.

Para ocultar acciones en un template se usa la directiva estructural:

```html
<button *can="'stock:ajustar'" appBoton="primario" type="button" (click)="abrirAjuste()">Registrar ajuste</button>
```

Ocultar un botón no reemplaza la validación: el backend controla cada permiso.

### 5.7 Comunicación HTTP y errores

**Interceptors** (funcionales, registrados con `withInterceptors`), en este orden:

| Orden | Interceptor | Responsabilidad |
|---|---|---|
| 1 | `apiBaseInterceptor` | Antepone `/api` o `/ds-api` según el prefijo lógico de la URL |
| 2 | `credentialsInterceptor` | `withCredentials: true` |
| 3 | `errorInterceptor` | Convierte `HttpErrorResponse` en `ApiError` (también el cuerpo JSON de un error al pedir un archivo, que llega como `Blob`); resuelve 401 y 403; deja pasar el resto |

**Contrato de error.** Lo define el backend (convenciones de la API, sección 5) y su forma llega en el contrato
generado (`components['schemas']['ApiError']`). El `errorInterceptor` convierte toda respuesta fallida en esta clase:

```ts
// core/http/api-error.ts
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;                     // 'CATEGORIA_NOMBRE_DUPLICADO', 'VALIDACION'…
  readonly campos?: Record<string, string>;  // errores por campo: { nombre: 'CATEGORIA_NOMBRE_DUPLICADO' }
  readonly detalle?: string;                 // lo que informó un servicio externo: el motivo de un rechazo de ARCA
  readonly excesos?: CuerpoApiError['excesos'];   // tolerancias superadas: campo, máximo admitido y exceso
  // message: el mensaje técnico del backend; la interfaz usa el catálogo
}
```

Una solicitud que no llega al servidor se convierte en `ApiError` con status 0 y `code: 'SIN_CONEXION'`.

**Dónde se muestra cada error:**

| Situación | Tratamiento |
|---|---|
| Error de validación de un campo (`campos`) | Debajo del campo, con `applyServerErrors(form, error)` |
| Error de negocio de una acción (stock insuficiente, precio duplicado) | Aviso de error en el panel de la acción |
| Falla al cargar los datos de un panel (red, 500) | Aviso dentro del panel con «Reintentar»; el resto de la pantalla sigue operativa |
| Acción completada | Notificación efímera abajo a la derecha (`ToastService`): 5 segundos, 8 si es un error |
| Sesión vencida (401) | Redirección al login conservando la ruta |
| Sin permiso (403) o ruta inexistente | Página `/sin-permiso` o «Página no encontrada» |

Los textos salen de `core/http/error-catalog.ts` (`code → texto`) y cumplen las reglas de redacción de
`CLAUDE.md`: formales, impersonales y sin coloquialismos. Cuando el error trae `detalle`,
`textoDeErrorConDetalle(code, detalle)` lo agrega al texto del catálogo, entre comillas y sin modificarlo.

### 5.8 Datos y estado

- **Lecturas:** `httpResource` (o `rxResource`) alimentado por signals. Al cambiar el signal, la petición se
  repite sola y los estados de carga y error quedan disponibles para la plantilla.
- **Escrituras:** `HttpClient` desde el `.api.ts`. Para acciones que no deben duplicarse (cobrar, guardar) se usa
  `exhaustMap` o se deshabilita el botón mientras la acción está en curso.
- **Store por feature** solo cuando varias pantallas comparten estado (por ejemplo, el ticket del mostrador). Es un
  servicio con signals; no se usa NgRx. Si una feature lo justifica más adelante, se evalúa `@ngrx/signals`.
- **Caché:** no hay al inicio. Si un listado lo necesita, se agrega por recurso, con invalidación explícita.

Tablas paginadas con `PageQuery`, sincronizado con la URL:

```ts
// shared/data-access/page-query.ts
export interface PageQuery {
  pagina: number;
  tamanio: number;
  orden?: string;
  direccion?: 'asc' | 'desc';
  filtros?: Record<string, string>;
}

// en una page
readonly query = pageQueryDesdeUrl({ tamanio: 50, orden: 'nombre' });   // signal ligado a los query params
readonly stock = httpResource<Paginado<StockFilaDto>>(() => this.api.listarUrl(this.query()));
```

Servicio CRUD genérico, por composición (sin herencia):

```ts
// features/inventario/productos/data-access/productos.api.ts
@Injectable({ providedIn: 'root' })
export class ProductosApi {
  private readonly crud = crudApi<ProductoAltaDto, ProductoDetalleDto, ProductoEdicionDto, ProductoFilaDto>('productos');
  readonly listarUrl = this.crud.listarUrl;
  readonly obtener = this.crud.obtener;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
  // operaciones propias:
  registrarPrecio(id: number, dto: PrecioAltaDto) { /* … */ }
}
```

### 5.9 Formularios

- **Formularios reactivos tipados** con `NonNullableFormBuilder`. Sin `!` para leer valores.
- **Un solo `form-page` por entidad** para alta, edición y consulta: si la ruta trae `:id`, carga el registro y cambia el
  título y la acción («Crear producto» / «Guardar cambios»); en `:id/ver`, o sin permiso de edición, lo muestra en
  solo lectura (`design-system.md`, «Ver y solo lectura»). No se escribe un segundo formulario para consultar.
- **Modo del formulario.** El `form-page` recibe `id` y `modo` (`ModoFormulario` de `shared/ui`) como inputs:
  `edicion` (alta o edición en su página), `lectura` (ficha en su página) o `ficha` (dentro del modal que abre «Ver»,
  sin cabecera ni barra de acciones). En lectura y ficha deshabilita el formulario y lleva la clase
  `formulario--lectura`; las cifras se muestran con `valorLectura` de `app-campo` y los pipes de `core/formatters`.
  Para abrirse en un modal implementa `FichaIncrustable` (`fichaTitulo` y `fichaSello`, el nombre y el estado del
  registro) y se registra en su feature (sección 5.4). El modal crea el componente con un inyector que marca
  `DENTRO_DE_FICHA`: sus selectores no ofrecen «Ver», de modo que hay un solo nivel.
- **Rutas de consulta.** Cada maestro con página propia declara `:id/ver` antes de `:id`, con el mismo componente y
  `data: { modo: 'lectura' }`, que llega al input `modo` por `withComponentInputBinding`. En su listado, «Ver» es la
  primera acción de la fila. `shared/forms/lectura.ts` reúne lo común: `esLectura`, `bloquearEnLectura` (deshabilita el
  formulario), `selloDeActivo` y `textoDias`.
- **Maestros que se editan en un drawer** (condiciones de pago, canales de venta, medios de pago): «Ver» abre el mismo
  drawer con `lectura: true`, «Cerrar» y, con permiso, «Editar», que pasa el drawer a la edición sin cerrarlo. Si otra
  entidad los referencia, su ficha es una página que carga el registro y muestra ese drawer `incrustado` en solo
  lectura (`compras/proveedores/pages/condicion-pago-ficha.ts`); no tienen ruta `:id/ver`.
- **Referencias a otros registros:** `app-selector-referencia` con una `FuenteReferencia` que define la feature con
  sus llamadas a la API (búsqueda paginada por código o nombre, columnas de la lista completa y clave de la ficha). El
  valor del control es la clave del registro (o la lista de claves, con `multiple`). El `.api.ts` de la feature expone la
  búsqueda con la firma de la fuente (`buscarX(consulta: ConsultaReferencia): Observable<Paginado<X>>`), sin traer
  listas completas para armar opciones. Si una entidad de otra feature se busca, la llamada va en la propia API (los
  proveedores del producto, la condición de pago habitual del proveedor), porque una feature no importa a otra. Las
  fuentes que comparten varias pantallas de una feature van en `data-access/referencias.ts` (productos: categorías sin
  subcategorías y proveedores); las de las variantes que se venden, en el `data-access/referencias.ts` de cada venta (mostrador, redes
  sociales y venta mayorista). Para mostrar el nombre de un valor guardado, la página informa en `actual` el registro
  que trae el detalle (`{ id, nombre }`), aunque no tenga todas las columnas de la lista.
- Validaciones de forma (requerido, largo, formato) en el cliente. Las reglas de negocio las valida el backend y
  vuelven por `applyServerErrors`.
- **Disposición** según el patrón Formulario de `design-system.md`: pestañas por sección (`app-secciones-formulario`),
  grilla de cuatro columnas y barra de acciones fija al pie. Cada página declara sus secciones con los campos de cada
  una (`SeccionCampos`); `estadoSecciones` y `avisoDeErrores` (`shared/forms/secciones.ts`) calculan los
  indicadores de las pestañas y el aviso de la barra. Al guardar con errores, propios o del servidor, la página llama a
  `enfocarPrimerError()` de la ficha. Todo formulario con secciones usa `pestanas="telefono"`: las pestañas solo
  aparecen en teléfono y en notebook (1366 × 768) y tablet el formulario completo queda a la vista (proveedor, rol,
  cliente mayorista, producto). El de producto usa además `distribucion="principal"` y una fila editable por variante.
- Validadores propios en `shared/forms/validators/` (por ejemplo, `maxDecimales` y `validadorCuit`).
- Signal Forms queda para evaluar más adelante; no se usa en esta entrega.

### 5.10 Tipos compartidos con el backend

- El backend publica su contrato en `/api/openapi.json`. Los tipos del frontend se generan con `npm run contrato`
  (`openapi-typescript`) en `core/http/generated/api.d.ts`. El archivo se commitea y no se edita a mano.
- Dentro de Docker Compose, con el backend levantado:
  `docker compose exec -e API_CONTRATO=http://backend:3000/api/openapi.json frontend npm run contrato`.
  Sin `API_CONTRATO`, el script usa `http://localhost:3000/api/openapi.json`, que solo responde fuera del contenedor.
- Se regenera después de cada cambio del backend en esquemas, DTOs, rutas, códigos de error o permisos, y antes de
  trabajar en la feature que los usa. Lo que haya quedado incompatible aparece como error de compilación.
- Los DTOs de cada feature son alias de esos tipos, en `data-access/models/`:
  `export type CategoriaFilaDto = components['schemas']['CategoriaFila'];`
- Del contrato salen también el tipo `Permiso` (sección 5.6), la forma de `ApiError` (sección 5.7) y los valores
  de los estados. Los textos de los códigos de error no: cada código nuevo se agrega a mano en
  `core/http/error-catalog.ts`, con un texto según `CLAUDE.md`.

### 5.11 Interfaz

La identidad visual se define en [`design-system.md`](./design-system.md) (sistema «Parte comercial») y los
mockups de referencia en [`docs/mockups/`](./mockups/README.md). Este apartado solo fija cómo se implementa.

**Librería de componentes.** No se usa el tema visual de Angular Material. Se usa **Angular CDK** para el
comportamiento accesible (diálogos, overlay, foco, breakpoints) y **componentes propios** en `shared/ui`. La guía
viva de esos componentes está en la ruta `/sistema`, disponible solo en desarrollo.

**Reglas obligatorias:** sin colores hexadecimales ni medidas fuera de los tokens, sin sombras en superficies que no
flotan, sin degradados, radios de hasta 6 px, montos con el pipe `ars`, números de tabla alineados a la derecha con
`tabular-nums`, estados siempre con `<app-sello>`. Si una feature necesita un componente que no existe, se agrega a
`shared/ui` y a `/sistema`; nunca se crea una variante local.

**Fuentes:** Newsreader e IBM Plex Sans, alojadas en `public/fonts` (licencia SIL OFL) y declaradas en
`styles/_fonts.scss`. No se cargan desde servicios externos.

**Responsive:** breakpoints de `styles/_mixins.scss` (640, 960, 1280 y 1600 px). Desde 960 px el botón de menú de la
barra superior oculta o muestra el menú lateral (preferencia guardada en `localStorage`); debajo, el menú pasa a un
drawer, y debajo de 640 px las tablas se apilan como lista. El shell publica el ancho que ocupa el menú en
`--ancho-lateral-efectivo` (0 con el menú oculto y debajo de 960 px): todo elemento fijo del contenido, como la barra
de acciones de los formularios, se ubica con esa variable y no con `--ancho-lateral`. El mostrador se diseña para escritorio y tablet
apaisada; en celular solo se consulta stock.

**Accesibilidad:** foco visible en todos los controles, `aria-label` en botones de ícono, etiqueta visible en cada
campo, `role="img"` con descripción en gráficos y estados con texto además de color.

### 5.12 Entornos y despliegue

El frontend usa siempre rutas relativas. No hay IP ni dominio en el código. Los archivos de `src/environments/`
quedaron de la plantilla inicial y no se usan: las URLs de las API no se leen de ahí.

```json
// frontend/proxy.conf.json (desarrollo, dentro de Docker Compose)
{
  "/api":    { "target": "http://backend:3000", "secure": false },
  "/ds-api": { "target": "http://ds-api:8000", "secure": false, "pathRewrite": { "^/ds-api": "" } }
}
```

```nginx
# frontend/nginx.conf (producción)
location /api/    { proxy_pass http://backend:3000; }
location /ds-api/ { proxy_pass http://ds-api:8000/; }
location /        { try_files $uri $uri/ /index.html; }
```

Al servir todo desde el mismo origen no se requiere configuración de CORS. El `Dockerfile` multi-stage actual se
mantiene.

En desarrollo, el servidor de Angular atiende por HTTPS (`ng serve --ssl`, con un certificado propio que el navegador
pide aceptar la primera vez), como en producción: la vinculación con Tiendanube redirige a
`https://<origen>/api/tiendanube-retorno` (convenciones de la API, sección 7.12), y llevarla a producción solo cambia
el origen.

### 5.13 Mercado Pago

- Se usa en el mostrador para débito y crédito (CUU1.2) y en los reintegros de devoluciones cobradas por esa vía
  (CUU10.3). El checkout de la tienda (CUU2.1) se incorpora con la tienda.
- El backend cobra con el procesador simulado o con Mercado Pago, según su configuración (convenciones de la API,
  sección 7.7), con el mismo contrato: el frontend no cambia entre uno y otro.
- El frontend nunca maneja credenciales ni datos de tarjeta: el backend crea la operación y el frontend muestra
  su estado (pendiente, aprobado, rechazado).
- El rechazo vuelve al paso de selección de medio de pago (CUU1.2 camino 2.a, CUU2.1 camino 3.a).
- **Código QR en el mostrador** (`ventas/mostrador/components/cobro-qr.ts`; decisiones de implementación, D04). Con un
  cobro en proceso, un drawer muestra la imagen del código (`cobro.qr`, que genera el backend), el importe y el tiempo
  restante hasta `cobro.vencimiento`. Mientras está abierto consulta `confirmar-cobro` cada 3 segundos, con una sola
  solicitud a la vez. Se detiene al resolverse o cancelarse el cobro, al cerrarse el drawer, al salir de la pantalla y
  ante un error que no se resuelve repitiendo la consulta. «Confirmar cobro» consulta sin esperar el intervalo y
  «Cancelar cobro» usa `cancelar-cobro`.
- Un cobro vencido llega como rechazado. Si el drawer se cierra antes del resultado, el cobro sigue en proceso:
  «Continuar cobro», o volver a la pantalla, lo abre de nuevo con el mismo código.
- La venta por redes sociales y el detalle de venta confirman el cobro, pero no muestran el código.

---

## 6. Features del sistema

Implementadas: `auth` (inicio de sesión de empleados, con el segundo paso de la verificación), `perfil` (datos de la
cuenta, cambio de la propia contraseña con código de verificación, y activación y desactivación de la verificación en
dos pasos con una aplicación de autenticador, cada operación en un drawer), `config/categorias`, `config/usuarios` (pestañas Usuarios y
Roles, cada una con su ruta: `/config/usuarios` y `/config/usuarios/roles`), `config/parametros` (pestañas Canales de
venta, Medios de pago, Política de devolución, Datos fiscales, Tolerancias de compra, Aviso de vencimientos y Tarifas de envío: `/config/parametros`,
`/config/parametros/medios-de-pago`, `/config/parametros/politica-de-devolucion`, `/config/parametros/datos-fiscales`,
`/config/parametros/tolerancias-de-compra`, `/config/parametros/vencimientos` y `/config/parametros/tarifas-de-envio`; las tarifas, una por provincia, y el
monto mínimo del envío gratuito se editan en un drawer; la ruta anterior
`/config/parametros/tiendanube` redirige a la configuración de la integración), `config/integraciones` (dos features en
la misma carpeta, que comparten su API y sus componentes: Integraciones, en `/config/integraciones`, abre
`/config/integraciones/tiendanube/configuracion`, con las secciones Aplicación, Tienda y Sincronización, que incluye la
verificación de la tienda, la importación de las compras y el permiso de los envíos (mockup 238); y Catálogo › Tienda online, en `/catalogo/tienda-online`,
con el estado de la integración y los productos agregados, filtros por estado, envío de los seleccionados o de todos con
su avance y precio en la tienda en un drawer), `auditoria`,
`compras/proveedores` (listado y formulario de alta y edición; la ficha incluye la cuenta corriente, con los saldos,
las cuotas por factura y los movimientos, para quien tiene `compras:gestionar`; pestañas Proveedores y Condiciones de
pago, `/compras/proveedores` y `/compras/proveedores/condiciones-de-pago`, cada una con su permiso; las condiciones de
pago se listan con alta, edición y consulta en un drawer), `compras/ordenes` (listado con
búsqueda y filtros por estado, proveedor y fechas; emisión en `/compras/ordenes/nueva`, con el proveedor, la condición
de pago precargada con la habitual y una fila editable por línea, con las variantes elegibles del proveedor, su stock
disponible, lo pendiente de recibir y el mínimo, el filtro «Solo bajo el stock mínimo» en la lista completa y el costo
vigente como precio; el cambio de proveedor con líneas cargadas las quita, previa confirmación; ficha en
`/compras/ordenes/:id/ver`, con quien la emitió, la condición copiada y lo pedido, recibido, facturado y pendiente de
cada línea, y las acciones de cancelar la orden y cerrarla con faltante según su estado; «Descargar PDF» en la ficha y en
el menú de cada fila del listado, con el nombre que informa la API y deshabilitada mientras descarga; sugerencias de
reposición en `/compras/ordenes/sugerencias`, con el patrón Listado: el proveedor se elige con el selector de
referencia entre los que tienen variantes bajo el stock mínimo y queda en la URL; una fila por variante con su stock,
lo pendiente, el mínimo, lo vendido en 90 días, el costo vigente, la cantidad sugerida editable y el sello de baja
confianza, todas seleccionadas; «Crear orden con las seleccionadas» abre el alta precargada con el proveedor, su
condición habitual y las líneas, por el estado de la navegación y no por la URL (`data-access/sugerencias.ts`)), `config/descuentos` (listado con
filtro por estado; alta, edición y consulta en un drawer, con alcance en toda la tienda, una categoría, un producto o
una variante, porcentaje o importe por unidad, cantidad mínima por línea y vigencia; cancelación desde la fila), `inventario/productos` (listado con filtros, entre ellos el tipo, y acciones masivas; alta de un bien o de un
servicio, que no se cambia después; edición con variantes, precio y costo con vigencia, fotos por variante, tolerancias
de compra generales o propias, activación e historial de precios y costos; un servicio tiene una sola variante, no genera
stock, no tiene precio de venta y se activa sin fotos; «Agregar a integración» de un bien desde la cabecera del
formulario, con su estado en Tiendanube y la opción de quitarlo, y desde el listado, con la columna «Tienda online», la
acción de la fila y la acción masiva; agregarlo no envía nada: la publicación se opera desde Catálogo › Tienda online), `inventario/stock`
(pestañas Existencias y Movimientos: `/inventario/stock` y `/inventario/stock/movimientos`; listado con detalle de la
variante y ajuste manual; cada movimiento de una venta la nombra, enlaza a su detalle y admite filtrarse por ella), `inventario/sin-rotacion` (variantes con stock y sin ventas en los últimos 30, 60 o 90
días, con la búsqueda, el filtro por categoría, los días sin venta y el valor inmovilizado al costo vigente, cuyo total
informa la bajada, y la promoción que ya rige para cada variante; con `descuentos:editar`, las variantes elegidas reciben una promoción de liquidación en un drawer, con un porcentaje, un nombre y una vigencia, que crea un descuento por variante), `inventario/recepciones` (pestañas Recepciones e
Incidencias, esta última para quien las resuelve: `/inventario/recepciones` y `/inventario/recepciones/incidencias`;
listado con búsqueda y filtros por proveedor, fechas e incidencias; registro en `/inventario/recepciones/nueva`, contra
órdenes de compra o contra las facturas que llegaron antes, que no consumen la orden ni tienen tolerancia, con las
líneas agrupadas por orden y precargadas con lo pendiente, la división de una línea por estado, las variantes que no
figuran en las órdenes, la aprobación de una tolerancia superada y la recepción sin orden según el permiso; el remito
escaneado se sube después de guardar y, si la subida falla, se adjunta desde la ficha; ficha en
`/inventario/recepciones/:id/ver`, con la resolución de cada incidencia y los movimientos de stock; la bandeja agrupa las
incidencias por recepción, las resuelve en un drawer y enlaza a la orden que puede cerrarse con faltante),
`compras/facturas` (listado de facturas y notas de crédito con filtros por tipo, estado, proveedor y fechas; alta en
`/compras/facturas/nueva`, con la factura contra la orden, si llegó antes que el remito o es de servicios, contra los
remitos, o sin orden según el permiso, con las líneas precargadas, el control de los importes y la aprobación de una
tolerancia superada; la nota de crédito usa el mismo formulario y se precarga con `?factura=<id>`; ficha en
`/compras/facturas/:id/ver`, un componente propio con la imputación por línea, los documentos asociados, los compromisos
y las acciones de anular, adjuntar el comprobante y registrar una nota de crédito),
`compras/compromisos` («Pagos a proveedores»; pestañas Cuotas a pagar y Vencimientos: `/compras/compromisos` y
`/compras/compromisos/vencimientos`; listado de los títulos a pagar, uno por cuota, con filtros por estado, proveedor y
vencimiento; ficha en `/compras/compromisos/:id/ver` con la factura de origen, la mora, el pago y el historial; drawers
para registrar el pago, con el interés a la fecha y el saldo a favor, y para abrir y resolver un reclamo; agenda de las
cuotas vencidas y por vencer, agrupadas por día; el ítem del menú informa su cantidad con `contador`),
`ventas/mayoristas` (listado y formulario de alta y edición de clientes mayoristas, este último
en `/ventas/mayoristas/:id/editar`; ficha del cliente con su cuenta corriente, sus compras, el cobro total o parcial de
cuotas con su recibo y los cobros registrados, que se anulan desde su fila, en `/ventas/mayoristas/:id`; venta mayorista con precios específicos, costo de envío propuesto por la tarifa de la provincia de entrega y cuotas pactadas en
`/ventas/mayoristas/:id/venta`),
`ventas/mostrador` (ticket con búsqueda de variantes y líneas editables, cobro con cualquier medio de pago, panel del
cobro con código QR para débito y crédito, cobro rechazado, ticket o factura con los datos del comprador y atajos de
teclado; cada línea propone la promoción vigente para su cantidad, que el descuento indicado reemplaza),
`ventas/redes-sociales` (venta registrada a mano con la misma
tabla de líneas y las mismas promociones del mostrador, retiro
en el local o envío con el destinatario, su correo electrónico y su documento opcionales y la dirección que se informan a mano, y el costo que propone la tarifa de la
provincia y se puede cambiar, cobro con cualquier medio de
pago, ticket o factura; el envío se ofrece si el canal lo admite; se llega desde Nueva venta), `ventas/nueva-venta` (en
`/ventas/nueva`, la venta por redes sociales o a un cliente mayorista, según el permiso; el cliente se elige con el
selector de referencia y se muestran su condición frente al IVA, su crédito disponible y sus cuotas vencidas, y el que no
puede comprar no continúa), `ventas/historial` (pestañas Ventas registradas y Tienda online: `/ventas` y
`/ventas/tienda-online`, esta última con las compras de la tienda importadas como ventas, filtros por estado y entrega,
importación en el momento y el reintento o el descarte de las compras con problema; listado con filtros por estado, facturación, canal, medio de pago, vendedor y fechas; detalle
en `/ventas/:id` con líneas, totales, comprador, entrega de la venta con envío, comprobantes y pago, los movimientos de stock que originó la venta
para quien consulta el stock, y las acciones de confirmar o repetir el cobro,
emitir la factura con los datos del comprador, que se completan en un drawer, solicitar de nuevo la autorización de ARCA de un comprobante pendiente, anularlo, emitir de nuevo la nota de crédito de una venta cancelada cuya nota se anuló y cancelar la venta, con el motivo del último rechazo de ARCA al emitir la factura; la venta de la tienda online muestra su compra en Tiendanube y no se cobra
ni se cancela desde el sistema; la que se retira en el local se marca lista para retirar y registra su retiro, que la
pasa a «Entregada», y las dos acciones se informan a Tiendanube; el listado de la tienda informa el paso de la entrega
de cada compra pagada; nota de crédito parcial, por una devolución de productos o un ajuste, en
`/ventas/:id/nota-de-credito`, con el reintegro al cliente o el descuento de sus cuotas; saldo sin acreditar, reintegros pendientes y plazo de arrepentimiento en el detalle; edición de una venta no facturada en `/ventas/:id/editar`, con sus líneas, su comprador y su
entrega o, en la mayorista, sus cuotas y su crédito, el medio de pago y el motivo, y con la diferencia a cobrar o a
devolver; historial de cambios en el detalle, junto a los movimientos de stock; registro como venta de una compra de la
tienda con un problema en `/ventas/compras/:id/completar`; el enlace a su pedido con su estado para quien gestiona los pedidos, «Solicitar devolución» en la venta entregada o con una devolución parcial y «Ver devoluciones» en la que tiene devoluciones procesadas) y
`ventas/facturacion` (pestañas Comprobantes emitidos y Pendientes de facturación: `/ventas/facturacion` y
`/ventas/facturacion/pendientes`; comprobantes con su receptor, su venta, su PDF y su autorización de ARCA, que se
solicita de nuevo desde la fila de un comprobante pendiente, que también se anula, y muestra el motivo de un rechazo,
y facturación en lote de las ventas seleccionadas, con el plazo para facturar cada una, que informa las facturas pendientes de autorización y el motivo del
último rechazo de ARCA de cada venta) y `ventas/pedidos` (listado con búsqueda y filtros por estado y operador
logístico, ordenado por la fecha de entrega estimada, con los pedidos demorados marcados; detalle en
`/ventas/pedidos/:id` con el destinatario, la dirección, las líneas y los bultos de la venta, la carga de los bultos en
un drawer a partir del bulto que propone el catálogo, la confirmación de la preparación, el acceso al ajuste manual de cada variante antes del despacho, el despacho con el operador, el
código de seguimiento y el costo del operador, la entrega, que pasa la venta a «Entregada», el registro de un pedido no
entregado y su nuevo despacho; el pedido lo crea el backend al completarse una venta con envío; el pedido de la tienda
online muestra, después del envío, lo informado a Tiendanube, con el aviso que no se concretó y «Reintentar ahora», y su
despacho avisa que el código de seguimiento se informa a la tienda) y `ventas/devoluciones` (listado con búsqueda por
número de devolución, de venta o producto y filtros por estado, motivo y venta; solicitud en
`/ventas/devoluciones/nueva?venta=`, con la venta elegida con el selector de referencia y, por línea, la cantidad hasta
lo que queda por devolver y el motivo, limitado a los imputables al negocio fuera del plazo de la política; detalle en
`/ventas/devoluciones/:id` con la línea, los importes, lo que cancela de las cuotas pendientes y lo que se reintegra, y
los paneles de la solicitud, la evaluación, la recepción, el reintegro y la venta; la evaluación, la recepción con la
aptitud de la mercadería, el rechazo en la recepción y el reintegro con su método y su referencia se registran en
drawers, cada uno con su permiso, y la nota de crédito anulada se emite nuevamente; si el procesador de pagos no
concreta el reintegro, la devolución queda procesada con el reintegro pendiente, que se resuelve en el mismo drawer; la
compra de la tienda online solo admite el reintegro en la tienda; la solicitud y la nota de crédito directa informan las
unidades que tomó el otro camino, y la edición de una venta con envío avisa que su pedido se actualiza). El resto muestra
`PaginaPendiente` hasta que se implementa.

Los maestros con página propia (categorías, usuarios, roles, proveedores, productos y clientes mayoristas) tienen
además su ficha en solo lectura en `<ruta>/:id/ver` (roles: `/config/usuarios/roles/:id/ver`) y la registran para los
«Ver» de otros formularios con las claves `categoria`, `usuario`, `rol`, `proveedor`, `producto` y `cliente-mayorista`;
condiciones de pago registra `condicion-pago`, y órdenes de compra, `orden-compra` (la orden emitida no se edita: su
única vista es la ficha), recepciones, `recepcion`, facturas de proveedor, `comprobante-proveedor`, y compromisos, `compromiso-pago`, con el
mismo criterio. La orden, la recepción y la factura se enlazan entre sí con esas fichas. Los productos se muestran en solo lectura también en `:id` cuando la
sesión no tiene `productos:editar`.

| Feature | Ruta | Pantallas principales | Casos de uso | Permiso de acceso |
|---|---|---|---|---|
| `auth` | `/login`, `/tienda/ingresar` | Inicio de sesión de empleados y de clientes | — | Público |
| `panel` | `/panel` | Panel del día (mockup 01) | CUU11.1 | `panel:leer` |
| `ventas/mostrador` | `/ventas/mostrador` | POS (mockups 50 a 54) | CUU1.1 a 1.3 | `ventas:registrar` |
| `ventas/nueva-venta` | `/ventas/nueva` | Elección de la venta por redes sociales o a un cliente mayorista, con el crédito y las cuotas vencidas del cliente (mockups 230 y 231) | CUU12.1, CUU7.1 | `ventas:registrar` o `mayoristas:administrar`; cada tipo, con su permiso |
| `ventas/redes-sociales` | `/ventas/redes-sociales` | Registro manual con retiro en el local o envío a domicilio; sin opción de menú, se llega desde Nueva venta | CUU12.1 | `ventas:registrar` |
| `ventas/historial` | `/ventas` | Listado, detalle con comprobante, cuotas e historial de cambios (mockup 04), edición, cancelación, nota de crédito parcial (mockups 175 a 192) y registro de una compra de la tienda con un problema (mockups 162 a 171); pestaña Tienda online en `/ventas/tienda-online`, con las ventas importadas de Tiendanube (mockup 227) | — | `ventas:leer`; importar y reintentar, `ventas:registrar`; descartar, `ventas:cancelar`; el detalle, también `ventas:registrar`; la edición y la compra, `ventas:editar` (la venta mayorista, también `mayoristas:administrar`); la nota de crédito, `ventas:cancelar` |
| `ventas/pedidos` | `/ventas/pedidos` | Cola de preparación, bultos, despacho y entrega; en el pedido de la tienda online, lo informado a Tiendanube (mockups 232 a 234 y 239) | CUU2.2 | `pedidos:gestionar` |
| `ventas/mayoristas` | `/ventas/mayoristas` | Clientes, ficha con cuenta corriente, venta mayorista, cobro de cuotas con recibo (mockups 208 a 215) | CUU7.1 a 7.5 | `mayoristas:administrar` |
| `ventas/devoluciones` | `/ventas/devoluciones` | Listado, solicitud sobre una venta entregada, detalle con la evaluación, la recepción, el reintegro y la nota de crédito | CUU10.1 a 10.4 | `devoluciones:*`; la solicitud y el reintegro, `devoluciones:registrar`; la evaluación y el rechazo en la recepción, `devoluciones:evaluar`; la recepción, `devoluciones:verificar` |
| `ventas/facturacion` | `/ventas/facturacion` | Comprobantes emitidos con su estado de autorización de ARCA, el reintento de la autorización pendiente y la anulación del comprobante pendiente; ventas pendientes de facturación y facturación en lote | — | `ventas:leer`; la emisión y el reintento, `ventas:registrar`; la anulación, `ventas:cancelar` |
| `inventario/productos` | `/inventario/productos` | Listado, `form-page`, variantes con fotos, historial de precios | CUU9.1, 9.2, 9.4 | `productos:leer` |
| `inventario/stock` | `/inventario/stock` | Variantes agrupadas por producto y panel de detalle (mockups 26 a 28), movimientos, ajuste manual | CUU1.1, CUU9.5 | `stock:leer`; el ajuste, `stock:ajustar` |
| `inventario/sin-rotacion` | `/inventario/sin-rotacion` | Detección por período con el valor inmovilizado; promoción de liquidación de las variantes elegidas | CUU8.1, 8.2 | `analisis:leer`; la liquidación, también `descuentos:editar` |
| `inventario/recepciones` | `/inventario/recepciones` | Listado, registro del remito contra las órdenes con su archivo adjunto (sin OCR; mockups 41 a 43), ficha con las líneas, sus resoluciones y los movimientos, y bandeja de incidencias en `/inventario/recepciones/incidencias` | CUU4.1 a 4.4 | `recepciones:registrar` o `recepciones:resolver`; el registro, `recepciones:registrar`; las incidencias, `recepciones:resolver`; sin orden, `compras:registrar-sin-orden`; sobre la tolerancia, `compras:aprobar-tolerancia` |
| `compras/ordenes` | `/compras/ordenes` | Listado, emisión, ficha con lo recibido y facturado, cancelación, cierre con faltante, PDF y sugerencias de reposición que precargan el alta | CUU5.1, 5.2 | `compras:gestionar`; la emisión y la orden desde la sugerencia, también `proveedores:gestionar` |
| `compras/facturas` | `/compras/facturas` | «Facturas de proveedores»: facturas y notas de crédito, control contra la orden y los remitos, imputación (mockups 44 y 45) | CUU6.1 | `compras:gestionar` |
| `compras/compromisos` | `/compras/compromisos` | «Pagos a proveedores»: cuotas a pagar, ficha, pago, reclamo y agenda de vencimientos | CUU6.2, 6.3 | `compras:gestionar` |
| `compras/proveedores` | `/compras/proveedores` | Proveedores, con su cuenta corriente en la ficha; pestaña Condiciones de pago en `/compras/proveedores/condiciones-de-pago`, con alta y edición en un drawer (sin baja: se desactiva desde el formulario) | CUU5.3 | `proveedores:gestionar` o `compras:gestionar`; los proveedores, `proveedores:gestionar`; la cuenta corriente y las condiciones de pago, `compras:gestionar` |
| `analisis/prediccion` | `/analisis/prediccion` | Pronóstico con nivel de confianza | CUU11.2 | `analisis:leer` |
| `analisis/reportes` | `/analisis/reportes` | Reportes de los requerimientos de análisis de la Etapa 3 | — | `analisis:leer` |
| `auditoria` | `/auditoria` | Lista de cambios con filtros | — | `auditoria:leer` |
| `config/*` | `/config/...` | Usuarios, categorías (Catálogo), promociones (Catálogo), parámetros | CUU9.3 | `usuarios:administrar`, `parametros:editar`, `descuentos:editar` |
| `config/integraciones` | `/config/integraciones` | Configuración de Tiendanube: aplicación, tienda y sincronización automática (mockup 229) | CUU2.1 | `parametros:editar` |
| `config/integraciones` (Tienda online) | `/catalogo/tienda-online` | Productos agregados a Tiendanube con su estado, envío a la tienda y precio en la tienda (mockup 228) | CUU2.1 | `productos:editar` o `parametros:editar`; agregar y enviar productos, `productos:editar`; el precio en la tienda, `precios:editar` |
| `perfil` | `/perfil` | Datos de la cuenta, cambio de contraseña y verificación en dos pasos | — | Sesión iniciada, sin permiso propio |
| `mi-cuenta` | `/mi-cuenta` | Pedidos, devoluciones y, para mayoristas, cuenta corriente | CUU2.3, CUU7.3, CUU10.1 | Sesión de cliente (pendiente, sección 5.6) |
| `sistema` | `/sistema` | Guía viva de los componentes de `shared/ui` | — | Solo en desarrollo |

Atajos del mostrador: `F2` búsqueda, `F4` cliente, `F8` medio de pago, `F12` cobrar, `Esc` quitar la
última línea.

---

## 7. Plantilla de una feature

Ejemplo completo: `inventario/stock`.

```
features/inventario/stock/
├─ stock.feature.ts
├─ stock.routes.ts
├─ stock.secciones.ts         pestañas Stock y Movimientos, cada una con su ruta
├─ data-access/
│  ├─ stock.api.ts
│  ├─ movimientos.ts           textos de los tipos, sellos de nivel y cálculo del ajuste (con su spec)
│  └─ models/
│     └─ stock.dto.ts          alias del contrato: StockFila, StockDetalle, MovimientoStockFila, AjusteStock
├─ pages/
│  ├─ stock-page.ts            tabla + filtros + app-panel-detalle de la variante activa, PageQuery en la URL
│  └─ movimientos-page.ts      historial con filtros por tipo, fechas y variante
└─ components/
   └─ ajustar-stock.ts         drawer del ajuste manual (cierra con el ajuste confirmado)
```

**Checklist para crear una feature nueva:**

- [ ] Carpeta en `features/` con la estructura de la sección 5.2.
- [ ] `<feature>.routes.ts` con `export default` y `permissionGuard` en cada ruta (salvo `perfil`, sección 5.6).
- [ ] `<feature>.feature.ts` con rutas e ítems de menú, cada uno con su permiso.
- [ ] Feature agregada en `app.features.ts` (una línea).
- [ ] Permisos nuevos agregados al catálogo del backend (`shared/auth/permisos.ts`) y tipos regenerados.
- [ ] Tipos regenerados con `npm run contrato` después del último cambio del backend; DTOs como alias de esos tipos.
- [ ] Ruta de `PaginaPendiente` reemplazada por la página real.
- [ ] `.api.ts` sin lógica de pantalla; las `pages` no llaman a `HttpClient` directamente.
- [ ] Estados de carga (esqueleto), vacío y error con «Reintentar» en cada panel.
- [ ] Códigos de error nuevos agregados al catálogo con su texto.
- [ ] Textos revisados con las reglas de `CLAUDE.md`.
- [ ] Pantalla revisada contra `design-system.md`, su mockup de referencia y `/sistema`.
- [ ] Tests de la sección 9.

---

## 8. Convenciones

| Tema | Convención |
|---|---|
| Idioma | Dominio en español (`producto`, `variante`, `venta`); términos técnicos en inglés (`store`, `api`, `page`, `guard`) |
| Archivos | kebab-case con sufijo: `stock-page.ts`, `stock.api.ts`, `stock.store.ts`, `stock-fila.dto.ts`, `auth.guard.ts`, `ars.pipe.ts` |
| Clases | PascalCase sin sufijo `Component`: `StockPage`, `StockDetalle`, `AjusteDialog` |
| Selectores | Prefijo `app-`: `<app-sello>`, `<app-tabla>`; directivas sobre elementos nativos: `[appBoton]`, `[appInput]` |
| Componentes | Standalone, `OnPush`, `input()`, `output()`, `inject()`; template en archivo aparte cuando supera unas 30 líneas |
| Estado | `signal` privado con versión pública de solo lectura (`asReadonly()`) |
| Suscripciones | Se evitan; si son necesarias, `takeUntilDestroyed()` |
| Estilos | Solo tokens `var(--…)`; sin hexadecimales; estilos de componente encapsulados, salvo `shared/ui`, cuyos estilos son globales (`design-system.md`, «Arquitectura de estilos») |
| Textos de interfaz | Reglas de `CLAUDE.md`: formales, impersonales, botones en infinitivo |
| Formato de código | Prettier (`.prettierrc` del repo). ESLint no está configurado (sección 5.3) |
| Commits | Conventional Commits en una línea, según `CLAUDE.md` |

---

## 9. Testing

| Qué | Herramienta | Alcance |
|---|---|---|
| Stores, pipes, guards, mapeo de errores, `PageQuery` | Vitest | Obligatorio para todo lo nuevo en `core` y `shared/data-access` |
| Componentes de `shared/ui` críticos (`tabla`, `sello`, `campo`, `autocompletar`, `selector-referencia`, `lista-referencia`) | Vitest con `TestBed` | Comportamiento visible, no detalles internos |
| Pantallas y drawers con lógica propia (filtros en la URL, reglas de un formulario, permisos) | Vitest con `TestBed`, `RouterTestingHarness` y `HttpTestingController` | Lo que la persona ve y lo que se envía a la API; ejemplos en `inventario/stock` y en el formulario de producto |

No se escriben tests end to end. Los archivos `.spec.ts` vacíos no se commitean.

---

## 10. Inconsistencias detectadas en la documentación

Diferencias encontradas entre la Etapa 3 y el repositorio. El equipo debe resolverlas antes de
implementar las features afectadas.

| # | Inconsistencia | Fuentes | Afecta a |
|---|---|---|---|
| 10.3 | RN13 (una promoción no puede superponerse con otra) contradice RNS-DESC-07 (se aplica la de mayor beneficio). Resuelta en las decisiones de implementación (`DESCUENTO`): los descuentos se superponen y rige el de mayor beneficio, sin sumarse | CURS9 · Etapa 3 | Descuentos y mostrador |
| 10.4 | CUU9.1 pide «SKU» y «marca» al producto; las reglas definen `codigo_interno` en el producto, SKU por variante, y no existe la entidad Marca. Resuelta en las decisiones de implementación (`PRODUCTO`): código interno en el producto, SKU por variante y sin marca | CUU9.1 · RNS-STK-10/11 | Productos |
| 10.5 | El flujo de CUU9.5 (ajuste de stock) está copiado de CUU9.3 y describe una promoción. Resuelta en las decisiones de implementación (`MOVIMIENTO_STOCK`): cantidad a sumar o restar y motivo obligatorio | CUU9.5 | Stock |
| 10.6 | CUU1.1 devuelve «ubicación en depósito», que no figura en las reglas ni en el modelo de stock. Resuelta en las decisiones de implementación (`STOCK_DISPONIBLE`): la ubicación no se registra | CUU1.1 | Stock y mostrador |
| 10.7 | «Pendiente de facturación» (CURS01, camino 3.a) no es un estado de venta en RNS-VENTA-05. Resuelta en las decisiones de implementación (`VENTA`): la venta tiene un estado de facturación propio, independiente de su estado | CURS01 · RNS-VENTA-05 | Mostrador e historial |
| 10.8 | El riesgo R08 menciona PostgreSQL; `docker-compose.yml` usa MySQL 8.4 | Etapa 3 · Repositorio | Backend |

---

## 11. Referencias

**Referencia analizada (App-web, `Front_V2/src/app/`):**
[app.routes.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/app.routes.ts) ·
[app.config.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/app.config.ts) ·
[baseCrudService.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/shared/base/baseCrudService.ts) ·
[basePagedComponent.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/shared/base/basePagedComponent.ts) ·
[error.interceptor.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/core/interceptors/error.interceptor.ts) ·
[auth.guard.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/core/guards/auth.guard.ts) ·
[cache-service.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/core/services/cacheService/cache-service.ts) ·
[menu-service.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/core/services/menuService/menu-service.ts) ·
[dialog-service.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/shared/services/dialogService/dialog-service.ts) ·
[libros-read.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/features/libros/components/read/libros-read.ts) ·
[libros-update.ts](https://github.com/AgosUTN/App-web/blob/main/Front_V2/src/app/features/libros/components/update/libros-update.ts) ·
[Evaluación técnica y mejoras propuestas.md](https://github.com/AgosUTN/App-web/blob/main/docs/Evaluaci%C3%B3n%20t%C3%A9cnica%20y%20mejoras%20propuestas.md)

**Documentación del proyecto:**

| Documento | Secciones usadas |
|---|---|
| Entrega 1 | Objetivos, procesos 01 a 05 |
| Entrega 2 | Factibilidad técnica, arquitectura cloud, decisión Tiendanube |
| Etapa 3 | Actores, reglas de negocio, casos de uso 1 y 9, alcance del prototipo (137 PF), riesgos R02 y R08 |
| `design-system.md` | Identidad visual, tokens, componentes y patrones de pantalla |
| `docs/mockups/` | Pantallas de referencia por tipo (tablero, listado, formulario, detalle, teléfono) |
