import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { Boton, Cabecera, EstadoVacio, Panel, Skeleton } from '@shared/ui';
import { CompletarCompra } from '../components/completar-compra';
import { CompraParaCompletarDto } from '../data-access/models/ventas.dto';
import { VentasApi } from '../data-access/ventas.api';

/** Registro como venta de una compra de la tienda con un problema (mockup 166). Lee la compra en Tiendanube. */
@Component({
  selector: 'app-compra-completar-page',
  imports: [RouterLink, Cabecera, Panel, EstadoVacio, Skeleton, Boton, CompletarCompra],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (compra(); as c) {
      <app-completar-compra [compra]="c" (recargar)="lectura.reload()" />
    } @else if (errorCarga(); as mensaje) {
      <app-cabecera compacta titulo="Completar compra" />
      <app-panel>
        <app-estado-vacio
          icono="alerta"
          titulo="No fue posible consultar la compra"
          [texto]="mensaje"
        >
          <button vacio-acciones appBoton="secundario" type="button" (click)="lectura.reload()">
            Reintentar
          </button>
          <a
            vacio-acciones
            appBoton="terciario"
            routerLink="/config/integraciones/tiendanube/compras"
            >Ver las compras de la tienda</a
          >
        </app-estado-vacio>
      </app-panel>
    } @else {
      <app-cabecera compacta titulo="Completar compra" />
      <div class="detalle detalle--amplio">
        <app-panel><app-skeleton [anchos]="['40%', '90%', '90%', '90%', '55%']" /></app-panel>
        <app-panel><app-skeleton /></app-panel>
      </div>
    }
  `,
})
export default class CompraCompletarPage {
  private readonly api = inject(VentasApi);

  /** Identificador de la compra en el sistema, tomado de la ruta. */
  readonly id = input.required<string>();

  protected readonly lectura = httpResource<Respuesta<CompraParaCompletarDto>>(() =>
    this.api.compraParaCompletarUrl(Number(this.id())),
  );
  /** Mientras se consulta de nuevo, el formulario se quita: se vuelve a crear con los datos actuales. */
  protected readonly compra = computed(() =>
    this.lectura.hasValue() && !this.lectura.isLoading() ? this.lectura.value().datos : null,
  );
  protected readonly errorCarga = computed(() => {
    const error = this.lectura.error();
    if (!error) return null;
    return error instanceof ApiError
      ? textoDeErrorConDetalle(error.code, error.detalle)
      : textoDeError('');
  });

  constructor() {
    nombrarMiga(() => {
      const compra = this.compra();
      return compra ? `Compra n.º ${compra.numero}` : null;
    });
  }
}
