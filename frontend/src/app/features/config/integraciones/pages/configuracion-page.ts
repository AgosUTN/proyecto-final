import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Estado } from '@core/estados/estados';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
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
  SeccionFormularioPanel,
  SeccionesFormulario,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { Observable, concat, filter, last, switchMap } from 'rxjs';
import {
  ConexionTiendanubeDto,
  FrecuenciaSincronizacion,
  ImportacionCategoriasDto,
  ResultadoVinculacion,
  SincronizacionTiendanubeDto,
  VerificacionTiendanubeDto,
} from '../data-access/models/tiendanube.dto';
import { TiendanubeApi } from '../data-access/tiendanube.api';
import { fechaBreve, hoyEnArgentina } from '@core/formatters/fecha-breve';

/** Ruta del retorno de la autorización, que se registra como dirección de redirección de la aplicación. */
const RUTA_RETORNO = '/api/tiendanube-retorno';

/** Frecuencias de la sincronización automática que admite la API. */
export const FRECUENCIAS: { valor: FrecuenciaSincronizacion; etiqueta: string }[] = [
  { valor: 1, etiqueta: 'Cada minuto' },
  { valor: 5, etiqueta: 'Cada 5 minutos' },
  { valor: 15, etiqueta: 'Cada 15 minutos' },
  { valor: 30, etiqueta: 'Cada 30 minutos' },
  { valor: 60, etiqueta: 'Cada hora' },
  { valor: 120, etiqueta: 'Cada 2 horas' },
  { valor: 240, etiqueta: 'Cada 4 horas' },
  { valor: 480, etiqueta: 'Cada 8 horas' },
  { valor: 1440, etiqueta: 'Una vez por día' },
];

const STOCK_MAXIMO = 100_000;

type CampoConfiguracion =
  | 'appId'
  | 'nombre'
  | 'correoContacto'
  | 'secreto'
  | 'automatica'
  | 'frecuenciaMinutos'
  | 'stockSeguridad'
  | 'horaDiaria'
  | 'importarCompras'
  | 'importarDesde';

const CAMPOS_APLICACION = ['appId', 'nombre', 'correoContacto', 'secreto'] as const;
const CAMPOS_SINCRONIZACION = [
  'automatica',
  'frecuenciaMinutos',
  'stockSeguridad',
  'horaDiaria',
] as const;
const CAMPOS_COMPRAS = ['importarCompras', 'importarDesde'] as const;

/** Permiso de Tiendanube que requiere la importación de las compras. */
const PERMISO_COMPRAS = 'read_orders';
const PERMISO_ENVIOS = 'write_fulfillment_orders';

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

function plural(cantidad: number, singular: string, varios: string): string {
  return `${cantidad} ${cantidad === 1 ? singular : varios}`;
}

/**
 * Configuración de Tiendanube (Configuración › Integraciones › Tiendanube, mockups 132, 133 y 142 a 147): datos de la
 * aplicación del negocio, vinculación de la tienda, importación de categorías, parámetros de la sincronización y
 * verificación de la tienda (convenciones de la API, sección 7.12). Formulario con `pestanas="telefono"`: en escritorio
 * y tablet entra completo en la pantalla; en teléfono, una pestaña por sección.
 */
@Component({
  selector: 'app-configuracion-tiendanube-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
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
  templateUrl: './configuracion-page.html',
  styleUrl: './integraciones.scss',
})
export default class ConfiguracionPage {
  private readonly api = inject(TiendanubeApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly dialogo = inject(DialogoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  /** Bloque al que lleva la dirección (`#compras`, desde el listado de compras), hasta mostrarlo. */
  private bloquePedido: string | null = inject(ActivatedRoute).snapshot.fragment;

  /** Resultado de la vinculación, en la dirección con la que vuelve el navegador desde Tiendanube. */
  readonly vinculacion = input<string | undefined>();

  protected readonly frecuencias = FRECUENCIAS;
  protected readonly direccionRetorno = `${window.location.origin}${RUTA_RETORNO}`;

  protected readonly detalle = httpResource<Respuesta<ConexionTiendanubeDto>>(
    () => this.api.conexionUrl,
  );
  protected readonly sincronizacion = httpResource<Respuesta<SincronizacionTiendanubeDto>>(
    () => this.api.sincronizacionUrl,
  );
  protected readonly conexion = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  private readonly datosSincronizacion = computed(() =>
    this.sincronizacion.hasValue() ? this.sincronizacion.value().datos : null,
  );
  protected readonly errorCarga = computed(() => {
    const error = this.detalle.error() ?? this.sincronizacion.error();
    return error ? textoDeError(codigoDe(error)) : null;
  });
  protected readonly cargando = computed(() => !this.conexion() || !this.datosSincronizacion());
  protected readonly configurada = computed(() => this.conexion()?.aplicacion != null);
  protected readonly vinculada = computed(() => this.conexion()?.vinculada === true);
  protected readonly selloConexion = computed(() =>
    this.vinculada()
      ? { texto: 'Vinculada', tono: 'exito' as const }
      : { texto: 'Sin vincular', tono: 'neutro' as const },
  );

  protected readonly form = this.fb.group({
    appId: ['', [Validators.required, Validators.pattern(/^\d{1,20}$/)]],
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    correoContacto: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    secreto: ['', [Validators.maxLength(200)]],
    automatica: [false],
    frecuenciaMinutos: this.fb.control<FrecuenciaSincronizacion | null>(null),
    stockSeguridad: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(STOCK_MAXIMO),
      Validators.pattern(/^\d+$/),
    ]),
    horaDiaria: [''],
    importarCompras: [false],
    importarDesde: [''],
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly vinculando = signal(false);
  protected readonly errorVinculacion = signal<string | null>(null);
  protected readonly importando = signal(false);
  protected readonly errorImportacion = signal<string | null>(null);
  protected readonly importacion = signal<ImportacionCategoriasDto | null>(null);
  protected readonly verificando = signal(false);
  protected readonly errorVerificacion = signal<string | null>(null);

  protected readonly estado = estadoSecciones(
    this.form,
    [
      { id: 'aplicacion', etiqueta: 'Aplicación', campos: CAMPOS_APLICACION },
      { id: 'tienda', etiqueta: 'Tienda', campos: [] },
      {
        id: 'sincronizacion',
        etiqueta: 'Sincronización',
        campos: [...CAMPOS_SINCRONIZACION, ...CAMPOS_COMPRAS],
      },
    ] satisfies SeccionCampos<CampoConfiguracion>[],
    this.enviado,
  );
  private readonly ficha = viewChild(SeccionesFormulario);

  /** Aviso del resultado de la vinculación con el que volvió el navegador, si no fue exitosa. */
  protected readonly avisoVinculacion = computed(() => {
    const resultado = this.vinculacion();
    return resultado && resultado in AVISO_VINCULACION
      ? AVISO_VINCULACION[resultado as keyof typeof AVISO_VINCULACION]
      : null;
  });

  protected readonly bajada = computed(() => {
    const simulado =
      this.conexion()?.servicio === 'simulado'
        ? ' El servicio es una simulación: no se comunica con Tiendanube.'
        : '';
    return `Aplicación del negocio, vinculación de la tienda, categorías, sincronización e importación de compras.${simulado}`;
  });

  /** La tienda vinculada sin el permiso de lectura de órdenes no permite importar las compras (mockup 157). */
  protected readonly sinPermisoCompras = computed(() => {
    const conexion = this.conexion();
    return conexion?.vinculada === true && !conexion.permisos.includes(PERMISO_COMPRAS);
  });

  /**
   * La tienda vinculada sin el permiso de escritura de envíos no recibe los avisos de la preparación, el despacho y la
   * entrega de sus compras (mockup 238; decisiones de implementación, `ENVIO_TIENDANUBE`).
   */
  protected readonly sinPermisoEnvios = computed(() => {
    const conexion = this.conexion();
    return conexion?.vinculada === true && !conexion.permisos.includes(PERMISO_ENVIOS);
  });
  protected readonly estadoEnvios = computed<Estado | null>(() => {
    if (!this.conexion()?.vinculada) return null;
    return this.sinPermisoEnvios()
      ? { texto: 'Sin permiso', tono: 'adv' }
      : { texto: 'Activos', tono: 'exito' };
  });

  /** Fecha y hora de la última importación de compras, dentro de una oración: «hoy, 14:09». */
  protected readonly ultimaImportacion = computed(() => {
    const fecha = this.datosSincronizacion()?.ultimaImportacion;
    return fecha ? fechaBreve(fecha).replace(/^(Hoy|Ayer)/, (dia) => dia.toLowerCase()) : null;
  });

  /**
   * Texto de ayuda de la clave secreta, obligatoria solo al configurar la aplicación por primera vez. Guardada, el campo
   * lo indica con «Guardada» y no lleva ayuda (mockup 132).
   */
  protected readonly ayudaSecreto = computed(() =>
    this.configurada() ? null : 'La que muestra el portal de socios junto al identificador.',
  );
  protected readonly marcadorSecreto = computed(() => (this.configurada() ? 'Guardada' : ''));

  /** Última verificación de la tienda, con su resumen. */
  protected readonly verificacion = computed(
    () => this.datosSincronizacion()?.ultimaVerificacion ?? null,
  );

  constructor() {
    // Con `#compras`, se abre la sección Sincronización y se lleva la vista al bloque de las compras
    effect(() => {
      if (this.bloquePedido !== 'compras' || !this.datosSincronizacion() || !this.ficha()) return;
      this.bloquePedido = null;
      untracked(() => this.ficha()?.irA('sincronizacion'));
      afterNextRender(
        () => document.getElementById('compras')?.scrollIntoView?.({ block: 'start' }),
        {
          injector: this.injector,
        },
      );
    });

    effect(() => {
      const aplicacion = this.conexion()?.aplicacion;
      untracked(() => {
        this.form.patchValue({
          appId: aplicacion?.appId ?? '',
          nombre: aplicacion?.nombre ?? '',
          correoContacto: aplicacion?.correoContacto ?? '',
          secreto: '',
        });
        for (const campo of CAMPOS_APLICACION) this.form.controls[campo].markAsPristine();
        const secreto = this.form.controls.secreto;
        secreto.setValidators(
          aplicacion
            ? [Validators.maxLength(200)]
            : [Validators.required, Validators.maxLength(200)],
        );
        secreto.updateValueAndValidity();
      });
    });

    effect(() => {
      const datos = this.datosSincronizacion();
      if (!datos) return;
      untracked(() => {
        this.form.patchValue({
          automatica: datos.automatica,
          frecuenciaMinutos: (datos.frecuenciaMinutos as FrecuenciaSincronizacion | null) ?? null,
          stockSeguridad: datos.stockSeguridad,
          horaDiaria: datos.horaDiaria ?? '',
          importarCompras: datos.importarCompras,
          importarDesde: datos.importarDesde ?? '',
        });
        for (const campo of [...CAMPOS_SINCRONIZACION, ...CAMPOS_COMPRAS])
          this.form.controls[campo].markAsPristine();
      });
    });

    // La frecuencia es obligatoria para activar la sincronización automática
    this.form.controls.automatica.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((automatica) => {
        const frecuencia = this.form.controls.frecuenciaMinutos;
        frecuencia.setValidators(automatica ? [Validators.required] : []);
        frecuencia.updateValueAndValidity();
      });

    // La fecha desde la que se importan es obligatoria para activar la importación; se propone el día de hoy
    this.form.controls.importarCompras.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((importar) => {
        const desde = this.form.controls.importarDesde;
        if (importar && !desde.value) {
          desde.setValue(hoyEnArgentina());
          desde.markAsDirty();
        }
        desde.setValidators(importar ? [Validators.required] : []);
        desde.updateValueAndValidity();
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

  protected recargar(): void {
    this.detalle.reload();
    this.sincronizacion.reload();
  }

  protected errorDe(campo: CampoConfiguracion): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'appId' && errores?.['pattern']) return 'Ingresar solo números.';
    if (campo === 'correoContacto' && errores?.['email'])
      return 'Ingresar un correo electrónico válido.';
    if (campo === 'stockSeguridad' && errores?.['pattern']) return 'Ingresar un número entero.';
    return textoDeValidacion(errores);
  }

  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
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
      this.ficha()?.enfocarPrimerError();
      return;
    }
    const valores = this.form.getRawValue();
    const cambiaAplicacion =
      this.vinculada() && this.conexion()?.aplicacion?.appId !== valores.appId.trim();
    if (!cambiaAplicacion) {
      this.enviar();
      return;
    }
    this.dialogo
      .confirmar({
        titulo: 'Cambiar la aplicación',
        mensaje:
          'Con otro identificador de aplicación, la credencial de la tienda deja de ser válida: la tienda se desvinculará y será necesario vincularla nuevamente.',
        accion: 'Guardar y desvincular',
        peligro: true,
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.enviar());
  }

  /** Guarda la aplicación y la sincronización que cambiaron. La aplicación sin configurar se guarda siempre. */
  private enviar(): void {
    const valores = this.form.getRawValue();
    const solicitudes: Observable<unknown>[] = [];
    const cambio = (campos: readonly CampoConfiguracion[]) =>
      campos.some((c) => this.form.controls[c].dirty);
    if (!this.configurada() || cambio(CAMPOS_APLICACION))
      solicitudes.push(
        this.api.guardarAplicacion({
          appId: valores.appId.trim(),
          nombre: valores.nombre.trim(),
          correoContacto: valores.correoContacto.trim(),
          secreto: valores.secreto.trim() || null,
        }),
      );
    if (cambio(CAMPOS_SINCRONIZACION) || cambio(CAMPOS_COMPRAS))
      solicitudes.push(
        this.api.guardarSincronizacion({
          automatica: valores.automatica,
          frecuenciaMinutos:
            valores.frecuenciaMinutos === null
              ? null
              : (Number(valores.frecuenciaMinutos) as FrecuenciaSincronizacion),
          stockSeguridad:
            valores.stockSeguridad === null || `${valores.stockSeguridad}` === ''
              ? null
              : Number(valores.stockSeguridad),
          horaDiaria: valores.horaDiaria || null,
          importarCompras: valores.importarCompras,
          importarDesde: valores.importarDesde || null,
        }),
      );
    if (solicitudes.length === 0) {
      this.enviado.set(false);
      this.toasts.exito('Cambios guardados.');
      return;
    }
    this.guardando.set(true);
    this.errorAccion.set(null);
    concat(...solicitudes)
      .pipe(last(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.enviado.set(false);
          this.toasts.exito('Cambios guardados.');
          this.recargar();
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error)) this.errorAccion.set(textoDe(error));
          this.ficha()?.enfocarPrimerError();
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

  protected verificar(): void {
    if (this.verificando()) return;
    this.verificando.set(true);
    this.errorVerificacion.set(null);
    this.api
      .verificar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (datos) => {
          this.verificando.set(false);
          this.sincronizacion.set({ datos });
          this.toasts.exito('Tienda verificada.');
        },
        error: (error: unknown) => {
          this.verificando.set(false);
          this.errorVerificacion.set(textoDe(error));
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
      creadas ? plural(creadas, 'categoría creada', 'categorías creadas') : null,
      vinculadas
        ? `${plural(vinculadas, 'categoría vinculada', 'categorías vinculadas')} con una existente`
        : null,
    ].filter(Boolean);
    return `${partes.join(' y ')}.`;
  }

  /** Si la verificación encontró algo que informar. */
  protected conHallazgos(v: VerificacionTiendanubeDto): boolean {
    return v.desvinculados.length + v.corregidos.length + v.sinVinculo.length > 0;
  }

  /** Resumen de la verificación: productos desvinculados, corregidos y sin vínculo con el sistema. */
  protected resumenVerificacion(v: VerificacionTiendanubeDto): string {
    if (!this.conHallazgos(v))
      return 'La tienda coincide con el sistema: ningún producto requirió cambios.';
    const partes: string[] = [];
    if (v.desvinculados.length)
      partes.push(
        v.desvinculados.length === 1
          ? '1 producto eliminado en Tiendanube quedó desvinculado'
          : `${v.desvinculados.length} productos eliminados en Tiendanube quedaron desvinculados`,
      );
    if (v.corregidos.length)
      partes.push(
        `se ${v.corregidos.length === 1 ? 'corrigió 1 producto' : `corrigieron ${v.corregidos.length} productos`} con el precio o el stock modificados desde el panel`,
      );
    const texto = partes.length
      ? `${partes.join(' y ').replace(/^./, (c) => c.toUpperCase())}.`
      : '';
    const sinVinculo = v.sinVinculo.length
      ? ` ${v.sinVinculo.length === 1 ? '1 producto de la tienda no tiene' : `${v.sinVinculo.length} productos de la tienda no tienen`} vínculo con el sistema.`
      : '';
    return `${texto}${sinVinculo}`.trim();
  }
}
