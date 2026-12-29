# Convenciones del backend

API de negocio del ERP de Bazar Champagne Florentina. Este documento es la fuente de verdad de cómo se construye
cada módulo. Todos los CRUD siguen la misma estructura; las diferencias entre módulos están en sus reglas de
negocio, nunca en la forma de validar, responder o informar errores.

| Dato                     | Valor                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Stack                    | Node.js · Express 5 · TypeScript · MikroORM 7 (MySQL) con decoradores legacy         |
| Prefijo de la API        | `/api`                                                                               |
| Contrato con el frontend | OpenAPI en `/api/openapi.json` y `/api/docs`; el frontend genera sus tipos desde ahí |
| Textos                   | Mensajes de error formales e impersonales, según `CLAUDE.md`                         |
| Commits                  | Conventional Commits, según `CLAUDE.md`                                              |

Documentos relacionados: `frontend/docs/arquitectura-frontend.md` (secciones 5.6 a 5.10: sesión, errores, paginación
y tipos que el frontend espera).

---

## 1. Estructura de carpetas

```
backend/src/
├─ index.ts                     arranque: configuración, ORM y servidor
├─ app.ts                       crea la app de Express (separada de index.ts para testearla con Supertest)
├─ config/
│  └─ env.ts                    variables de entorno validadas con Zod; si falta una, el servidor no arranca
├─ scripts/                     tareas que se ejecutan a mano con `npm run` (configurar la caja de Mercado Pago, sección 7.7)
├─ shared/
│  ├─ db/                       base.entity.ts, configuración de MikroORM, em(), uso.ts, eventos-venta.ts, eventos-producto.ts, eventos-stock.ts y descuentos.ts
│  ├─ http/                     api-error.ts, error-handler.ts, validar.ts, paginacion.ts, buscar-o-fallar.ts
│  ├─ auth/                     autenticar.ts, require-permission.ts, permisos.ts, sesion.ts (JWT y cookies)
│  ├─ openapi/                  armado del documento y publicación en /api/docs
│  ├─ cifrado.ts                claves derivadas de JWT_SECRET, cifrado y hash con clave
│  ├─ dinero.ts                 operaciones con montos en centavos
│  ├─ fecha.ts                  día calendario en la zona horaria de Argentina
│  └─ logger.ts                 configuración de pino
└─ modules/
   ├─ index.ts                  lista de módulos y de entidades: una línea por módulo
   ├─ auth/                     inicio de sesión, sesión actual y operaciones sobre la propia cuenta
   └─ <modulo>/                 un módulo por recurso (sección 2)

backend/test/                   tests de Vitest y Supertest (sección 11), fuera de src/ para que tsc no los compile
```

---

## 2. Estructura de un módulo

Cada recurso es una carpeta dentro de `modules/`. Ejemplo con categorías:

```
modules/categorias/
├─ categoria.entity.ts          entidad de MikroORM
├─ categorias.routes.ts         rutas: permiso, validación y controlador; exporta también su documentación OpenAPI
├─ categorias.schemas.ts        esquemas Zod de ENTRADA (alta, edición, página, params) y sus DTOs
├─ categorias.dto.ts            DTOs de SALIDA en Zod (fila y detalle)
├─ categorias.mapper.ts         entidad → DTO de salida
├─ categorias.service.ts        consultas al ORM y reglas de negocio
├─ categorias.controller.ts     traducción HTTP: recibe lo validado, llama al servicio, mapea y responde
└─ categorias.errors.ts         códigos de error del módulo
```

El módulo `auth` no tiene entidad propia: lee al usuario y registra su acceso a través del servicio de `usuarios`.

### 2.1 Responsabilidad de cada archivo

| Archivo           | Hace                                                                                           | No hace                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `*.routes.ts`     | Declara cada endpoint con `requirePermission` y `validar` (excepción: `auth`, sección 6.2)     | Lógica de ningún tipo                                          |
| `*.schemas.ts`    | Valida la entrada; sus tipos son los DTOs de entrada (`XAltaDto`, `XEdicionDto`, `XPaginaDto`) | Validar reglas de negocio que requieren la base de datos       |
| `*.dto.ts`        | Define la forma exacta de la respuesta (`XFilaDto`, `XDetalleDto`)                             | Exponer campos internos (contraseñas, claves técnicas sin uso) |
| `*.mapper.ts`     | Convierte entidades en DTOs de salida, con el tipo de retorno atado al DTO                     | Consultas ni reglas                                            |
| `*.service.ts`    | Consultas, reglas de negocio (citando su código RNS), transacciones; lanza `ApiError`          | Conocer `req` o `res`                                          |
| `*.controller.ts` | Toma `res.locals.validado`, llama al servicio, aplica el mapper y responde                     | Acceder al ORM, `try/catch`, traducir errores                  |
| `*.errors.ts`     | Declara los errores de negocio del módulo con su status, código y mensaje                      | —                                                              |

### 2.2 Ejemplo completo de un endpoint

```ts
// categorias.routes.ts
export const categoriasRouter = Router();

categoriasRouter.get(
  "/",
  requirePermission("parametros:editar"),
  validar({ query: categoriaPaginaSchema }),
  controller.listar,
);
categoriasRouter.get(
  "/:id",
  requirePermission("parametros:editar"),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
categoriasRouter.post(
  "/",
  requirePermission("parametros:editar"),
  validar({ body: categoriaAltaSchema }),
  controller.crear,
);
categoriasRouter.put(
  "/:id",
  requirePermission("parametros:editar"),
  validar({ params: idParamsSchema, body: categoriaEdicionSchema }),
  controller.actualizar,
);
categoriasRouter.delete(
  "/:id",
  requirePermission("parametros:editar"),
  validar({ params: idParamsSchema }),
  controller.eliminar,
);
```

```ts
// categorias.schemas.ts
export const categoriaAltaSchema = z
  .object({
    nombre: z.string().trim().min(1).max(80),
    descripcion: z.string().trim().min(1).max(255),
    padreId: z.number().int().positive().nullable(),
  })
  .strict();
export type CategoriaAltaDto = z.infer<typeof categoriaAltaSchema>;

export const categoriaPaginaSchema = esquemaPagina({
  ordenables: ["nombre", "id"],
  filtros: { padreId: z.coerce.number().int().optional() },
});
```

```ts
// categorias.dto.ts
export const categoriaFilaDto = z.object({
  id: z.number(),
  nombre: z.string(),
  padre: z.string().nullable(),
});
export const categoriaDetalleDto = categoriaFilaDto.extend({
  padreId: z.number().nullable(),
  subcategorias: z.number(),
});
export type CategoriaFilaDto = z.infer<typeof categoriaFilaDto>;
export type CategoriaDetalleDto = z.infer<typeof categoriaDetalleDto>;
```

```ts
// categorias.mapper.ts
export const CategoriaMapper = {
  fila: (c: Categoria): CategoriaFilaDto => ({
    id: c.id,
    nombre: c.nombre,
    padre: c.padre?.nombre ?? null,
  }),
  detalle: (c: Categoria): CategoriaDetalleDto => ({
    ...CategoriaMapper.fila(c),
    padreId: c.padre?.id ?? null,
    subcategorias: c.subcategorias.count(),
  }),
};
```

```ts
// categorias.controller.ts
export const controller = {
  async listar(_req: Request, res: Response) {
    const pagina = await service.listar(res.locals.validado.query);
    res.json({ ...pagina, datos: pagina.datos.map(CategoriaMapper.fila) });
  },
  async crear(_req: Request, res: Response) {
    const categoria = await service.crear(res.locals.validado.body);
    res.status(201).json({ datos: CategoriaMapper.detalle(categoria) });
  },
  // obtener, actualizar y eliminar siguen el mismo patrón
};
```

```ts
// categorias.service.ts
export const service = {
  listar: (query: CategoriaPaginaDto) =>
    paginar(em(), Categoria, query, { buscarEn: ["nombre"] }),

  async crear(dto: CategoriaAltaDto): Promise<Categoria> {
    const padre = dto.padreId
      ? await buscarOFallar(Categoria, dto.padreId)
      : null; // RNS-CAT-08
    if (await existeHermana(dto.nombre, padre))
      throw new ApiError(ERRORES.NOMBRE_DUPLICADO); // RNS-CAT-13
    const categoria = em().create(Categoria, { ...dto, padre });
    await em().flush();
    return categoria;
  },
};
```

```ts
// categorias.errors.ts
export const ERRORES = {
  NOMBRE_DUPLICADO: {
    status: 409,
    code: "CATEGORIA_NOMBRE_DUPLICADO",
    mensaje: "Ya existe una categoría con ese nombre en el mismo nivel.",
  },
  CON_SUBCATEGORIAS: {
    status: 409,
    code: "CATEGORIA_CON_SUBCATEGORIAS",
    mensaje: "La categoría tiene subcategorías y no puede eliminarse.",
  },
  CICLO: {
    status: 409,
    code: "CATEGORIA_CICLO",
    mensaje:
      "La categoría no puede depender de sí misma ni de una subcategoría propia.",
  },
} as const satisfies Record<string, DefinicionError>;
```

### 2.3 Registro de módulos

`modules/index.ts` tiene una línea por módulo. `app.ts` los monta bajo `/api` sin conocerlos uno por uno:

```ts
export const MODULOS: Modulo[] = [
  { ruta: "/auth", router: authRouter, openapi: authOpenApi, publico: true },
  { ruta: "/categorias", router: categoriasRouter, openapi: categoriasOpenApi },
  // una línea por módulo
];

export const ENTIDADES = [
  Rol,
  Usuario,
  Categoria,
  // una línea por módulo
];
```

La autenticación se aplica una sola vez a todos los módulos que no son públicos. Los permisos se declaran en
cada ruta. `ENTIDADES` registra las entidades de MikroORM de forma explícita, sin rutas con comodines, para que el
ORM las encuentre igual al compilar con `tsc` y al ejecutar los tests con Vitest.

### 2.4 Reglas entre módulos

- Las reglas de negocio viven en los servicios. Los controladores no acceden al ORM y los servicios no conocen
  Express.
- Un módulo que necesita a otro llama a su **servicio**. Nunca escribe sobre entidades de otro módulo: por
  ejemplo, ventas descuenta stock con `stockService.registrarMovimiento`, para que las reglas de stock (RNS-MOV) estén
  en un solo lugar.
- Leer relaciones entre entidades de distintos módulos a través del ORM está permitido.

---

## 3. Rutas y respuestas

### 3.1 Nombres

| Elemento            | Convención                                                 | Ejemplo                        |
| ------------------- | ---------------------------------------------------------- | ------------------------------ |
| Ruta                | Español, plural, kebab-case                                | `/api/ordenes-de-compra`       |
| Campos JSON         | Español, camelCase                                         | `padreId`, `fechaEmision`      |
| Columnas de la base | snake_case (estrategia por defecto de MikroORM)            | `padre_id`                     |
| Valores de enums    | MAYÚSCULAS con guiones bajos, como en el modelo de dominio | `PENDIENTE_APROBACION`         |
| Archivos            | kebab-case con sufijo                                      | `ordenes-de-compra.service.ts` |

### 3.2 Verbos, códigos y forma de la respuesta

| Operación         | Endpoint                      | Éxito | Cuerpo                                          |
| ----------------- | ----------------------------- | ----- | ----------------------------------------------- |
| Listar            | `GET /recursos`               | 200   | `{ datos: XFilaDto[], total, pagina, tamanio }` |
| Obtener           | `GET /recursos/:id`           | 200   | `{ datos: XDetalleDto }`                        |
| Crear             | `POST /recursos`              | 201   | `{ datos: XDetalleDto }`                        |
| Editar            | `PUT /recursos/:id`           | 200   | `{ datos: XDetalleDto }`                        |
| Eliminar          | `DELETE /recursos/:id`        | 200   | `{ datos: { baja: 'fisica' \| 'logica' } }`     |
| Acción de negocio | `POST /recursos/:id/<accion>` | 200   | `{ datos: XDetalleDto }`                        |

- `PUT` recibe el formulario completo de edición: el frontend usa un único formulario de alta y edición.
- Los cambios de estado no se hacen con `PUT`: son acciones con nombre (`POST /ventas/:id/cancelar`,
  `POST /devoluciones/:id/aprobar`), para que cada transición valide su regla.

### 3.3 Paginación, orden y filtros

Coincide con `PageQuery` del frontend.

| Parámetro          | Tipo            | Por defecto                  | Notas                                                              |
| ------------------ | --------------- | ---------------------------- | ------------------------------------------------------------------ |
| `pagina`           | entero ≥ 1      | 1                            | Empieza en 1                                                       |
| `tamanio`          | entero 1 a 100  | 25                           |                                                                    |
| `orden`            | texto           | primer valor de `ordenables` | Solo columnas de la lista blanca del módulo                        |
| `direccion`        | `asc` \| `desc` | `asc`                        |                                                                    |
| `q`                | texto, máx. 100 | —                            | Búsqueda libre en las columnas que define el módulo                |
| Filtros            | según el módulo | —                            | Parámetros propios (`padreId`, `estado`), declarados en el esquema |
| `incluirInactivos` | booleano        | `false`                      | Solo en maestros (baja lógica, sección 7.2)                        |

`esquemaPagina({ ordenables, filtros })` arma el esquema Zod y `paginar(em, entidad, query, opciones)` devuelve
`{ datos, total, pagina, tamanio }`. Nunca se ordena por una columna que llega del cliente sin pasar por la lista
blanca.

---

## 4. Validación

Middleware `validar({ params, body, query })` en `shared/http/validar.ts`:

- Valida cada parte de la request con su esquema Zod y guarda el resultado en `res.locals.validado`
  (`params`, `body`, `query`). En Express 5 `req.query` es de solo lectura: **nunca** se reasigna.
- Los esquemas de body usan `.strict()`: un campo no declarado es un error.
- Los parámetros numéricos de URL y query se convierten con `z.coerce`.
- Si falla, responde 400 con `code: 'VALIDACION'` y `campos` por cada campo inválido:

| Situación                                    | Código del campo                      |
| -------------------------------------------- | ------------------------------------- |
| Falta o es nulo cuando no se permite         | `REQUERIDO`                           |
| Tipo o formato incorrecto                    | `FORMATO_INVALIDO`                    |
| Texto más corto o más largo que lo permitido | `DEMASIADO_CORTO` · `DEMASIADO_LARGO` |
| Número fuera de rango                        | `FUERA_DE_RANGO`                      |
| Valor que no está en la lista permitida      | `VALOR_NO_PERMITIDO`                  |
| Campo no declarado                           | `CAMPO_NO_PERMITIDO`                  |

Las validaciones de forma van en el esquema. Las que necesitan la base de datos (duplicados, existencia,
ciclos) van en el servicio.

---

## 5. Errores

### 5.1 Formato único

Todas las respuestas de error tienen la forma que espera el frontend (`ApiError`):

```json
{
  "status": 409,
  "code": "CATEGORIA_CON_SUBCATEGORIAS",
  "mensaje": "La categoría tiene subcategorías y no puede eliminarse."
}
```

- `code` es estable: el frontend lo usa para elegir el texto y el lugar donde mostrarlo.
- `mensaje` es formal e impersonal. Nunca incluye detalles internos (SQL, stack, nombres de tablas).
- `campos` solo aparece en errores de validación o cuando una regla de negocio apunta a un campo
  (por ejemplo, `{ "nombre": "CATEGORIA_NOMBRE_DUPLICADO" }`). Si no hay campos, la propiedad se omite.
- `detalle` solo aparece cuando un servicio externo informó algo sobre el error, como el motivo de un rechazo de
  ARCA (sección 7.11). Es el texto del servicio, sin modificar.
- `excesos` solo aparece cuando un documento de compra supera una tolerancia: cada valor con su `campo`
  (`lineas.2.cantidadRemito`), el `maximo` admitido y el `exceso`.

### 5.2 Manejador central

`shared/http/error-handler.ts` es el único lugar que arma respuestas de error. Los controladores no tienen
`try/catch`: Express 5 envía al manejador los errores de las funciones `async`.

| Origen                                        | Status              | `code`                                                                 |
| --------------------------------------------- | ------------------- | ---------------------------------------------------------------------- |
| `ApiError` lanzado por un servicio            | El de su definición | El de su definición                                                    |
| Validación de Zod                             | 400                 | `VALIDACION`                                                           |
| JSON mal formado en el body                   | 400                 | `JSON_INVALIDO`                                                        |
| Sin sesión, token vencido o usuario inactivo  | 401                 | `SESION_INVALIDA`                                                      |
| Permiso insuficiente                          | 403                 | `SIN_PERMISO`                                                          |
| `NotFoundError` de MikroORM (`buscarOFallar`) | 404                 | `NO_ENCONTRADO`                                                        |
| Ruta inexistente                              | 404                 | `RUTA_INEXISTENTE`                                                     |
| Clave única violada                           | 409                 | `DUPLICADO`                                                            |
| Clave foránea violada                         | 409                 | `EN_USO`                                                               |
| Body de más de 1 MB                           | 413                 | `CUERPO_DEMASIADO_GRANDE`                                              |
| Límite de intentos de inicio de sesión        | 429                 | `DEMASIADOS_INTENTOS`                                                  |
| Cualquier otro                                | 500                 | `ERROR_INTERNO` (se registra con su stack; la respuesta no lo incluye) |

### 5.3 Errores de negocio

Cada módulo declara los suyos en `<modulo>.errors.ts` con el prefijo del recurso
(`CATEGORIA_…`, `VENTA_…`). El servicio los lanza con `throw new ApiError(ERRORES.X)` y, si la regla apunta a un
campo, con `throw new ApiError(ERRORES.X, { campo: 'nombre' })`. Para reglas de negocio se usa 409; 422 no se
utiliza.

---

## 6. Autenticación y autorización

### 6.1 Sesión

- JWT firmado con `JWT_SECRET`, en la cookie `access_token`: `httpOnly`, `sameSite: 'strict'`,
  `secure` en producción (`NODE_ENV === 'production'`).
- **Duración:** la define `JWT_EXPIRES_IN` (`3h`), con el formato `<número><s|m|h|d>`; vale para el token y la
  cookie, sin renovación. Al vencer, el frontend recibe 401 y redirige al login conservando la ruta.
- Payload: `{ sub: idUsuario, iat }`. Los permisos no viajan en el token: `autenticar` los lee del rol del usuario en
  cada request, de modo que un cambio de permisos o una desactivación rige de inmediato.
- **Cierre de sesiones:** al cambiar o restablecer una contraseña se guarda `USUARIO.sesiones_validas_desde`, y
  `autenticar` rechaza con 401 `SESION_INVALIDA` toda sesión emitida antes (`iat`). Quien cambia su propia contraseña
  recibe una cookie nueva y conserva la sesión en curso.
- Contraseñas con `bcrypt` (costo 10). El hash nunca sale de la base: ningún DTO lo incluye.
- **Claves derivadas:** lo que no es la sesión se firma o se cifra con una clave propia, derivada de `JWT_SECRET` con
  `claveDerivada(uso)` (`shared/cifrado.ts`, HKDF-SHA256): el desafío del inicio de sesión, el hash de los códigos de
  verificación y la clave de la aplicación de autenticador (AES-256-GCM). Así, ninguno de esos valores sirve como
  sesión ni para otro uso.

### 6.2 Endpoints

| Endpoint                                   | Acceso                         | Respuesta                                                            |
| ------------------------------------------ | ------------------------------ | -------------------------------------------------------------------- |
| `POST /api/auth/login`                     | Público, con límite por IP     | `{ datos: InicioSesionDto }`; cookie de sesión o cookie de desafío   |
| `POST /api/auth/login/verificar`           | Cookie de desafío, con límite  | Cookie de sesión + `{ datos: UsuarioSesionDto }`                     |
| `POST /api/auth/login/enviar-codigo`       | Cookie de desafío, con límite  | `{ datos: CodigoEnviadoDto }`                                        |
| `POST /api/auth/logout`                    | Público                        | 204, sin cuerpo; borra las cookies                                   |
| `GET /api/auth/me`                         | Autenticado                    | `{ datos: UsuarioSesionDto }` con `id`, `nombre`, `rol` y `permisos` |
| `GET /api/auth/perfil`                     | Autenticado                    | `{ datos: PerfilDto }`                                               |
| `POST /api/auth/contrasena/enviar-codigo`  | Autenticado, con límite        | `{ datos: CodigoEnviadoDto }`                                        |
| `POST /api/auth/contrasena`                | Autenticado, con límite        | Cookie de sesión renovada + `{ datos: PerfilDto }`                   |
| `POST /api/auth/autenticador/iniciar`      | Autenticado, con límite        | `{ datos: ClaveAutenticadorDto }` con el QR y la clave               |
| `POST /api/auth/autenticador/activar`      | Autenticado, con límite        | `{ datos: PerfilDto }`                                               |
| `POST /api/auth/autenticador/enviar-codigo`| Autenticado, con límite        | `{ datos: CodigoEnviadoDto }`                                        |
| `POST /api/auth/autenticador/desactivar`   | Autenticado, con límite        | `{ datos: PerfilDto }`                                               |

- El login recibe `{ nombreUsuario, contrasena }` y actualiza `ultimo_acceso` (RNS-USU-01). Ante usuario
  inexistente, inactivo, sin contraseña o con contraseña incorrecta, la respuesta es siempre la misma (401,
  `CREDENCIALES_INVALIDAS`), para no revelar qué dato falló.
- **Inicio de sesión en dos pasos.** Si el usuario activó la verificación en dos pasos, el login no emite la sesión ni
  registra el acceso: responde `{ usuario: null, segundoFactor: true }` y emite la cookie `verificacion_pendiente`
  (el desafío: `httpOnly`, `sameSite: 'strict'`, ruta `/api/auth`, 5 minutos). `/login/verificar` recibe
  `{ codigo, metodo }`, con `metodo` `APLICACION` o `CORREO`, y recién entonces emite la sesión. Sin desafío válido
  responde 401 `VERIFICACION_VENCIDA`.
- **Códigos.** Un código incorrecto, vencido, agotado o ya utilizado responde siempre 409
  `CODIGO_VERIFICACION_INVALIDO`, con el campo `codigo`. No es un 401 para que el frontend no lo trate como una sesión
  vencida. Los códigos por correo los emite y los comprueba `verificacionService` (`modules/verificacion`, sin rutas):
  6 dígitos, 10 minutos, un solo uso, 5 intentos y un minuto entre envíos (429 `CODIGO_ENVIO_RECIENTE`). Los códigos
  de la aplicación de autenticador (TOTP: 6 dígitos cada 30 segundos, con un intervalo de tolerancia) los comprueba
  `auth.autenticador.ts` con `otplib`; `USUARIO.autenticador_ultimo_paso` impide aceptar dos veces el mismo.
- **Propia cuenta.** El cambio de contraseña exige la contraseña actual, una nueva distinta y un código. La
  verificación en dos pasos se activa en dos llamadas: `iniciar` (con la contraseña) devuelve la clave como código QR
  (`qrcode`, imagen PNG en una URL de datos) y como texto; `activar` la confirma con un código de la aplicación.
  Un administrador la desactiva con `POST /api/usuarios/:id/desactivar-autenticador` (`usuarios:administrar`).
- Límite: 10 solicitudes fallidas por IP cada 15 minutos; las exitosas no cuentan. El inicio de sesión y su segundo
  paso comparten un contador (429 `DEMASIADOS_INTENTOS`); las operaciones sobre la propia cuenta tienen otro (429
  `DEMASIADOS_INTENTOS_DE_VERIFICACION`). Los tests los reinician con `reiniciarLimitesDeIntentos`.
- En `UsuarioSesionDto`, `nombre` es el nombre de usuario y `rol` es el nombre del rol.
- Las rutas de `auth` son la única excepción a `requirePermission`: el inicio y el cierre de sesión son públicos y las
  demás solo exigen sesión, porque cada usuario opera sobre su propia cuenta. `validar` se aplica donde la ruta recibe
  datos.

### 6.3 Permisos

- `autenticar` (en `shared/auth/autenticar.ts`) verifica la cookie, carga el usuario con su rol y deja en
  `res.locals.usuario` su id, nombre, rol y permisos. Si el usuario no existe o está inactivo, responde 401
  `SESION_INVALIDA`. Se aplica una sola vez a todos los módulos no públicos y, además, en `/auth/me`.
- `requirePermission('stock:ajustar')` se declara en cada ruta y responde 403 si el usuario no tiene el permiso.
  La autorización verifica permisos, nunca el nombre del rol.
- Con varios permisos, `requirePermission('parametros:editar', 'productos:leer')` deja pasar a quien tenga al menos
  uno. Se usa en las consultas de un maestro que otra pantalla necesita para elegir valores (por ejemplo, las
  categorías y los proveedores en el formulario de productos); la escritura conserva un único permiso.
- Los roles son un maestro más: el administrador los crea con un nombre y los permisos que elige (`ROL.permisos`
  en el modelo de dominio). No existen roles fijos en el código. Un rol inactivo no otorga permisos: la sesión sigue
  siendo válida, pero `requirePermission` responde 403 y `/auth/me` devuelve la lista de permisos vacía.
- El primer usuario lo crea el backend al arrancar (administrador inicial, sección 7.5).
- El catálogo de permisos, es decir, los que exigen los endpoints, vive en `shared/auth/permisos.ts` y es la misma
  lista que usa el frontend (tipo `Permiso` de `frontend/src/app/core/auth/permisos.ts`). `/auth/me` devuelve los
  permisos del usuario para que el frontend no tenga que deducirlos.

---

## 7. Persistencia

### 7.1 Entidades

- Toda entidad extiende `BaseEntity`: `id` autoincremental, `fechaCreacion` y `fechaUltimaModificacion`
  automáticos, como en el modelo de dominio.
- Los maestros agregan `activo: boolean` (por defecto `true`) para la baja lógica.
- Las relaciones se declaran según el modelo de dominio y las decisiones de implementación. Los atributos derivados
  del modelo no se almacenan: se calculan en el servicio o en la consulta.
- Montos: `DECIMAL(12,2)` en la base. En la entidad y en el servicio se opera en centavos (enteros) con
  `shared/dinero.ts`, nunca con `number` decimal. En JSON viajan como número con dos decimales.
- Fechas: se guardan en UTC y viajan en ISO 8601. La zona de Argentina se aplica solo al mostrar.
  Excepción: una fecha sin hora (el vencimiento de una cuota) es un día calendario de Argentina, `AAAA-MM-DD`, que se
  obtiene con `diaEnArgentina` (`shared/fecha.ts`).
- Estados: enums de TypeScript con los valores del modelo.
- Direcciones: el tipo `Direccion` del modelo es un `@Embeddable` de `shared/direccion.ts`, con su esquema de entrada
  (`direccionSchema`), su DTO de salida (`direccionDto`) y `mapearDireccion`. Se guarda en la tabla de la entidad, con
  el nombre de la propiedad como prefijo de cada columna (`direccion_fiscal_calle`), y se registra en `ENTIDADES`.

**Declaración de un importe.** `shared/dinero.ts` reúne el tipo de columna, el esquema de entrada y las
conversiones. Ejemplo con `monto_minimo_compra` de `PROVEEDOR`:

```ts
// proveedor.entity.ts
/** Monto mínimo de compra al proveedor, en centavos. */
@Property({ type: MontoType })
montoMinimoCompra!: number;
```

```ts
// proveedores.schemas.ts (entrada)
montoMinimoCompra: montoSchema,

// proveedores.service.ts
proveedor.montoMinimoCompra = montoACentavos(dto.montoMinimoCompra);

// proveedores.mapper.ts
montoMinimoCompra: centavosAMonto(p.montoMinimoCompra),

// proveedores.dto.ts (salida)
montoMinimoCompra: z.number(),
```

- **Entidad.** La propiedad conserva el nombre del modelo, sin sufijo, y su JSDoc aclara que está en centavos.
  `MontoType` declara la columna `DECIMAL(12,2)`, de modo que la propiedad no lleva `precision` ni `scale`. Convierte
  por texto en ambos sentidos (`'19.99'` ↔ `1999`), sin pasar por punto flotante, y rechaza un importe que no entra
  en la columna. La auditoría registra el valor de la base (`19.99`), no los centavos.
- **Esquema.** `montoSchema` admite números mayores o iguales a 0, con hasta dos decimales y hasta `MONTO_MAXIMO`
  (9.999.999.999,99). Da los mismos códigos por campo que `porcentajeSchema`: `REQUERIDO`, `FORMATO_INVALIDO` (otro
  tipo o más de dos decimales) y `FUERA_DE_RANGO`. No redondea: un valor con más de dos decimales se rechaza.
- **Servicio.** Convierte la entrada con `montoACentavos` y opera siempre en centavos.
- **Mapper y DTO.** El mapper convierte con `centavosAMonto`; el DTO de salida declara `z.number()`.
- Los porcentajes, como las comisiones, no son montos: usan `DecimalType('number')` y `porcentajeSchema`
  (`shared/porcentaje.ts`).

### 7.2 Bajas

El servicio decide en `eliminar()`. Todos los maestros siguen el mismo criterio:

1. **Si una regla de negocio impide la baja** (por ejemplo, RNS-CAT-09: categoría con subcategorías; o un rol con
   usuarios activos, según las decisiones de implementación): 409 con el código de esa regla.
2. **Maestro utilizado**, es decir, con al menos un registro de otra entidad que lo referencia (por ejemplo, una
   categoría con productos, RNS-CAT-10): baja lógica (`activo = false`). Los listados la ocultan salvo con
   `incluirInactivos=true`.
3. **Maestro sin utilizar:** baja física.

La respuesta informa qué baja se aplicó, para que el frontend muestre «eliminado» o «desactivado».

**Verificadores de uso.** Que un maestro esté utilizado lo informan los módulos que lo referencian, no el módulo dueño:

- Cada módulo declara sus usos en un archivo `<modulo>.uso.ts` (por ejemplo, `productos.uso.ts`: una categoría o un
  proveedor asignados a un producto) y los agrega en su línea de `modules/index.ts` (`verificadoresUso`). `crearApp`
  los registra al arrancar.
- El servicio dueño consulta `estaEnUso(recurso, id)` (`shared/db/uso.ts`) en `eliminar()`. No importa a los módulos que
  lo usan: ventas, compras o movimientos de stock se conectan con productos sin crear dependencias circulares.
- Recursos verificables: `producto`, `variante`, `proveedor`, `categoria` y `cliente-mayorista`. Un recurso nuevo se
  agrega al tipo `RecursoVerificable`. Hoy declaran usos `productos` (categoría y proveedor), `stock` (variante con
  movimientos), `ventas` (variante y producto con líneas de venta, cliente mayorista con ventas), `ordenes-compra`
  (proveedor con órdenes, variante y producto con líneas de orden), `recepciones` (proveedor con recepciones, variante
  y producto recibidos), `comprobantes-proveedor` (proveedor con comprobantes, variante y producto facturados) y
  `descuentos` (categoría, producto y variante que son el alcance de un descuento).
- Los tests simulan un módulo que usa el recurso con `registrarVerificadorDeUso`, y quitan el verificador al terminar.

### 7.3 Transacciones y concurrencia

- Cada request usa su propio `EntityManager` (`RequestContext`). Los servicios lo obtienen con `em()`.
- Toda operación que escribe más de una entidad se ejecuta dentro de `em().transactional(...)`. Dentro del callback,
  `em()` devuelve el EntityManager de la transacción, de modo que los servicios de otros módulos que se llamen ahí
  participan de ella.
- Las operaciones que leen un dato derivado después de esperar un bloqueo usan el nivel READ COMMITTED: con el nivel por
  defecto de MySQL, la transacción seguiría viendo lo confirmado antes de esperar. Así lo hacen las recepciones, que
  bloquean las órdenes de compra con `ordenesCompraService.paraRecibir` y calculan lo que les queda por consumir.
- Los documentos de compra de un proveedor (recepciones, comprobantes, reclamos y pagos) lo bloquean con `proveedoresService.bloquear`
  antes que cualquier otra fila, y recién después las órdenes y el stock. Lo que falta cubrir de una factura depende de
  todos los documentos asociados, y el orden único evita que dos operaciones se esperen entre sí.
- Las operaciones sobre stock bloquean la fila (`LockMode.PESSIMISTIC_WRITE`) para evitar ventas simultáneas de
  la misma unidad. Lo hace `stockService.registrarMovimiento`, dentro de su propia transacción o de la de quien lo
  llama; el ajuste manual convierte la cantidad contada en diferencia con la fila ya bloqueada.

### 7.4 Auditoría

Se auditan los maestros (RNS-AUD). Un subscriber de MikroORM registrará sus altas, modificaciones y bajas, con el
usuario de la sesión y los valores anteriores y nuevos. Las entidades auditadas se marcan en su definición; el
servicio no escribe la auditoría a mano.

- Atributos de `OBJETO_AUDITORIA` (modelo de dominio): `fecha_hora`, usuario, `entidad`, `id_entidad`, `accion`
  (`ALTA`, `MODIFICACION`, `BAJA_LOGICA`, `BAJA_FISICA`) y `motivo_sistema` con el formato de RNS-AUD-04. Un registro
  por campo modificado; los registros son inmutables (RNS-AUD-03).
- Entidades auditadas: las de RNS-AUD-02 más `Rol` y `Usuario` (decisiones de implementación, `OBJETO_AUDITORIA`).
- Nunca se registra el hash de una contraseña ni la clave del autenticador: su cambio queda auditado como
  modificación del campo, sin sus valores.

**Mecanismo:**

- Una entidad se marca con `@Auditada('<NOMBRE>')` (`shared/db/auditada.ts`) y su nombre se agrega a
  `ENTIDADES_AUDITADAS`, que alimenta el filtro del listado. Opciones: `sinValores` (propiedades que se registran sin
  sus valores, como `hashContrasena`), `ignorar` (propiedades que no se auditan, como `ultimoAcceso`) y `cuando` (la
  entidad se audita solo si la condición se cumple). `Venta`, `LineaVenta` y `Cuota` se auditan únicamente durante la
  edición de una venta, con `contextoEdicion` (`modules/ventas/edicion.contexto.ts`). Hoy se auditan siempre
  `Categoria`, `ClienteMayorista`, `CompromisoPago`, `CondicionPago`, `Descuento`, `OrdenCompra`, `Pedido`, `Producto`,
  `ProductoVariante`, `Proveedor`, `Rol`, `ToleranciaCompra` y `Usuario`; cada maestro nuevo se
  marca desde su creación.
- `AuditoriaSubscriber` (`modules/auditoria/auditoria.subscriber.ts`, registrado en la configuración de MikroORM)
  registra un objeto por campo: en el alta, cada campo con su valor inicial (`ALTA_nombre_FROM_NULL_TO_Vajilla`); en
  una modificación, solo los campos que cambiaron; en la baja física, cada campo con su último valor; y el paso de
  `activo` de verdadero a falso, como `BAJA_LOGICA`. `CAMPO` es el nombre de la columna (`padre_id`). No se auditan
  `id`, `fechaCreacion` ni `fechaUltimaModificacion`.
- Los registros se escriben en la misma transacción que el cambio, antes de confirmarla: si la operación se revierte,
  no queda auditoría.
- El usuario sale de `contextoSesion` (`shared/auth/contexto-sesion.ts`), que `autenticar` fija para el resto de la
  request con `AsyncLocalStorage`. Un cambio sin sesión (el administrador inicial al arrancar, el último acceso del
  inicio de sesión) no se audita, porque el objeto de auditoría exige un usuario.
- `GET /api/auditoria` (`auditoria:leer`) lista los registros con filtros por entidad, registro, usuario, acción y rango
  de fechas (`desde` inclusive, `hasta` exclusivo). No hay rutas para crear, editar ni eliminar registros.

### 7.5 Esquema de la base de datos

- El esquema se sincroniza al arrancar con `orm.schema.update({ safe: true })`: crea tablas y columnas, pero no
  borra. Para sumar una entidad alcanza con registrarla en `ENTIDADES` (sección 2.3).
- Por ahora no se usan migraciones ni seeders.
- **Conexión.** `BASE_DE_DATOS`, en `.env`, elige la base con la que opera el sistema. Con `local`, el valor por defecto, es
  la del servicio `mysql`, con los datos `MYSQL_*`. Con `compartida`, la de otro servidor, con los datos de `DB_HOST`,
  `DB_PORT` (3306 por defecto), `DB_NAME`, `DB_USER` y `DB_PASSWORD`, que pueden quedar cargados aunque se use la local: si
  falta uno, el servidor no arranca. Si la base compartida exige SSL, como la de Aiven, `DB_SSL_CA` lleva el certificado de
  su autoridad (PEM en una sola línea, con `\n` en lugar de los saltos de línea) y la conexión verifica el certificado del
  servidor; la base local nunca usa SSL. El cambio rige al crear de nuevo el contenedor (`docker compose up -d backend`) y el
  registro del arranque informa la base en uso. Los tests usan siempre la base de prueba del servicio local (`PRUEBAS_DB_NAME`, `PRUEBAS_DB_USER` y
  `PRUEBAS_DB_PASSWORD`), porque vacían sus tablas.
- Excepción: el **administrador inicial**: al arrancar, si la tabla `usuario` está vacía, el backend crea el rol
  «Administrador» con todos los permisos del catálogo, los roles de referencia de RNS-ROL-01 (Gerente, Vendedor,
  Operario de depósito y Administrativo, `ROLES_DE_REFERENCIA`) cuyo nombre no exista y el usuario definido por
  `ADMIN_USUARIO`, `ADMIN_EMAIL` y `ADMIN_CONTRASENA`. Si ya existen usuarios, no hace nada; si faltan esas variables, lo informa en el log. Cada
  entorno define las suyas en `.env`: ninguna credencial queda en el repositorio.
- **Catálogos de filas fijas:** al arrancar, el backend también crea los canales de venta, los medios de pago, la
  política de devolución, los datos fiscales, las tolerancias de compra, la configuración de los vencimientos, las
  tarifas de envío (una por provincia) y la configuración de los envíos que falten, con valores iniciales que el administrador ajusta desde
  Parámetros. Las filas existentes no se modifican. Estos catálogos no tienen alta ni baja por la API: solo se
  consultan y se editan. Crea además la condición de pago «Contado» si no existe; las condiciones de pago son un
  maestro con alta y edición.

### 7.6 Archivos

Los archivos que guardan los módulos (las fotos de productos, los remitos de las recepciones y los comprobantes de los
proveedores) pasan por `archivosService` (`modules/archivos`), que expone una interfaz única: `guardar`, `obtener` y
`eliminar`. Dónde quedan los bytes lo decide la variable de entorno `ALMACENAMIENTO_ARCHIVOS`:

| Valor           | Almacenamiento                                                                 |
| --------------- | ------------------------------------------------------------------------------ |
| `base-de-datos` | Por defecto. Cada archivo es una fila de la tabla `archivo` (`MEDIUMBLOB`) |

- Para guardar los archivos en otro lugar (disco, nube) se agrega una implementación de `Almacen` en
  `modules/archivos` y su valor en `ALMACENAMIENTO_ARCHIVOS`. Los módulos que guardan archivos no cambian.
- Quien guarda un archivo conserva su clave. Si el almacenamiento no publica una dirección, el módulo sirve el archivo
  a través de su propia ruta, con su permiso (por ejemplo, `GET /api/productos/fotos/:fotoId/archivo`).
- `modules/archivos` no tiene rutas ni DTOs: solo registra su entidad en `ENTIDADES`.
- Los PDF se arman con `pdfmake`, con las fuentes estándar de PDF y sin recursos externos. La configuración de
  `pdfmake` y los formatos de importe, fecha y porcentaje están en `shared/pdf.ts`, junto con `generarBuffer`; cada
  módulo arma su documento (`comprobantes.pdf.ts`, `ordenes-compra.pdf.ts`).
- Los PDF de los comprobantes se generan la primera vez que se piden (`GET /api/comprobantes/:id/archivo`) y quedan
  guardados.
- Los PDF de las órdenes de compra (`GET /api/ordenes-compra/:id/archivo`) se generan en cada pedido y no se guardan,
  porque reflejan el estado de la orden: la cancelada y la cerrada con faltante lo informan. Se responden con
  `Cache-Control: no-store` y se descargan como adjunto (`oc-2026-0001.pdf`).
- Los documentos escaneados (remitos y comprobantes de proveedores) comparten sus tipos, su tamaño máximo y la lectura
  de su formato en `modules/archivos/documentos.ts`.
- Las subidas llegan como cuerpo binario (`express.raw`) con el límite de tamaño de cada caso, sin dependencias de
  subida de archivos. El tipo se valida por el contenido, no por el `Content-Type` ni por la extensión.

### 7.7 Pagos

El cobro con los medios de pago que tienen `requiere_procesamiento` pasa por `pagosService` (`modules/pagos`), que
expone una interfaz única, `ProcesadorPagos`: `crearCobro`, `consultarEstado`, `cancelarCobro` y `reintegrar`. Con qué
procesador se cobra lo decide la variable de entorno `PROCESADOR_PAGOS`:

| Valor          | Procesador                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `simulado`     | Por defecto. No se comunica con ningún servicio: aprueba los cobros, salvo los que terminan en ,99  |
| `mercado-pago` | Mercado Pago presencial: Código QR en el modelo dinámico, sobre la API de Orders (decisiones, D04)  |

- Para cobrar con otro procesador se agrega una implementación de `ProcesadorPagos` en `modules/pagos` y su valor en
  `PROCESADOR_PAGOS`. Los módulos que cobran no cambian.
- Los importes van en centavos. Un cobro se crea PENDIENTE y su resultado (APROBADO o RECHAZADO) se conoce al
  consultarlo; quien cobra guarda la referencia del cobro en `CUOTA.referencia_pago_externa` (RNS-CUO-05).
- El cobro creado puede traer `qr`, el contenido del código que escanea el comprador, y `vencimiento`. Quien cobra los
  guarda con la referencia. El detalle de la venta los devuelve en `cobro` mientras el cobro está en proceso, con el
  código como imagen PNG en una URL de datos (`qrcode`).
- `cancelarCobro(referencia)` devuelve `false` si el procesador no lo canceló, por ejemplo porque ya se pagó o venció:
  quien lo pidió consulta entonces su estado.
- Si el procesador no responde o informa un error que no es un rechazo, la operación falla con 503
  `PAGO_PROCESADOR_NO_DISPONIBLE`. El motivo queda en el log, sin credenciales, y no viaja en la respuesta.
- `modules/pagos` no tiene entidad, rutas ni DTOs: lo usan los servicios de ventas y de devoluciones.

**Mercado Pago.** `procesador-mercado-pago.ts` usa `fetch`, sin el SDK. La referencia del cobro es el id de la order.

| Estado de la order                                                                   | Cobro     |
| ------------------------------------------------------------------------------------ | --------- |
| `processed`, también con un reembolso parcial                                        | APROBADO  |
| `expired`, `canceled`, `failed` y `refunded` (reembolsada por completo)              | RECHAZADO |
| `created` y cualquier otro: el resultado no es definitivo y se vuelve a consultar    | PENDIENTE |

- Cada creación, cancelación y reembolso lleva su `X-Idempotency-Key`. Si la respuesta no llega o es un error del
  servidor, la operación se repite una sola vez con la misma clave, para no duplicarla.
- `external_reference` admite solo letras, números, guiones y guiones bajos, y no se repite entre orders: lleva la
  descripción de la venta adaptada a ese formato y un sufijo propio de cada cobro (`Venta-V-00412-1f0c9a3e`).
- Con `mercado-pago`, `MP_ACCESS_TOKEN` y `MP_USER_ID` son obligatorias: si falta una, el servidor no arranca.
  `MP_EXTERNAL_STORE_ID` y `MP_EXTERNAL_POS_ID` identifican la sucursal y la caja, con letras y números; por defecto,
  `SUCURSAL01` y `SUCURSAL01CAJA01`.
- **Sucursal y caja.** Las orders exigen una caja creada en la cuenta de Mercado Pago. Se crea una sola vez por cuenta,
  con las credenciales cargadas en `.env`:

  ```
  docker compose up -d backend
  docker compose exec backend npm run mp:configurar
  ```

  El script (`src/scripts/configurar-mercado-pago.ts`) busca la sucursal y la caja por su identificador externo y crea
  solo lo que falta: puede repetirse. La API exige la ubicación de la sucursal y los datos fiscales del negocio no la
  incluyen: se crea con una ubicación de prueba (`UBICACION_DE_PRUEBA`). Antes de operar con la cuenta real, esa
  constante se reemplaza por el domicilio y las coordenadas del local, porque Mercado Pago los usa para calcular
  impuestos y para ubicar el comercio en su mapa.
- Los tests no se comunican con Mercado Pago: simulan `fetch`.

### 7.8 Eventos de una venta

Lo que otros módulos hacen cuando una venta se completa o se cancela se declara como manejador, sin que el módulo de
ventas los conozca (`shared/db/eventos-venta.ts`). Funciona igual que los verificadores de uso (sección 7.2):

- Cada módulo declara sus manejadores (`{ evento, modulo, manejar(ventaId) }`) y los agrega en su línea de
  `modules/index.ts` (`manejadoresVenta`). `crearApp` los registra al arrancar.
- Eventos: `COMPLETADA` (el cobro quedó confirmado y el stock, descontado), `EDITADA` (los datos de la venta se
  modificaron, sección 7.13) y `CANCELADA`.
- El servicio de ventas llama a `notificarEventoDeVenta(evento, ventaId)` dentro de su transacción: `em()` devuelve el
  EntityManager de la venta, y lo que escriba el manejador se confirma o se revierte con ella.
- Si un manejador lanza un error, la operación sobre la venta no se realiza. Sirve para impedirla con un `ApiError`
  propio (por ejemplo, un pedido despachado impide la cancelación, RNS-VENTA-16).
- Hoy los declaran `devoluciones` (`devoluciones.eventos.ts`): impide la cancelación y la edición de una venta con
  devoluciones en curso; `pedidos` (`pedidos.eventos.ts`): crea el pedido de la venta completada con envío, lo actualiza
  con la venta editada (o impide la edición si ya se despachó) y cancela el de la venta cancelada, o impide la
  cancelación si el pedido ya se despachó; y `comprobantes` (`comprobantes.eventos.ts`): emite el
  ticket de la venta completada, corrige el de la venta editada y emite la nota de crédito de la venta cancelada. Se ejecutan en el orden de
  `modules/index.ts`: devoluciones y pedidos van antes, para que su rechazo ocurra antes de emitir la nota.
- Las dos formas de devolver (la nota de crédito parcial y el módulo de devoluciones) comparten la cuenta de unidades e
  importes de `ventas/ventas-devueltas.ts`, que lee las tablas dentro de la transacción en curso, y el servicio
  `ventasDevolucionService` (`ventas-devolucion.service.ts`): marca la línea y la venta con devolución parcial o total
  (`actualizarEstados`) y descuenta el reintegro de las cuotas con saldo (`descontarDeCuotas`). Las dos bloquean la venta
  antes que la devolución o la nota.
- Pedidos devuelve la venta a ENTREGADA con `ventasService.marcarEntregada` cuando registra la entrega (RNS-ENV-16),
  después de bloquear la venta y luego el pedido, en el mismo orden que la cancelación.
- Los tests registran un manejador con `registrarManejadorDeVenta` y lo quitan al terminar.

**Eventos de un pedido.** Los cambios de un pedido se informan del mismo modo (`shared/db/eventos-pedido.ts`,
`manejadoresPedido` en `modules/index.ts`): `PREPARADO`, `DESPACHADO`, `SEGUIMIENTO` (el código de seguimiento cambió
después del despacho), `NO_ENTREGADO`, `REINTENTO` y `ENTREGADO`. El servicio de pedidos llama a
`notificarEventoDePedido(evento, pedidoId)` dentro de su transacción, después de guardar el cambio. Hoy lo declara
`tiendanube` (`tiendanube.envios.ts`), que deja pendiente el aviso a la tienda de la compra del pedido.

### 7.9 Correo electrónico

Los correos que envía el sistema (los códigos de verificación y el aviso de contraseña modificada) pasan por
`correoService` (`modules/correo`), que expone una interfaz única, `Correo`: `enviar({ para, asunto, texto })`. Con qué
servicio se envían lo decide la variable de entorno `SERVICIO_CORREO`:

| Valor      | Servicio                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------- |
| `simulado` | Por defecto. No se comunica con ningún servidor: cada mensaje queda en el registro del backend        |
| `smtp`     | Servidor SMTP (`nodemailer`), con `SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_CONTRASENA` y `CORREO_REMITENTE` |

- Con `smtp`, `SMTP_HOST`, `SMTP_PORT` y `CORREO_REMITENTE` son obligatorias: si falta una, el servidor no arranca. El
  puerto 465 usa TLS desde el inicio de la conexión; los demás, STARTTLS.
- Para enviar por otro medio se agrega una implementación de `Correo` en `modules/correo` y su valor en
  `SERVICIO_CORREO`. Los módulos que envían correos no cambian.
- `enviar` responde 503 `CORREO_NO_DISPONIBLE` si el servicio falla, y registra el motivo. `avisar` es para los
  mensajes que no condicionan la operación: si el servicio falla, solo se registra.
- En producción, el servicio simulado deja un aviso en el log al arrancar.
- `modules/correo` no tiene entidad, rutas ni DTOs. Los tests leen los mensajes del servicio simulado con
  `correosSimulados()`.

### 7.10 Descuentos vigentes

El descuento que rige para una línea de venta lo informa el módulo que administra las promociones, sin que el módulo
de ventas lo conozca (`shared/db/descuentos.ts`). Funciona igual que los verificadores de uso (sección 7.2):

- El módulo declara su proveedor (`{ modulo, vigentes(consultas) }`) y lo agrega en su línea de `modules/index.ts`
  (`proveedorDescuentos`). `crearApp` lo registra al arrancar. Hay un solo proveedor; sin él, ninguna línea tiene un
  descuento vigente.
- `vigentes` recibe las líneas (`varianteId`, `cantidad` y `precioUnitario` en centavos) y devuelve, en el mismo
  orden, `{ nombre, porcentaje }` o `null`. El porcentaje es de la línea, de 0 a 100 con hasta dos decimales; un valor
  fuera de ese rango es un error del proveedor y la operación no se realiza.
- El servicio de ventas lo consulta con `descuentosVigentes(consultas)` dentro de la transacción de la venta, solo por
  las líneas que no indican un descuento (decisiones de implementación, `LINEA_VENTA`).
- `GET /api/ventas/descuento-vigente` (`ventas:registrar`) informa el de una línea que se está cargando, para que la
  pantalla lo proponga.
- Lo declara `descuentos` (`descuentos.proveedor.ts`): rigen los descuentos no cancelados cuya vigencia incluye el día
  de hoy, cuyo alcance incluye la variante y cuya cantidad mínima cubre la de la línea; entre ellos, el de mayor
  beneficio (decisiones de implementación, `DESCUENTO`).
- Los tests registran un proveedor con `registrarProveedorDeDescuentos` y lo quitan al terminar.

### 7.11 Autorización de comprobantes ante ARCA

Las facturas y sus notas se autorizan ante ARCA a través de `arcaService` (`modules/arca`), que expone una interfaz
única, `AutorizadorComprobantes`: `autorizar(solicitud)` resuelve con el CAE y su vencimiento, o con el motivo del
rechazo, y `consultar(numeracion)`, con el comprobante que ARCA tiene autorizado con esa numeración o `null`. Con qué
servicio se autoriza lo decide la variable de entorno `SERVICIO_ARCA`:

| Valor          | Servicio                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| `simulado`     | Por defecto. No se comunica con ARCA: otorga un código de prueba, sin validez fiscal                  |
| `homologacion` | Servicios web de prueba de ARCA (WSAA y WSFEv1). Sus códigos no tienen validez fiscal                 |
| `produccion`   | Servicios web de ARCA. Es el único valor que emite comprobantes con validez fiscal                    |

- Con `homologacion` y `produccion`, `ARCA_CERTIFICADO` y `ARCA_CLAVE_PRIVADA` son obligatorias: si falta una, el
  servidor no arranca. Cada una lleva el archivo PEM codificado en base64, en una sola línea. El CUIT con el que se
  opera es el de los datos fiscales del negocio y debe ser el del certificado.
- El pedido de acceso se firma con `node-forge` (CMS con SHA-256). La credencial que otorga ARCA rige doce horas y se
  guarda cifrada en la tabla `acceso_arca`, con `emAparte()` (`shared/db/orm.ts`): fuera de la transacción en curso,
  para que no se pierda si la operación se revierte. Los mensajes SOAP se arman y se leen sin dependencias.
- Una implementación falla si no obtiene la respuesta de ARCA: `arcaService` registra el motivo y lanza
  `ArcaNoDisponible`. El servicio de comprobantes deja entonces el comprobante pendiente o responde 503
  `COMPROBANTE_ARCA_NO_DISPONIBLE`, según el caso (decisiones de implementación, `COMPROBANTE`).
- Un rechazo de ARCA responde 409 `COMPROBANTE_AUTORIZACION_RECHAZADA`, con el motivo en `detalle` (sección 5.1). El
  rechazo de una factura al emitirla queda en la venta (`motivoRechazoFactura`), en una transacción propia, porque la
  emisión se revierte.
- `DELETE /api/comprobantes/:id` (`ventas:cancelar`) anula un comprobante pendiente: consulta antes a ARCA su
  numeración (503 `COMPROBANTE_CONSULTA_NO_DISPONIBLE` si no responde), elimina el comprobante y renumera los
  pendientes posteriores. `POST /api/comprobantes/nota-cancelacion` emite de nuevo la nota de una venta cancelada
  (decisiones de implementación, `COMPROBANTE`). El simulador no registra lo que autoriza: su consulta responde `null`.
- La solicitud se hace con los datos fiscales bloqueados, como toda emisión (sección 7.3), para que ARCA reciba los
  comprobantes en el orden de su numeración. La espera máxima de una respuesta es de 15 segundos.
- `modules/arca` no tiene rutas ni DTOs. Reúne también los códigos de ARCA (`codigos.ts`) y la dirección del código QR
  (`qr.ts`), que usa el PDF del comprobante.
- En el simulador, un importe terminado en ,97 se rechaza y la primera solicitud de uno terminado en ,98 queda sin
  respuesta. Los tests reinician ese estado con `reiniciarArcaSimulado` y simulan otras respuestas con
  `vi.spyOn(arcaSimulado, 'autorizar')`.

### 7.12 Tienda online en Tiendanube

La tienda online es Tiendanube (canal `ECOMMERCE_PROPIO`). El sistema publica en ella el catálogo, el precio y el stock
a través de `modules/tiendanube`, que expone una interfaz única, `TiendaOnline` (`tiendanube.ts`): la autorización de la
tienda y las operaciones sobre productos, variantes, fotos y categorías. Con qué servicio se opera lo decide la
variable de entorno `SERVICIO_TIENDANUBE`:

| Valor      | Servicio                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `simulado` | Por defecto. No se comunica con Tiendanube: guarda en memoria lo que se publica                    |
| `api`      | API de Tiendanube, con la versión de `TIENDANUBE_API_VERSION` (`2025-03` por defecto)              |

- **Aplicación.** Los datos de la aplicación del negocio en el portal de socios de Tiendanube se configuran en
  Configuración › Integraciones › Tiendanube, no en el entorno: `PUT /api/tiendanube/aplicacion` (`parametros:editar`) guarda el
  identificador, el nombre y el correo electrónico de contacto (con ellos arma el `User-Agent`, `Nombre (correo)`) y la
  clave secreta, cifrada en la tabla `aplicacion_tiendanube`. La clave nunca se devuelve; sin ella, se conserva la
  guardada. Sin aplicación configurada, la vinculación responde 409 `TIENDANUBE_APLICACION_NO_CONFIGURADA`.
- **Vinculación.** `POST /api/tiendanube/conexion/vincular` (`parametros:editar`) devuelve la dirección de autorización
  de Tiendanube, con un `state` firmado con `claveDerivada` que vence a los diez minutos. Tiendanube redirige al
  retorno público `GET /api/tiendanube-retorno` (módulo con `publico: true`, como `auth`), que valida el `state`, canjea
  el código por el token y redirige a la configuración de la integración con el resultado, con una dirección relativa. La dirección
  de redirección que se registra en la aplicación es `https://<origen del sistema>/api/tiendanube-retorno`: la abre el
  navegador, de modo que funciona también en desarrollo, con el frontend en HTTPS (arquitectura del frontend, 5.12). El token no vence; se guarda cifrado en
  la tabla `conexion_tiendanube` y ninguna respuesta lo devuelve. Con el simulador, la autorización vuelve
  directamente al retorno.
- **Productos agregados.** `POST /api/tiendanube/publicaciones` (`productos:editar`) agrega productos a la integración
  sin enviarlos (estado `SIN_ENVIAR`) e informa los omitidos; `DELETE /api/tiendanube/productos/:id` (`productos:editar`)
  los quita y elimina de la tienda el que estaba publicado; `PUT /api/tiendanube/productos/:id/precio` (`precios:editar`)
  guarda el precio propio en la tienda. `GET /api/tiendanube/publicaciones` (`productos:editar` o `parametros:editar`) lista los agregados,
  paginados, con filtros por estado (incluido `PENDIENTE`), categoría y texto (nombre, código interno o SKU).
- **Publicación.** `POST /api/tiendanube/publicaciones/enviar` (`productos:editar`) solicita el envío de los productos
  indicados, o de todos los agregados, que se hace en segundo plano. `POST /api/tiendanube/productos/:id/publicar`
  (`productos:editar`) publica el producto o actualiza su publicación en la misma solicitud (decisiones de
  implementación, `PUBLICACION_TIENDANUBE`). Los identificadores que asigna Tiendanube se
  guardan como texto en tablas técnicas, fuera del modelo de dominio, y el de cada variante se vincula por su id,
  nunca por el SKU. Una huella de lo enviado evita repetir una actualización sin cambios.
- **Cambios de estado del producto.** Desactivar, activar o dar de baja un producto publicado lo oculta o lo vuelve a
  publicar en Tiendanube. Productos no conoce a la tienda: `tiendanube.eventos.ts` declara un manejador de producto
  (`shared/db/eventos-producto.ts`, `manejadoresProducto` en `modules/index.ts`), que funciona como los de venta
  (sección 7.8), con dos diferencias: lee lo que necesita antes del cambio (con la baja física, la publicación se
  elimina con el producto) y su tarea se ejecuta después de confirmarlo, en segundo plano, con su propio EntityManager;
  una falla se registra y no revierte el cambio. Los tests esperan esas tareas con `esperarTareasDeProducto`.
- **Sincronización.** `GET` y `PUT /api/tiendanube/sincronizacion` (`parametros:editar`; la consulta, como la de `GET /api/tiendanube/conexion`,
  también con `ventas:leer` o `productos:editar`, para la tienda online y las ventas de la tienda) informan y guardan la
  configuración (fila única de `sincronizacion_tiendanube`, sin valores iniciales), con la cantidad de productos en cada
  estado y el avance del envío en curso; `POST /api/tiendanube/verificar` verifica la tienda. Un cambio del producto
  (evento `MODIFICADO` de `eventos-producto.ts`) o un movimiento de stock (`shared/db/eventos-stock.ts`,
  `manejadoresStock` en `modules/index.ts`, que se ejecutan dentro de la transacción del movimiento) solo marca la
  publicación como pendiente, con la fecha del cambio en milisegundos. El envío lo hace el sincronizador
  (`tiendanube.sincronizacion.ts`), que `index.ts` arranca con el servidor: revisa cada 30 segundos, ejecuta un ciclo a
  la vez, envía de a un producto con un EntityManager propio (`emAparte()`) y cierra el pendiente solo si no llegó otro
  cambio durante el envío. Una solicitud de envío lo despierta sin esperar. Dos huellas (catálogo y variantes) evitan
  reenviar lo que no cambió y permiten actualizar solo las variantes. Los tests ejecutan los ciclos con
  `sincronizacionService.ciclo()`.
- **Estados para el listado.** `GET /api/tiendanube/productos?ids=1,2` devuelve el estado de la publicación de hasta
  100 productos, para la columna del listado.
- **Compras de la tienda.** Las compras de Tiendanube se importan como ventas de la tienda online (decisiones de
  implementación, `COMPRA_TIENDANUBE`). Si la importación está activa (`importarCompras` e `importarDesde` en
  `PUT /api/tiendanube/sincronizacion`), el sincronizador las importa antes de enviar los productos, con la única
  frecuencia de la sincronización automática (`frecuenciaMinutos`, contada desde `ultima_automatica`) o al atender un
  envío solicitado; `POST /api/tiendanube/compras/importar` lo solicita en el momento. Lee las órdenes modificadas desde la importación anterior
  (`orders?updated_at_min`), con sus envíos (`aggregates=fulfillment_orders`): la versión `2025-03` no informa el costo
  del envío ni la forma de entrega en la orden. El costo es total − subtotal + descuentos o, si la compra tiene un cupón
  o una promoción, el del detalle de la orden (`consumer_cost`), que también informa la dirección de un punto de retiro
  (`pickup_details`). La importación requiere que la
  tienda se haya vinculado con el permiso `read_orders` (409 `TIENDANUBE_SIN_PERMISO_COMPRAS`). Cada compra se procesa
  con su propio EntityManager, fuera de la sesión: sus movimientos de stock no tienen usuario. Tiendanube no conoce a
  ventas: registra, cobra, entrega en el local y cancela la venta con `ventasTiendaService` (`ventas-tienda.service.ts`), y la venta de la
  tienda responde 409 `VENTA_GESTIONADA_EN_LA_TIENDA` a la cancelación, la confirmación y la cancelación del cobro y
  el cambio de medio de pago. `GET /api/tiendanube/compras` (`ventas:leer` o `parametros:editar`) lista las compras con filtros por estado y entrega;
  `POST /api/tiendanube/compras/:id/reintentar` (`ventas:registrar` o `parametros:editar`, como la importación en el
  momento) y `POST /api/tiendanube/compras/:id/descartar`
  (`ventas:cancelar`) resuelven las que tienen un problema; `GET /api/tiendanube/compras/venta/:ventaId` (`ventas:leer`,
  `ventas:registrar` o `ventas:editar`) informa la compra de una venta, o `null`.
- **Completar una compra.** `GET /api/tiendanube/compras/:id/para-completar` (`ventas:editar`) lee en Tiendanube una
  compra con problema sin venta e informa sus productos, con la variante vinculada o la que coincide por su SKU como
  propuesta, su comprador y su entrega. `POST /api/tiendanube/compras/:id/completar` (`ventas:editar`) la registra como
  venta con las variantes, el comprador y la entrega indicados. Las cantidades y los precios son los de la compra. Si la
  compra cambió en Tiendanube desde la consulta (`fechaActualizacion`), responde 409 `TIENDANUBE_COMPRA_MODIFICADA`.
- **Avisos de entrega.** El pedido de una compra de la tienda, y el retiro en el local de la que no lleva pedido, se
  informan a Tiendanube para que avise al comprador (decisiones de implementación, `ENVIO_TIENDANUBE`). El manejador de
  pedido y las acciones `POST /api/tiendanube/compras/:id/lista-para-retirar` y `POST /api/tiendanube/compras/:id/retiro`
  (`pedidos:gestionar` o `ventas:registrar`) solo registran el aviso pendiente (tabla `aviso_envio_tiendanube`). El
  sincronizador los informa en cada revisión, antes de importar las compras, con la sincronización automática activa o
  no: actualiza todas las órdenes de envío de la compra (`PATCH orders/:id/fulfillment-orders/:fo` con el estado y
  `tracking_info`, o `POST …/tracking-events` para el intento fallido, el reintento y la entrega), de a un aviso por
  compra y en orden. Un aviso rechazado conserva el motivo y se reintenta con una espera creciente;
  `POST /api/tiendanube/compras/:id/informar-envio` (`pedidos:gestionar`, `ventas:registrar` o `parametros:editar`) lo
  informa en el momento. Requiere el permiso `write_fulfillment_orders` (409 `TIENDANUBE_SIN_PERMISO_ENVIOS` al
  informarlo en el momento). La compra informa `seguimiento`: el paso de la entrega, el pedido, el operador y el
  código, el retiro y el estado de los avisos con su motivo; `GET /api/tiendanube/compras/venta/:ventaId` lo informa
  también con `pedidos:gestionar`. El simulador guarda los avisos recibidos (`tiendaSimulada().avisos`) y el estado de
  la orden de envío de cada compra (`envios`).
- **Sincronización en un solo entorno.** `TIENDANUBE_SINCRONIZACION=inactiva` impide que el servidor arranque el
  sincronizador: con una base compartida (sección 7.5), lo ejecuta un solo entorno.
- **Categorías.** `POST /api/tiendanube/categorias/importar` (`parametros:editar`) importa las categorías de la tienda:
  vincula o crea cada una con el servicio de categorías e informa las omitidas con su motivo.
- **Sin transacciones abiertas.** Ninguna solicitud a Tiendanube se hace dentro de una transacción: el estado de la
  publicación y cada identificador recibido se guardan con su propio `flush`, de modo que una publicación interrumpida
  se retoma sin duplicar el producto.
- **Cliente.** `tiendanube-api.ts` usa `fetch` con una espera máxima de 15 segundos, el header `Authorization: Bearer`
  y el `User-Agent` de la aplicación. Ante un límite de solicitudes (429) espera lo que informa `x-rate-limit-reset`, y
  ante un error interno o una falla de la conexión reintenta con una espera creciente, hasta cuatro intentos. Los
  listados se recorren de a 200 con el header `Link`. Las fotos se suben con su contenido, porque las del sistema no
  tienen una dirección pública.
- **Errores.** `tiendaOnline` (`tiendanube.cliente.ts`) registra el motivo de cada falla y lanza `TiendanubeRechazo` (con
  el status y el motivo de Tiendanube, en texto: de una respuesta JSON, su descripción o los mensajes de cada campo, como
  `price: is invalid`) o `TiendanubeNoDisponible`. El servicio los responde como 409
  `TIENDANUBE_RECHAZO`, con el motivo en `detalle` (sección 5.1); 409 `TIENDANUBE_CREDENCIAL_INVALIDA` ante un 401; y 503
  `TIENDANUBE_NO_DISPONIBLE`.
- En el simulador, una variante con un precio terminado en ,97 se rechaza y la primera solicitud con uno terminado en
  ,98 queda sin respuesta, como en ARCA. Los tests reinician la tienda con `reiniciarTiendanubeSimulado`, leen lo
  publicado con `tiendaSimulada()`, registran o modifican compras de la tienda con `registrarCompraSimulada` y
  prueban el cliente real con `vi.spyOn(globalThis, 'fetch')`.

### 7.13 Edición de una venta

`PUT /api/ventas/:id` (`ventas:editar`; en una venta mayorista, también `mayoristas:administrar`) reemplaza los datos de
una venta no facturada (decisiones de implementación, `VENTA`, «Edición»). Lo resuelve `ventas-edicion.service.ts`, con
las condiciones en `ventas-edicion.reglas.ts` y los datos del historial en `ventas-edicion.cambios.ts`.

- **Versión.** `GET /api/ventas/:id` informa `version` y `edicion` (`editable`, el motivo que la impide y hasta cuándo
  se admite). La edición envía la versión que leyó: si la venta cambió después, responde 409 `VENTA_MODIFICADA`.
- **Una transacción.** Los importes, las cuotas, los movimientos de stock por la diferencia, el ticket corregido (evento
  `EDITADA`), la auditoría y el registro del historial (`edicion_venta`) se confirman o se revierten juntos.
- **Impedimentos de otros módulos.** El detalle informa en `edicion.motivo` el pedido despachado o entregado y la
  devolución en curso, que `ventas-edicion.externos.ts` lee de las tablas sin importar esos módulos. Al guardar, los
  controlan otra vez los manejadores de `EDITADA` de pedidos y devoluciones, con la venta bloqueada; el de pedidos además
  actualiza el pedido.
- **Consultas que abre el permiso.** Con `ventas:editar` se consultan el detalle de la venta, los datos fiscales, los
  medios de pago, los canales, el stock y el descuento vigente, que necesita el formulario.
- **Stock.** `GET /api/stock` admite `varianteIds=1,2` (hasta 100) e informa `pendientePago`: las unidades de la variante en
  ventas pendientes de cobro. Es informativo y no impide vender.

### 7.14 Notas de crédito parciales y recibos

- **Nota parcial.** `notasCreditoService` (`notas-credito.service.ts`, con las condiciones en `notas-credito.reglas.ts`
  y los importes en `notas-credito.calculo.ts`) emite la nota de una parte de la venta (decisiones de implementación,
  `COMPROBANTE`). El módulo de devoluciones lo usa para la nota de una solicitud aprobada: lo llama fuera de su transacción,
  porque el reintegro se pide con la nota confirmada.
- `GET /api/comprobantes/nota-credito/venta/:ventaId` informa lo que resta acreditar, o por qué la venta no admite una
  nota. `POST /api/comprobantes/nota-credito` la emite, con `clase` `DEVOLUCION` (líneas, unidades que vuelven al stock y
  envío) o `AJUSTE` (importe y detalle). `POST /api/comprobantes/:id/reintegrar` resuelve un reintegro pendiente. Las
  tres exigen `ventas:cancelar`.
- El reintegro del procesador de pagos se pide después de confirmar la transacción de la nota y de su autorización: una
  falla deja el reintegro pendiente y no revierte la nota.
- `GET /api/comprobantes/:id/archivo` admite `formato=TIRA`: la factura en tira de 80 mm, que se genera en cada pedido.
- **Recibos.** `POST /api/ventas/:id/cuotas/:cuotaId/cobrar` recibe `{ monto, medioPago, referencia }` y devuelve la venta
  con el `recibo` emitido. El módulo `recibos` (`mayoristas:administrar`) los lista por cliente (`GET /api/recibos`),
  sirve su archivo (`GET /api/recibos/:id/archivo`) y los anula (`POST /api/recibos/:id/anular`).
- Las piezas que comparten los PDF están en `shared/pdf.ts`, y el importe en letras, en `shared/importe-en-letras.ts`.

---

## 8. Contrato OpenAPI

- Los esquemas Zod de entrada (`*.schemas.ts`) y de salida (`*.dto.ts`) generan el documento OpenAPI. No se
  escriben tipos de request ni de respuesta a mano.
- Cada `*.routes.ts` exporta, además del router, la documentación de sus rutas (método, ruta, permiso, esquemas de
  entrada, DTO de respuesta y códigos de error del módulo).
- Se publica en `GET /api/openapi.json` y `GET /api/docs`.
- Un test verifica que toda ruta montada en Express esté documentada.
- Después de cambiar un DTO, el frontend regenera sus tipos; si quedó algo incompatible, el frontend no compila.

---

## 9. Logs

- Se usa `pino` con `pino-http`: cada request queda registrada con método, ruta, status, duración y un
  identificador único (`x-request-id`). Los errores 500 se registran con su stack y ese identificador.
- En desarrollo la salida es legible (`pino-pretty`); en producción es JSON.
- Nunca se registran contraseñas, cookies ni tokens (`redact` en la configuración).
- No se usa `console.log` en el código del backend.

---

## 10. Seguridad general

- `helmet` para cabeceras de seguridad.
- CORS solo para `CORS_ORIGIN`, con `credentials: true`. Es la misma variable que usa `ds-api`.
- Límite de tamaño del body (`express.json({ limit: '1mb' })`); la subida de archivos se define con su propio
  límite cuando exista.
- Límite de intentos por IP en el inicio de sesión y en las operaciones sobre la propia cuenta
  (`express-rate-limit`, sección 6.2).
- Variables de entorno validadas en `config/env.ts` (por ejemplo, `JWT_SECRET` de al menos 32 caracteres; las
  `ADMIN_*` son opcionales, sección 7.5; las `SMTP_*` solo se exigen con `SERVICIO_CORREO=smtp`, sección 7.9; las
  `ARCA_*`, con `SERVICIO_ARCA` distinto de `simulado`, sección 7.11; las `MP_*`, con `PROCESADOR_PAGOS=mercado-pago`,
  sección 7.7; los datos de Tiendanube, en Configuración › Integraciones, sección 7.12); los secretos solo viven en
  `.env`, que no se versiona. `.env.example` lista las variables sin valores reales.

---

## 11. Tests

- Vitest para tests unitarios y Supertest para endpoints, contra la base de prueba `<DB_NAME>_test` del mismo
  servidor MySQL. Al iniciar, los tests regeneran su esquema y cada archivo vacía las tablas antes de cada caso con
  `vaciarTablas` (`test/apoyo/contexto.ts`): DELETE sin controlar claves foráneas, porque TRUNCATE recrea cada tabla y
  multiplica la duración de la suite. Los tests no dependen de los valores de los ids.
- Los tests viven en `backend/test/` y se ejecutan dentro del contenedor: `docker compose exec backend npm test`.
  La base de prueba la crea el script de inicialización de MySQL (`mysql/init/`) al crear el volumen.
- Cada regla de negocio tiene al menos un test que la cita en su nombre
  (`it('RNS-CAT-13: rechaza un nombre repetido entre hermanas')`).
- Cada endpoint tiene al menos el caso exitoso y su error más probable (validación, permiso o regla).
- El test de documentación OpenAPI (sección 8) corre siempre.

---

## 12. Dependencias

| Uso           | Paquete                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------- |
| Validación    | `zod`                                                                                           |
| Contrato      | `zod-openapi` (o equivalente compatible con la versión de Zod instalada) y `swagger-ui-express` |
| Sesión        | `jsonwebtoken`, `bcrypt`, `cookie-parser`                                                       |
| Verificación  | `otplib` (códigos de la aplicación de autenticador) y `qrcode` (código QR de la clave y del cobro) |
| Correo        | `nodemailer` (envío por SMTP)                                                                   |
| Seguridad     | `helmet`, `cors`, `express-rate-limit`                                                          |
| Logs          | `pino`, `pino-http`; `pino-pretty` en desarrollo                                                |
| Base de datos | `@mikro-orm/core`, `@mikro-orm/mysql`; `@mikro-orm/decorators` y `reflect-metadata` (decoradores legacy) |
| Documentos    | `pdfmake` (PDF de comprobantes)                                                                 |
| ARCA          | `node-forge` (firma del pedido de acceso)                                                       |
| Tests         | `vitest`, `supertest`                                                                           |
| Tipos         | `@types/*` de los paquetes que no incluyen sus propios tipos                                    |

`package.json` declara solo dependencias directas. Cualquier dependencia nueva se acuerda antes de agregarla.

---

## 13. Agregar un módulo

1. Crear `modules/<modulo>/` con los ocho archivos de la sección 2.
2. Agregar en `modules/index.ts` la línea del módulo en `MODULOS` y sus entidades en `ENTIDADES`.
3. Escribir los tests de sus reglas y endpoints.
4. Verificar que aparece completo en `/api/docs` y avisar al frontend para regenerar los tipos.

### Definición de terminado

- [ ] Build sin errores y tests en verde.
- [ ] Todas las rutas con `requirePermission` y `validar` (salvo la excepción de `auth`), y documentadas en OpenAPI.
- [ ] Respuestas a través del mapper; ningún controlador devuelve una entidad.
- [ ] Reglas de negocio en el servicio, citando su código RNS, con su test.
- [ ] Errores del módulo en `<modulo>.errors.ts`, con mensajes según `CLAUDE.md`.
- [ ] Bajas según la sección 7.2.
- [ ] Entidades registradas en `ENTIDADES`.
