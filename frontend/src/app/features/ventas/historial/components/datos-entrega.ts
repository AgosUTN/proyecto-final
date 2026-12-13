import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { map } from 'rxjs';
import { NOMBRE_PROVINCIA, Provincia } from '@core/estados/nombres';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { PRECIO_MAXIMO } from '@core/ventas/ticket';
import { ErrorConCampos, applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Campo, InputCampo, OpcionSegmentado, Panel, Segmentado } from '@shared/ui';
import { EntregaDto } from '../data-access/models/ventas.dto';

type Modalidad = 'RETIRO' | 'ENVIO';

/** Entrega con la que se abre el formulario. Los datos que faltan se completan a mano. */
export interface EntregaInicial {
  nombreDestinatario: string | null;
  telefonoContacto?: string | null;
  /** Los informa el alta de la venta. La edición los conserva. */
  emailDestinatario?: EntregaDto['emailDestinatario'];
  tipoDocumento?: EntregaDto['tipoDocumento'];
  numeroDocumento?: EntregaDto['numeroDocumento'];
  direccion: {
    calle?: string | null;
    numero?: string | null;
    piso?: string | null;
    departamento?: string | null;
    codigoPostal?: string | null;
    localidad?: string | null;
    provincia?: Provincia | null;
  };
}

// Mismos límites que los esquemas del backend (decisiones de implementación, VENTA y Direccion)
const FORMATO_TELEFONO = /^[0-9+() -]*$/;
const FORMATO_CODIGO_POSTAL = /^(\d{4}|[A-Za-z]\d{4}[A-Za-z]{3})$/;

/**
 * Entrega de una venta que se edita o de una compra de la tienda que se registra: retiro en el local o envío, con el
 * destinatario, la dirección y el costo. Quien lo usa pide el dato con `valor()` y lo controla con `validar()`.
 */
@Component({
  selector: 'app-datos-entrega',
  imports: [ReactiveFormsModule, Panel, Campo, InputCampo, InputImporte, Segmentado],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './datos-entrega.html',
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .entrega__nota {
      margin: 0;
      font: var(--t-peq);
      color: var(--carbon-600);
    }
  `,
})
export class DatosDeEntrega implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Entrega registrada, o `null` si la venta se retira en el local. */
  readonly inicial = input<EntregaInicial | null>(null);
  readonly totalEnvio = input(0);
  /** El canal admite envíos. Sin ellos, la venta que ya lleva uno lo conserva. */
  readonly admiteEnvio = input(true);
  /** La forma de entrega la define la compra de la tienda: no se elige. */
  readonly formaFija = input(false);
  /** El costo lo cobró Tiendanube: no se informa a mano. */
  readonly sinCosto = input(false);
  /** Aclaración sobre la provincia, por ejemplo la que informó Tiendanube y no se reconoce. */
  readonly ayudaProvincia = input<string | null>(null);

  protected readonly opciones: OpcionSegmentado[] = [
    { valor: 'RETIRO', etiqueta: 'Retiro en el local' },
    { valor: 'ENVIO', etiqueta: 'Envío a domicilio' },
  ];
  private readonly elegida = signal<Modalidad | null>(null);
  protected readonly modalidad = computed<Modalidad>(
    () => this.elegida() ?? (this.inicial() ? 'ENVIO' : 'RETIRO'),
  );
  readonly conEnvio = computed(() => this.modalidad() === 'ENVIO');
  protected readonly eligeForma = computed(
    () => !this.formaFija() && (this.admiteEnvio() || this.inicial() !== null),
  );
  protected readonly provincias = Object.entries(NOMBRE_PROVINCIA) as [Provincia, string][];

  /** Mismas rutas que el cuerpo de la solicitud, para ubicar los errores por campo que informa la API. */
  protected readonly form = this.fb.group({
    totalEnvio: this.fb.control<number | null>(0, [
      Validators.required,
      Validators.min(0),
      Validators.max(PRECIO_MAXIMO),
      maxDecimales(2),
    ]),
    entrega: this.fb.group({
      nombreDestinatario: ['', [Validators.required, Validators.maxLength(150)]],
      telefonoContacto: ['', [Validators.maxLength(30), Validators.pattern(FORMATO_TELEFONO)]],
      direccion: this.fb.group({
        calle: ['', [Validators.required, Validators.maxLength(100)]],
        numero: ['', [Validators.required, Validators.maxLength(10)]],
        piso: ['', Validators.maxLength(10)],
        departamento: ['', Validators.maxLength(10)],
        codigoPostal: ['', [Validators.required, Validators.pattern(FORMATO_CODIGO_POSTAL)]],
        localidad: ['', [Validators.required, Validators.maxLength(100)]],
        provincia: this.fb.control<Provincia | null>(null, Validators.required),
      }),
    }),
  });
  protected readonly entrega = this.form.controls.entrega;
  protected readonly direccion = this.entrega.controls.direccion;
  private readonly cambios = toSignal(this.form.events.pipe(map((_, i) => i)), {
    initialValue: -1,
  });
  private readonly enviada = signal(false);

  /** Costo que suma al total. El retiro conserva el importe que Tiendanube cobró por un envío. */
  readonly costo = computed(() => {
    this.cambios();
    if (this.sinCosto()) return this.totalEnvio();
    if (!this.conEnvio()) return this.inicial() === null ? this.totalEnvio() : 0;
    const costo = this.form.controls.totalEnvio.value;
    return costo !== null && costo >= 0 && costo <= PRECIO_MAXIMO ? costo : 0;
  });

  /** Cantidad de datos por corregir, para la pestaña de la entrega en teléfono. */
  readonly conErrores = computed(() => {
    this.cambios();
    if (!this.enviada() || !this.conEnvio()) return 0;
    const { nombreDestinatario, telefonoContacto, direccion } = this.entrega.controls;
    return [
      this.form.controls.totalEnvio,
      nombreDestinatario,
      telefonoContacto,
      ...Object.values(direccion.controls),
    ].filter((control) => control.invalid).length;
  });

  ngOnInit(): void {
    this.form.controls.totalEnvio.setValue(this.totalEnvio());
    const inicial = this.inicial();
    if (!inicial) return;
    const d = inicial.direccion;
    this.entrega.reset({
      nombreDestinatario: inicial.nombreDestinatario ?? '',
      telefonoContacto: inicial.telefonoContacto ?? '',
      direccion: {
        calle: d.calle ?? '',
        numero: d.numero ?? '',
        piso: d.piso ?? '',
        departamento: d.departamento ?? '',
        codigoPostal: d.codigoPostal ?? '',
        localidad: d.localidad ?? '',
        provincia: d.provincia ?? null,
      },
    });
  }

  protected elegir(modalidad: string): void {
    this.elegida.set(modalidad as Modalidad);
  }

  protected errorDe(control: AbstractControl, formato?: string): string | null {
    if (!(control.touched || this.enviada())) return null;
    if (formato && control.errors?.['pattern']) return formato;
    return textoDeValidacion(control.errors);
  }

  valor(): EntregaDto | null {
    if (!this.conEnvio()) return null;
    const { nombreDestinatario, telefonoContacto, direccion } = this.entrega.getRawValue();
    return {
      nombreDestinatario: nombreDestinatario.trim(),
      telefonoContacto: telefonoContacto.trim() || null,
      emailDestinatario: this.inicial()?.emailDestinatario ?? null,
      tipoDocumento: this.inicial()?.tipoDocumento ?? null,
      numeroDocumento: this.inicial()?.numeroDocumento ?? null,
      direccion: {
        ...direccion,
        piso: direccion.piso.trim() || null,
        departamento: direccion.departamento.trim() || null,
        codigoPostal: direccion.codigoPostal.trim().toUpperCase(),
        // El validador garantiza la provincia
        provincia: direccion.provincia as Provincia,
      },
    };
  }

  validar(): boolean {
    if (!this.conEnvio()) return true;
    this.enviada.set(true);
    this.form.markAllAsTouched();
    return this.form.valid;
  }

  /** Ubica en sus campos los errores que informó la API. Devuelve si había alguno. */
  mostrarErrores(error: ErrorConCampos): boolean {
    if (!this.conEnvio()) return false;
    this.enviada.set(true);
    return applyServerErrors(this.form, error);
  }

  enfocarError(): void {
    this.elemento.nativeElement
      .querySelector<HTMLElement>('.ng-invalid:not(div):not(form)')
      ?.focus();
  }
}
