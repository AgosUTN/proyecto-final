import { GRUPOS_PERMISO, TEXTOS_PERMISO, permisosPorGrupo } from './catalogo-permisos';

describe('Catálogo de textos de permisos', () => {
  it('agrupa todos los permisos una sola vez, en el orden de los grupos', () => {
    const grupos = permisosPorGrupo();
    const permisos = grupos.flatMap((g) => g.permisos.map((p) => p.permiso));
    expect(permisos.length).toBe(Object.keys(TEXTOS_PERMISO).length);
    expect(new Set(permisos).size).toBe(permisos.length);
    expect(grupos.map((g) => g.grupo)).toEqual(
      GRUPOS_PERMISO.filter((g) => grupos.some((x) => x.grupo === g)),
    );
    expect(grupos[0]).toEqual({
      grupo: 'Inicio',
      permisos: [{ permiso: 'panel:leer', ...TEXTOS_PERMISO['panel:leer'] }],
    });
  });

  it('redacta cada permiso con una etiqueta y una descripción terminada en punto', () => {
    for (const texto of Object.values(TEXTOS_PERMISO)) {
      expect(texto.etiqueta.length).toBeGreaterThan(0);
      expect(texto.etiqueta.endsWith('.')).toBe(false);
      expect(texto.descripcion.endsWith('.')).toBe(true);
    }
  });
});
