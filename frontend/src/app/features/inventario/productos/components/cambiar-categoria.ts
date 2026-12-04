import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { CategoriaOpcionDto } from '../data-access/models/opciones.dto';

interface DatosCambioCategoria {
  cantidad: number;
  categorias: CategoriaOpcionDto[];
}

/** Drawer para asignar una misma categoría a los productos seleccionados. Cierra con el id de la categoría elegida. */
@Component({
  selector: 'app-cambiar-categoria',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Cambiar categoría">
      <form
        id="form-cambiar-categoria"
        class="formulario cambio"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          {{
            datos.cantidad === 1
              ? 'El producto seleccionado pasa a la categoría elegida.'
              : 'Los ' + datos.cantidad + ' productos seleccionados pasan a la categoría elegida.'
          }}
        </p>
        <app-campo
          etiqueta="Categoría"
          obligatorio
          ayuda="Solo categorías activas sin subcategorías."
          [error]="error()"
        >
          <select appInput formControlName="categoriaId">
            <option [ngValue]="null" disabled>Seleccionar categoría</option>
            @for (c of datos.categorias; track c.id) {
              <option [ngValue]="c.id">
                {{ c.padre ? c.padre + ' › ' + c.nombre : c.nombre }}
              </option>
            }
          </select>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-cambiar-categoria">
          Cambiar categoría
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .cambio {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class CambiarCategoria {
  protected readonly datos = inject<DatosCambioCategoria>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<number>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    categoriaId: this.fb.control<number | null>(null, Validators.required),
  });

  protected error(): string | null {
    const control = this.form.controls.categoriaId;
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected confirmar(): void {
    this.enviado.set(true);
    const categoriaId = this.form.controls.categoriaId.value;
    if (categoriaId === null) {
      this.form.markAllAsTouched();
      return;
    }
    this.ref.close(categoriaId);
  }
}

/** Abre el drawer y emite la categoría elegida si se confirma. Si se cancela, no emite. */
export function abrirCambiarCategoria(
  dialogo: DialogoService,
  datos: DatosCambioCategoria,
): Observable<number> {
  return dialogo
    .abrirDrawer<CambiarCategoria, DatosCambioCategoria, number>(CambiarCategoria, {
      data: datos,
      etiqueta: 'Cambiar la categoría de los productos seleccionados',
    })
    .closed.pipe(filter((id): id is number => typeof id === 'number'));
}
