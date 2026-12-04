import { leerMotivo } from './motivo';

describe('Lectura del motivo de auditoría', () => {
  it('separa el campo, el valor anterior y el valor nuevo', () => {
    expect(leerMotivo('MODIFICACION', 'MODIFICACION_nombre_FROM_Vajilla_TO_Cristalería')).toEqual({
      campo: 'Nombre',
      anterior: 'Vajilla',
      nuevo: 'Cristalería',
    });
  });

  it('traduce los valores nulos y booleanos', () => {
    expect(leerMotivo('ALTA', 'ALTA_padre_id_FROM_NULL_TO_NULL')).toEqual({
      campo: 'Categoría padre',
      anterior: 'Sin valor',
      nuevo: 'Sin valor',
    });
    expect(leerMotivo('BAJA_LOGICA', 'BAJA_LOGICA_activo_FROM_true_TO_false')).toEqual({
      campo: 'Activo',
      anterior: 'Sí',
      nuevo: 'No',
    });
  });

  it('muestra las listas separadas por comas', () => {
    expect(
      leerMotivo(
        'MODIFICACION',
        'MODIFICACION_permisos_FROM_["stock:leer"]_TO_["stock:leer","stock:ajustar"]',
      ),
    ).toEqual({
      campo: 'Permisos',
      anterior: 'stock:leer',
      nuevo: 'stock:leer, stock:ajustar',
    });
  });

  it('conserva los guiones bajos de los valores', () => {
    expect(
      leerMotivo('MODIFICACION', 'MODIFICACION_descripcion_FROM_uso_interno_TO_uso_externo'),
    ).toEqual({
      campo: 'Descripción',
      anterior: 'uso_interno',
      nuevo: 'uso_externo',
    });
  });

  it('muestra el importe con el valor de la base, en pesos y no en centavos', () => {
    // Motivo que registra el backend al cambiar el monto mínimo de 150.000,50 a 19,99 pesos
    expect(
      leerMotivo('MODIFICACION', 'MODIFICACION_monto_minimo_compra_FROM_150000.50_TO_19.99'),
    ).toEqual({
      campo: 'Monto mínimo de compra',
      anterior: '150000.50',
      nuevo: '19.99',
    });
  });

  it('nombra los campos de una dirección con la dirección a la que pertenecen', () => {
    expect(
      leerMotivo('MODIFICACION', 'MODIFICACION_direccion_entrega_localidad_FROM_Rosario_TO_Funes'),
    ).toEqual({ campo: 'Dirección de entrega, localidad', anterior: 'Rosario', nuevo: 'Funes' });
    expect(leerMotivo('ALTA', 'ALTA_direccion_fiscal_codigo_postal_FROM_NULL_TO_S2000ABC')).toEqual(
      {
        campo: 'Dirección fiscal, código postal',
        anterior: 'Sin valor',
        nuevo: 'S2000ABC',
      },
    );
  });

  it('admite un cambio registrado sin valores, como una contraseña', () => {
    expect(leerMotivo('MODIFICACION', 'MODIFICACION_hash_contrasena')).toEqual({
      campo: 'Contraseña',
      anterior: null,
      nuevo: null,
    });
  });

  it('devuelve null ante un motivo con otro formato', () => {
    expect(leerMotivo('ALTA', 'MODIFICACION_nombre_FROM_a_TO_b')).toBeNull();
    expect(leerMotivo('ALTA', 'ALTA_nombre_FROM_a')).toBeNull();
  });
});
