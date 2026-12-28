import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Boton } from '../boton/boton';
import { Icono } from '../icono/icono';

let siguienteId = 0;

/** Ancho debajo del cual el panel ocupa toda la pantalla (breakpoint md de `_mixins.scss`). */
const CONSULTA_PANTALLA_COMPLETA = '(max-width: 959.98px)';

/**
 * Panel de detalle del patrón «Listado con detalle» (mockup 12): acompaña a una `app-tabla` con fila activa dentro de
 * `.listado-detalle` y muestra el registro elegido. El contenido se organiza en bloques `.panel-detalle__seccion`.
 * Debajo de 960 px ocupa toda la pantalla, con «Volver al listado», y recibe el foco al abrirse o cambiar de registro.
 *
 * <div class="listado-detalle">
 *   <app-tabla activable [(activa)]="activa" … />
 *   @if (detalle(); as d) {
 *     <app-panel-detalle [titulo]="d.nombre" [subtitulo]="'SKU ' + d.sku" (cerrar)="activa.set(null)">
 *       <div class="panel-detalle__seccion">…</div>
 *     </app-panel-detalle>
 *   }
 * </div>
 */
@Component({
  selector: 'app-panel-detalle',
  imports: [Boton, Icono],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'panel panel-detalle', role: 'region', '[attr.aria-labelledby]': 'idTitulo' },
  template: `
    <div class="panel-detalle__cab">
      <button
        class="panel-detalle__volver"
        appBoton="terciario"
        type="button"
        (click)="cerrar.emit()"
      >
        <app-icono nombre="chevron-izquierda" />
        Volver al listado
      </button>
      <div class="panel-detalle__titulos">
        <h2 #encabezado class="t-panel" tabindex="-1" [id]="idTitulo">{{ titulo() }}</h2>
        @if (subtitulo()) {
          <span class="t-sec">{{ subtitulo() }}</span>
        }
      </div>
      <button
        class="panel-detalle__cerrar"
        appBoton="neutro"
        tamanio="sm"
        soloIcono
        type="button"
        aria-label="Cerrar el detalle"
        (click)="cerrar.emit()"
      >
        <app-icono nombre="cerrar" [tamanio]="16" />
      </button>
    </div>
    <ng-content />
  `,
})
export class PanelDetalle {
  readonly titulo = input.required<string>();
  readonly subtitulo = input<string | null>(null);
  readonly cerrar = output<void>();

  readonly idTitulo = `panel-detalle-titulo-${++siguienteId}`;
  private readonly encabezado = viewChild.required<ElementRef<HTMLElement>>('encabezado');

  constructor() {
    // A pantalla completa el panel tapa el listado: el foco pasa al título del registro mostrado
    afterRenderEffect(() => {
      this.titulo();
      if (typeof matchMedia === 'function' && matchMedia(CONSULTA_PANTALLA_COMPLETA).matches) {
        this.encabezado().nativeElement.focus();
      }
    });
  }
}
