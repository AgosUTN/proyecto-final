import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { avisoDeErrores, erroresDeSeccion } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import { validadorCuit } from '@shared/forms/validators/cuit';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  InputCampo,
  Pestanas,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { DatosFiscalesApi } from '../data-access/datos-fiscales.api';
import {
  CondicionIvaNegocio,
  DatosFiscalesDetalleDto,
} from '../data-access/models/datos-fiscales.dto';
import { OPCIONES_CONDICION_IVA_NEGOCIO } from '../data-access/nombres';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

type CampoFiscal =
  | 'razonSocial'
  | 'cuit'
  | 'domicilioComercial'
  | 'ingresosBrutos'
  | 'inicioActividades'
  | 'condicionIva'
  | 'puntoVenta'
  | 'alicuotaIvaGeneral'
  | 'preciosIncluyenIva'
  | 'montoMaximoTicket'
  | 'montoIdentificacionConsumidorFinal';

const CAMPOS: readonly CampoFiscal[] = [
  'razonSocial',
  'cuit',
  'domicilioComercial',
  'ingresosBrutos',
  'inicioActividades',
  'condicionIva',
  'puntoVenta',
  'alicuotaIvaGeneral',
  'preciosIncluyenIva',
  'montoMaximoTicket',
  'montoIdentificacionConsumidorFinal',
];

// Mismos límites que el esquema del backend (decisiones de implementación, DATOS_FISCALES)
/** CUIT con o sin guiones: 2, 8 y 1 dígitos. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;
/** Mayor punto de venta que admite ARCA: cinco dígitos. */
const PUNTO_VENTA_MAXIMO = 99999;
/** Mayor importe que admite una columna DECIMAL(12,2). */
const MONTO_MAXIMO = 9_999_999_999.99;

const TEXTO_CONDICION = new Map(OPCIONES_CONDICION_IVA_NEGOCIO);

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Datos fiscales» de Parámetros (patrón Formulario). Registro único: se edita, no se crea ni se elimina. Lo
 * usan las ventas y los comprobantes.
 */
@Component({
  selector: 'app-datos-fiscales-page',
  imports: [
    ReactiveFormsModule,
    Cabecera,
    Pestanas,
    Campo,
    InputCampo,
    InputImporte,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './datos-fiscales-page.html',
  styleUrl: './parametros-page.scss',
})
export default class DatosFiscalesPage {
  private readonly api = inject(DatosFiscalesApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;
  protected readonly condiciones = OPCIONES_CONDICION_IVA_NEGOCIO;
  protected readonly puntoVentaMaximo = PUNTO_VENTA_MAXIMO;

  protected readonly detalle = httpResource<Respuesta<DatosFiscalesDetalleDto>>(
    () => this.api.obtenerUrl,
  );
  protected readonly datos = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly form = this.fb.group({
    razonSocial: ['', [Validators.required, Validators.maxLength(150)]],
    cuit: ['', [Validators.required, Validators.pattern(FORMATO_CUIT), validadorCuit]],
    // Los exigen las facturas, no el registro de ventas: son opcionales
    domicilioComercial: ['', Validators.maxLength(150)],
    ingresosBrutos: ['', Validators.maxLength(30)],
    inicioActividades: [''],
    condicionIva: this.fb.control<CondicionIvaNegocio>(
      'RESPONSABLE_INSCRIPTO',
      Validators.required,
    ),
    puntoVenta: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(1),
      Validators.max(PUNTO_VENTA_MAXIMO),
      Validators.pattern(/^\d+$/),
    ]),
    alicuotaIvaGeneral: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(100),
      maxDecimales(2),
    ]),
    preciosIncluyenIva: [true],
    montoMaximoTicket: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
    montoIdentificacionConsumidorFinal: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly bajada = computed(() => {
    const datos = this.datos();
    if (!datos) return null;
    if (!datos.completos || !datos.cuit || !datos.razonSocial)
      return 'El CUIT y la razón social del negocio están pendientes. Sin esos datos no es posible registrar ventas.';
    const precios = datos.preciosIncluyenIva
      ? 'Los precios de venta incluyen el IVA.'
      : 'El IVA se suma a los precios de venta.';
    return `${datos.razonSocial} · CUIT ${formatearCuit(datos.cuit)} · ${TEXTO_CONDICION.get(datos.condicionIva)}. ${precios}`;
  });

  /** Faltan datos que debe llevar una factura, con el registro de ventas ya habilitado. */
  protected readonly faltanDatosDeFactura = computed(() => {
    const datos = this.datos();
    return (
      !!datos?.completos &&
      !(datos.domicilioComercial && datos.ingresosBrutos && datos.inicioActividades)
    );
  });

  constructor() {
    effect(() => {
      const datos = this.datos();
      if (datos)
        untracked(() =>
          this.form.reset({
            razonSocial: datos.razonSocial ?? '',
            cuit: datos.cuit ? formatearCuit(datos.cuit) : '',
            domicilioComercial: datos.domicilioComercial ?? '',
            ingresosBrutos: datos.ingresosBrutos ?? '',
            inicioActividades: datos.inicioActividades ?? '',
            condicionIva: datos.condicionIva,
            puntoVenta: datos.puntoVenta,
            alicuotaIvaGeneral: datos.alicuotaIvaGeneral,
            preciosIncluyenIva: datos.preciosIncluyenIva,
            montoMaximoTicket: datos.montoMaximoTicket,
            montoIdentificacionConsumidorFinal: datos.montoIdentificacionConsumidorFinal,
          }),
        );
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected errorDe(campo: CampoFiscal): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'cuit' && errores?.['pattern'])
      return 'Ingresar los 11 dígitos del CUIT, con o sin guiones.';
    if (campo === 'puntoVenta' && errores?.['pattern'] && !errores['min'])
      return 'Ingresar un número entero.';
    return textoDeValidacion(errores);
  }

  /** Aviso de la barra de acciones: cuántos campos requieren corrección. */
  protected aviso(): string | null {
    if (!this.enviado()) return null;
    return avisoDeErrores([
      { etiqueta: 'Datos fiscales', errores: erroresDeSeccion(this.form, CAMPOS) },
    ]);
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    const valores = this.form.getRawValue();
    this.api
      .actualizar({
        ...valores,
        razonSocial: valores.razonSocial.trim(),
        cuit: valores.cuit.trim(),
        domicilioComercial: valores.domicilioComercial.trim() || null,
        ingresosBrutos: valores.ingresosBrutos.trim() || null,
        inicioActividades: valores.inicioActividades || null,
        // Los validadores garantizan los campos obligatorios
        puntoVenta: valores.puntoVenta as number,
        alicuotaIvaGeneral: valores.alicuotaIvaGeneral as number,
        montoIdentificacionConsumidorFinal: valores.montoIdentificacionConsumidorFinal as number,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.enviado.set(false);
          this.toasts.exito('Cambios guardados.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error))
            this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }
}
