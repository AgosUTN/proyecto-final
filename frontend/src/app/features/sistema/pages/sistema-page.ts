import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AccionMenu,
  Alerta,
  Atajos,
  Autocompletar,
  Boton,
  Cabecera,
  Campo,
  ChipFiltro,
  CeldaGrupo,
  ColumnaTabla,
  DialogoService,
  Drawer,
  EstadoVacio,
  Icono,
  InputCampo,
  MenuAcciones,
  OpcionAutocompletar,
  OrdenTabla,
  Paginador,
  Panel,
  PanelDetalle,
  Pestanas,
  Segmentado,
  SelectorReferencia,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
  Tecla,
  Totales,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
} from '@shared/ui';
import { fuenteEjemplo, registroEjemplo } from '../ejemplos';

/** Ejemplo de drawer para la guía. */
@Component({
  selector: 'app-drawer-ejemplo',
  imports: [Drawer, Boton, Campo, InputCampo],
  template: `
    <app-drawer titulo="Filtros">
      <app-campo etiqueta="Texto"><input appInput /></app-campo>
      <ng-container drawer-pie>
        <button appBoton="primario" type="button">Aplicar filtros</button>
      </ng-container>
    </app-drawer>
  `,
})
class DrawerEjemplo {}

interface FilaEjemplo {
  id: number;
  grupo?: string;
  nombre?: string;
  estado?: string;
  importe?: number;
}

/**
 * Guía viva del sistema de diseño. Solo existe en desarrollo (ver app.routes.ts).
 * Muestra cada componente en sus estados para validar cambios visuales.
 * No contiene datos del negocio: los textos son genéricos.
 */
@Component({
  selector: 'app-sistema',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Alerta,
    Autocompletar,
    Boton,
    Cabecera,
    Campo,
    ChipFiltro,
    EstadoVacio,
    Icono,
    InputCampo,
    MenuAcciones,
    Paginador,
    Panel,
    PanelDetalle,
    Pestanas,
    SeccionDePagina,
    SeccionesPagina,
    Segmentado,
    SelectorReferencia,
    Sello,
    Skeleton,
    Tabla,
    CeldaGrupo,
    Totales,
    Atajos,
    Tecla,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .guia {
      display: flex;
      flex-direction: column;
      gap: var(--esp-6);
    }
    .fila {
      display: flex;
      flex-wrap: wrap;
      gap: var(--esp-3);
      align-items: center;
    }
    .columna {
      display: flex;
      flex-direction: column;
      gap: var(--esp-3);
    }
  `,
  templateUrl: './sistema-page.html',
})
export default class SistemaPage {
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);

  protected readonly pestanas = [
    { id: 'a', etiqueta: 'Primera', cuenta: 3 },
    { id: 'b', etiqueta: 'Segunda', cuenta: 0 },
    { id: 'c', etiqueta: 'Tercera' },
  ];
  protected readonly pestana = signal('a');
  protected readonly secciones: SeccionPagina[] = [
    { id: 'principal', etiqueta: 'Principal' },
    { id: 'lateral', etiqueta: 'Lateral' },
  ];
  protected readonly periodos = [
    { valor: 'semana', etiqueta: 'Semana' },
    { valor: 'mes', etiqueta: 'Mes' },
    { valor: 'anio', etiqueta: 'Año' },
  ];
  protected readonly periodo = signal('semana');
  protected readonly niveles = [
    { valor: '', etiqueta: 'Todo', cuenta: 1086 },
    { valor: 'error', etiqueta: 'Con problema', cuenta: 14, tono: 'error' as const },
    { valor: 'adv', etiqueta: 'Con atención', cuenta: 23, tono: 'adv' as const },
  ];
  protected readonly nivel = signal('');

  /** Menú con texto: opciones con detalle, sello de estado, marca y separador (agregar a una integración). */
  protected readonly accionesIntegracion: AccionMenu[] = [
    {
      etiqueta: 'Tiendanube',
      detalle: 'Agregado el 10/12/2026',
      sello: { texto: 'Publicado', tono: 'exito' },
      marcada: true,
      alHacer: () => this.toasts.info('Acción «Tiendanube» seleccionada.'),
    },
    {
      etiqueta: 'Ver en Integraciones',
      separada: true,
      alHacer: () => this.toasts.info('Acción «Ver en Integraciones» seleccionada.'),
    },
    {
      etiqueta: 'Quitar de Tiendanube',
      peligro: true,
      alHacer: () => this.toasts.info('Acción «Quitar de Tiendanube» seleccionada.'),
    },
  ];

  protected readonly accionesMenu: AccionMenu[] = [
    { etiqueta: 'Editar', alHacer: () => this.toasts.info('Acción «Editar» seleccionada.') },
    { etiqueta: 'Eliminar', peligro: true, alHacer: () => this.confirmar() },
  ];

  private readonly todasOpciones: OpcionAutocompletar<number>[] = [
    { valor: 1, etiqueta: 'Primera opción', detalle: 'Detalle' },
    { valor: 2, etiqueta: 'Segunda opción', detalle: 'Detalle' },
  ];
  protected readonly opcionesAuto = signal(this.todasOpciones);
  protected readonly controlAuto = new FormControl<number | null>(null);

  protected readonly fuenteSimple = fuenteEjemplo();
  protected readonly fuenteRestringida = fuenteEjemplo({
    paginada: true,
    descripcion: 'Registros activos. El segundo no se puede elegir.',
    noElegible: (r) => (r.id === 2 ? 'En uso' : null),
  });
  protected readonly actualReferencia = registroEjemplo(1);
  protected readonly actualesMultiples = [registroEjemplo(1), registroEjemplo(3)];
  protected readonly controlReferencia = new FormControl<number | null>(1);
  protected readonly controlRestringido = new FormControl<number | null>(null);
  protected readonly controlMultiple = new FormControl<number[]>([3]);
  protected readonly controlLectura = new FormControl<number | null>(1);
  protected readonly controlMultipleLectura = new FormControl<number[]>([1, 3]);
  protected readonly controlChico = new FormControl<number | null>(1);
  protected readonly actualLinea = registroEjemplo(3);
  protected readonly controlLineaUno = new FormControl<number | null>(1);
  protected readonly controlLineaDos = new FormControl<number | null>(3);

  protected readonly columnas: ColumnaTabla<FilaEjemplo>[] = [
    { clave: 'nombre', encabezado: 'Nombre', ordenable: true, principal: true },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin', ordenable: true },
    // No se muestra en tablet (de 640 a 959 px)
    { clave: 'grupo', encabezado: 'Grupo', ocultaEnTablet: true, valor: (f) => f.grupo ?? '—' },
  ];
  protected readonly filas: FilaEjemplo[] = [];
  protected readonly claveFila = (f: FilaEjemplo) => f.id;
  protected readonly cargando = signal(false);
  protected readonly orden = signal<OrdenTabla | null>({ clave: 'nombre', direccion: 'asc' });
  protected readonly filasDetalle: FilaEjemplo[] = [
    { id: 1, grupo: 'Primer grupo', nombre: 'Primer registro', estado: 'Con stock', importe: 25 },
    { id: 2, grupo: 'Primer grupo', nombre: 'Segundo registro', estado: 'Stock bajo', importe: 4 },
    { id: 3, grupo: 'Segundo grupo', nombre: 'Tercer registro', estado: 'Con stock', importe: 12 },
  ];
  /** Filas consecutivas del mismo grupo bajo una fila de grupo, con su total. */
  protected readonly grupoDetalle = (f: FilaEjemplo) => f.grupo ?? '';
  protected readonly totalGrupo = (filas: FilaEjemplo[]) =>
    filas.reduce((suma, f) => suma + (f.importe ?? 0), 0);
  protected readonly activa = signal<number | string | null>(2);
  protected readonly registroActivo = computed(
    () => this.filasDetalle.find((f) => f.id === this.activa()) ?? null,
  );
  protected readonly columnasDetalle: ColumnaTabla<FilaEjemplo>[] = [
    { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (f) => f.nombre },
    { clave: 'importe', encabezado: 'Cantidad', alinear: 'fin', valor: (f) => f.importe },
    { clave: 'estado', encabezado: 'Estado', secundaria: true, valor: (f) => f.estado },
  ];
  protected readonly pagina = signal(1);
  protected readonly tamanio = signal(25);

  protected filtrar(texto: string): void {
    const t = texto.toLowerCase();
    this.opcionesAuto.set(this.todasOpciones.filter((o) => o.etiqueta.toLowerCase().includes(t)));
  }

  protected toast(): void {
    this.toasts.exito('Cambios guardados.', { etiqueta: 'Deshacer', alHacer: () => {} });
  }

  protected confirmar(): void {
    this.dialogo
      .confirmar({
        titulo: 'Eliminar registro',
        mensaje: 'Acción irreversible. El registro y su historial se eliminarán.',
        accion: 'Eliminar registro',
        peligro: true,
      })
      .subscribe((ok) => ok && this.toasts.exito('Registro eliminado.'));
  }

  protected drawer(): void {
    this.dialogo.abrirDrawer(DrawerEjemplo, { etiqueta: 'Filtros' });
  }
}
