import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Boton } from '../boton/boton';
import { Icono } from '../icono/icono';
import { SeccionesFormulario } from '../secciones-formulario/secciones-formulario';

/**
 * Barra de acciones del formulario (patrón Formulario, mockups 03, 16 y 17), fija al pie de la ventana y superpuesta
 * al contenido. El elemento ocupa en el flujo el alto de la barra, para que el último campo nunca quede debajo de
 * ella. A la izquierda, el aviso de campos a corregir; con `secciones`, la navegación entre pestañas; a la derecha,
 * los botones proyectados en el orden Cancelar (terciario), acción secundaria y acción principal. Va dentro del
 * <form> para que el botón de envío funcione.
 *
 * <app-barra-acciones [aviso]="avisoErrores()" [secciones]="ficha">
 *   <a appBoton="terciario" routerLink="..">Cancelar</a>
 *   <button appBoton="primario" type="submit" [cargando]="guardando()">Crear categoría</button>
 * </app-barra-acciones>
 */
@Component({
  selector: 'app-barra-acciones',
  imports: [Icono, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'barra-acciones' },
  template: `
    <div class="barra-acciones__barra">
      <div class="barra-acciones__aviso" aria-live="polite">
        @if (aviso(); as texto) {
          <app-icono nombre="alerta" [tamanio]="16" />
          <span>{{ texto }}</span>
        }
      </div>
      @if (secciones()?.conPestanas() && secciones(); as ficha) {
        <div class="barra-acciones__navegacion">
          @if (!ficha.esPrimera()) {
            <button appBoton="terciario" type="button" (click)="ficha.anterior()">
              <app-icono nombre="chevron-izquierda" />Sección anterior
            </button>
          }
          @if (!ficha.esUltima()) {
            <button appBoton="terciario" type="button" (click)="ficha.siguiente()">
              Sección siguiente<app-icono nombre="chevron-derecha" />
            </button>
          }
        </div>
      }
      <div class="barra-acciones__botones"><ng-content /></div>
    </div>
  `,
})
export class BarraAcciones {
  /** «1 campo requiere corrección en Datos generales.» Sin aviso, la barra solo muestra los botones. */
  readonly aviso = input<string | null>(null);
  /**
   * Formulario por pestañas cuyas secciones se recorren con «Sección anterior» y «Sección siguiente». Si la ficha
   * muestra todas sus secciones a la vez (`pestanas="telefono"` en escritorio y tablet), no hay navegación.
   */
  readonly secciones = input<SeccionesFormulario | null>(null);
}
