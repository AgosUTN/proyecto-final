import { CdkMenu, CdkMenuItem, CdkMenuItemCheckbox, CdkMenuTrigger } from '@angular/cdk/menu';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Boton } from '../boton/boton';
import { Sello, Tono } from '../estados/estados';
import { Icono } from '../icono/icono';

export interface AccionMenu {
  /** Verbo en infinitivo: «Editar», «Eliminar». En un menú de destinos, el nombre del destino: «Tiendanube». */
  etiqueta: string;
  alHacer: () => void;
  /** Acción destructiva: se muestra en rojo. */
  peligro?: boolean;
  deshabilitada?: boolean;
  /** Texto breve debajo de la etiqueta: qué hace la opción o su estado. */
  detalle?: string;
  /** Estado de la opción junto a la etiqueta. */
  sello?: { texto: string; tono: Tono };
  /** Opción que se marca o se desmarca (`menuitemcheckbox`): `true` muestra un check. */
  marcada?: boolean;
  /** Filete antes de la opción, para separar un grupo de acciones. */
  separada?: boolean;
}

const POSICIONES: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
];

/**
 * Menú de acciones del CDK (navegación con flechas, Esc y devolución del foco). Por defecto es el botón «…» de una
 * fila, en el template `appAccionesFila` de app-tabla. Con `texto`, el disparador es un botón secundario con ese texto
 * y una flecha («Agregar a integración»). Las acciones llegan por input para que el menú las registre y las recorra
 * con el teclado.
 *
 * <ng-template appAccionesFila let-c>
 *   <app-menu-acciones [etiqueta]="'Acciones de ' + c.nombre" [acciones]="accionesDe(c)" />
 * </ng-template>
 */
@Component({
  selector: 'app-menu-acciones',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemCheckbox,
    NgTemplateOutlet,
    Boton,
    Icono,
    Sello,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (texto(); as rotulo) {
      <button
        appBoton="secundario"
        [tamanio]="tamanio()"
        type="button"
        [disabled]="deshabilitado()"
        [cdkMenuTriggerFor]="menu"
        [cdkMenuPosition]="posiciones"
        [attr.aria-label]="etiqueta() === rotulo ? null : etiqueta()"
      >
        {{ rotulo }}<app-icono nombre="chevron-abajo" />
      </button>
    } @else {
      <button
        appBoton="neutro"
        tamanio="sm"
        soloIcono
        type="button"
        [disabled]="deshabilitado()"
        [cdkMenuTriggerFor]="menu"
        [cdkMenuPosition]="posiciones"
        [attr.aria-label]="etiqueta()"
      >
        <app-icono nombre="mas-acciones" />
      </button>
    }
    <ng-template #menu>
      <div class="lista-flotante menu-acciones" cdkMenu>
        @for (accion of acciones(); track accion.etiqueta) {
          @if (accion.separada) {
            <div class="lista-flotante__separador" role="separator"></div>
          }
          @if (accion.marcada !== undefined) {
            <button
              class="lista-flotante__opcion"
              type="button"
              cdkMenuItemCheckbox
              [cdkMenuItemChecked]="accion.marcada"
              [cdkMenuItemDisabled]="accion.deshabilitada ?? false"
              (cdkMenuItemTriggered)="accion.alHacer()"
            >
              <ng-container *ngTemplateOutlet="contenido; context: { $implicit: accion }" />
              @if (accion.marcada) {
                <app-icono nombre="check" />
              }
            </button>
          } @else {
            <button
              class="lista-flotante__opcion"
              [class.lista-flotante__opcion--peligro]="accion.peligro"
              type="button"
              cdkMenuItem
              [cdkMenuItemDisabled]="accion.deshabilitada ?? false"
              (cdkMenuItemTriggered)="accion.alHacer()"
            >
              <ng-container *ngTemplateOutlet="contenido; context: { $implicit: accion }" />
            </button>
          }
        }
      </div>
    </ng-template>
    <ng-template #contenido let-accion>
      @if (accion.detalle || accion.sello) {
        <span class="menu-acciones__opcion">
          <span class="menu-acciones__fila">
            {{ accion.etiqueta }}
            @if (accion.sello; as sello) {
              <app-sello [tono]="sello.tono">{{ sello.texto }}</app-sello>
            }
          </span>
          @if (accion.detalle) {
            <span class="lista-flotante__detalle">{{ accion.detalle }}</span>
          }
        </span>
      } @else {
        {{ accion.etiqueta }}
      }
    </ng-template>
  `,
})
export class MenuAcciones {
  readonly acciones = input.required<AccionMenu[]>();
  /** Nombre accesible del botón: «Acciones de Cocina». */
  readonly etiqueta = input.required<string>();
  /** Texto visible del botón. Sin texto, el botón es «…». */
  readonly texto = input<string>();
  /** Tamaño del botón con texto. */
  readonly tamanio = input<'sm' | 'md'>('md');
  readonly deshabilitado = input(false);
  protected readonly posiciones = POSICIONES;
}
