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
import { estadosDeCompromiso } from '@core/estados/estados';
import { NOMBRE_METODO_PAGO } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { cantidad, cierreDeOracion } from '@core/formatters/texto';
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
  fuenteDeConsulta,
} from '@shared/ui';
import { TEXTO_HECHO, totalAHoy } from '../data-access/compromiso';
import { CompromisosApi } from '../data-access/compromisos.api';
import { CompromisoDetalleDto, MovimientoDto } from '../data-access/models/compromiso.dto';
import { AccionesCompromiso } from './acciones-compromiso';

type ProveedorNombrado = { id: number; razonSocial: string };
type FacturaNombrada = CompromisoDetalleDto['facturaOrigen'];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const fecha = new FechaPipe();

/**
 * Ficha de un título a pagar, en su página (`:id/ver`) o en un modal desde «Ver»: la factura que lo originó, la mora a
 * hoy, el pago y el historial. El título no se edita: su pago es su baja y un reclamo lo suspende.
 */
@Component({
  selector: 'app-compromiso-ficha-page',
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
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    ArsPipe,
    FechaPipe,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compromiso-ficha-page.html',
})
export default class CompromisoFichaPage implements FichaIncrustable {
  private readonly api = inject(CompromisosApi);
  private readonly acciones = inject(AccionesCompromiso);
  private readonly destroyRef = inject(DestroyRef);

  /** Parámetro `:id` de la ruta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('lectura', {
    transform: modoFormulario,
  });

  protected readonly nombreMetodo = NOMBRE_METODO_PAGO;
  protected readonly textoHecho = (m: MovimientoDto) => TEXTO_HECHO[m.hecho];
  protected readonly cantidad = cantidad;

  private readonly idCompromiso = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly detalle = httpResource<Respuesta<CompromisoDetalleDto>>(() => {
    const id = this.idCompromiso();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly compromiso = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrado = computed(
    () => this.idCompromiso() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO',
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrado()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );

  protected readonly estados = computed(() => {
    const compromiso = this.compromiso();
    return compromiso ? estadosDeCompromiso(compromiso) : [];
  });
  readonly fichaTitulo = computed(() => this.compromiso()?.identificador ?? null);
  readonly fichaSello = computed<SelloFicha | null>(() => this.estados()[0] ?? null);
  protected readonly total = computed(() => {
    const compromiso = this.compromiso();
    return compromiso ? totalAHoy(compromiso) : 0;
  });
  protected readonly bajada = computed(() => {
    const c = this.compromiso();
    if (!c) return null;
    const situacion = c.pago
      ? `Pagado el ${fecha.transform(c.pago.fechaPago)}.`
      : c.vencido
        ? `Venció el ${fecha.transform(c.fechaVencimiento)}, con ${cantidad(c.diasAtraso, 'día', 'días')} de atraso.`
        : `Vence el ${fecha.transform(c.fechaVencimiento)}.`;
    return `${cierreDeOracion(c.proveedor)} Cuota ${c.numeroCuota} de ${c.cantidadCuotas}. ${situacion}`;
  });

  protected readonly secciones = computed<SeccionFormulario[]>(() => [
    { id: 'titulo', etiqueta: 'Título' },
    { id: 'pago', etiqueta: 'Pago' },
    { id: 'historial', etiqueta: 'Historial' },
  ]);

  protected readonly form = inject(NonNullableFormBuilder).group({
    proveedorId: [null as number | null],
    facturaId: [null as number | null],
  });
  protected readonly fuenteProveedor = fuenteDeConsulta<ProveedorNombrado>({
    nombre: { singular: 'proveedor', plural: 'proveedores' },
    etiqueta: (p) => p.razonSocial,
    ficha: 'proveedor',
  });
  protected readonly fuenteFactura = fuenteDeConsulta<FacturaNombrada>({
    nombre: { singular: 'factura', plural: 'facturas', femenino: true },
    etiqueta: (f) => f.denominacion,
    ficha: 'comprobante-proveedor',
  });
  protected readonly proveedor = computed<ProveedorNombrado | null>(() => {
    const c = this.compromiso();
    return c ? { id: c.proveedorId, razonSocial: c.proveedor } : null;
  });

  protected readonly columnasHistorial: ColumnaTabla<MovimientoDto>[] = [
    { clave: 'hecho', encabezado: 'Hecho', principal: true },
    { clave: 'fecha', encabezado: 'Fecha', valor: (m) => fecha.transform(m.fechaHora, 'hora') },
    { clave: 'usuario', encabezado: 'Usuario', valor: (m) => m.usuario },
  ];
  protected readonly claveMovimiento = (m: MovimientoDto) => `${m.hecho} ${m.fechaHora}`;

  protected readonly errorAccion = signal<string | null>(null);

  constructor() {
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    this.form.disable();
    effect(() => {
      const compromiso = this.compromiso();
      if (!compromiso) return;
      const { proveedorId, facturaId } = compromiso;
      untracked(() => this.form.reset({ proveedorId, facturaId }));
    });
  }

  protected pagar(c: CompromisoDetalleDto): void {
    this.ejecutar(this.acciones.pagar(c.id));
  }
  protected reclamar(c: CompromisoDetalleDto): void {
    this.ejecutar(this.acciones.reclamar(c));
  }
  protected resolver(c: CompromisoDetalleDto): void {
    this.ejecutar(this.acciones.resolver(c.id));
  }
  private ejecutar(accion: Observable<CompromisoDetalleDto>): void {
    this.errorAccion.set(null);
    accion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (datos) => this.detalle.set({ datos }),
      error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
    });
  }
}
