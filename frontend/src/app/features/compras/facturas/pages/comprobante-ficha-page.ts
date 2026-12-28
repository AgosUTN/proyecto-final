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
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { TIPOS_DOCUMENTO, errorDeDocumento, textoDelPlan } from '@core/compras/documento';
import {
  COBERTURA_LINEA,
  ESTADO_COMPROBANTE_PROVEEDOR,
  estadosDeCompromiso,
} from '@core/estados/estados';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { CuitPipe } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { cantidad, cierreDeOracion, nombreVariante } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { modoFormulario } from '@shared/forms/lectura';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  CeldaTabla,
  ColumnaTabla,
  EstadoVacio,
  FichaIncrustable,
  Icono,
  InputCampo,
  ModoFormulario,
  SeccionFormulario,
  SeccionFormularioPanel,
  SeccionesFormulario,
  SelectorReferencia,
  Sello,
  SelloFicha,
  Skeleton,
  Tabla,
  ToastService,
  fuenteDeConsulta,
} from '@shared/ui';
import {
  situacionDe,
  textoDeDesvio,
  textoDeImpedimento,
  tituloDe,
} from '../data-access/comprobante';
import { ComprobantesProveedorApi } from '../data-access/comprobantes.api';
import {
  CompromisoDto,
  ComprobanteDetalleDto,
  LineaComprobanteDto,
} from '../data-access/models/comprobante.dto';
import { AccionesComprobante } from './acciones-comprobante';

type ProveedorNombrado = { id: number; razonSocial: string };
type OrdenNombrada = NonNullable<ComprobanteDetalleDto['orden']>;
type RemitoNombrado = ComprobanteDetalleDto['recepciones'][number];
type ComprobanteNombrado = NonNullable<ComprobanteDetalleDto['facturaOriginal']>;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const fecha = new FechaPipe();

/**
 * Ficha de una factura o una nota de crédito registrada (mockup 45), en su página (`:id/ver`) o en un modal desde
 * «Ver». La factura muestra su imputación por línea, los datos del comprobante con los documentos asociados y los
 * compromisos de pago que generó; una observada se resuelve con una nota de crédito o con su anulación.
 *
 * Es un componente propio y no el formulario de alta en modo lectura, porque el comprobante no se edita y su consulta
 * tiene otra disposición: la imputación va primero.
 */
@Component({
  selector: 'app-comprobante-ficha-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    SelectorReferencia,
    Tabla,
    CeldaTabla,
    BarraAcciones,
    Boton,
    Icono,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    ArsPipe,
    CuitPipe,
    FechaPipe,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comprobante-ficha-page.html',
  styleUrl: './comprobante-ficha-page.scss',
})
export default class ComprobanteFichaPage implements FichaIncrustable {
  private readonly api = inject(ComprobantesProveedorApi);
  private readonly acciones = inject(AccionesComprobante);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Parámetro `:id` de la ruta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('lectura', {
    transform: modoFormulario,
  });

  protected readonly tiposArchivo = TIPOS_DOCUMENTO.join(',');
  protected readonly nombreVariante = nombreVariante;
  protected readonly textoDelPlan = textoDelPlan;
  protected readonly textoDeDesvio = textoDeDesvio;
  protected readonly estadosDe = estadosDeCompromiso;

  // --- Datos ---------------------------------------------------------------------------------
  private readonly idComprobante = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly detalle = httpResource<Respuesta<ComprobanteDetalleDto>>(() => {
    const id = this.idComprobante();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly comprobante = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrado = computed(
    () => this.idComprobante() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO',
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrado()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );

  protected readonly esFactura = computed(() => this.comprobante()?.tipo === 'FACTURA');
  readonly fichaTitulo = computed(() => {
    const comprobante = this.comprobante();
    return comprobante ? tituloDe(comprobante) : null;
  });
  readonly fichaSello = computed<SelloFicha | null>(() => {
    const comprobante = this.comprobante();
    return comprobante ? ESTADO_COMPROBANTE_PROVEEDOR[comprobante.estado] : null;
  });
  protected readonly bajada = computed(() => {
    const c = this.comprobante();
    if (!c) return null;
    return `${cierreDeOracion(c.proveedor)} Registrada el ${fecha.transform(c.fechaRegistro)} por ${cierreDeOracion(c.registrador)} ${situacionDe(c)}`;
  });

  protected readonly secciones = computed<SeccionFormulario[]>(() => {
    const c = this.comprobante();
    return [
      {
        id: 'lineas',
        etiqueta: c?.tipo === 'NOTA_CREDITO' ? 'Líneas' : 'Imputación',
        cuenta: c?.lineas.length ?? null,
      },
      { id: 'comprobante', etiqueta: 'Comprobante' },
      ...(c?.tipo === 'FACTURA'
        ? [{ id: 'compromisos', etiqueta: 'Compromisos', cuenta: c.compromisos.length }]
        : []),
    ];
  });

  // --- Acciones --------------------------------------------------------------------------------
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly enCurso = signal<'archivo' | 'anulacion' | null>(null);
  protected readonly admiteNota = computed(
    () => this.esFactura() && (this.comprobante()?.importeAcreditable ?? 0) > 0,
  );
  protected readonly impedimento = computed(() =>
    textoDeImpedimento(this.comprobante()?.impedimentoAnulacion ?? null),
  );

  // --- Documentos asociados ------------------------------------------------------------------------
  protected readonly form = inject(NonNullableFormBuilder).group({
    proveedorId: [null as number | null],
    ordenId: [null as number | null],
    recepcionIds: [[] as number[]],
    facturaId: [null as number | null],
    notaIds: [[] as number[]],
  });
  protected readonly fuenteProveedor = fuenteDeConsulta<ProveedorNombrado>({
    nombre: { singular: 'proveedor', plural: 'proveedores' },
    etiqueta: (p) => p.razonSocial,
    ficha: 'proveedor',
  });
  protected readonly fuenteOrden = fuenteDeConsulta<OrdenNombrada>({
    nombre: { singular: 'orden de compra', plural: 'órdenes de compra', femenino: true },
    etiqueta: (o) => o.numeroOrden,
    ficha: 'orden-compra',
  });
  protected readonly fuenteRemito = fuenteDeConsulta<RemitoNombrado>({
    nombre: { singular: 'remito', plural: 'remitos' },
    etiqueta: (r) => r.numeroRemito,
    ficha: 'recepcion',
  });
  protected readonly fuenteComprobante = fuenteDeConsulta<ComprobanteNombrado>({
    nombre: { singular: 'comprobante', plural: 'comprobantes' },
    etiqueta: (c) => c.denominacion,
    ficha: 'comprobante-proveedor',
  });
  protected readonly proveedor = computed<ProveedorNombrado | null>(() => {
    const c = this.comprobante();
    return c ? { id: c.proveedorId, razonSocial: c.proveedor } : null;
  });

  // --- Líneas ------------------------------------------------------------------------------------------
  /** Líneas que facturan de más: lo que hay que resolver en una factura observada. */
  protected readonly excedidas = computed(() =>
    (this.comprobante()?.lineas ?? []).flatMap((linea, indice) =>
      linea.imputacion?.cobertura === 'EXCEDE'
        ? [{ numero: indice + 1, unidades: linea.imputacion.diferencia }]
        : [],
    ),
  );
  protected readonly tituloObservada = computed(() => {
    const excedidas = this.excedidas();
    const [primera] = excedidas;
    if (!primera) return 'La factura incluye más de lo que corresponde.';
    if (excedidas.length > 1) {
      return `${excedidas.length} líneas facturan más unidades de las que corresponden.`;
    }
    return `La línea ${primera.numero} factura ${cantidad(primera.unidades, 'unidad', 'unidades')} más de las que corresponden.`;
  });
  protected readonly textoIncidencias = computed(() => {
    const incidencias = this.comprobante()?.incidenciasPorAcreditar ?? [];
    if (!incidencias.length) return null;
    const detalle = incidencias
      .map(
        (i) =>
          `${cantidad(i.unidades, 'unidad', 'unidades')} de ${i.producto} (remito ${i.numeroRemito})`,
      )
      .join('; ');
    return `Esperan una nota de crédito del proveedor: ${cierreDeOracion(detalle)} No cambian la imputación de la factura.`;
  });

  private readonly numeroDeLinea = (l: LineaComprobanteDto) =>
    String((this.comprobante()?.lineas.indexOf(l) ?? 0) + 1);
  private readonly entero = (n: number | null | undefined) => n?.toLocaleString('es-AR') ?? '—';

  protected readonly columnasImputacion: ColumnaTabla<LineaComprobanteDto>[] = [
    {
      clave: 'numero',
      encabezado: 'N.º',
      alinear: 'fin',
      secundaria: true,
      valor: this.numeroDeLinea,
    },
    { clave: 'variante', encabezado: 'Variante', principal: true },
    { clave: 'precio', encabezado: 'Precio', alinear: 'fin' },
    {
      clave: 'facturado',
      encabezado: 'Facturado',
      alinear: 'fin',
      valor: (l) => this.entero(l.cantidad),
    },
    {
      // Las notas por incidencias no descuentan: acreditan mercadería que el remito sí declara
      clave: 'notas',
      encabezado: 'Notas de crédito',
      alinear: 'fin',
      valor: (l) => this.entero(l.imputacion ? l.cantidad - l.imputacion.facturado : null),
    },
    {
      clave: 'remitos',
      encabezado: 'Según el remito',
      alinear: 'fin',
      valor: (l) => this.entero(l.imputacion?.remitos),
    },
    { clave: 'diferencia', encabezado: 'Diferencia', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly columnasNota: ColumnaTabla<LineaComprobanteDto>[] = [
    {
      clave: 'numero',
      encabezado: 'N.º',
      alinear: 'fin',
      secundaria: true,
      valor: this.numeroDeLinea,
    },
    { clave: 'variante', encabezado: 'Variante', principal: true },
    {
      clave: 'concepto',
      encabezado: 'Concepto',
      valor: (l) =>
        l.incidencia
          ? `Incidencia del remito ${l.incidencia.numeroRemito}`
          : l.cantidad > 0
            ? 'Unidades facturadas de más'
            : 'Ajuste de importe',
    },
    {
      clave: 'cantidad',
      encabezado: 'Cantidad',
      alinear: 'fin',
      valor: (l) => (l.cantidad > 0 ? this.entero(l.cantidad) : '—'),
    },
    {
      clave: 'precioNota',
      encabezado: 'Precio unitario',
      alinear: 'fin',
      valor: (l) => (l.cantidad > 0 ? formatearArs(l.precioUnitario) : '—'),
    },
    {
      clave: 'subtotal',
      encabezado: 'Importe',
      alinear: 'fin',
      valor: (l) => formatearArs(l.subtotal),
    },
  ];
  protected readonly claveLinea = (l: LineaComprobanteDto) => l.id;
  protected readonly coberturaDe = (l: LineaComprobanteDto) =>
    l.imputacion ? COBERTURA_LINEA[l.imputacion.cobertura] : null;
  protected readonly diferenciaDe = (l: LineaComprobanteDto) =>
    l.imputacion
      ? `${l.imputacion.diferencia > 0 ? '+' : ''}${this.entero(l.imputacion.diferencia)}`
      : '—';

  protected readonly columnasCompromisos: ColumnaTabla<CompromisoDto>[] = [
    { clave: 'titulo', encabezado: 'Compromiso', principal: true },
    {
      clave: 'vencimiento',
      encabezado: 'Vencimiento',
      valor: (c) => fecha.transform(c.fechaVencimiento),
    },
    { clave: 'estado', encabezado: 'Estado' },
    {
      clave: 'monto',
      encabezado: 'Monto',
      alinear: 'fin',
      valor: (c) => formatearArs(c.montoTotal),
    },
    {
      clave: 'interes',
      encabezado: 'Interés a hoy',
      alinear: 'fin',
      valor: (c) => formatearArs(c.interesMora),
    },
    {
      clave: 'pendiente',
      encabezado: 'Pendiente',
      alinear: 'fin',
      valor: (c) => formatearArs(c.montoPendiente),
    },
  ];
  protected readonly claveCompromiso = (c: CompromisoDto) => c.id;

  constructor() {
    this.form.disable();
    nombrarMiga(() => (this.modo() === 'ficha' ? null : this.fichaTitulo()));
    effect(() => {
      const c = this.comprobante();
      if (!c) return;
      untracked(() =>
        this.form.setValue({
          proveedorId: c.proveedorId,
          ordenId: c.orden?.id ?? null,
          recepcionIds: c.recepciones.map((r) => r.id),
          facturaId: c.facturaOriginal?.id ?? null,
          notaIds: c.notasCredito.map((n) => n.id),
        }),
      );
    });
  }

  protected descargar(): void {
    const comprobante = this.comprobante();
    if (comprobante) this.ejecutar('archivo', this.acciones.descargar(comprobante));
  }

  protected elegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    const comprobante = this.comprobante();
    if (!archivo || !comprobante) return;
    const error = errorDeDocumento(archivo);
    this.errorAccion.set(error);
    if (error) return;
    this.ejecutar('archivo', this.api.adjuntar(comprobante.id, archivo), 'Comprobante adjuntado.');
  }

  protected anular(): void {
    const comprobante = this.comprobante();
    if (!comprobante) return;
    this.ejecutar(
      'anulacion',
      this.acciones.anular(comprobante),
      comprobante.tipo === 'FACTURA' ? 'Factura anulada.' : 'Nota de crédito anulada.',
    );
  }

  /** Ejecuta una acción sobre el comprobante. Con `hecho`, la confirma y vuelve a cargar la ficha. */
  private ejecutar(
    accion: 'archivo' | 'anulacion',
    solicitud: Observable<unknown>,
    hecho?: string,
  ): void {
    if (this.enCurso()) return;
    this.errorAccion.set(null);
    this.enCurso.set(accion);
    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (!hecho) return;
        this.toasts.exito(hecho);
        this.detalle.reload();
      },
      error: (error: unknown) => {
        this.enCurso.set(null);
        this.errorAccion.set(textoDeError(codigoDe(error)));
      },
      // También al desistir de la confirmación, que completa sin emitir
      complete: () => this.enCurso.set(null),
    });
  }
}
