import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { ESTADO_PRODUCTO } from '@core/estados/estados';
import { diaDeHoy } from '@core/formatters/dia';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { IncidenciaDto, Resolucion, ResolucionDto } from '../data-access/models/recepcion.dto';
import { MOTIVO_MAXIMO, opcionesDeResolucion } from '../data-access/recepcion';

/**
 * Drawer que resuelve una incidencia de recepción (CUU4.4, mockup 13): ofrece las resoluciones que admite la línea, con
 * el efecto de cada una, y pide la fecha comprometida cuando se espera la reposición. La resolución no se modifica.
 * Cierra con la resolución; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-resolver-incidencia',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, FechaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Resolver incidencia">
      <form
        id="form-resolucion"
        class="formulario resolucion"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <dl class="datos">
          <div>
            <dt>Variante</dt>
            <dd>{{ nombre }}, SKU {{ datos.codigoSku }}</dd>
          </div>
          <div>
            <dt>Remito</dt>
            <dd>
              {{ datos.numeroRemito }}, de {{ datos.proveedor }}, recibido el
              {{ datos.fechaRecepcion | fecha }}
            </dd>
          </div>
          <div>
            <dt>Orden de compra</dt>
            <dd>{{ datos.orden?.numeroOrden ?? 'Sin orden de compra' }}</dd>
          </div>
          @if (datos.noConformes > 0) {
            <div>
              <dt>{{ estado }}</dt>
              <dd>{{ noConformes }}</dd>
            </div>
          }
          @if (datos.faltante > 0) {
            <div>
              <dt>Faltante según el remito</dt>
              <dd>{{ faltante }}</dd>
            </div>
          }
          @if (datos.observacion) {
            <div>
              <dt>Observación</dt>
              <dd>{{ datos.observacion }}</dd>
            </div>
          }
        </dl>

        <app-campo
          etiqueta="Resolución"
          obligatorio
          [ayuda]="elegida()?.efecto ?? ayudaResolucion"
          [error]="errorDe(form.controls.resolucion)"
        >
          <select appInput formControlName="resolucion">
            <option value="" disabled>Seleccionar una resolución</option>
            @for (opcion of opciones; track opcion.valor) {
              <option [value]="opcion.valor">{{ opcion.etiqueta }}</option>
            }
          </select>
        </app-campo>

        @if (esperaReposicion()) {
          <app-campo
            etiqueta="Fecha de entrega comprometida"
            obligatorio
            ayuda="Fecha en la que el proveedor se comprometió a entregar las unidades."
            [error]="errorFecha()"
          >
            <input appInput type="date" [min]="hoy" formControlName="fechaEntregaComprometida" />
          </app-campo>
        }

        <app-campo
          etiqueta="Observación"
          [ayuda]="'Opcional. Hasta ' + motivoMaximo + ' caracteres.'"
          [error]="errorDe(form.controls.observacion)"
        >
          <textarea
            appInput
            rows="4"
            [attr.maxlength]="motivoMaximo"
            formControlName="observacion"
          ></textarea>
        </app-campo>

        <p class="formulario__nota">
          La resolución no se modifica. Quedan registrados el usuario y la fecha.
        </p>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-resolucion">Resolver</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .resolucion {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class ResolverIncidencia {
  protected readonly datos = inject<IncidenciaDto>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ResolucionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly hoy = diaDeHoy();
  protected readonly motivoMaximo = MOTIVO_MAXIMO;
  protected readonly nombre = nombreVariante(this.datos);
  protected readonly estado = ESTADO_PRODUCTO[this.datos.estadoProducto].texto;
  protected readonly noConformes = cantidad(this.datos.noConformes, 'unidad', 'unidades');
  protected readonly faltante = cantidad(this.datos.faltante, 'unidad', 'unidades');
  protected readonly opciones = opcionesDeResolucion(this.datos);
  protected readonly ayudaResolucion =
    this.datos.noConformes > 0 && this.datos.faltante > 0
      ? 'La resolución cubre las unidades no conformes y el faltante.'
      : null;

  private readonly enviado = signal(false);

  protected readonly form = this.fb.group({
    resolucion: this.fb.control<Resolucion | ''>('', Validators.required),
    fechaEntregaComprometida: [''],
    observacion: ['', Validators.maxLength(MOTIVO_MAXIMO)],
  });

  private readonly version = toSignal(this.form.events, { initialValue: null });
  protected readonly elegida = computed(() => {
    this.version();
    const valor = this.form.controls.resolucion.value;
    return this.opciones.find((o) => o.valor === valor) ?? null;
  });
  protected readonly esperaReposicion = computed(
    () => this.elegida()?.valor === 'ESPERAR_REPOSICION',
  );

  /** La fecha comprometida se exige al esperar la reposición y no puede ser anterior al día de hoy. */
  private readonly reglaFecha = computed(() => {
    this.version();
    if (!this.esperaReposicion()) return null;
    const dia = this.form.controls.fechaEntregaComprometida.value;
    if (!dia) return 'Campo obligatorio.';
    return dia < this.hoy ? textoDeError('RECEPCION_FECHA_COMPROMETIDA_ANTERIOR') : null;
  });
  protected readonly errorFecha = computed(() => {
    const regla = this.reglaFecha();
    const { touched, value } = this.form.controls.fechaEntregaComprometida;
    return this.enviado() || touched || value ? regla : null;
  });

  protected errorDe(control: FormControl): string | null {
    this.version();
    return this.enviado() || control.touched ? textoDeValidacion(control.errors) : null;
  }

  protected confirmar(): void {
    this.enviado.set(true);
    this.form.markAllAsTouched();
    const { resolucion, fechaEntregaComprometida, observacion } = this.form.getRawValue();
    if (this.form.invalid || resolucion === '' || this.reglaFecha()) return;
    this.ref.close({
      resolucion,
      fechaEntregaComprometida:
        resolucion === 'ESPERAR_REPOSICION' ? fechaEntregaComprometida : null,
      observacion: observacion.trim() || null,
    });
  }
}

/** Abre el drawer y emite la resolución si se confirma. Si se cancela, no emite. */
export function abrirResolverIncidencia(
  dialogo: DialogoService,
  incidencia: IncidenciaDto,
): Observable<ResolucionDto> {
  return dialogo
    .abrirDrawer<ResolverIncidencia, IncidenciaDto, ResolucionDto>(ResolverIncidencia, {
      data: incidencia,
      etiqueta: 'Resolver incidencia',
    })
    .closed.pipe(filter((dto): dto is ResolucionDto => !!dto));
}
