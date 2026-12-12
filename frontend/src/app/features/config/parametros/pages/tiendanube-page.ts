import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { avisoDeErrores, erroresDeSeccion } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  DialogoService,
  EstadoVacio,
  InputCampo,
  Pestanas,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { filter, switchMap } from 'rxjs';
import {
  ConexionTiendanubeDto,
  ImportacionCategoriasDto,
  ResultadoVinculacion,
} from '../data-access/models/tiendanube.dto';
import { TiendanubeApi } from '../data-access/tiendanube.api';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

type CampoAplicacion = 'appId' | 'nombre' | 'correoContacto' | 'secreto';
const CAMPOS: readonly CampoAplicacion[] = ['appId', 'nombre', 'correoContacto', 'secreto'];

/** Ruta del retorno de la autorización, que se registra como dirección de redirección de la aplicación. */
const RUTA_RETORNO = '/api/tiendanube-retorno';

/** Aviso de la vinculación según el resultado con el que vuelve el navegador desde Tiendanube. */
const AVISO_VINCULACION: Record<
  Exclude<ResultadoVinculacion, 'exitosa'>,
  { titulo: string; texto: string }
> = {
  vencida: {
    titulo: 'La tienda no se vinculó.',
    texto:
      'La autorización venció o no corresponde a una solicitud de este sistema. Es necesario iniciar la vinculación nuevamente.',
  },
  rechazada: {
    titulo: 'La tienda no se vinculó.',
    texto:
      'Tiendanube no otorgó la autorización. Verificar el identificador y la clave secreta de la aplicación e iniciar la vinculación nuevamente.',
  },
  'no-disponible': {
    titulo: 'La tienda no se vinculó.',
    texto: 'Tiendanube no respondió la solicitud. Es posible iniciar la vinculación nuevamente.',
  },
};

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function textoDe(error: unknown): string {
  return error instanceof ApiError
    ? textoDeErrorConDetalle(error.code, error.detalle)
    : textoDeError('');
}

/**
 * Pestaña «Tiendanube» de Parámetros: datos de la aplicación del negocio en el portal de socios de Tiendanube,
 * vinculación de la tienda online e importación de sus categorías (convenciones de la API, sección 7.12).
 */
@Component({
  selector: 'app-tiendanube-page',
  imports: [
    ReactiveFormsModule,
    Cabecera,
    Pestanas,
    Campo,
    InputCampo,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Sello,
    Skeleton,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tiendanube-page.html',
  styleUrl: './parametros-page.scss',
})
export default class TiendanubePage {
  private readonly api = inject(TiendanubeApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly dialogo = inject(DialogoService);
  private readonly destroyRef = inject(DestroyRef);

  /** Resultado de la vinculación, en la dirección con la que vuelve el navegador desde Tiendanube. */
  readonly vinculacion = input<string | undefined>();

  protected readonly secciones = SECCIONES_PARAMETROS;
  protected readonly direccionRetorno = `${window.location.origin}${RUTA_RETORNO}`;

  protected readonly detalle = httpResource<Respuesta<ConexionTiendanubeDto>>(
    () => this.api.conexionUrl,
  );
  protected readonly conexion = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );
  protected readonly configurada = computed(() => this.conexion()?.aplicacion != null);
  protected readonly selloConexion = computed(() =>
    this.conexion()?.vinculada
      ? { texto: 'Vinculada', tono: 'exito' as const }
      : { texto: 'Sin vincular', tono: 'neutro' as const },
  );

  protected readonly form = this.fb.group({
    appId: ['', [Validators.required, Validators.pattern(/^\d{1,20}$/)]],
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    correoContacto: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    secreto: ['', [Validators.maxLength(200)]],
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly vinculando = signal(false);
  protected readonly errorVinculacion = signal<string | null>(null);
  protected readonly importando = signal(false);
  protected readonly errorImportacion = signal<string | null>(null);
  protected readonly importacion = signal<ImportacionCategoriasDto | null>(null);

  /** Aviso del resultado de la vinculación con el que volvió el navegador, si no fue exitosa. */
  protected readonly avisoVinculacion = computed(() => {
    const resultado = this.vinculacion();
    return resultado && resultado in AVISO_VINCULACION
      ? AVISO_VINCULACION[resultado as keyof typeof AVISO_VINCULACION]
      : null;
  });

  protected readonly bajada = computed(() => {
    const conexion = this.conexion();
    if (!conexion) return null;
    const simulado =
      conexion.servicio === 'simulado'
        ? ' El servicio es una simulación: no se comunica con Tiendanube.'
        : '';
    if (!conexion.aplicacion)
      return `La aplicación de Tiendanube está pendiente de configuración.${simulado}`;
    if (!conexion.vinculada)
      return `La aplicación está configurada y la tienda online está pendiente de vinculación.${simulado}`;
    return `Tienda online vinculada: ${conexion.nombreTienda}. El catálogo, el precio y el stock se publican desde Productos.${simulado}`;
  });

  /** Texto de ayuda de la clave secreta: obligatoria solo al configurar la aplicación por primera vez. */
  protected readonly ayudaSecreto = computed(() =>
    this.configurada()
      ? 'Guardada. Completar solo para reemplazarla.'
      : 'La clave que muestra el portal de socios junto al identificador.',
  );

  constructor() {
    effect(() => {
      const aplicacion = this.conexion()?.aplicacion;
      untracked(() => {
        this.form.reset({
          appId: aplicacion?.appId ?? '',
          nombre: aplicacion?.nombre ?? '',
          correoContacto: aplicacion?.correoContacto ?? '',
          secreto: '',
        });
        const secreto = this.form.controls.secreto;
        secreto.setValidators(
          aplicacion
            ? [Validators.maxLength(200)]
            : [Validators.required, Validators.maxLength(200)],
        );
        secreto.updateValueAndValidity();
      });
    });

    // El resultado de la vinculación se informa una vez y se quita de la dirección
    effect(() => {
      const resultado = this.vinculacion();
      if (!resultado) return;
      untracked(() => {
        if (resultado === 'exitosa') this.toasts.exito('Tienda vinculada.');
        void this.router.navigate([], {
          queryParams: { vinculacion: resultado === 'exitosa' ? null : resultado },
          replaceUrl: true,
        });
      });
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected errorDe(campo: CampoAplicacion): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'appId' && errores?.['pattern']) return 'Ingresar solo números.';
    if (campo === 'correoContacto' && errores?.['email'])
      return 'Ingresar un correo electrónico válido.';
    return textoDeValidacion(errores);
  }

  protected aviso(): string | null {
    if (!this.enviado()) return null;
    return avisoDeErrores([
      { etiqueta: 'Aplicación de Tiendanube', errores: erroresDeSeccion(this.form, CAMPOS) },
    ]);
  }

  protected copiarDireccion(): void {
    void navigator.clipboard
      ?.writeText(this.direccionRetorno)
      .then(() => this.toasts.exito('Dirección copiada.'));
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }
    const valores = this.form.getRawValue();
    const cambiaAplicacion =
      this.conexion()?.vinculada && this.conexion()?.aplicacion?.appId !== valores.appId.trim();
    const confirmacion = cambiaAplicacion
      ? this.dialogo.confirmar({
          titulo: 'Cambiar la aplicación',
          mensaje:
            'Con otro identificador de aplicación, la credencial de la tienda deja de ser válida: la tienda se desvinculará y será necesario vincularla nuevamente.',
          accion: 'Guardar y desvincular',
          peligro: true,
        })
      : null;
    if (confirmacion) {
      confirmacion
        .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.enviarAplicacion());
      return;
    }
    this.enviarAplicacion();
  }

  private enviarAplicacion(): void {
    const valores = this.form.getRawValue();
    this.guardando.set(true);
    this.errorAccion.set(null);
    this.api
      .guardarAplicacion({
        appId: valores.appId.trim(),
        nombre: valores.nombre.trim(),
        correoContacto: valores.correoContacto.trim(),
        secreto: valores.secreto.trim() || null,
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
          if (!applyServerErrors(this.form, error)) this.errorAccion.set(textoDe(error));
        },
      });
  }

  /** Inicia la vinculación: el navegador va a Tiendanube y vuelve a esta pantalla con el resultado. */
  protected vincular(): void {
    if (this.vinculando()) return;
    this.vinculando.set(true);
    this.errorVinculacion.set(null);
    this.api
      .iniciarVinculacion()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (direccion) => window.location.assign(direccion),
        error: (error: unknown) => {
          this.vinculando.set(false);
          this.errorVinculacion.set(textoDe(error));
        },
      });
  }

  protected desvincular(): void {
    this.errorVinculacion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Desvincular la tienda',
        mensaje:
          'El sistema dejará de publicar en la tienda online. Los productos publicados se conservan en Tiendanube y la vinculación puede realizarse nuevamente.',
        accion: 'Desvincular tienda',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.desvincular()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Tienda desvinculada.');
          this.detalle.reload();
        },
        error: (error: unknown) => this.errorVinculacion.set(textoDe(error)),
      });
  }

  protected importarCategorias(): void {
    if (this.importando()) return;
    this.importando.set(true);
    this.errorImportacion.set(null);
    this.importacion.set(null);
    this.api
      .importarCategorias()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resultado) => {
          this.importando.set(false);
          this.importacion.set(resultado);
          this.toasts.exito('Categorías importadas.');
        },
        error: (error: unknown) => {
          this.importando.set(false);
          this.errorImportacion.set(textoDe(error));
        },
      });
  }

  /** Resumen de la importación: cuántas categorías se crearon y cuántas se vincularon con las existentes. */
  protected resumenImportacion({
    creadas,
    vinculadas,
    omitidas,
  }: ImportacionCategoriasDto): string {
    if (creadas === 0 && vinculadas === 0)
      return omitidas.length
        ? 'Ninguna categoría se importó.'
        : 'Las categorías de la tienda ya estaban disponibles en el sistema.';
    const partes = [
      creadas ? `${creadas} ${creadas === 1 ? 'categoría creada' : 'categorías creadas'}` : null,
      vinculadas
        ? `${vinculadas} ${vinculadas === 1 ? 'categoría vinculada' : 'categorías vinculadas'} con una existente`
        : null,
    ].filter(Boolean);
    return `${partes.join(' y ')}.`;
  }
}
