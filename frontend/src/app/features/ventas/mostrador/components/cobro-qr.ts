import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval, timer } from 'rxjs';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Alerta, Boton, DialogoService, Drawer, ToastService } from '@shared/ui';
import { VentaDto } from '../data-access/models/mostrador.dto';
import { MostradorApi } from '../data-access/mostrador.api';

/** Intervalo entre dos consultas del resultado del cobro, en milisegundos (decisiones de implementación, D04). */
export const INTERVALO_DE_CONSULTA = 3000;

export interface DatosCobroQr {
  /** Venta pendiente con su cobro en proceso. */
  venta: VentaDto;
  /** El panel se abre de nuevo: el cobro pudo resolverse mientras estuvo cerrado y se consulta sin esperar. */
  reapertura: boolean;
}

/** Cómo terminó el cobro y la venta que resultó. Si el panel se cierra antes, no hay resultado. */
export interface ResultadoCobroQr {
  resultado: 'RESUELTO' | 'RECHAZADO' | 'CANCELADO';
  venta: VentaDto;
}

/** Errores que no definen el cobro: la consulta siguiente puede tener éxito. */
const TRANSITORIOS = ['SIN_CONEXION', 'PAGO_PROCESADOR_NO_DISPONIBLE', 'ERROR_INTERNO'];

/**
 * La venta ya no tiene un cobro en proceso: se resolvió desde otro puesto o no llegó la respuesta de una solicitud
 * anterior. El resultado se toma de la venta.
 */
const YA_RESUELTO = ['VENTA_SIN_COBRO_EN_PROCESO', 'VENTA_ESTADO_INVALIDO'];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Drawer del cobro con código QR (CUU1.2; decisiones de implementación, D04). Mientras está abierto, consulta el
 * resultado cada tres segundos, con una sola solicitud a la vez. Cierra con el resultado del cobro; si se cierra antes,
 * el cobro sigue en proceso y el mostrador permite continuarlo.
 */
@Component({
  selector: 'app-cobro-qr',
  imports: [Drawer, Alerta, Boton, ArsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Cobro con código QR">
      <div class="cobro-qr">
        @if (error(); as mensaje) {
          <app-alerta tono="error" rol="alert">{{ mensaje }}</app-alerta>
        } @else if (sinNovedad()) {
          <app-alerta tono="info" rol="status">
            El procesador de pagos todavía no informó el resultado del cobro.
          </app-alerta>
        }

        <dl class="datos cobro-qr__datos">
          <div>
            <dt>Venta</dt>
            <dd class="num">{{ venta().numero }}</dd>
          </div>
          <div>
            <dt>Importe</dt>
            <dd class="num t-seccion">{{ venta().totalNeto | ars }}</dd>
          </div>
        </dl>

        @if (venta().cobro?.qr; as qr) {
          <figure class="cobro-qr__codigo">
            <img
              [src]="qr"
              [class.cobro-qr__imagen--vencida]="vencido()"
              [alt]="'Código QR del cobro de la venta ' + venta().numero"
              width="280"
              height="280"
            />
            <figcaption>Escanear el código con la aplicación de Mercado Pago</figcaption>
          </figure>
        } @else {
          <app-alerta tono="adv">
            El código del cobro no está disponible. Es posible cancelar el cobro y generar uno
            nuevo.
          </app-alerta>
        }

        @if (vencido()) {
          <p class="cobro-qr__tiempo" role="status">El cobro venció. Verificando su resultado.</p>
        } @else if (restante(); as tiempo) {
          <p class="cobro-qr__tiempo" role="timer">
            Tiempo restante <strong class="num">{{ tiempo }}</strong>
          </p>
        }
      </div>
      <ng-container drawer-pie>
        <button
          appBoton="secundario"
          type="button"
          [cargando]="accion() === 'cancelar'"
          [disabled]="accion() !== null"
          (click)="cancelar()"
        >
          Cancelar cobro
        </button>
        <button
          appBoton="primario"
          type="button"
          [cargando]="accion() === 'confirmar'"
          [disabled]="accion() !== null"
          (click)="confirmar()"
        >
          Confirmar cobro
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .cobro-qr {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }

    .cobro-qr__datos {
      border: 1px solid var(--borde);
      border-radius: var(--r-md);
    }

    .cobro-qr__codigo {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--esp-3);
      margin: 0;
      text-align: center;

      img {
        max-width: 100%;
        height: auto;
      }
    }

    .cobro-qr__imagen--vencida {
      opacity: 0.2;
    }

    .cobro-qr__tiempo {
      margin: 0;
      text-align: center;
      color: var(--carbon-700);
    }
  `,
})
export class CobroQr {
  private readonly datos = inject<DatosCobroQr>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<ResultadoCobroQr>>(DialogRef);
  private readonly api = inject(MostradorApi);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly venta = signal(this.datos.venta);
  protected readonly error = signal<string | null>(null);
  /** Se pidió confirmar el cobro y todavía no tiene resultado. */
  protected readonly sinNovedad = signal(false);
  /** Acción pedida desde los botones, hasta que termina. */
  protected readonly accion = signal<'confirmar' | 'cancelar' | null>(null);

  /** Hay una solicitud sin responder: no se envía otra hasta que termine. */
  private enVuelo = false;
  /** La consulta periódica se detiene ante un error que no se resuelve repitiéndola. */
  private periodica = true;
  /** Se pidió cancelar el cobro: si el comprador ya lo había pagado, se informa al completar la venta. */
  private cancelacionPedida = false;

  private readonly ahora = signal(Date.now());
  private readonly segundos = computed(() => {
    const vencimiento = this.venta().cobro?.vencimiento;
    if (!vencimiento) return null;
    return Math.max(0, Math.ceil((Date.parse(vencimiento) - this.ahora()) / 1000));
  });
  /** El plazo terminó. El rechazo lo informa la consulta, que sigue en curso. */
  protected readonly vencido = computed(() => this.segundos() === 0);
  protected readonly restante = computed(() => {
    const segundos = this.segundos();
    if (segundos === null) return null;
    return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
  });

  constructor() {
    interval(1000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.ahora.set(Date.now()));
    timer(this.datos.reapertura ? 0 : INTERVALO_DE_CONSULTA, INTERVALO_DE_CONSULTA)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.periodica) this.consultar();
      });
  }

  /** Consulta el resultado sin esperar el intervalo. Si ya hay una consulta en curso, vale su respuesta. */
  protected confirmar(): void {
    if (this.accion()) return;
    this.accion.set('confirmar');
    this.periodica = true;
    this.consultar();
  }

  /** Cancela el cobro. Si hay una consulta en curso, la cancelación se envía cuando responde. */
  protected cancelar(): void {
    if (this.accion()) return;
    this.accion.set('cancelar');
    this.cancelacionPedida = true;
    if (!this.enVuelo) this.enviarCancelacion();
  }

  private consultar(): void {
    if (this.enVuelo) return;
    this.enVuelo = true;
    this.api
      .confirmarCobro(this.venta().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => {
          this.enVuelo = false;
          if (!venta.cobroEnProceso) {
            this.cerrar(venta);
            return;
          }
          this.venta.set(venta);
          this.alResponder(null);
        },
        error: (error: unknown) => {
          this.enVuelo = false;
          const codigo = codigoDe(error);
          if (codigo === 'VENTA_COBRO_RECHAZADO') this.cerrar(this.sinCobro());
          else if (YA_RESUELTO.includes(codigo)) this.recuperar();
          else {
            this.periodica = TRANSITORIOS.includes(codigo);
            this.alResponder(textoDeError(codigo));
          }
        },
      });
  }

  /** Fin de una consulta que no resolvió el cobro: informa su resultado o envía la cancelación que la esperaba. */
  private alResponder(error: string | null): void {
    if (this.accion() === 'cancelar') {
      this.enviarCancelacion();
      return;
    }
    this.error.set(error);
    this.sinNovedad.set(this.accion() === 'confirmar' && error === null);
    this.accion.set(null);
  }

  private enviarCancelacion(): void {
    this.enVuelo = true;
    this.error.set(null);
    this.sinNovedad.set(false);
    this.api
      .cancelarCobro(this.venta().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => this.ref.close({ resultado: 'CANCELADO', venta }),
        error: (error: unknown) => {
          this.enVuelo = false;
          const codigo = codigoDe(error);
          if (YA_RESUELTO.includes(codigo)) {
            this.recuperar();
            return;
          }
          this.accion.set(null);
          this.error.set(textoDeError(codigo));
          // El comprador pagó antes de la cancelación: el cobro se confirma sin esperar la consulta siguiente
          if (codigo === 'VENTA_COBRO_APROBADO') this.confirmar();
          else this.cancelacionPedida = false;
        },
      });
  }

  /** Toma el resultado de la venta cuando el cobro se resolvió sin que el panel lo recibiera. */
  private recuperar(): void {
    this.enVuelo = true;
    this.api
      .obtener(this.venta().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => {
          this.enVuelo = false;
          if (venta.cobroEnProceso) {
            this.venta.set(venta);
            this.accion.set(null);
          } else this.cerrar(venta);
        },
        error: (error: unknown) => {
          this.enVuelo = false;
          this.accion.set(null);
          this.error.set(textoDeError(codigoDe(error)));
        },
      });
  }

  /** Cierra con el resultado: una venta que sigue pendiente y sin cobro es un cobro rechazado o vencido. */
  private cerrar(venta: VentaDto): void {
    const resultado = venta.estado === 'PENDIENTE' ? 'RECHAZADO' : 'RESUELTO';
    if (resultado === 'RESUELTO' && venta.estado !== 'CANCELADA' && this.cancelacionPedida) {
      this.toasts.info(textoDeError('VENTA_COBRO_APROBADO'));
    }
    this.ref.close({ resultado, venta });
  }

  private sinCobro(): VentaDto {
    return { ...this.venta(), cobroEnProceso: false, cobro: null };
  }
}

/** Abre el drawer del cobro de una venta pendiente. */
export function abrirCobroQr(
  dialogo: DialogoService,
  datos: DatosCobroQr,
): DialogRef<ResultadoCobroQr, CobroQr> {
  return dialogo.abrirDrawer<CobroQr, DatosCobroQr, ResultadoCobroQr>(CobroQr, {
    data: datos,
    etiqueta: `Cobro con código QR de la venta ${datos.venta.numero}`,
  });
}
