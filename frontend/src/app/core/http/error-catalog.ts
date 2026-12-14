import { ValidationErrors } from '@angular/forms';

/**
 * Catálogo único `code → texto` (arquitectura-frontend.md, sección 5.7). La interfaz nunca muestra el `mensaje`
 * técnico del backend: muestra el texto de este catálogo, redactado según las reglas de `CLAUDE.md`.
 * Cada código de error nuevo del backend se agrega acá con su texto.
 */
const TEXTOS: Record<string, string> = {
  // Generales (convenciones de la API, sección 5.2)
  VALIDACION: 'Los datos ingresados no son válidos. Revisar los campos marcados.',
  JSON_INVALIDO: 'La solicitud no pudo procesarse.',
  SESION_INVALIDA: 'La sesión venció. Iniciar sesión nuevamente.',
  SIN_PERMISO: 'El usuario no tiene permiso para realizar esta acción.',
  NO_ENCONTRADO: 'El registro solicitado no existe.',
  RUTA_INEXISTENTE: 'La operación solicitada no está disponible.',
  DUPLICADO: 'Ya existe un registro con esos datos.',
  EN_USO: 'El registro está vinculado a otros datos y la operación no puede completarse.',
  CUERPO_DEMASIADO_GRANDE: 'Los datos enviados superan el tamaño máximo permitido.',
  DEMASIADOS_INTENTOS:
    'Se superó el límite de intentos de inicio de sesión. Es posible volver a intentarlo dentro de 15 minutos.',
  ERROR_INTERNO:
    'Se produjo un error interno y la operación no se completó. Intentar nuevamente en unos minutos.',
  SIN_CONEXION:
    'No fue posible conectar con el servidor. Verificar la conexión e intentar nuevamente.',

  // Autenticación
  CREDENCIALES_INVALIDAS: 'El nombre de usuario o la contraseña no son válidos.',
  VERIFICACION_VENCIDA:
    'La verificación del inicio de sesión venció. Ingresar nuevamente el nombre de usuario y la contraseña.',
  DEMASIADOS_INTENTOS_DE_VERIFICACION:
    'Se superó el límite de intentos de verificación. Es posible volver a intentarlo dentro de 15 minutos.',

  // Códigos de verificación y correo electrónico
  CODIGO_VERIFICACION_INVALIDO:
    'El código de verificación no es válido o venció. Verificar el código o solicitar uno nuevo.',
  CODIGO_ENVIO_RECIENTE:
    'Ya se envió un código de verificación hace menos de un minuto. Es posible solicitar otro al cumplirse ese plazo.',
  CORREO_NO_DISPONIBLE:
    'No fue posible enviar el correo electrónico. Intentar nuevamente en unos minutos.',

  // Cuenta propia
  CONTRASENA_ACTUAL_INVALIDA: 'La contraseña actual no es válida.',
  CONTRASENA_SIN_CAMBIOS: 'La contraseña nueva debe ser distinta de la actual.',
  AUTENTICADOR_YA_ACTIVO: 'La verificación en dos pasos ya está activa en la cuenta.',
  AUTENTICADOR_NO_ACTIVO: 'La verificación en dos pasos no está activa en la cuenta.',
  AUTENTICADOR_SIN_INICIAR:
    'La activación de la verificación en dos pasos no fue iniciada o venció. Iniciarla nuevamente.',

  // Categorías
  CATEGORIA_NOMBRE_DUPLICADO: 'Ya existe una categoría con ese nombre en el mismo nivel.',
  CATEGORIA_CON_SUBCATEGORIAS:
    'La categoría tiene subcategorías y no puede eliminarse. Primero eliminar o mover sus subcategorías.',
  CATEGORIA_CICLO:
    'La categoría padre no puede ser la misma categoría ni una de sus subcategorías.',

  // Roles
  ROL_NOMBRE_DUPLICADO: 'Ya existe un rol con ese nombre.',
  ROL_CON_USUARIOS_ACTIVOS:
    'El rol tiene usuarios activos y no puede desactivarse. Primero deben asignarse esos usuarios a otro rol.',
  ROL_ULTIMO_ADMINISTRADOR:
    'El rol no puede perder el permiso para administrar usuarios porque es el último rol activo que lo otorga a usuarios activos.',

  // Usuarios
  USUARIO_NOMBRE_DUPLICADO: 'Ya existe un usuario con ese nombre de usuario.',
  USUARIO_EMAIL_DUPLICADO: 'Ya existe un usuario con ese correo electrónico.',
  USUARIO_ROL_INACTIVO:
    'El rol está inactivo y no puede asignarse. Debe reactivarse el rol o asignarse otro.',
  USUARIO_PROPIO: 'Un usuario no puede desactivar su propia cuenta.',
  USUARIO_AUTENTICADOR_NO_ACTIVO: 'El usuario no tiene activa la verificación en dos pasos.',
  USUARIO_ULTIMO_ADMINISTRADOR:
    'La operación dejaría al sistema sin usuarios activos con permiso para administrar usuarios.',

  // Proveedores
  PROVEEDOR_CUIT_DUPLICADO:
    'Ya existe un proveedor con ese CUIT. Si está inactivo, reactivarlo desde el listado.',
  PROVEEDOR_CONDICION_PAGO_NO_DISPONIBLE:
    'La condición de pago no existe o está inactiva. Debe seleccionarse una condición activa.',

  // Condiciones de pago
  CONDICION_PAGO_NOMBRE_DUPLICADO: 'Ya existe una condición de pago con ese nombre.',

  // Órdenes de compra
  ORDEN_COMPRA_PROVEEDOR_NO_DISPONIBLE:
    'El proveedor no existe o está inactivo y no recibe nuevas órdenes de compra.',
  ORDEN_COMPRA_CONDICION_NO_DISPONIBLE:
    'La condición de pago no existe o está inactiva. Debe seleccionarse una condición activa.',
  ORDEN_COMPRA_VARIANTE_REPETIDA:
    'La variante figura en otra línea de la orden. Cada variante se incluye una sola vez.',
  ORDEN_COMPRA_VARIANTE_NO_DISPONIBLE:
    'La variante no existe o está inactiva, o su producto está inactivo.',
  ORDEN_COMPRA_VARIANTE_DE_OTRO_PROVEEDOR:
    'El producto de la variante no tiene al proveedor de la orden entre sus proveedores.',
  ORDEN_COMPRA_TIPOS_MEZCLADOS: 'Todas las líneas de una orden deben ser bienes o todas servicios.',
  ORDEN_COMPRA_MONTO_MINIMO:
    'El total de la orden no alcanza el monto mínimo de compra del proveedor.',
  ORDEN_COMPRA_MONTO_EXCEDIDO: 'El total de la orden supera el importe máximo admitido.',
  ORDEN_COMPRA_NO_CANCELABLE: 'Solo se cancela una orden de compra en estado Enviada.',
  ORDEN_COMPRA_CON_DOCUMENTOS:
    'La orden de compra tiene remitos o facturas registrados y no puede cancelarse.',
  ORDEN_COMPRA_NO_CERRABLE:
    'Solo se cierra con faltante una orden de compra en estado Parcialmente recibida.',
  // Descuentos
  DESCUENTO_SERVICIO: 'Un producto de tipo servicio no se vende y no admite descuentos.',
  DESCUENTO_FECHA_FIN_PASADA: 'La fecha de fin no puede ser anterior al día de hoy.',
  DESCUENTO_CANCELADO: 'El descuento está cancelado y no admite modificaciones.',
  DESCUENTO_FINALIZADO: 'El descuento finalizó y no admite modificaciones.',

  // Recepciones de mercadería
  RECEPCION_PROVEEDOR_NO_DISPONIBLE:
    'El proveedor no existe o está inactivo. Debe seleccionarse un proveedor activo.',
  RECEPCION_REMITO_DUPLICADO: 'Ya existe una recepción con ese número de remito para el proveedor.',
  RECEPCION_FECHA_FUTURA: 'La fecha de recepción no puede ser posterior al día de hoy.',
  RECEPCION_SIN_ORDEN_NO_PERMITIDA:
    'La recepción debe asociarse al menos con una orden de compra o con una factura. El registro sin ellas requiere un permiso específico.',
  RECEPCION_ASOCIACION_MIXTA:
    'La recepción se registra contra órdenes de compra o contra facturas, pero no contra ambas.',
  RECEPCION_FACTURA_NO_DISPONIBLE:
    'Una de las facturas ya no espera mercadería o no corresponde al proveedor. Quitarla y seleccionarla nuevamente.',
  RECEPCION_FACTURA_SIN_LINEAS: 'Cada factura debe tener al menos una línea en la recepción.',
  RECEPCION_LINEA_FACTURA_INVALIDA:
    'La línea no corresponde a una línea de las facturas seleccionadas.',
  RECEPCION_ORDEN_NO_DISPONIBLE:
    'Una de las órdenes de compra ya no admite remitos o no corresponde al proveedor. Quitarla y seleccionarla nuevamente.',
  RECEPCION_ORDEN_SIN_LINEAS: 'Cada orden de compra debe tener al menos una línea en la recepción.',
  RECEPCION_LINEA_ORDEN_INVALIDA:
    'La línea no corresponde a una línea de las órdenes de compra seleccionadas.',
  RECEPCION_VARIANTE_NO_DISPONIBLE:
    'La variante no existe, está inactiva, corresponde a un servicio o su producto no es del proveedor.',
  RECEPCION_VARIANTE_EN_ORDEN:
    'La variante figura en una de las órdenes de compra seleccionadas. Quitar la línea y agregar la variante nuevamente.',
  RECEPCION_LINEA_REPETIDA:
    'La variante ya tiene una línea en ese estado. Se admite una línea por estado.',
  RECEPCION_LINEA_SIN_CANTIDAD: 'La línea debe informar una cantidad mayor que 0.',
  RECEPCION_REMITO_EN_OTRA_LINEA:
    'La cantidad del remito se informa en la línea conforme de la variante o, si no la tiene, en la primera no conforme.',
  RECEPCION_SOBRANTE_NO_ADMITIDO:
    'La cantidad recibida supera la del remito y lo que admite la orden de compra.',
  RECEPCION_TOLERANCIA_SUPERADA:
    'Supera la tolerancia de cantidad. La recepción solo se registra con el permiso para aprobar tolerancias y un motivo.',
  RECEPCION_MOTIVO_APROBACION_REQUERIDO:
    'La recepción supera la tolerancia de cantidad. El motivo de la aprobación es obligatorio.',
  RECEPCION_REMITO_FORMATO: 'El archivo del remito debe ser un PDF o una imagen JPG, PNG o WebP.',
  RECEPCION_REMITO_YA_ADJUNTO: 'La recepción ya tiene el archivo del remito, que no se reemplaza.',
  RECEPCION_LINEA_SIN_INCIDENCIA: 'La línea no tiene una incidencia para resolver.',
  RECEPCION_LINEA_RESUELTA: 'La incidencia ya tiene una resolución, que no se modifica.',
  RECEPCION_RESOLUCION_NO_PERMITIDA:
    'La resolución seleccionada no corresponde a la incidencia de la línea.',
  RECEPCION_FECHA_COMPROMETIDA_ANTERIOR:
    'La fecha de entrega comprometida no puede ser anterior al día de hoy.',
  RECEPCION_ORDEN_CERRADA:
    'La orden de compra ya no admite remitos y la reposición no puede esperarse. Seleccionar otra resolución.',

  // Facturas y notas de crédito de proveedores
  COMPROBANTE_PROVEEDOR_PROVEEDOR_NO_DISPONIBLE:
    'El proveedor no existe o está inactivo y no admite facturas nuevas.',
  COMPROBANTE_PROVEEDOR_REPETIDO:
    'Ya existe un comprobante del proveedor con ese tipo, letra, punto de venta y número, vigente o anulado.',
  COMPROBANTE_PROVEEDOR_FECHA_FUTURA: 'La fecha de emisión no puede ser posterior al día de hoy.',
  COMPROBANTE_PROVEEDOR_TOTAL_NO_COINCIDE:
    'El importe total debe ser la suma del neto gravado, el exento, el IVA y las percepciones.',
  COMPROBANTE_PROVEEDOR_LINEAS_NO_COINCIDEN:
    'El neto gravado más el exento debe ser igual a la suma de las líneas.',
  COMPROBANTE_PROVEEDOR_MONTO_EXCEDIDO:
    'El subtotal de la línea supera el importe máximo admitido.',
  COMPROBANTE_PROVEEDOR_ASOCIACION_MIXTA:
    'La factura se registra contra su orden de compra o contra remitos, pero no contra ambos.',
  COMPROBANTE_PROVEEDOR_ORDEN_NO_DISPONIBLE:
    'La orden de compra ya no tiene cantidades por facturar o no corresponde al proveedor. Seleccionar otra orden.',
  COMPROBANTE_PROVEEDOR_REMITO_NO_DISPONIBLE:
    'Uno de los remitos ya no tiene mercadería sin facturar o no corresponde al proveedor. Quitarlo y seleccionarlo nuevamente.',
  COMPROBANTE_PROVEEDOR_REMITO_SIN_LINEAS:
    'Cada remito debe tener al menos una línea en la factura.',
  COMPROBANTE_PROVEEDOR_SIN_ORDEN_NO_PERMITIDA:
    'La factura debe corresponder a una orden de compra. El registro sin orden requiere un permiso específico.',
  COMPROBANTE_PROVEEDOR_VARIAS_ORDENES: 'Una factura corresponde a una sola orden de compra.',
  COMPROBANTE_PROVEEDOR_LINEA_ORDEN_INVALIDA:
    'La línea no corresponde a una línea de la orden de compra.',
  COMPROBANTE_PROVEEDOR_LINEA_REMITO_INVALIDA: 'La línea no figura en los remitos seleccionados.',
  COMPROBANTE_PROVEEDOR_VARIANTE_NO_DISPONIBLE:
    'La variante no existe, está inactiva o su producto no es del proveedor.',
  COMPROBANTE_PROVEEDOR_VARIANTE_EN_ORDEN:
    'La variante figura en la orden de compra. Quitar la línea y agregar la variante nuevamente.',
  COMPROBANTE_PROVEEDOR_TIPO_DISTINTO:
    'La variante no es del mismo tipo, bien o servicio, que las líneas de la orden de compra.',
  COMPROBANTE_PROVEEDOR_BIEN_SIN_REMITO:
    'Una factura sin orden de compra ni remito solo admite servicios.',
  COMPROBANTE_PROVEEDOR_LINEA_REPETIDA:
    'La variante figura en otra línea de la factura. Cada una se incluye una sola vez.',
  COMPROBANTE_PROVEEDOR_CONDICION_NO_DISPONIBLE:
    'Una factura sin orden de compra requiere una condición de pago activa.',
  COMPROBANTE_PROVEEDOR_TOLERANCIA_SUPERADA:
    'La factura supera las tolerancias de compra. Solo se registra con el permiso para aprobar tolerancias y un motivo.',
  COMPROBANTE_PROVEEDOR_MOTIVO_APROBACION_REQUERIDO:
    'La factura supera las tolerancias de compra. El motivo de la aprobación es obligatorio.',
  COMPROBANTE_PROVEEDOR_FACTURA_NO_ACREDITABLE:
    'La factura no existe o está anulada y no admite notas de crédito.',
  COMPROBANTE_PROVEEDOR_IMPORTE_ACREDITABLE_SUPERADO:
    'La suma de las notas de crédito no puede superar el importe total de la factura.',
  COMPROBANTE_PROVEEDOR_LINEA_FACTURA_INVALIDA:
    'La línea no corresponde a una línea de la factura.',
  COMPROBANTE_PROVEEDOR_CANTIDAD_ACREDITABLE_SUPERADA:
    'Las unidades acreditadas no pueden superar las facturadas en la línea.',
  COMPROBANTE_PROVEEDOR_INCIDENCIA_NO_DISPONIBLE:
    'La incidencia ya no espera una nota de crédito o no corresponde a la línea.',
  COMPROBANTE_PROVEEDOR_CANTIDAD_INCIDENCIA_SUPERADA:
    'La cantidad supera las unidades de la incidencia.',
  COMPROBANTE_PROVEEDOR_YA_ANULADO: 'El comprobante ya está anulado.',
  COMPROBANTE_PROVEEDOR_CON_PAGOS:
    'La factura tiene compromisos de pago pagados y no puede anularse.',
  COMPROBANTE_PROVEEDOR_CON_NOTAS:
    'La factura tiene notas de crédito vigentes, que deben anularse antes que ella.',
  COMPROBANTE_PROVEEDOR_CON_REMITOS:
    'La factura tiene remitos registrados contra ella y solo se corrige con notas de crédito.',
  COMPROBANTE_PROVEEDOR_SALDO_UTILIZADO:
    'El saldo a favor disponible del proveedor es menor que el importe de la nota de crédito, que no puede anularse.',
  COMPROBANTE_PROVEEDOR_ARCHIVO_FORMATO:
    'El archivo del comprobante debe ser un PDF o una imagen JPG, PNG o WebP.',
  COMPROBANTE_PROVEEDOR_ARCHIVO_YA_ADJUNTO:
    'El comprobante ya tiene su archivo, que no se reemplaza.',

  // Compromisos de pago
  COMPROMISO_PAGO_NO_RECLAMABLE: 'Solo se abre un reclamo sobre un compromiso pendiente de pago.',
  COMPROMISO_PAGO_SIN_RECLAMO: 'El compromiso no tiene un reclamo abierto.',
  COMPROMISO_PAGO_YA_PAGADO: 'El compromiso ya está pagado.',
  COMPROMISO_PAGO_EN_RECLAMO:
    'El compromiso está en reclamo y no puede pagarse hasta que se resuelva.',
  COMPROMISO_PAGO_FECHA_FUTURA: 'La fecha de pago no puede ser posterior al día de hoy.',
  COMPROMISO_PAGO_FECHA_ANTERIOR:
    'La fecha de pago no puede ser anterior a la emisión de la factura.',
  COMPROMISO_PAGO_SALDO_EXCEDIDO:
    'El saldo a favor aplicado no puede superar el total que se paga.',
  COMPROMISO_PAGO_SALDO_INSUFICIENTE: 'El proveedor no tiene ese saldo a favor disponible.',
  COMPROMISO_PAGO_METODO_NO_ACEPTADO: 'El método de pago no es uno de los que acepta el proveedor.',

  // Productos
  CATEGORIA_PADRE_CON_PRODUCTOS:
    'La categoría superior tiene productos asignados y no admite subcategorías.',
  PRODUCTO_CODIGO_DUPLICADO: 'Ya existe un producto con ese código interno.',
  PRODUCTO_CATEGORIA_NO_HOJA:
    'La categoría tiene subcategorías. Debe seleccionarse una categoría sin subcategorías.',
  PRODUCTO_CATEGORIA_INACTIVA: 'La categoría está inactiva y no puede asignarse.',
  PRODUCTO_PROVEEDOR_INACTIVO: 'Uno de los proveedores está inactivo y no puede asignarse.',
  PRODUCTO_VARIANTE_DUPLICADA:
    'Otra variante tiene la misma combinación de color, material y tamaño.',
  PRODUCTO_SKU_DUPLICADO:
    'El SKU generado ya existe. Deben diferenciarse el color, el material o el tamaño.',
  PRODUCTO_TAMANIO_SIN_CAPACIDAD:
    'El tamaño debe indicar la capacidad con un número, por ejemplo 250 ml.',
  PRODUCTO_VARIANTE_PRINCIPAL: 'La variante principal no puede eliminarse.',
  PRODUCTO_VIGENCIA_DUPLICADA: 'Ya existe un registro con esa fecha de vigencia.',
  PRODUCTO_SIN_FOTO_PRINCIPAL:
    'El producto no puede activarse: la variante principal debe tener al menos una foto.',
  PRODUCTO_FOTO_FORMATO: 'La foto debe ser una imagen JPG, PNG o WebP.',
  PRODUCTO_FOTOS_LIMITE: 'La variante alcanzó el máximo de 10 fotos.',
  PRODUCTO_ORDEN_FOTOS: 'El orden de las fotos cambió. Actualizar la página e intentar nuevamente.',
  PRODUCTO_SERVICIO_SIN_STOCK: 'Un servicio no tiene stock mínimo, peso ni tamaño por capacidad.',
  PRODUCTO_SERVICIO_VARIANTE_UNICA:
    'Un servicio tiene una sola variante, sin color, material, tamaño ni medidas.',
  PRODUCTO_SERVICIO_SIN_PRECIO:
    'Un servicio no tiene precio de venta y solo admite el registro de costos.',
  STOCK_NEGATIVO: 'La operación dejaría el stock disponible de la variante en un valor negativo.',
  STOCK_SIN_DIFERENCIA:
    'La cantidad contada coincide con el stock disponible y no genera un ajuste.',

  // Clientes mayoristas
  CLIENTE_MAYORISTA_CUIT_DUPLICADO:
    'Ya existe un cliente mayorista con ese CUIT. Si está inactivo, reactivarlo desde el listado.',
  CLIENTE_MAYORISTA_USUARIO_NO_DISPONIBLE:
    'El usuario no existe, está inactivo o ya está asociado con otro cliente mayorista.',

  // Datos fiscales
  DATOS_FISCALES_INCOMPLETOS:
    'El CUIT y la razón social del negocio están pendientes. Deben informarse en Parámetros, en Datos fiscales, para registrar ventas y generar documentos.',

  // Campos (validación del servidor, convenciones de la API, sección 4)
  REQUERIDO: 'Campo obligatorio.',
  FORMATO_INVALIDO: 'El valor no tiene un formato válido.',
  DEMASIADO_CORTO: 'El valor es demasiado corto.',
  DEMASIADO_LARGO: 'El valor supera la longitud máxima.',
  FUERA_DE_RANGO: 'El valor está fuera del rango permitido.',
  VALOR_NO_PERMITIDO: 'El valor no está entre las opciones permitidas.',
  CAMPO_NO_PERMITIDO: 'El campo no es admitido.',

  // Devoluciones
  DEVOLUCION_VENTA_NO_ENTREGADA:
    'Solo una venta entregada o con una devolución parcial admite una solicitud de devolución.',
  DEVOLUCION_LINEA_AJENA: 'La línea indicada no pertenece a la venta.',
  DEVOLUCION_CANTIDAD_EXCEDIDA:
    'La cantidad supera lo vendido menos lo ya solicitado en otras devoluciones de la línea.',
  DEVOLUCION_FUERA_DE_PLAZO:
    'El plazo de la política de devolución venció: solo se admiten los motivos imputables al negocio.',
  DEVOLUCION_NO_EVALUABLE:
    'La devolución ya fue evaluada. Actualizar la pantalla para ver su estado.',
  DEVOLUCION_NO_RECIBIBLE: 'Solo una devolución aprobada registra la recepción de la mercadería.',
  DEVOLUCION_NO_PROCESABLE: 'Solo una devolución recibida admite el reintegro.',
  DEVOLUCION_METODO_NO_DISPONIBLE:
    'La venta no admite ese método de reintegro. Una compra de la tienda online se reintegra en la tienda, y el reintegro al medio de pago requiere un cobro del procesador de pagos.',
  DEVOLUCION_VENTA_PENDIENTE_FACTURACION:
    'La venta está pendiente de facturación. Emitir la factura antes de procesar el reintegro.',
  DEVOLUCION_REINTEGRO_RECHAZADO:
    'El procesador de pagos rechazó el reintegro. Reintentar o seleccionar otro método.',
  DEVOLUCION_SIN_REINTEGRO_PENDIENTE: 'La devolución no tiene un reintegro pendiente.',
  DEVOLUCION_SIN_NOTA_PENDIENTE:
    'Solo una devolución procesada cuya nota de crédito se anuló admite una nueva emisión.',
  DEVOLUCION_EN_CURSO:
    'La venta tiene devoluciones en curso. Para cancelarla, deben rechazarse o procesarse antes.',

  // Pedidos
  PEDIDO_NO_PREPARABLE:
    'El pedido ya fue preparado o cancelado. Actualizar la pantalla para ver su estado.',
  PEDIDO_SIN_BULTOS: 'El pedido requiere al menos un bulto para quedar preparado.',
  PEDIDO_BULTOS_NO_EDITABLES:
    'Los bultos se modifican solo mientras el pedido está pendiente de preparación.',
  PEDIDO_VALOR_DECLARADO_EXCEDIDO:
    'La suma de los valores declarados supera el importe de las líneas de la venta.',
  PEDIDO_NO_DESPACHABLE: 'Solo un pedido preparado admite el despacho.',
  PEDIDO_NO_ENTREGABLE: 'Solo un pedido despachado registra su entrega o su falta de entrega.',
  PEDIDO_NO_REINTENTABLE: 'Solo un pedido no entregado admite un nuevo despacho.',
  PEDIDO_NO_EDITABLE: 'Un pedido entregado o cancelado no admite modificaciones.',
  PEDIDO_FECHA_ESTIMADA_NO_EDITABLE:
    'La fecha de entrega estimada se modifica solo hasta el despacho del pedido.',
  PEDIDO_ENVIO_ANTES_DEL_DESPACHO:
    'El código de seguimiento y el costo del operador se registran a partir del despacho.',
  PEDIDO_DESPACHADO:
    'La venta tiene su pedido despachado o entregado y no admite cancelación. Si la mercadería vuelve sin entregarse, registrar primero el pedido como no entregado.',

  // Ventas
  VENTA_VARIANTE_SERVICIO:
    'Una variante de la venta corresponde a un servicio, que solo se usa en compras. Quitarla para continuar.',
  VENTA_VARIANTE_INACTIVA:
    'Una variante del ticket está inactiva y no puede venderse. Quitarla para continuar.',
  VENTA_PRODUCTO_SIN_PRECIO:
    'Un producto de la venta no tiene un precio de venta vigente. Registrar su precio o quitarlo de la venta.',
  VENTA_STOCK_INSUFICIENTE:
    'El stock disponible de una variante no alcanza para la cantidad indicada. Revisar las cantidades.',
  VENTA_TOTAL_INVALIDO: 'El total de la venta debe ser mayor que cero.',
  VENTA_ENVIO_NO_CORRESPONDE: 'El canal de la venta no admite envíos.',
  VENTA_ENVIO_SIN_ENTREGA:
    'El cobro de un envío requiere el destinatario y la dirección de entrega.',
  VENTA_RECEPTOR_SIN_IDENTIFICAR:
    'El importe de la venta exige identificar al comprador con su CUIT o su documento para facturarla.',
  VENTA_ESTADO_INVALIDO: 'El estado de la venta no admite la operación.',
  VENTA_COBRO_EN_PROCESO:
    'La venta tiene un cobro en proceso. Confirmar su resultado antes de continuar.',
  VENTA_SIN_COBRO_EN_PROCESO:
    'La venta no tiene un cobro en proceso. Seleccionar un medio de pago o cancelar la venta.',
  VENTA_COBRO_RECHAZADO:
    'El procesador de pagos rechazó el cobro. Seleccionar otro medio de pago o cancelar la venta.',
  VENTA_COBRO_APROBADO:
    'El comprador ya pagó el cobro y no es posible cancelarlo. La venta se completa con ese pago.',
  VENTA_NO_CANCELABLE: 'La venta ya fue cancelada o tiene devoluciones y no admite cancelación.',
  VENTA_PEDIDO_ENTREGADO:
    'La venta tiene un pedido entregado. Solo es posible revertirla con una devolución.',
  VENTA_GESTIONADA_EN_LA_TIENDA:
    'La venta ingresó desde la tienda online. Su cobro y su cancelación se gestionan en Tiendanube.',
  VENTA_REINTEGRO_RECHAZADO:
    'El procesador de pagos no realizó el reintegro del cobro. La venta no fue cancelada.',
  VENTA_CLIENTE_NO_DISPONIBLE: 'El cliente mayorista no existe o está inactivo y no puede comprar.',
  VENTA_CLIENTE_SIN_CONDICION_IVA:
    'El cliente mayorista no tiene informada su condición frente al IVA. Debe completarse en sus datos antes de registrar la venta.',
  VENTA_CLIENTE_SUSPENDIDO:
    'El cliente mayorista tiene cuotas vencidas sin pagar y no puede comprar hasta regularizar su situación.',
  VENTA_LIMITE_DE_CREDITO_SUPERADO:
    'El importe a crédito de la venta supera el crédito disponible del cliente mayorista. Su registro requiere una autorización expresa.',
  VENTA_MEDIO_DE_PAGO_NO_ADMITIDO:
    'La venta mayorista no admite un medio de pago que requiere procesamiento.',
  VENTA_CUOTAS_NO_COINCIDEN:
    'La suma de los importes de las cuotas no coincide con el total de la venta.',
  VENTA_VENCIMIENTO_INVALIDO:
    'El vencimiento de una cuota no puede ser anterior al día de la venta ni al vencimiento de la cuota anterior.',
  VENTA_CUOTA_NO_COBRABLE:
    'La cuota no pertenece a una venta mayorista vigente y no admite el registro de un cobro.',
  VENTA_CUOTA_PAGADA: 'La cuota ya está pagada.',
  VENTA_COBRO_SUPERA_SALDO: 'El monto cobrado supera el saldo pendiente de la cuota.',
  VENTA_EDICION_FACTURADA: 'La venta está facturada y se corrige con una nota de crédito.',
  VENTA_EDICION_FACTURA_PENDIENTE:
    'La venta tiene una factura pendiente de autorización. Para editarla, anular antes la factura.',
  VENTA_EDICION_CANCELADA: 'La venta está cancelada y no admite modificaciones.',
  VENTA_EDICION_CON_DEVOLUCIONES: 'La venta tiene devoluciones y no admite modificaciones.',
  VENTA_EDICION_DEVOLUCION_EN_CURSO:
    'La venta tiene una devolución en curso y no admite modificaciones hasta que se resuelva.',
  VENTA_EDICION_PEDIDO_DESPACHADO:
    'El pedido de la venta ya se despachó y la venta no admite modificaciones.',
  VENTA_EDICION_PEDIDO_ENTREGADO:
    'El pedido de la venta ya se entregó y la venta no admite modificaciones.',
  VENTA_EDICION_PLAZO_VENCIDO: 'Venció el plazo de 72 horas para editar la venta.',
  VENTA_EDICION_SIN_CAMBIOS: 'La edición no modifica ningún dato de la venta.',
  VENTA_MODIFICADA:
    'La venta se modificó durante la edición. Consultar sus datos actuales y repetir los cambios.',
  VENTA_MEDIO_DE_PAGO_FIJO:
    'El medio de pago no se modifica porque el cobro no lo confirmó el negocio.',
  VENTA_MEDIO_REQUIERE_COBRO:
    'La venta ya está cobrada y no admite un medio de pago que requiere procesar el cobro.',
  VENTA_CUOTA_MENOR_A_LO_COBRADO:
    'El importe de la cuota no puede ser menor que lo cobrado de ella.',

  // Procesador de pagos
  PAGO_PROCESADOR_NO_DISPONIBLE:
    'El procesador de pagos no está disponible. Intentar nuevamente en unos minutos.',

  // Comprobantes
  COMPROBANTE_VENTA_NO_FACTURABLE: 'El estado de la venta no admite la emisión de una factura.',
  COMPROBANTE_VENTA_YA_FACTURADA: 'La venta ya tiene una factura emitida.',
  COMPROBANTE_RECEPTOR_INCOMPLETO:
    'La factura A requiere el CUIT, la razón social y el domicilio comercial del comprador.',
  COMPROBANTE_RECEPTOR_SIN_IDENTIFICAR:
    'El importe de la venta exige identificar al comprador con su CUIT o su documento para facturarla.',
  COMPROBANTE_SIN_ORIGINAL:
    'La venta no tiene un comprobante sobre el cual emitir la nota de crédito.',
  COMPROBANTE_NOTA_EXCEDE_ORIGINAL:
    'El importe de la nota de crédito supera el saldo del comprobante original.',
  COMPROBANTE_ARCHIVO_NO_DISPONIBLE:
    'El archivo del comprobante no está disponible. Intentar nuevamente en unos minutos.',
  COMPROBANTE_NO_REQUIERE_AUTORIZACION: 'El comprobante no requiere la autorización de ARCA.',
  COMPROBANTE_AUTORIZACION_RECHAZADA: 'ARCA rechazó la autorización del comprobante.',
  COMPROBANTE_ARCA_NO_DISPONIBLE:
    'ARCA no respondió la solicitud de autorización. El comprobante sigue pendiente y es posible reintentarla.',
  COMPROBANTE_NO_ANULABLE:
    'Solo se anulan las facturas y las notas de crédito pendientes de autorización. Un comprobante autorizado se anula con una nota de crédito.',
  COMPROBANTE_CON_NOTAS: 'La factura tiene notas de crédito asociadas, que deben anularse antes.',
  COMPROBANTE_YA_AUTORIZADO:
    'ARCA ya había autorizado el comprobante. Se registró su CAE y el comprobante no se anula.',
  COMPROBANTE_NUMERO_EN_CONFLICTO:
    'ARCA tiene autorizado otro comprobante con el mismo número. El comprobante no se anula.',
  COMPROBANTE_CONSULTA_NO_DISPONIBLE:
    'ARCA no respondió la consulta del comprobante. Sin esa confirmación, el comprobante no se anula.',
  COMPROBANTE_VENTA_NO_CANCELADA:
    'La nota de crédito por el saldo se emite solo para una venta cancelada.',
  COMPROBANTE_VENTA_CON_NOTAS:
    'La venta tiene una nota de crédito sobre su ticket y ya no se factura.',
  COMPROBANTE_NOTA_VENTA_NO_ADMITE:
    'Solo se emiten notas de crédito de una venta completada o entregada que no esté cancelada.',
  COMPROBANTE_NOTA_FACTURA_PENDIENTE:
    'La factura está pendiente de autorización de ARCA. La nota de crédito requiere una factura autorizada.',
  COMPROBANTE_NOTA_SIN_FACTURA:
    'La venta está pendiente de facturación. La nota de crédito se emite sobre su factura.',
  COMPROBANTE_NOTA_CANTIDAD_INVALIDA:
    'La cantidad supera las unidades que resta devolver del producto.',
  COMPROBANTE_NOTA_ENVIO_NO_CORRESPONDE: 'La venta no tiene un envío cobrado o ya se acreditó.',
  COMPROBANTE_NOTA_SIN_IMPORTE: 'Los productos indicados no tienen un importe para acreditar.',
  COMPROBANTE_REINTEGRO_REQUERIDO:
    'La nota de crédito deja un importe a favor del cliente y requiere la forma de reintegro.',
  COMPROBANTE_REINTEGRO_NO_ADMITIDO: 'La forma de reintegro no corresponde al cobro de la venta.',
  COMPROBANTE_REINTEGRO_SUPERA_COBRO:
    'El importe supera lo que cobró el procesador de pagos. El reintegro requiere otra forma.',
  COMPROBANTE_REINTEGRO_RECHAZADO:
    'El procesador de pagos no reintegró el importe. El reintegro sigue pendiente.',
  COMPROBANTE_SIN_REINTEGRO_PENDIENTE: 'La nota de crédito no tiene un reintegro pendiente.',
  COMPROBANTE_NOTA_REINTEGRADA:
    'El procesador de pagos ya reintegró el importe de la nota de crédito, que no se anula.',
  COMPROBANTE_NOTA_SIN_STOCK:
    'Las unidades que la nota de crédito devolvió al stock ya no están disponibles. La nota no se anula.',
  VENTA_REINTEGRO_PENDIENTE:
    'La venta tiene un reintegro pendiente de una nota de crédito, que debe registrarse antes de cancelarla.',
  VENTA_EDICION_CON_NOTA_DE_CREDITO:
    'La venta tiene una nota de crédito y no admite modificaciones.',
  RECIBO_YA_ANULADO: 'El recibo ya está anulado.',
  RECIBO_VENTA_CANCELADA: 'La venta está cancelada y sus recibos no se anulan.',
  RECIBO_COBRO_REINTEGRADO:
    'Una nota de crédito ya reintegró parte de lo cobrado. El recibo no puede anularse.',
  RECIBO_ARCHIVO_NO_DISPONIBLE:
    'El recibo requiere la razón social y el CUIT del negocio, que se completan en los datos fiscales.',
  COMPROBANTE_SIN_SALDO: 'El comprobante original ya tiene notas de crédito por todo su importe.',

  // Tienda online en Tiendanube
  TIENDANUBE_APLICACION_NO_CONFIGURADA:
    'Los datos de la aplicación de Tiendanube no están configurados. Se configuran en Configuración › Integraciones › Tiendanube.',
  TIENDANUBE_SECRETO_REQUERIDO:
    'La clave secreta es obligatoria al configurar la aplicación por primera vez o al cambiar su identificador.',
  TIENDANUBE_NO_VINCULADA:
    'La tienda online no está vinculada. La vinculación se realiza en Configuración › Integraciones › Tiendanube.',
  TIENDANUBE_CREDENCIAL_INVALIDA:
    'Tiendanube no acepta la credencial de la tienda. Es necesario vincularla nuevamente en Configuración › Integraciones › Tiendanube.',
  TIENDANUBE_RECHAZO: 'Tiendanube rechazó la solicitud.',
  TIENDANUBE_PRODUCTO_NO_AGREGADO: 'El producto no está agregado a la integración con Tiendanube.',
  TIENDANUBE_FRECUENCIA_REQUERIDA:
    'La frecuencia es obligatoria para activar la sincronización automática.',
  TIENDANUBE_NO_DISPONIBLE:
    'Tiendanube no respondió la solicitud. Es posible reintentarla en unos minutos.',
  TIENDANUBE_PRODUCTO_SERVICIO: 'Los servicios no se publican en la tienda online.',
  TIENDANUBE_PRODUCTO_INACTIVO:
    'El producto está inactivo. Para publicarlo es necesario activarlo.',
  TIENDANUBE_SIN_PRECIO: 'El producto no tiene un precio de venta vigente mayor que cero.',
  TIENDANUBE_SKU_EXISTENTE:
    'La tienda online ya tiene un producto con el SKU de una de las variantes. Para no duplicarlo, el producto no se publicó.',
  TIENDANUBE_PUBLICACION_EN_CURSO:
    'La publicación del producto está en curso. Es posible reintentarla en unos instantes.',
  TIENDANUBE_IMPORTAR_DESDE_REQUERIDO:
    'La fecha desde la que se importan las compras es obligatoria para activar la importación.',
  TIENDANUBE_IMPORTACION_INACTIVA:
    'La importación de las compras de la tienda no está activa. Se activa en la configuración de Tiendanube.',
  TIENDANUBE_SIN_PERMISO_COMPRAS:
    'La tienda se vinculó sin el permiso de lectura de órdenes. Para importar las compras, agregar el permiso en la aplicación del portal de socios de Tiendanube y volver a vincular la tienda.',
  TIENDANUBE_COMPRA_SIN_PROBLEMA:
    'La compra no tiene un problema pendiente. Solo se reintenta o se descarta una compra con problema.',
  TIENDANUBE_COMPRA_INEXISTENTE: 'La compra ya no existe en Tiendanube.',
  TIENDANUBE_COMPRA_CON_VENTA:
    'La compra ya está registrada como venta. El problema se resuelve editando la venta y reintentando la compra.',
  TIENDANUBE_COMPRA_MODIFICADA:
    'La compra cambió en Tiendanube después de abrirse este formulario. Consultar sus datos actuales para registrarla.',
  TIENDANUBE_COMPRA_TOTAL_NO_COINCIDE:
    'El total cobrado por Tiendanube no coincide con los productos y el envío de la compra. La compra debe corregirse en Tiendanube.',
  TIENDANUBE_COMPRA_SIN_ENTREGA:
    'La compra se envía a domicilio. Los datos de la entrega son obligatorios.',
};

const TEXTO_GENERICO = 'No fue posible completar la operación. Intentar nuevamente.';

/** Texto de un código de error de la API. */
export function textoDeError(code: string): string {
  return TEXTOS[code] ?? TEXTO_GENERICO;
}

/**
 * Texto de un código de error con lo que informó un servicio externo, si lo informó (`detalle` del error): «ARCA
 * rechazó la autorización del comprobante. Motivo informado «10015: El campo DocNro es inválido».»
 */
export function textoDeErrorConDetalle(code: string, detalle: string | null | undefined): string {
  const texto = textoDeError(code);
  return detalle ? `${texto} Motivo informado «${detalle}».` : texto;
}

const FORMATO_LIMITE = new Intl.NumberFormat('es-AR');

/** Cantidades del 1 al 9 en palabras, como en los textos de ayuda («con hasta dos decimales»). */
const EN_PALABRAS = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];

/** Texto del validador `maxDecimales`: «Hasta dos decimales.», «Hasta un decimal.». */
function textoDeDecimales(max: number): string {
  if (max === 0) return 'Sin decimales.';
  const cantidad = EN_PALABRAS[max] || FORMATO_LIMITE.format(max);
  return `Hasta ${cantidad} ${max === 1 ? 'decimal' : 'decimales'}.`;
}

/**
 * Texto del primer error de un control de formulario, para el `[error]` de `app-campo`. Contempla los validadores
 * de Angular, los propios de `shared/forms/validators`, el de `appImporte` y el error `servidor` que deja
 * `applyServerErrors`.
 */
export function textoDeValidacion(errores: ValidationErrors | null): string | null {
  if (!errores) return null;
  if (errores['servidor']) return textoDeError(errores['servidor'] as string);
  // Antes que el obligatorio: un texto que no es un importe deja el control sin valor (appImporte)
  if (errores['importe']) return 'El importe no tiene un formato válido.';
  if (errores['required']) return 'Campo obligatorio.';
  // Antes que el mínimo y el máximo: ante un valor como 100,001 se informa primero el formato
  if (errores['decimales']) return textoDeDecimales(errores['decimales'].max);
  if (errores['maxlength']) return `Hasta ${errores['maxlength'].requiredLength} caracteres.`;
  if (errores['minlength']) return `Al menos ${errores['minlength'].requiredLength} caracteres.`;
  if (errores['min']) return `El valor mínimo es ${FORMATO_LIMITE.format(errores['min'].min)}.`;
  if (errores['max']) return `El valor máximo es ${FORMATO_LIMITE.format(errores['max'].max)}.`;
  if (errores['email']) return 'El correo electrónico no tiene un formato válido.';
  if (errores['pattern']) return 'El valor no tiene un formato válido.';
  if (errores['cuit']) return 'El dígito verificador del CUIT no es válido. Revisar el número.';
  return 'El valor no es válido.';
}
