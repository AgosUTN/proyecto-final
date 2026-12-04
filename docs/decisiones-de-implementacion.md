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

**Baja**

- `activo` en falso: baja lógica cuando se elimina una categoría referenciada por algún producto (RNS-CAT-10).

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
  al CUIT.
- `razon_social`: de 1 a 150 caracteres. No es única.
- `email`: formato de correo electrónico válido, hasta 254 caracteres. Se guarda en minúsculas y no es único.
- `telefono`: texto libre de 6 a 30 caracteres.
- `metodos_pago`: texto libre de 1 a 255 caracteres.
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
