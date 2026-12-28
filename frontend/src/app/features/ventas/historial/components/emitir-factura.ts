import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { CondicionIva, NOMBRE_CONDICION_IVA } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import {
  ErroresComprador,
  Receptor,
  campoConError,
  compradorDe,
  condicionExigeCuit,
  condicionExigeDomicilio,
  erroresDeReceptor,
  identificacionesDe,
  receptorDe,
  validarComprador,
} from '@core/ventas/receptor';
import { verificadorCuitValido } from '@shared/forms/validators/cuit';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { ComprobanteDto } from '../data-access/models/ventas.dto';

/** Venta que se factura y la operación que resuelve quien abre el drawer: el componente no llama a la API. */
export interface DatosFactura {
  numero: string;
  total: number;
  /** Datos del comprador que la venta ya tiene registrados. */
  receptor: Receptor;
  /** Importe desde el que la factura identifica al comprador; sin el dato, lo controla solo la API. */
  montoIdentificacion: number | null;
  facturar: (receptor: Receptor) => Observable<ComprobanteDto>;
}

const SIN_IDENTIFICAR = 'COMPROBANTE_RECEPTOR_SIN_IDENTIFICAR';

/** Receptor de una factura a consumidor final sin identificar. */
const RECEPTOR_SIN_DATOS: Receptor = {
  cuit: null,
  razonSocial: null,
  condicionIva: null,
  tipoDocumento: null,
  numeroDocumento: null,
  domicilio: null,
};

/**
 * Drawer para emitir la factura de una venta a pedido del cliente (decisiones de implementación, VENTA). Muestra los
 * datos del comprador registrados en la venta y permite completarlos: la factura A exige CUIT y razón social
 * (RNS-CMP-05) y, desde el importe que fija ARCA, la factura identifica al comprador. Cierra con la factura emitida.
 */
@Component({
  selector: 'app-emitir-factura',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Alerta, ArsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Emitir factura">
      <form
        id="form-factura"
        class="formulario factura"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          Factura de la venta {{ datos.numero }} por {{ datos.total | ars }}. Un comprobante emitido
          solo se anula con una nota de crédito.
        </p>
        @if (error(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="La factura no se emitió.">{{
            mensaje
          }}</app-alerta>
        }
        <app-campo etiqueta="Condición frente al IVA">
          <select appInput formControlName="condicionIva">
            @for (opcion of condiciones; track opcion[0]) {
              <option [value]="opcion[0]">{{ opcion[1] }}</option>
            }
          </select>
        </app-campo>
        <app-campo
          etiqueta="Identificación"
          [ayuda]="requiereIdentificacion ? ayudaIdentificacion : null"
          [error]="errores().identificacion ?? null"
        >
          <select appInput formControlName="identificacion">
            @for (opcion of identificaciones(); track opcion[0]) {
              <option [value]="opcion[0]">{{ opcion[1] }}</option>
            }
          </select>
        </app-campo>
        @if (!sinIdentificar()) {
          <app-campo etiqueta="Número" obligatorio [error]="errores().numero ?? null">
            <input appInput="num" formControlName="numero" autocomplete="off" maxlength="20" />
          </app-campo>
        }
        <app-campo
          [etiqueta]="exigeCuit() ? 'Razón social' : 'Nombre o razón social'"
          [obligatorio]="exigeCuit()"
          [error]="errores().razonSocial ?? null"
        >
          <input appInput formControlName="razonSocial" autocomplete="off" maxlength="150" />
        </app-campo>
        @if (exigeDomicilio()) {
          <app-campo
            etiqueta="Domicilio comercial"
            obligatorio
            [error]="errores().domicilio ?? null"
          >
            <input appInput formControlName="domicilio" autocomplete="off" maxlength="200" />
          </app-campo>
        }
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-factura" [cargando]="emitiendo()">
          Emitir factura
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .factura {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class EmitirFactura {
  protected readonly datos = inject<DatosFactura>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ComprobanteDto>>(DialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly condiciones = Object.entries(NOMBRE_CONDICION_IVA) as [CondicionIva, string][];
  protected readonly ayudaIdentificacion =
    'El importe de la venta exige el CUIT o el documento del comprador.';
  /** Desde el importe que fija ARCA, la factura identifica al comprador con su CUIT o su documento. */
  protected readonly requiereIdentificacion =
    this.datos.montoIdentificacion !== null && this.datos.total >= this.datos.montoIdentificacion;

  protected readonly form = inject(NonNullableFormBuilder).group(compradorDe(this.datos.receptor));
  private readonly comprador = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly exigeCuit = computed(() => condicionExigeCuit(this.comprador().condicionIva));
  protected readonly exigeDomicilio = computed(() =>
    condicionExigeDomicilio(this.comprador().condicionIva),
  );
  protected readonly identificaciones = computed(() =>
    identificacionesDe(this.comprador().condicionIva),
  );
  protected readonly sinIdentificar = computed(() => this.comprador().identificacion === 'NINGUNA');

  protected readonly errores = signal<ErroresComprador>({});
  protected readonly error = signal<string | null>(null);
  protected readonly emitiendo = signal(false);

  constructor() {
    // La factura A va con CUIT: al elegir una condición que la lleva, la identificación pasa a ser el CUIT
    this.form.controls.condicionIva.valueChanges
      .pipe(filter(condicionExigeCuit), takeUntilDestroyed())
      .subscribe(() => this.form.controls.identificacion.setValue('CUIT'));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.errores.set({}));
  }

  protected confirmar(): void {
    if (this.emitiendo()) return;
    const comprador = this.form.getRawValue();
    const errores = validarComprador(comprador, {
      requiereIdentificacion: this.requiereIdentificacion,
      textoSinIdentificar: textoDeError(SIN_IDENTIFICAR),
      cuitValido: verificadorCuitValido,
    });
    if (this.marcar(errores)) return;

    this.emitiendo.set(true);
    this.error.set(null);
    this.datos
      .facturar(receptorDe(comprador) ?? RECEPTOR_SIN_DATOS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (factura) => this.ref.close(factura),
        error: (error: unknown) => {
          this.emitiendo.set(false);
          const codigo = error instanceof ApiError ? error.code : '';
          const campos = erroresDeReceptor(error instanceof ApiError ? error.campos : undefined);
          if (codigo === SIN_IDENTIFICAR) campos.identificacion = textoDeError(codigo);
          if (!this.marcar(campos)) {
            this.error.set(
              textoDeErrorConDetalle(codigo, error instanceof ApiError ? error.detalle : null),
            );
          }
        },
      });
  }

  /** Muestra los errores en sus campos y enfoca el primero. Devuelve si había alguno. */
  private marcar(errores: ErroresComprador): boolean {
    this.errores.set(errores);
    const campo = campoConError(errores);
    if (!campo) return false;
    setTimeout(() =>
      this.elemento.nativeElement
        .querySelector<HTMLElement>(`[formcontrolname="${campo}"]`)
        ?.focus(),
    );
    return true;
  }
}

/** Abre el drawer y emite la factura una vez emitida. Si se cancela, no emite. */
export function abrirEmitirFactura(
  dialogo: DialogoService,
  datos: DatosFactura,
): Observable<ComprobanteDto> {
  return dialogo
    .abrirDrawer<EmitirFactura, DatosFactura, ComprobanteDto>(EmitirFactura, {
      data: datos,
      etiqueta: 'Emitir factura',
    })
    .closed.pipe(filter((factura): factura is ComprobanteDto => factura !== undefined));
}
