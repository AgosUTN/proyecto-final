import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ImportePipe, formatearImporte, leerImporte } from '@core/formatters/importe';
import { conDosDecimales } from '@core/ventas/ticket';
import {
  AccionesFila,
  Alerta,
  Boton,
  CeldaTabla,
  ColumnaTabla,
  Icono,
  InputCampo,
  Sello,
  Tabla,
} from '@shared/ui';
import { CuotaImpaga, FilaCuota, aCentavos, sumaDeImpagas } from '../data-access/cuotas-edicion';
import { CuotaDto } from '../data-access/models/ventas.dto';

/** Máximo de cuotas que se pactan, el mismo que valida la API. */
const CUOTAS_MAXIMAS = 36;

/**
 * Cuotas de una venta mayorista que se edita (mockup 168): las cobradas, en solo lectura, y las impagas, editables. La
 * suma de todas es el total de la venta (RNS-CUO-02).
 */
@Component({
  selector: 'app-editor-cuotas',
  imports: [
    Tabla,
    CeldaTabla,
    AccionesFila,
    InputCampo,
    Boton,
    Icono,
    Sello,
    Alerta,
    ArsPipe,
    FechaPipe,
    ImportePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-tabla
      etiqueta="Cuotas de la venta"
      [columnas]="columnas"
      [filas]="filas()"
      [claveFila]="claveFila"
      densidad="compacta"
    >
      <div tabla-herramientas class="panel__cab">
        <div>
          <h2 class="panel__titulo">Cuotas</h2>
          <span class="panel__meta">{{ resumen() }}</span>
        </div>
        <span class="cuotas__acciones">
          @if (modificadas()) {
            <button appBoton="terciario" tamanio="sm" type="button" (click)="restablecer.emit()">
              Ajustar al total
            </button>
          }
          <button
            appBoton="secundario"
            tamanio="sm"
            type="button"
            [disabled]="!admiteOtra()"
            (click)="agregar()"
          >
            Agregar cuota
          </button>
        </span>
      </div>

      <ng-template appCelda="numero" let-q>
        <span class="celda-principal num">Cuota {{ q.numero }}</span>
        @if (q.fechaPago === null && q.cobrado > 0) {
          <span class="celda-secundaria num">Cobrado: {{ q.cobrado | ars }}</span>
        }
      </ng-template>

      <ng-template appCelda="importe" let-q>
        @if (q.fechaPago === null) {
          <span class="campo__control campo__control--prefijo">
            <span class="campo__prefijo" aria-hidden="true">$</span>
            <input
              class="linea-venta__precio"
              appInput="num"
              tamanio="sm"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              [attr.aria-label]="'Importe de la cuota ' + q.numero"
              [value]="q.importe | importe"
              (change)="cambiarImporte(q, $event)"
            />
          </span>
        } @else {
          <span class="num">{{ q.importe | ars }}</span>
        }
      </ng-template>

      <ng-template appCelda="vencimiento" let-q>
        @if (q.fechaPago === null) {
          <input
            class="linea-venta__fecha"
            appInput="num"
            tamanio="sm"
            type="date"
            [min]="desde()"
            [attr.aria-label]="'Vencimiento de la cuota ' + q.numero"
            [value]="q.fechaVencimiento"
            (change)="cambiarVencimiento(q, $event)"
          />
        } @else {
          <span class="num">{{ q.fechaVencimiento | fecha }}</span>
        }
      </ng-template>

      <ng-template appCelda="estado" let-q>
        @if (q.fechaPago; as fecha) {
          <app-sello tono="exito">Cobrada el {{ fecha | fecha }}</app-sello>
        } @else {
          <app-sello tono="neutro">Pendiente</app-sello>
        }
      </ng-template>

      <ng-template appAccionesFila let-q>
        @if (q.fechaPago === null && q.cobrado === 0) {
          <button
            appBoton="neutro"
            tamanio="sm"
            soloIcono
            type="button"
            [attr.aria-label]="'Quitar la cuota ' + q.numero"
            (click)="quitar(q)"
          >
            <app-icono nombre="cerrar" [tamanio]="16" />
          </button>
        }
      </ng-template>

      @if (error(); as mensaje) {
        <app-alerta tabla-pie class="cuotas__pie" tono="error" rol="alert">{{
          mensaje
        }}</app-alerta>
      } @else if (resto() < 0) {
        <p tabla-pie class="cuotas__pie t-sec">
          El total es menor que lo cobrado. La venta no conserva cuotas pendientes.
        </p>
      } @else if (diferencia() > 0) {
        <p tabla-pie class="cuotas__pie t-sec">
          Falta pactar {{ diferencia() | ars }} del total de la venta.
        </p>
      } @else if (diferencia() < 0) {
        <p tabla-pie class="cuotas__pie t-sec">
          Las cuotas superan el total de la venta en {{ -diferencia() | ars }}.
        </p>
      }
    </app-tabla>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .cuotas__acciones {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--esp-2);
    }

    .cuotas__pie {
      margin: var(--esp-3) var(--esp-4);
    }
  `,
})
export class EditorCuotas {
  /** Cuotas registradas de la venta: de ellas salen las cobradas, que no se modifican. */
  readonly registradas = input.required<readonly CuotaDto[]>();
  readonly impagas = input.required<readonly CuotaImpaga[]>();
  /** Total de la venta menos lo cobrado de las cuotas pagadas: lo que suman las impagas. */
  readonly resto = input.required<number>();
  /** Día de la venta, `AAAA-MM-DD`: ningún vencimiento es anterior. */
  readonly desde = input.required<string>();
  /** Vencimiento que se propone para una cuota nueva. */
  readonly vencimientoNueva = input.required<string>();
  /** Las cuotas se modificaron a mano: se ofrece volver a las registradas, ajustadas al total. */
  readonly modificadas = input(false);
  readonly error = input<string | null>(null);

  readonly cambio = output<CuotaImpaga[]>();
  readonly restablecer = output<void>();

  protected readonly columnas: ColumnaTabla<FilaCuota>[] = [
    { clave: 'numero', encabezado: 'Cuota', principal: true },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
    { clave: 'vencimiento', encabezado: 'Vencimiento', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (fila: FilaCuota) => fila.numero;

  private readonly pagadas = computed(() =>
    this.registradas().filter((cuota) => cuota.fechaPago !== null),
  );
  protected readonly filas = computed<FilaCuota[]>(() => {
    const pagadas = this.pagadas().map((cuota) => ({
      importe: cuota.importe,
      fechaVencimiento: cuota.fechaVencimiento,
      cobrado: cuota.importeCobrado,
      fechaPago: cuota.fechaPago,
      indice: -1,
    }));
    const impagas = this.impagas().map((cuota, indice) => ({ ...cuota, fechaPago: null, indice }));
    return [...pagadas, ...impagas].map((fila, i) => ({ ...fila, numero: i + 1 }));
  });
  protected readonly diferencia = computed(
    () => (aCentavos(this.resto()) - aCentavos(sumaDeImpagas(this.impagas()))) / 100,
  );
  protected readonly resumen = computed(() => {
    const cantidad = this.filas().length;
    const cobradas = this.pagadas().length;
    const cuotas = cantidad === 1 ? '1 cuota' : `${cantidad} cuotas`;
    if (cobradas === 0) return cuotas;
    return `${cuotas}, ${cobradas === 1 ? '1 cobrada' : `${cobradas} cobradas`}`;
  });
  protected readonly admiteOtra = computed(
    () => this.resto() > 0 && this.impagas().length < CUOTAS_MAXIMAS,
  );

  protected agregar(): void {
    const ultima = this.impagas().at(-1)?.fechaVencimiento ?? '';
    const propuesta = this.vencimientoNueva();
    this.cambio.emit([
      ...this.impagas(),
      {
        importe: Math.max(0, this.diferencia()),
        fechaVencimiento: ultima > propuesta ? ultima : propuesta,
        cobrado: 0,
      },
    ]);
  }

  protected quitar(fila: FilaCuota): void {
    this.cambio.emit(this.impagas().filter((_, i) => i !== fila.indice));
  }

  protected cambiarImporte(fila: FilaCuota, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const importe = leerImporte(campo.value);
    if (importe === null || importe <= 0 || !conDosDecimales(importe)) {
      campo.value = formatearImporte(fila.importe);
      return;
    }
    this.modificar(fila, { importe });
    campo.value = formatearImporte(importe);
  }

  protected cambiarVencimiento(fila: FilaCuota, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    if (!campo.value) {
      campo.value = fila.fechaVencimiento;
      return;
    }
    this.modificar(fila, { fechaVencimiento: campo.value });
  }

  private modificar(fila: FilaCuota, cambios: Partial<CuotaImpaga>): void {
    this.cambio.emit(
      this.impagas().map((cuota, i) => (i === fila.indice ? { ...cuota, ...cambios } : cuota)),
    );
  }
}
