import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { Boton, Cabecera, EstadoVacio, Panel, Skeleton } from '@shared/ui';
import { DatosDeEdicion, EditarVenta } from '../components/editar-venta';
import { TEXTO_NO_EDITABLE } from '../data-access/edicion';
import {
  CanalVentaDto,
  CuentaCorrienteDto,
  DatosFiscalesDto,
  MedioPagoDto,
  VarianteDto,
  VentaDetalleDto,
} from '../data-access/models/ventas.dto';
import { VentasApi } from '../data-access/ventas.api';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Edición de una venta (mockups 162 a 168): reúne la venta, el stock de sus productos y los datos del negocio que
 * necesita el formulario (`app-editar-venta`). Una venta que no admite modificaciones informa el motivo.
 */
@Component({
  selector: 'app-venta-editar-page',
  imports: [RouterLink, Cabecera, Panel, EstadoVacio, Skeleton, Boton, EditarVenta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (datos(); as d) {
      <app-editar-venta [datos]="d" (recargar)="recargar()" />
    } @else if (impedimento(); as motivo) {
      <app-cabecera compacta [titulo]="titulo()" />
      <app-panel>
        <app-estado-vacio
          icono="alerta"
          titulo="La venta no admite modificaciones"
          [texto]="motivo"
        >
          <a vacio-acciones appBoton="secundario" [routerLink]="['/ventas', id()]">Ver venta</a>
        </app-estado-vacio>
      </app-panel>
    } @else if (errorCarga(); as mensaje) {
      <app-cabecera compacta [titulo]="titulo()" />
      <app-panel>
        @if (inexistente()) {
          <app-estado-vacio
            titulo="La venta no existe"
            texto="El número consultado no corresponde a una venta registrada."
          >
            <a vacio-acciones appBoton="secundario" routerLink="/ventas">Volver al historial</a>
          </app-estado-vacio>
        } @else {
          <app-estado-vacio
            icono="alerta"
            titulo="No fue posible cargar la venta"
            [texto]="mensaje"
          >
            <button vacio-acciones appBoton="secundario" type="button" (click)="recargar()">
              Reintentar
            </button>
          </app-estado-vacio>
        }
      </app-panel>
    } @else {
      <app-cabecera compacta [titulo]="titulo()" />
      <div class="detalle detalle--amplio">
        <app-panel><app-skeleton [anchos]="['40%', '90%', '90%', '90%', '55%']" /></app-panel>
        <app-panel><app-skeleton /></app-panel>
      </div>
    }
  `,
})
export default class VentaEditarPage {
  private readonly api = inject(VentasApi);

  /** Identificador de la venta, tomado de la ruta. */
  readonly id = input.required<string>();

  private readonly detalle = httpResource<Respuesta<VentaDetalleDto>>(() =>
    this.api.obtenerUrl(Number(this.id())),
  );
  private readonly venta = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  private readonly editable = computed(() => {
    const venta = this.venta();
    return venta?.edicion.editable ? venta : null;
  });

  private readonly fiscales = httpResource<Respuesta<DatosFiscalesDto>>(() =>
    this.editable() ? this.api.datosFiscalesUrl : undefined,
  );
  private readonly medios = httpResource<Paginado<MedioPagoDto>>(() =>
    this.editable() ? this.api.mediosPagoUrl() : undefined,
  );
  private readonly canales = httpResource<Paginado<CanalVentaDto>>(() =>
    this.editable() ? this.api.canalesUrl() : undefined,
  );
  private readonly stock = httpResource<Paginado<VarianteDto>>(() => {
    const venta = this.editable();
    return venta
      ? this.api.stockDeVariantesUrl(venta.lineas.map((linea) => linea.varianteId))
      : undefined;
  });
  private readonly cuenta = httpResource<Respuesta<CuentaCorrienteDto>>(() => {
    const clienteId = this.editable()?.clienteMayoristaId ?? null;
    return clienteId === null ? undefined : this.api.cuentaCorrienteUrl(clienteId);
  });

  private readonly recursos = [
    this.detalle,
    this.fiscales,
    this.medios,
    this.canales,
    this.stock,
    this.cuenta,
  ];

  /** Todo lo que necesita el formulario. Al consultarlo de nuevo, el formulario se vuelve a crear con lo actual. */
  protected readonly datos = computed<DatosDeEdicion | null>(() => {
    const venta = this.editable();
    if (!venta || this.recursos.some((recurso) => recurso.isLoading())) return null;
    const mayorista = venta.clienteMayoristaId !== null;
    if (
      !this.fiscales.hasValue() ||
      !this.medios.hasValue() ||
      !this.canales.hasValue() ||
      !this.stock.hasValue() ||
      (mayorista && !this.cuenta.hasValue())
    ) {
      return null;
    }
    return {
      venta,
      fiscales: this.fiscales.value().datos,
      medios: this.medios.value().datos,
      admiteEnvio: this.canales
        .value()
        .datos.some((canal) => canal.nombre === venta.canal && canal.requiereEnvio),
      stock: this.stock.value().datos,
      cuenta: mayorista && this.cuenta.hasValue() ? this.cuenta.value().datos : null,
    };
  });

  protected readonly titulo = computed(() => {
    const venta = this.venta();
    return venta ? `Editar venta ${venta.numero}` : 'Editar venta';
  });
  protected readonly impedimento = computed(() => {
    const motivo = this.detalle.isLoading() ? null : this.venta()?.edicion.motivo;
    return motivo ? TEXTO_NO_EDITABLE[motivo] : null;
  });
  private readonly error = computed(
    () => this.recursos.map((recurso) => recurso.error()).find(Boolean) ?? null,
  );
  protected readonly errorCarga = computed(() =>
    this.error() ? textoDeError(codigoDe(this.error())) : null,
  );
  protected readonly inexistente = computed(
    () => codigoDe(this.detalle.error()) === 'NO_ENCONTRADO',
  );

  constructor() {
    nombrarMiga(() => (this.venta() ? this.titulo() : null));
  }

  protected recargar(): void {
    for (const recurso of this.recursos) recurso.reload();
  }
}
