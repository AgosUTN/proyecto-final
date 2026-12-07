import {
  CdkDrag,
  CdkDragDrop,
  CdkDragPlaceholder,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Boton, Icono } from '@shared/ui';
import { FotoDto } from '../data-access/models/producto-detalle.dto';

/** Fotos por variante como máximo, igual que valida el backend. */
export const FOTOS_POR_VARIANTE = 10;

/** Tamaño máximo de cada foto, igual que valida el backend. */
export const FOTO_TAMANIO_MAXIMO = 5 * 1024 * 1024;

/** Formatos aceptados, igual que valida el backend. */
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Fotos de una variante en su orden de visualización (RNS-STK-04/06): permite agregar, quitar y reordenar, arrastrando
 * las fotos o con los botones de mover (estos también sirven con teclado). Solo emite las acciones; quien lo usa llama a
 * la API.
 */
@Component({
  selector: 'app-fotos-variante',
  imports: [Boton, Icono, CdkDropList, CdkDrag, CdkDragPlaceholder],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fotos-variante">
      <div class="fotos-variante__cab">
        <span class="t-etiqueta num">{{ sku() }}</span>
        @if (esPrincipal()) {
          <span class="t-peq t-sec">Variante principal</span>
        }
        <span class="t-peq t-sec fotos-variante__cuenta">{{ fotos().length }} de {{ maximo }}</span>
      </div>

      @if (fotos().length) {
        <ol
          class="fotos-variante__lista"
          cdkDropList
          cdkDropListOrientation="mixed"
          [cdkDropListDisabled]="!editable() || ocupado()"
          [attr.aria-label]="'Fotos de ' + sku()"
          (cdkDropListDropped)="soltar($event)"
        >
          @for (foto of fotos(); track foto.id; let i = $index; let ultima = $last) {
            <li class="fotos-variante__item" cdkDrag [cdkDragData]="foto">
              <div class="fotos-variante__hueco" *cdkDragPlaceholder></div>
              <img
                class="fotos-variante__imagen"
                [src]="foto.url"
                [alt]="'Foto ' + (i + 1) + ' de ' + sku()"
                loading="lazy"
              />
              @if (editable()) {
                <div class="fotos-variante__acciones">
                  <button
                    appBoton="neutro"
                    tamanio="sm"
                    soloIcono
                    type="button"
                    [disabled]="ocupado() || i === 0"
                    [attr.aria-label]="'Mover la foto ' + (i + 1) + ' a la posición anterior'"
                    (click)="mover(i, -1)"
                  >
                    <app-icono nombre="chevron-izquierda" />
                  </button>
                  <button
                    appBoton="neutro"
                    tamanio="sm"
                    soloIcono
                    type="button"
                    [disabled]="ocupado() || ultima"
                    [attr.aria-label]="'Mover la foto ' + (i + 1) + ' a la posición siguiente'"
                    (click)="mover(i, 1)"
                  >
                    <app-icono nombre="chevron-derecha" />
                  </button>
                  <button
                    appBoton="neutro"
                    tamanio="sm"
                    soloIcono
                    type="button"
                    [disabled]="ocupado()"
                    [attr.aria-label]="'Eliminar la foto ' + (i + 1)"
                    (click)="eliminar.emit(foto)"
                  >
                    <app-icono nombre="eliminar" />
                  </button>
                </div>
              }
            </li>
          }
        </ol>
      } @else if (esPrincipal()) {
        <p class="t-peq fotos-variante__aviso">
          Sin fotos. La variante principal necesita al menos una para activar el producto.
        </p>
      } @else {
        <p class="t-peq t-sec">Sin fotos propias: se muestran las de la variante principal.</p>
      }

      @if (editable() && fotos().length < maximo) {
        <div>
          <input
            #selector
            class="sr-only"
            type="file"
            [accept]="tipos"
            tabindex="-1"
            aria-hidden="true"
            (change)="elegir($event)"
          />
          <button
            appBoton="secundario"
            tamanio="sm"
            type="button"
            [cargando]="ocupado()"
            (click)="selector.click()"
          >
            <app-icono nombre="mas" />Agregar foto
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .fotos-variante {
      display: flex;
      flex-direction: column;
      gap: var(--esp-3);
    }

    .fotos-variante__cab {
      display: flex;
      flex-wrap: wrap;
      gap: var(--esp-3);
      align-items: baseline;
    }

    .fotos-variante__cuenta {
      margin-left: auto;
    }

    .fotos-variante__lista {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
      gap: var(--esp-3);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .fotos-variante__item {
      display: flex;
      flex-direction: column;
      gap: var(--esp-1);
    }

    .fotos-variante__item.cdk-drag:not(.cdk-drag-disabled) .fotos-variante__imagen {
      cursor: grab;
    }

    .fotos-variante__item.cdk-drag-preview {
      box-shadow: var(--sombra-pop);
      border-radius: var(--r-sm);
      background: var(--superficie);
    }

    .fotos-variante__hueco {
      aspect-ratio: 1;
      border: 1px dashed var(--borde-control);
      border-radius: var(--r-sm);
      background: var(--botella-50);
    }

    .cdk-drop-list-dragging .fotos-variante__item:not(.cdk-drag-placeholder) {
      transition: transform var(--t-media) var(--ease);
    }

    .fotos-variante__imagen {
      width: 100%;
      aspect-ratio: 1;
      object-fit: cover;
      border: 1px solid var(--borde);
      border-radius: var(--r-sm);
      background: var(--arena);
    }

    .fotos-variante__acciones {
      display: flex;
      justify-content: center;
      gap: var(--esp-1);
    }

    .fotos-variante__aviso {
      margin: 0;
      color: var(--adv);
    }
  `,
})
export class FotosVariante {
  readonly sku = input.required<string>();
  readonly fotos = input.required<FotoDto[]>();
  readonly esPrincipal = input(false);
  readonly editable = input(false);
  /** Hay una operación de fotos en curso en esta variante. */
  readonly ocupado = input(false);

  /** Archivo elegido para subir; quien lo usa valida formato y tamaño antes de enviarlo. */
  readonly subir = output<File>();
  /** Ids de todas las fotos en el nuevo orden. */
  readonly ordenar = output<number[]>();
  readonly eliminar = output<FotoDto>();

  protected readonly maximo = FOTOS_POR_VARIANTE;
  protected readonly tipos = TIPOS_FOTO.join(',');
  protected readonly ids = computed(() => this.fotos().map((f) => f.id));

  /** Fin del arrastre: si la foto cambió de lugar, emite el nuevo orden. */
  protected soltar(evento: CdkDragDrop<FotoDto[]>): void {
    if (evento.previousIndex === evento.currentIndex) return;
    const ids = [...this.ids()];
    moveItemInArray(ids, evento.previousIndex, evento.currentIndex);
    this.ordenar.emit(ids);
  }

  protected mover(indice: number, desplazamiento: -1 | 1): void {
    const ids = [...this.ids()];
    const destino = indice + desplazamiento;
    [ids[indice], ids[destino]] = [ids[destino]!, ids[indice]!];
    this.ordenar.emit(ids);
  }

  protected elegir(evento: Event): void {
    const selector = evento.target as HTMLInputElement;
    const archivo = selector.files?.[0];
    selector.value = '';
    if (archivo) this.subir.emit(archivo);
  }
}
