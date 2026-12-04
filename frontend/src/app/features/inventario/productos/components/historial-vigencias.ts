import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { Boton, CeldaTabla, ColumnaTabla, DialogoService, Drawer, Sello, Tabla } from '@shared/ui';
import { HistorialDto } from '../data-access/models/producto-detalle.dto';

type Registro = HistorialDto['precios'][number];

interface DatosHistorial {
  producto: string;
  historial: HistorialDto;
}

const formatoFecha = new FechaPipe();

/** Drawer de solo lectura con el historial de precios y costos de un producto (RNS-STK-15/18). */
@Component({
  selector: 'app-historial-vigencias',
  imports: [Drawer, Boton, Sello, Tabla, CeldaTabla, ArsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Historial de precios y costos">
      <div class="historial">
        <p class="t-sec">
          Registros de «{{ datos.producto }}», del más reciente al más antiguo. Los de fecha futura
          comienzan a regir en esa fecha.
        </p>
        @for (bloque of bloques; track bloque.etiqueta) {
          <section class="historial__bloque">
            <h3 class="t-panel">{{ bloque.etiqueta }}</h3>
            <app-tabla
              densidad="compacta"
              [etiqueta]="bloque.etiqueta"
              [columnas]="columnas"
              [filas]="bloque.registros"
              [claveFila]="claveFila"
            >
              <ng-template appCelda="valor" let-r>
                <span class="num">{{ r.valor | ars }}</span>
              </ng-template>
              <ng-template appCelda="estado" let-r>
                @if (r.vigente) {
                  <app-sello tono="exito">Vigente</app-sello>
                }
              </ng-template>
            </app-tabla>
          </section>
        }
      </div>
      <ng-container drawer-pie>
        <button appBoton="secundario" type="button" (click)="ref.close()">Cerrar</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .historial,
    .historial__bloque {
      display: flex;
      flex-direction: column;
      gap: var(--esp-3);
    }

    .historial {
      gap: var(--esp-6);
    }
  `,
})
export class HistorialVigencias {
  protected readonly datos = inject<DatosHistorial>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);

  protected readonly columnas: ColumnaTabla<Registro>[] = [
    {
      clave: 'desde',
      encabezado: 'Vigente desde',
      valor: (r) => formatoFecha.transform(r.desde, 'hora'),
    },
    { clave: 'valor', encabezado: 'Importe', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (r: Registro) => r.desde;
  protected readonly bloques = [
    { etiqueta: 'Precios de venta', registros: this.datos.historial.precios },
    { etiqueta: 'Costos', registros: this.datos.historial.costos },
  ];
}

/** Abre el historial de precios y costos. */
export function abrirHistorialVigencias(dialogo: DialogoService, datos: DatosHistorial): void {
  dialogo.abrirDrawer<HistorialVigencias, DatosHistorial>(HistorialVigencias, {
    data: datos,
    etiqueta: `Historial de precios y costos de ${datos.producto}`,
  });
}
