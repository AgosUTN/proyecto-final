import {
  COMPRADOR_SIN_DATOS,
  DatosComprador,
  campoConError,
  compradorDe,
  condicionExigeCuit,
  erroresDeReceptor,
  identificacionesDe,
  receptorDe,
  validarComprador,
} from './receptor';

const CONTROL = {
  requiereIdentificacion: false,
  textoSinIdentificar: 'Falta la identificación.',
  cuitValido: (cuit: string) => cuit.replace(/-/g, '') === '30712345671',
};

function comprador(cambios: Partial<DatosComprador> = {}): DatosComprador {
  return { ...COMPRADOR_SIN_DATOS, ...cambios };
}

describe('receptor de una factura', () => {
  it('RNS-CMP-05: las condiciones que llevan factura A solo admiten el CUIT', () => {
    expect(condicionExigeCuit('RESPONSABLE_INSCRIPTO')).toBe(true);
    expect(condicionExigeCuit('MONOTRIBUTISTA')).toBe(true);
    expect(condicionExigeCuit('CONSUMIDOR_FINAL')).toBe(false);
    expect(condicionExigeCuit(null)).toBe(false);

    expect(identificacionesDe('RESPONSABLE_INSCRIPTO')).toEqual([['CUIT', 'CUIT']]);
    expect(identificacionesDe('CONSUMIDOR_FINAL').map((opcion) => opcion[0])).toEqual([
      'NINGUNA',
      'CUIT',
      'DNI',
      'CUIL',
      'CDI',
      'PASAPORTE',
    ]);
  });

  it('arma el receptor con el CUIT sin guiones o con el documento, nunca con ambos', () => {
    expect(receptorDe(comprador())).toBeNull();
    expect(
      receptorDe(
        comprador({
          condicionIva: 'RESPONSABLE_INSCRIPTO',
          identificacion: 'CUIT',
          numero: '30-71234567-1',
          razonSocial: ' Hotel Plaza SA ',
        }),
      ),
    ).toEqual({
      cuit: '30712345671',
      razonSocial: 'Hotel Plaza SA',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      tipoDocumento: null,
      numeroDocumento: null,
      domicilio: null,
    });
    expect(receptorDe(comprador({ identificacion: 'DNI', numero: ' 28456789 ' }))).toEqual({
      cuit: null,
      razonSocial: null,
      condicionIva: 'CONSUMIDOR_FINAL',
      tipoDocumento: 'DNI',
      numeroDocumento: '28456789',
      domicilio: null,
    });
    expect(receptorDe(comprador({ razonSocial: 'Ana Ruiz' }))?.razonSocial).toBe('Ana Ruiz');
  });

  it('lleva a la pantalla los datos del comprador que la venta ya tiene registrados', () => {
    const sinDatos = {
      cuit: null,
      razonSocial: null,
      condicionIva: null,
      tipoDocumento: null,
      numeroDocumento: null,
      domicilio: null,
    };
    expect(compradorDe(sinDatos)).toEqual(COMPRADOR_SIN_DATOS);
    expect(
      compradorDe({
        ...sinDatos,
        tipoDocumento: 'DNI',
        numeroDocumento: '28456789',
        domicilio: null,
      }),
    ).toEqual(comprador({ identificacion: 'DNI', numero: '28456789' }));
    expect(
      compradorDe({
        ...sinDatos,
        cuit: '30712345671',
        razonSocial: 'Hotel Plaza SA',
        condicionIva: 'RESPONSABLE_INSCRIPTO',
        domicilio: 'Corrientes 1250, Santa Fe',
      }),
    ).toEqual({
      domicilio: 'Corrientes 1250, Santa Fe',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      identificacion: 'CUIT',
      numero: '30712345671',
      razonSocial: 'Hotel Plaza SA',
    });
    // Una condición que lleva factura A sin CUIT registrado: la identificación es el CUIT, a completar
    expect(compradorDe({ ...sinDatos, condicionIva: 'MONOTRIBUTISTA' }).identificacion).toBe(
      'CUIT',
    );
  });

  it('controla el número según la identificación elegida', () => {
    expect(validarComprador(comprador(), CONTROL)).toEqual({});
    expect(validarComprador(comprador({ identificacion: 'DNI' }), CONTROL)).toEqual({
      numero: 'Campo obligatorio.',
    });
    expect(
      validarComprador(comprador({ identificacion: 'DNI', numero: '28.456.789' }), CONTROL).numero,
    ).toContain('sin espacios ni puntos');
    expect(
      validarComprador(comprador({ identificacion: 'CUIT', numero: '3071234567' }), CONTROL).numero,
    ).toBe('El CUIT tiene 11 dígitos.');
    expect(
      validarComprador(comprador({ identificacion: 'CUIT', numero: '30-71234567-9' }), CONTROL)
        .numero,
    ).toContain('dígito verificador');
    expect(
      validarComprador(comprador({ identificacion: 'CUIT', numero: '30-71234567-1' }), CONTROL),
    ).toEqual({});
  });

  it('RNS-CMP-05: la factura A exige la razón social además del CUIT', () => {
    expect(
      validarComprador(
        comprador({ condicionIva: 'RESPONSABLE_INSCRIPTO', identificacion: 'CUIT' }),
        CONTROL,
      ),
    ).toEqual({
      numero: 'Campo obligatorio.',
      razonSocial: 'Campo obligatorio.',
      domicilio: 'Campo obligatorio.',
    });
  });

  it('RG 1415: el domicilio comercial se informa solo si el comprador no es consumidor final', () => {
    const exento = comprador({ condicionIva: 'EXENTO', razonSocial: 'Biblioteca Popular' });
    expect(validarComprador(exento, CONTROL).domicilio).toBe('Campo obligatorio.');
    expect(receptorDe({ ...exento, domicilio: ' Rivadavia 45 ' })?.domicilio).toBe('Rivadavia 45');
    expect(
      receptorDe(comprador({ razonSocial: 'Ana Ruiz', domicilio: 'Rivadavia 45' }))?.domicilio,
    ).toBeNull();
  });

  it('desde el importe que fija ARCA, exige identificar al comprador', () => {
    const control = { ...CONTROL, requiereIdentificacion: true };
    expect(validarComprador(comprador(), control)).toEqual({
      identificacion: 'Falta la identificación.',
    });
    expect(
      validarComprador(comprador({ identificacion: 'DNI', numero: '28456789' }), control),
    ).toEqual({});
  });

  it('ubica en su campo cada error del receptor que informa la API', () => {
    expect(erroresDeReceptor(undefined)).toEqual({});
    expect(
      erroresDeReceptor({
        'receptor.cuit': 'FORMATO_INVALIDO',
        'receptor.razonSocial': 'REQUERIDO',
        otro: 'REQUERIDO',
      }),
    ).toEqual({
      numero: 'El valor no tiene un formato válido.',
      razonSocial: 'Campo obligatorio.',
    });
    expect(erroresDeReceptor({ 'receptor.condicionIva': 'VALOR_NO_PERMITIDO' })).toEqual({
      identificacion: 'El valor no tiene un formato válido.',
    });
  });

  it('enfoca el campo que tiene el error, no el primero del bloque', () => {
    expect(campoConError({})).toBeNull();
    expect(campoConError({ numero: 'x', razonSocial: 'x' })).toBe('numero');
    expect(campoConError({ identificacion: 'x' })).toBe('identificacion');
    expect(campoConError({ razonSocial: 'x' })).toBe('razonSocial');
  });
});
