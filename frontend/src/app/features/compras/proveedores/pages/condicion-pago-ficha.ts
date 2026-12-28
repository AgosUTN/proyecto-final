import { DIALOG_DATA } from '@angular/cdk/dialog';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { selloDeActivo } from '@shared/forms/lectura';
import { Boton, EstadoVacio, FichaIncrustable, ModoFormulario, Skeleton } from '@shared/ui';
import { DatosEditarCondicion, EditarCondicion } from '../components/editar-condicion';
import { CondicionesPagoApi } from '../data-access/condiciones-pago.api';
import { CondicionPagoDetalleDto } from '../data-access/models/condicion-pago.dto';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Ficha de una condición de pago en el modal de «Ver» (mockup 39): carga la condición y muestra el mismo formulario del
 * drawer de alta y edición, incrustado y en solo lectura. La condición de pago se edita en un drawer, así que no tiene
 * una página `:id/ver`; la ficha solo se abre desde las referencias de otros formularios.
 */
@Component({
  selector: 'app-condicion-pago-ficha',
  imports: [EditarCondicion, EstadoVacio, Skeleton, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // El formulario recibe la condición cargada como dato, igual que en el drawer
  viewProviders: [
    {
      provide: DIALOG_DATA,
      useFactory: (): DatosEditarCondicion => ({
        condicion: inject(CondicionPagoFicha).condicion(),
        lectura: true,
        incrustado: true,
      }),
    },
  ],
  template: `
    @if (condicion()) {
      <app-editar-condicion />
    } @else if (errorCarga(); as mensaje) {
      <app-estado-vacio
        icono="alerta"
        titulo="No fue posible cargar la condición de pago"
        [texto]="mensaje"
      >
        <button vacio-acciones appBoton="secundario" type="button" (click)="detalle.reload()">
          Reintentar
        </button>
      </app-estado-vacio>
    } @else {
      <app-skeleton [anchos]="['70%', '40%', '40%', '40%']" />
    }
  `,
})
export default class CondicionPagoFicha implements FichaIncrustable {
  private readonly api = inject(CondicionesPagoApi);

  /** Clave de la condición, como la recibe toda ficha. */
  readonly id = input<string>();
  /** Siempre `ficha`: la condición no tiene página de solo lectura. */
  readonly modo = input<ModoFormulario>('ficha');

  private readonly idCondicion = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<CondicionPagoDetalleDto>>(() => {
    const id = this.idCondicion();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  readonly condicion = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  readonly fichaTitulo = computed(() => this.condicion()?.nombre ?? null);
  readonly fichaSello = computed(() => {
    const condicion = this.condicion();
    return condicion ? selloDeActivo(condicion.activo, true) : null;
  });
}
