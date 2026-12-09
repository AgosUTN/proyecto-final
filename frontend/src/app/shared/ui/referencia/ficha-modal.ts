import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injectable,
  Injector,
  Type,
  ViewContainerRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Boton } from '../boton/boton';
import { DialogoService } from '../dialogo/dialogo';
import { Sello } from '../estados/estados';
import { Icono } from '../icono/icono';
import {
  ClaveReferencia,
  DENTRO_DE_FICHA,
  FichaIncrustable,
  FichaRegistrada,
  REGISTRO_FICHAS,
} from './referencia';

let siguienteId = 0;

interface DatosFicha {
  ficha: FichaRegistrada;
  tipo: Type<FichaIncrustable>;
  id: ClaveReferencia;
  idTitulo: string;
}

/**
 * Ficha de un registro en solo lectura dentro de un modal (mockups 31 y 39): el formulario de la entidad en modo
 * `ficha`, sin su cabecera ni su barra de acciones. Los «Ver» de esa ficha no abren otra.
 */
@Component({
  selector: 'app-ficha-modal',
  imports: [Boton, Icono, Sello],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'modal modal--ficha' },
  template: `
    <div class="modal__cab modal__cab--separada">
      <div class="modal__encabezado">
        <p class="modal__entidad">{{ datos.ficha.entidad }}</p>
        <div class="modal__linea">
          <h2 class="modal__titulo" [id]="datos.idTitulo">
            {{ contenido()?.fichaTitulo() ?? 'Cargando…' }}
          </h2>
          @if (contenido()?.fichaSello(); as sello) {
            <app-sello [tono]="sello.tono">{{ sello.texto }}</app-sello>
          }
        </div>
      </div>
      <button
        appBoton="neutro"
        tamanio="sm"
        soloIcono
        type="button"
        aria-label="Cerrar"
        (click)="ref.close()"
      >
        <app-icono nombre="cerrar" />
      </button>
    </div>
    <div class="modal__contenido"><ng-container #destino /></div>
    <div class="modal__pie modal__pie--separado">
      <p class="modal__nota">Solo lectura. Para modificarlo, ir a {{ datos.ficha.ubicacion }}.</p>
      <button appBoton="secundario" type="button" (click)="ref.close()">Cerrar</button>
    </div>
  `,
})
export class FichaModal {
  protected readonly datos = inject<DatosFicha>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  private readonly injector = inject(Injector);
  private readonly destino = viewChild.required('destino', { read: ViewContainerRef });

  protected readonly contenido = signal<FichaIncrustable | null>(null);

  constructor() {
    // El formulario se crea con su id y en modo ficha; su inyector marca que está dentro de una ficha.
    afterNextRender(() => {
      const injector = Injector.create({
        providers: [{ provide: DENTRO_DE_FICHA, useValue: true }],
        parent: this.injector,
      });
      const ref = this.destino().createComponent(this.datos.tipo, { injector });
      ref.setInput('id', String(this.datos.id));
      ref.setInput('modo', 'ficha');
      this.contenido.set(ref.instance);
    });
  }
}

/** Abre la ficha de un registro en un modal, si su feature la registró y la sesión tiene permiso. */
@Injectable({ providedIn: 'root' })
export class FichasReferencia {
  private readonly registro = inject(REGISTRO_FICHAS, { optional: true });
  private readonly dialogo = inject(DialogoService);

  /** Si existe la ficha y la sesión puede verla. Reactivo: lee los permisos de la sesión. */
  disponible(clave: string | undefined): boolean {
    const ficha = clave ? this.registro?.get(clave) : undefined;
    return ficha !== undefined && ficha.permitida();
  }

  async abrir(clave: string, id: ClaveReferencia): Promise<void> {
    const ficha = this.registro?.get(clave);
    if (!ficha?.permitida()) return;
    const tipo = await ficha.componente();
    const idTitulo = `ficha-titulo-${++siguienteId}`;
    this.dialogo.abrirModal<FichaModal, DatosFicha>(FichaModal, {
      data: { ficha, tipo, id, idTitulo },
      etiquetadoPor: idTitulo,
    });
  }
}
