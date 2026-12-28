import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface Atajo {
  /** Tecla tal como figura en el teclado: «F2», «Esc». */
  tecla: string;
  accion: string;
}

/**
 * Tecla de un atajo, junto al control que acciona.
 * <app-tecla>F8</app-tecla>
 */
@Component({
  selector: 'app-tecla',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<kbd class="tecla"><ng-content /></kbd>`,
})
export class Tecla {}

/**
 * Leyenda de los atajos de teclado de una pantalla operativa (venta en mostrador). Los atajos los atiende la pantalla;
 * este componente solo los informa.
 *
 * <app-atajos [atajos]="[{ tecla: 'F2', accion: 'Buscar producto' }]" />
 */
@Component({
  selector: 'app-atajos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="atajos" aria-label="Atajos de teclado">
      @for (atajo of atajos(); track atajo.tecla) {
        <li>
          <kbd class="tecla">{{ atajo.tecla }}</kbd>
          {{ atajo.accion }}
        </li>
      }
    </ul>
  `,
})
export class Atajos {
  readonly atajos = input.required<Atajo[]>();
}
