import { textoDeError, textoDeErrorConDetalle, textoDeValidacion } from './error-catalog';

describe('Catálogo de errores', () => {
  it('devuelve el texto de un código conocido', () => {
    expect(textoDeError('CATEGORIA_CON_SUBCATEGORIAS')).toContain('tiene subcategorías');
  });

  it('tiene texto para los errores de negocio de roles, usuarios, proveedores, clientes mayoristas, condiciones de pago y servicios', () => {
    const generico = textoDeError('CODIGO_NUEVO');
    for (const code of [
      'ROL_NOMBRE_DUPLICADO',
      'ROL_CON_USUARIOS_ACTIVOS',
      'ROL_ULTIMO_ADMINISTRADOR',
      'USUARIO_NOMBRE_DUPLICADO',
      'USUARIO_EMAIL_DUPLICADO',
      'USUARIO_ROL_INACTIVO',
      'USUARIO_PROPIO',
      'USUARIO_ULTIMO_ADMINISTRADOR',
      'PROVEEDOR_CUIT_DUPLICADO',
      'PROVEEDOR_CONDICION_PAGO_NO_DISPONIBLE',
      'CLIENTE_MAYORISTA_CUIT_DUPLICADO',
      'CLIENTE_MAYORISTA_USUARIO_NO_DISPONIBLE',
      'CONDICION_PAGO_NOMBRE_DUPLICADO',
      'PRODUCTO_SERVICIO_SIN_STOCK',
      'PRODUCTO_SERVICIO_VARIANTE_UNICA',
      'PRODUCTO_SERVICIO_SIN_PRECIO',
      'VENTA_VARIANTE_SERVICIO',
    ]) {
      expect(textoDeError(code)).not.toBe(generico);
    }
  });

  it('devuelve un texto genérico para un código desconocido', () => {
    expect(textoDeError('CODIGO_NUEVO')).toBe(
      'No fue posible completar la operación. Intentar nuevamente.',
    );
  });

  it('agrega al texto del código lo que informó el servicio externo, si lo informó', () => {
    expect(
      textoDeErrorConDetalle(
        'COMPROBANTE_AUTORIZACION_RECHAZADA',
        '10015: El campo DocNro es inválido',
      ),
    ).toBe(
      'ARCA rechazó la autorización del comprobante. Motivo informado «10015: El campo DocNro es inválido».',
    );
    expect(textoDeErrorConDetalle('COMPROBANTE_ARCA_NO_DISPONIBLE', null)).toBe(
      textoDeError('COMPROBANTE_ARCA_NO_DISPONIBLE'),
    );
    expect(textoDeError('COMPROBANTE_ARCA_NO_DISPONIBLE')).not.toBe(textoDeError('CODIGO_NUEVO'));
    expect(textoDeError('COMPROBANTE_NO_REQUIERE_AUTORIZACION')).not.toBe(
      textoDeError('CODIGO_NUEVO'),
    );
  });

  it('traduce los errores de validación y prioriza el del servidor', () => {
    expect(textoDeValidacion(null)).toBeNull();
    expect(textoDeValidacion({ required: true })).toBe('Campo obligatorio.');
    expect(textoDeValidacion({ maxlength: { requiredLength: 80, actualLength: 81 } })).toBe(
      'Hasta 80 caracteres.',
    );
    expect(textoDeValidacion({ min: { min: 0, actual: -1 } })).toBe('El valor mínimo es 0.');
    expect(textoDeValidacion({ max: { max: 365, actual: 400 } })).toBe('El valor máximo es 365.');
    expect(textoDeValidacion({ email: true })).toBe(
      'El correo electrónico no tiene un formato válido.',
    );
    expect(textoDeValidacion({ pattern: { requiredPattern: '^a$' } })).toBe(
      'El valor no tiene un formato válido.',
    );
    expect(textoDeValidacion({ required: true, servidor: 'CATEGORIA_CICLO' })).toBe(
      textoDeError('CATEGORIA_CICLO'),
    );
  });

  it('traduce el error del dígito verificador del CUIT', () => {
    expect(textoDeValidacion({ cuit: true })).toBe(
      'El dígito verificador del CUIT no es válido. Revisar el número.',
    );
  });

  it('traduce el error de decimales antes que el de mínimo o máximo', () => {
    expect(textoDeValidacion({ decimales: { max: 2 } })).toBe('Hasta dos decimales.');
    expect(textoDeValidacion({ decimales: { max: 1 } })).toBe('Hasta un decimal.');
    expect(textoDeValidacion({ decimales: { max: 0 } })).toBe('Sin decimales.');
    expect(textoDeValidacion({ decimales: { max: 12 } })).toBe('Hasta 12 decimales.');
    expect(textoDeValidacion({ max: { max: 100, actual: 100.001 }, decimales: { max: 2 } })).toBe(
      'Hasta dos decimales.',
    );
  });
});
