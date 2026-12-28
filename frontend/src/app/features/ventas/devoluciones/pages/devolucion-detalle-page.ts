import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, catchError, filter, of, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_DEVOLUCION, ESTADO_FACTURACION, ESTADO_VENTA } from '@core/estados/estados';
import {
  NOMBRE_CANAL,
  NOMBRE_METODO_DEVOLUCION,
  NOMBRE_MOTIVO_DEVOLUCION,
} from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  Panel,
  RenglonTotal,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import { abrirEvaluarDevolucion } from '../components/evaluar-devolucion';
import { abrirProcesarDevolucion } from '../components/procesar-devolucion';
import { abrirRecibirDevolucion, abrirRechazarRecepcion } from '../components/recibir-devolucion';
import { DevolucionesApi } from '../data-access/devoluciones.api';
import { DevolucionDetalleDto } from '../data-access/models/devoluciones.dto';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Detalle de una devolución (patrón Detalle, mockup 04; CUU10.1 a 10.4): la línea devuelta y sus importes en la columna
 * principal; solicitud, evaluación, recepción, reintegro y venta en la lateral. Las acciones de la cabecera dependen del
 * estado y del permiso: evaluar (`devoluciones:evaluar`), registrar la recepción (`devoluciones:verificar`), rechazarla
 * en la recepción (`devoluciones:evaluar`) y procesar el reintegro (`devoluciones:registrar`).
 */
@Component({
  selector: 'app-devolucion-detalle-page',
  imports: [
    RouterLink,
    Cabecera,
    Panel,
    Tabla,
    CeldaTabla,
    Sello,
    Alerta,
    Boton,
    EstadoVacio,
    Skeleton,
    Totales,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './devolucion-detalle-page.html',
  styleUrl: './devolucion-detalle-page.scss',
})
export default class DevolucionDetallePage {
  private readonly api = inject(DevolucionesApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Identificador de la devolución, tomado de la ruta. */
  readonly id = input.required<string>();

  protected readonly detalle = httpResource<Respuesta<DevolucionDetalleDto>>(() =>
    this.api.obtenerUrl(Number(this.id())),
  );
  protected readonly devolucion = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly inexistente = computed(
    () => codigoDe(this.detalle.error()) === 'NO_ENCONTRADO',
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  constructor() {
    nombrarMiga(() => {
      const d = this.devolucion();
      return d ? `Devolución ${d.numero}` : null;
    });
  }

  protected readonly estado = computed(() => {
    const d = this.devolucion();
    return d ? ESTADO_DEVOLUCION[d.estado] : null;
  });
  protected readonly estadoVenta = computed(() => {
    const d = this.devolucion();
    return d ? ESTADO_VENTA[d.estadoVenta] : null;
  });
  protected readonly estadoFacturacion = computed(() => {
    const d = this.devolucion();
    return d ? ESTADO_FACTURACION[d.estadoFacturacion] : null;
  });
  protected readonly motivo = computed(() => {
    const d = this.devolucion();
    return d ? NOMBRE_MOTIVO_DEVOLUCION[d.motivo] : null;
  });
  protected readonly metodo = computed(() => {
    const d = this.devolucion();
    return d ? NOMBRE_METODO_DEVOLUCION[d.metodoDevolucion] : null;
  });
  protected readonly canal = computed(() => {
    const d = this.devolucion();
    return d ? NOMBRE_CANAL[d.canal] : null;
  });
  protected readonly veVenta = computed(
    () => this.auth.puede('ventas:leer') || this.auth.puede('ventas:registrar'),
  );

  protected readonly bajada = computed(() => {
    const d = this.devolucion();
    if (!d) return null;
    const fecha = new FechaPipe().transform(d.fechaDevolucion);
    const unidades = cantidad(d.cantidadDevuelta, 'unidad', 'unidades');
    return `Solicitud del ${fecha} sobre la venta ${d.venta}: ${unidades} por ${this.motivo()?.toLowerCase()}.`;
  });

  // --- Acciones según el estado y el permiso -----------------------------------------------------
  protected readonly enCurso = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  private readonly estadoActual = computed(() => this.devolucion()?.estado ?? null);
  protected readonly puedeEvaluar = computed(
    () => this.estadoActual() === 'PENDIENTE_APROBACION' && this.auth.puede('devoluciones:evaluar'),
  );
  protected readonly puedeRecibir = computed(
    () => this.estadoActual() === 'APROBADA' && this.auth.puede('devoluciones:verificar'),
  );
  protected readonly puedeRechazarRecepcion = computed(
    () => this.estadoActual() === 'APROBADA' && this.auth.puede('devoluciones:evaluar'),
  );
  protected readonly puedeProcesar = computed(
    () => this.estadoActual() === 'RECIBIDA' && this.auth.puede('devoluciones:registrar'),
  );
  /** La venta pendiente de facturación se factura antes del reintegro (decisiones de implementación, DEVOLUCIÓN). */
  protected readonly faltaFactura = computed(() => {
    const d = this.devolucion();
    return d?.estado === 'RECIBIDA' && d.estadoFacturacion === 'PENDIENTE_FACTURACION';
  });
  /** El procesador no concretó el reintegro de la devolución procesada (decisiones de implementación, DEVOLUCIÓN). */
  protected readonly reintegroPendiente = computed(() => {
    const d = this.devolucion();
    return d?.estado === 'PROCESADA' && d.reintegroPendiente;
  });
  protected readonly puedeResolverReintegro = computed(
    () => this.reintegroPendiente() && this.auth.puede('devoluciones:registrar'),
  );
  protected readonly puedeEmitirNota = computed(() => {
    const d = this.devolucion();
    return (
      d?.estado === 'PROCESADA' &&
      d.notaCredito === null &&
      this.auth.puede('devoluciones:registrar')
    );
  });
  /** Aviso del paso que sigue, para quien no tiene el permiso de darlo. */
  protected readonly siguientePaso = computed(() => {
    switch (this.estadoActual()) {
      case 'PENDIENTE_APROBACION':
        return 'La devolución espera la evaluación de un responsable.';
      case 'APROBADA':
        return 'La devolución espera la recepción de la mercadería en el depósito.';
      case 'RECIBIDA':
        return 'La mercadería se recibió. Resta procesar el reintegro y emitir la nota de crédito.';
      default:
        return null;
    }
  });

  // --- Línea e importes ----------------------------------------------------------------------
  protected readonly columnas: ColumnaTabla<DevolucionDetalleDto>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    {
      clave: 'vendida',
      encabezado: 'Vendida',
      alinear: 'fin',
      secundaria: true,
      valor: (d) => d.cantidadVendida,
    },
    { clave: 'devuelta', encabezado: 'Devuelta', alinear: 'fin', valor: (d) => d.cantidadDevuelta },
    { clave: 'unitario', encabezado: 'Importe unitario', alinear: 'fin' },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
  ];
  protected readonly claveFila = (d: DevolucionDetalleDto) => d.id;
  protected readonly filas = computed(() => {
    const d = this.devolucion();
    return d ? [d] : [];
  });
  protected readonly nombreDe = nombreVariante;

  protected readonly total = computed(() => {
    const d = this.devolucion();
    return d ? d.importeReembolso + d.importeEnvioReembolsado : 0;
  });
  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const d = this.devolucion();
    if (!d) return [];
    const renglones: RenglonTotal[] = [
      { etiqueta: 'Unidades devueltas', valor: formatearArs(d.importeReembolso) },
    ];
    if (d.importeEnvioReembolsado > 0) {
      renglones.push({
        etiqueta: 'Envío reembolsado',
        valor: formatearArs(d.importeEnvioReembolsado),
      });
    }
    if (d.importeImputadoCuotas > 0) {
      renglones.push({
        etiqueta: 'Cuotas pendientes canceladas',
        valor: formatearArs(-d.importeImputadoCuotas),
      });
    }
    return renglones;
  });
  protected readonly enDinero = computed(() => {
    const d = this.devolucion();
    return d ? Math.round((this.total() - d.importeImputadoCuotas) * 100) / 100 : 0;
  });
  protected readonly notaTotales = computed(() => {
    const d = this.devolucion();
    if (!d) return null;
    if (d.estado === 'PROCESADA')
      return 'Importes del reintegro procesado, con su nota de crédito por el total.';
    if (d.importeImputadoCuotas > 0) {
      return 'La venta tiene cuotas pendientes: el reintegro las cancela primero, desde la última.';
    }
    return 'Importe pagado por las unidades devueltas, con su descuento y su IVA.';
  });

  // --- Acciones ----------------------------------------------------------------------------------
  protected evaluar(): void {
    const d = this.devolucion();
    if (!d || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirEvaluarDevolucion(this.dialogo, {
      numero: d.numero,
      totalEnvio: d.totalEnvioVenta,
      reembolsaEnvioPropuesto: d.reembolsaEnvioPropuesto,
    })
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.evaluar(d.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultado) => {
        if (resultado) {
          this.toast.exito(
            resultado.estado === 'APROBADA' ? 'Devolución aprobada.' : 'Devolución rechazada.',
          );
        }
      });
  }

  protected recibir(): void {
    const d = this.devolucion();
    if (!d || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirRecibirDevolucion(this.dialogo, this.datosRecepcion(d))
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.recibir(d.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultado) => resultado && this.toast.exito('Recepción registrada.'));
  }

  protected rechazarRecepcion(): void {
    const d = this.devolucion();
    if (!d || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirRechazarRecepcion(this.dialogo, this.datosRecepcion(d))
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.rechazarEnRecepcion(d.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(
        (resultado) => resultado && this.toast.exito('Devolución rechazada en la recepción.'),
      );
  }

  protected procesar(): void {
    const d = this.devolucion();
    if (!d || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirProcesarDevolucion(this.dialogo, {
      numero: d.numero,
      importeReembolso: d.importeReembolso,
      importeEnvioReembolsado: d.importeEnvioReembolsado,
      importeImputadoCuotas: d.importeImputadoCuotas,
      metodoInicial: d.metodoDevolucion,
      metodos: d.metodosDisponibles,
    })
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.procesar(d.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultado) => {
        if (!resultado) return;
        if (resultado.reintegroPendiente) {
          this.toast.error(
            'La nota de crédito se emitió, pero el procesador de pagos no concretó el reintegro, que quedó pendiente.',
          );
        } else {
          this.toast.exito('Reintegro procesado.');
        }
      });
  }

  protected resolverReintegro(): void {
    const d = this.devolucion();
    if (!d || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirProcesarDevolucion(this.dialogo, {
      numero: d.numero,
      importeReembolso: d.importeReembolso,
      importeEnvioReembolsado: d.importeEnvioReembolsado,
      importeImputadoCuotas: d.importeImputadoCuotas,
      metodoInicial: d.metodoDevolucion,
      metodos: d.metodosDisponibles,
      pendiente: true,
    })
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.reintegrar(d.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultado) => resultado && this.toast.exito('Reintegro registrado.'));
  }

  protected emitirNota(): void {
    const d = this.devolucion();
    if (!d || this.enCurso()) return;
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: `Emitir la nota de crédito de la devolución ${d.numero}`,
        mensaje: `La nota de crédito se emite por ${formatearArs(this.total())} sobre el comprobante de la venta ${d.venta}.`,
        accion: 'Emitir nota de crédito',
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.ejecutar(this.api.emitirNota(d.id))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultado) => resultado && this.toast.exito('Nota de crédito emitida.'));
  }

  private datosRecepcion(d: DevolucionDetalleDto) {
    return { numero: d.numero, producto: nombreVariante(d), unidades: d.cantidadDevuelta };
  }

  /** Ejecuta una escritura, recarga el detalle y muestra el error en la cabecera. Emite el detalle si se completó. */
  private ejecutar(
    solicitud: Observable<DevolucionDetalleDto>,
  ): Observable<DevolucionDetalleDto | null> {
    this.enCurso.set(true);
    return solicitud.pipe(
      switchMap((resultado) => {
        this.enCurso.set(false);
        this.detalle.reload();
        return of(resultado);
      }),
      catchError((error: unknown) => {
        this.enCurso.set(false);
        this.errorAccion.set(textoDeError(codigoDe(error)));
        this.detalle.reload();
        return of(null);
      }),
    );
  }
}
