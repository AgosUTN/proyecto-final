import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import {
  Alerta,
  Boton,
  Campo,
  DialogoService,
  Drawer,
  InputCampo,
  OpcionSegmentado,
  Segmentado,
} from '@shared/ui';

/** Producto y operación que resuelve quien abre el drawer: el componente no llama a la API. */
export interface DatosPrecioTienda {
  nombre: string;
  codigoInterno: string;
  /** Precio de venta vigente del producto. */
  precioVenta: { valor: number; desde: string } | null;
  /** Precio propio de la tienda; `null` si se publica el de venta. */
  precioTienda: number | null;
  /** Guarda el precio propio, o `null` para volver al precio de venta. */
  guardar: (precio: number | null) => Observable<void>;
}

type Origen = 'venta' | 'propio';

/** Hasta dos decimales, igual que acepta el backend. */
const DOS_DECIMALES = /^\d+(\.\d{1,2})?$/;

const ORIGENES: OpcionSegmentado<Origen>[] = [
  { valor: 'venta', etiqueta: 'Precio de venta' },
  { valor: 'propio', etiqueta: 'Precio propio' },
];

/**
 * Drawer «Precio en la tienda» (mockups 139 y 140): el precio que se publica en Tiendanube, propio del producto o el de
 * venta vigente (decisiones de implementación, `PUBLICACION_TIENDANUBE`). No cambia el precio de venta del sistema.
 * Cierra con `true` al guardar; un rechazo se informa en el drawer, sin perder lo cargado.
 */
@Component({
  selector: 'app-precio-tienda',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    Boton,
    Alerta,
    Segmentado,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Precio en la tienda">
      <form
        id="form-precio-tienda"
        class="formulario precio-tienda"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <dl class="precio-tienda__datos">
          <div>
            <dt class="t-etiqueta">Producto</dt>
            <dd>
              {{ datos.nombre }}<br /><span class="celda-secundaria num">{{
                datos.codigoInterno
              }}</span>
            </dd>
          </div>
          <div>
            <dt class="t-etiqueta">Precio de venta vigente</dt>
            @if (datos.precioVenta; as venta) {
              <dd class="num">
                {{ venta.valor | ars }}<br /><span class="celda-secundaria"
                  >Desde el {{ venta.desde | fecha }}</span
                >
              </dd>
            } @else {
              <dd>Sin precio vigente</dd>
            }
          </div>
        </dl>
        @if (error(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="El precio no se guardó.">{{
            mensaje
          }}</app-alerta>
        }
        <app-segmentado
          etiqueta="Precio que se publica"
          completo
          [opciones]="origenes"
          [valor]="origen()"
          (valorChange)="elegir($event)"
        />
        @if (origen() === 'propio') {
          <app-campo
            etiqueta="Precio en la tienda"
            obligatorio
            prefijo="$"
            [ayuda]="diferencia()"
            [error]="errorDe()"
          >
            <input
              appInput="num"
              appImporte
              type="text"
              inputmode="decimal"
              autocomplete="off"
              formControlName="precio"
            />
          </app-campo>
        }
        <app-alerta tono="info" titulo="El precio de venta no cambia.">
          El mostrador y las demás ventas conservan su precio y su historial. Las promociones
          vigentes se aplican sobre el precio en la tienda, que se envía con la próxima
          sincronización.
        </app-alerta>
      </form>
      <ng-container drawer-pie>
        <button appBoton="secundario" type="button" (click)="ref.close()">Cancelar</button>
        <button
          appBoton="primario"
          type="submit"
          form="form-precio-tienda"
          [cargando]="guardando()"
        >
          Guardar precio
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .precio-tienda {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }

    .precio-tienda__datos {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--esp-4);
      margin: 0;

      dd {
        margin: 2px 0 0;
      }
    }
  `,
})
export class PrecioTienda {
  protected readonly datos = inject<DatosPrecioTienda>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly origenes = ORIGENES;
  protected readonly origen = signal<Origen>(this.datos.precioTienda === null ? 'venta' : 'propio');
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group({
    precio: this.fb.control<number | null>(this.datos.precioTienda, [
      Validators.required,
      Validators.min(0.01),
      Validators.pattern(DOS_DECIMALES),
    ]),
  });
  private readonly precio = toSignal(this.form.controls.precio.valueChanges, {
    initialValue: this.datos.precioTienda,
  });

  /** Diferencia del precio propio con el de venta vigente: «10,07 % más que el precio de venta vigente.» */
  protected readonly diferencia = computed(() => {
    const venta = this.datos.precioVenta?.valor;
    const propio = Number(this.precio());
    if (!venta || !propio || propio <= 0) return 'Se publica en lugar del precio de venta.';
    const porcentaje = ((propio - venta) / venta) * 100;
    if (Math.abs(porcentaje) < 0.005) return 'Igual al precio de venta vigente.';
    const texto = Math.abs(porcentaje).toLocaleString('es-AR', { maximumFractionDigits: 2 });
    return `${texto} % ${porcentaje > 0 ? 'más' : 'menos'} que el precio de venta vigente.`;
  });

  protected elegir(valor: string): void {
    this.origen.set(valor as Origen);
    this.error.set(null);
  }

  protected errorDe(): string | null {
    const control = this.form.controls.precio;
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['pattern']) return 'Hasta dos decimales.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    const propio = this.origen() === 'propio';
    this.enviado.set(true);
    if (propio && this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.datos
      .guardar(propio ? Number(this.form.controls.precio.value) : null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.ref.close(true),
        error: (error: unknown) => {
          this.guardando.set(false);
          this.error.set(textoDeError(error instanceof ApiError ? error.code : ''));
        },
      });
  }
}

/** Abre el drawer y emite al guardar el precio. Si se cancela, no emite. */
export function abrirPrecioTienda(
  dialogo: DialogoService,
  datos: DatosPrecioTienda,
): Observable<boolean> {
  return dialogo
    .abrirDrawer<PrecioTienda, DatosPrecioTienda, boolean>(PrecioTienda, {
      data: datos,
      etiqueta: 'Precio en la tienda',
    })
    .closed.pipe(filter((guardado): guardado is boolean => guardado === true));
}
