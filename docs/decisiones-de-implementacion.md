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

## OBJETO_AUDITORIA

**Reglas**

- `motivo_sistema` lo genera el sistema con el formato `ACCION_CAMPO_FROM_VALOR_ANTERIOR_TO_VALOR_NUEVO` (RNS-AUD-04).
- `entidad` guarda el nombre de la entidad auditada: `CATEGORIA`, `ROL`, `USUARIO`… (RNS-AUD-01).
- Un registro por campo modificado (RNS-AUD-03 y RNS-AUD-04). El registro es inmutable: no se edita ni se elimina.
- Entidades auditadas: las de RNS-AUD-02 (`CATEGORÍA`, `PRODUCTO`, `PRODUCTO_VARIANTE`, `DESCUENTO`, `PROVEEDOR`,
  `CLIENTE_MAYORISTA`, `PEDIDO`, `ORDEN_COMPRA` y `COMPROMISO_PAGO`), más `ROL` y `USUARIO`, que registran quién otorga
  qué permisos a quién. Los eventos de negocio no se auditan (RNS-AUD-05).
- `id_entidad` no es una clave foránea: el registro se conserva aunque el auditado se elimine (baja física).
