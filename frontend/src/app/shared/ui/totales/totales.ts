import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface RenglonTotal {
  etiqueta: string;
  /** Importe ya formateado («$165.100», «-$1.630»). */
  valor: string;
}

/**
 * Totales de una operación: los renglones que componen el importe y, separado por una línea, el total destacado.
 * Los importes llegan formateados. La nota aclara cómo leerlos («Precios con IVA incluido»).
 *
 * <app-totales [renglones]="renglones()" [total]="total() | ars" nota="Precios con IVA incluido." />
 */
@Component({
  selector: 'app-totales',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'totales-bloque' },
  template: `
    <dl class="totales">
      @for (renglon of renglones(); track renglon.etiqueta) {
        <div class="totales__renglon">
          <dt>{{ renglon.etiqueta }}</dt>
          <dd>{{ renglon.valor }}</dd>
        </div>
      }
      <div class="totales__renglon totales__renglon--total">
        <dt>{{ etiquetaTotal() }}</dt>
        <dd>{{ total() }}</dd>
      </div>
    </dl>
    @if (nota()) {
      <p class="totales__nota">{{ nota() }}</p>
    }
  `,
})
export class Totales {
  readonly renglones = input<RenglonTotal[]>([]);
  readonly total = input.required<string>();
  readonly etiquetaTotal = input('Total');
  readonly nota = input<string | null>(null);
}
