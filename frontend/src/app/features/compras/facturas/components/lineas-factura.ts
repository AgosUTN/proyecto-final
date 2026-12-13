import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { nombreVariante } from '@core/formatters/texto';
import { Boton, Campo, FuenteReferencia, Icono, InputCampo, SelectorReferencia } from '@shared/ui';
import { CANTIDAD_MAXIMA, ItemFactura, textoDeDesvio } from '../data-access/comprobante';

export type LineaFacturaForm = FormGroup<{
  /** Ítem que factura la línea (`claveDeItem`); no viaja a la API. */
  clave: FormControl<string | null>;
  cantidad: FormControl<number | null>;
  precioUnitario: FormControl<number | null>;
}>;

/** Línea de la factura con lo que la pantalla deriva de ella y de su ítem. */
export interface VistaLineaFactura {
  control: LineaFacturaForm;
  fuente: FuenteReferencia<ItemFactura>;
  item: ItemFactura | null;
  /** El ítem figura en la orden o en los remitos: se muestra su nombre, sin selector. */
  fija: boolean;
  desvio: number | null;
  superaPrecio: boolean;
  subtotal: number | null;
  avisos: string[];
  errores: { clave: string | null; cantidad: string | null; precioUnitario: string | null };
}

/**
 * Líneas de la factura de un proveedor y su control contra la orden (mockup 44): una fila editable por línea, con la
 * cantidad del documento que invoca, el precio de la orden y el desvío del facturado. Solo presenta: las reglas, los
 * totales y los cambios de las líneas son de la página.
 */
@Component({
  selector: 'app-lineas-factura',
  imports: [
    ReactiveFormsModule,
    ArsPipe,
    InputImporte,
    Boton,
    Campo,
    Icono,
    InputCampo,
    SelectorReferencia,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lineas lineas-factura">
      <div class="lineas__tabla">
        <div class="lineas__encabezado" aria-hidden="true">
          <span>Variante</span>
          <span class="lineas__num">{{ origen() ?? '' }}</span>
          <span class="lineas__num">Cantidad</span>
          <span class="lineas__num">Precio de la orden</span>
          <span class="lineas__num">Precio facturado</span>
          <span class="lineas__num">Desvío</span>
          <span class="lineas__num">Subtotal</span>
          <span></span>
        </div>
        @for (vista of vistas(); track vista.control; let i = $index) {
          @let item = vista.item;
          <div
            class="lineas__fila"
            role="group"
            [attr.aria-label]="'Línea ' + (i + 1) + (item ? ', ' + nombre(item.variante) : '')"
            [formGroup]="vista.control"
          >
            @if (item && vista.fija) {
              <div class="lineas__celda--ancha lineas-factura__variante">
                <span class="lineas-factura__nombre">{{ nombre(item.variante) }}</span>
                <span class="lineas-factura__sku num">{{ item.variante.codigoSku }}</span>
                @if (vista.errores.clave) {
                  <span class="campo__error">
                    <app-icono nombre="alerta" [tamanio]="14" />
                    <span>{{ vista.errores.clave }}</span>
                  </span>
                }
              </div>
            } @else {
              <app-selector-referencia
                class="lineas__celda--ancha"
                [etiqueta]="'Variante de la línea ' + (i + 1)"
                etiquetaOculta
                tamanio="sm"
                placeholder="SKU o nombre del producto"
                formControlName="clave"
                [fuente]="vista.fuente"
                [actual]="item"
                [error]="vista.errores.clave"
                (seleccion)="elegir.emit({ linea: vista.control, item: $event })"
              />
            }
            <span class="lineas__cifra lineas-factura__referencia">
              <span class="lineas__etiqueta">{{ origen() ?? 'Por facturar' }}</span>
              <span>{{ origen() && item ? item.pendiente.toLocaleString('es-AR') : '—' }}</span>
            </span>
            <app-campo etiqueta="Cantidad" [error]="vista.errores.cantidad">
              <input
                appInput="num"
                type="number"
                inputmode="numeric"
                min="1"
                step="1"
                [max]="cantidadMaxima"
                formControlName="cantidad"
              />
            </app-campo>
            <span class="lineas__cifra lineas-factura__referencia">
              <span class="lineas__etiqueta">Precio de la orden</span>
              <span>{{ item?.precioOrden == null ? '—' : (item!.precioOrden | ars) }}</span>
            </span>
            <app-campo
              etiqueta="Precio facturado"
              prefijo="$"
              [error]="vista.errores.precioUnitario"
            >
              <input
                appInput="num"
                appImporte
                type="text"
                inputmode="decimal"
                autocomplete="off"
                formControlName="precioUnitario"
              />
            </app-campo>
            <span class="lineas__cifra" [class.lineas-factura__adv]="vista.superaPrecio">
              <span class="lineas__etiqueta">Desvío</span>
              <span>{{ vista.desvio === null ? '—' : textoDeDesvio(vista.desvio) }}</span>
            </span>
            <span class="lineas__cifra">
              <span class="lineas__etiqueta">Subtotal</span>
              <span>{{ vista.subtotal === null ? '—' : (vista.subtotal | ars) }}</span>
            </span>
            <span class="lineas__quitar">
              <button
                appBoton="neutro"
                tamanio="sm"
                soloIcono
                type="button"
                [attr.aria-label]="'Quitar la línea ' + (i + 1)"
                (click)="quitar.emit(i)"
              >
                <app-icono nombre="eliminar" [tamanio]="16" />
              </button>
            </span>
            @for (aviso of vista.avisos; track aviso) {
              <p class="lineas__aviso lineas-factura__aviso lineas-factura__adv">{{ aviso }}</p>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    /* Variante, cantidad de referencia, cantidad, precio de la orden, precio facturado, desvío, subtotal y quitar */
    .lineas-factura {
      --lineas-columnas: minmax(0, 1fr) 80px 92px 112px 148px 80px 120px 32px;
    }

    .lineas-factura__variante {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .lineas-factura__nombre {
      font: var(--t-cuerpo-medio);
    }

    .lineas-factura__sku {
      font: var(--t-micro);
      font-weight: 400;
      color: var(--carbon-600);
    }

    .lineas-factura__referencia {
      font: var(--t-cuerpo);
      color: var(--carbon-700);
    }

    .lineas-factura__adv {
      color: var(--adv);
    }

    .lineas-factura__aviso {
      margin: 0;
      font: var(--t-peq);
      font-weight: 500;
    }
  `,
})
export class LineasFactura {
  readonly vistas = input.required<VistaLineaFactura[]>();
  /** Encabezado de la cantidad del documento que invoca la factura: «Remito», «Orden»; sin él, no hay documento. */
  readonly origen = input<string | null>(null);

  readonly elegir = output<{ linea: LineaFacturaForm; item: ItemFactura }>();
  readonly quitar = output<number>();

  protected readonly cantidadMaxima = CANTIDAD_MAXIMA;
  protected readonly nombre = nombreVariante;
  protected readonly textoDeDesvio = textoDeDesvio;
}
