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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ESTADO_VENTA } from '@core/estados/estados';
import {
  MOTIVOS_IMPUTABLES,
  MotivoDevolucion,
  NOMBRE_CANAL,
  NOMBRE_MOTIVO_DEVOLUCION,
} from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  EstadoVacio,
  InputCampo,
  SelectorReferencia,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { DevolucionesApi } from '../data-access/devoluciones.api';
import { LineaDevolvibleDto, VentaParaDevolverDto } from '../data-access/models/devoluciones.dto';
import { fuenteVentas } from '../data-access/referencias';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** Lo cargado en una línea: la cantidad como se escribió y el motivo elegido. */
interface Carga {
  cantidad: string;
  motivo: MotivoDevolucion | '';
}

const fecha = new FechaPipe();
/** Canales de las ventas a distancia, con plazo de arrepentimiento (decisiones de implementación, VENTA). */
const A_DISTANCIA: readonly string[] = ['REDES_SOCIALES', 'ECOMMERCE_PROPIO', 'MERCADO_LIBRE'];

/**
 * Solicitud de devolución (CUU10.1), con el patrón Detalle: la venta se elige con el selector de referencia y queda en
 * la URL (`?venta=`), como cuando se llega desde su detalle. Cada línea admite una cantidad hasta lo que queda por
 * devolver y su motivo. Fuera del plazo de la política, solo se ofrecen los motivos imputables al negocio (RNS-DEV-07).
 * Registra una devolución por línea, pendiente de aprobación.
 */
@Component({
  selector: 'app-solicitud-devolucion-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Tabla,
    CeldaTabla,
    SelectorReferencia,
    Alerta,
    Boton,
    EstadoVacio,
    InputCampo,
    Sello,
    ArsPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './solicitud-devolucion-page.html',
  styleUrl: './solicitud-devolucion-page.scss',
})
export default class SolicitudDevolucionPage {
  private readonly api = inject(DevolucionesApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Parámetro `venta` de la URL: la venta elegida. */
  readonly venta = input<string>();

  protected readonly fuenteVenta = fuenteVentas(this.api);
  protected readonly controlVenta = new FormControl<number | null>(null);
  protected readonly idVenta = computed(() => {
    const id = Number(this.venta());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<VentaParaDevolverDto>>(() => {
    const id = this.idVenta();
    return id ? this.api.ventaUrl(id) : undefined;
  });
  protected readonly datos = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly estadoVenta = computed(() => {
    const venta = this.datos();
    return venta ? ESTADO_VENTA[venta.estado] : null;
  });
  /** Fuera del plazo de la venta, solo los motivos imputables al negocio (RNS-DEV-07). */
  protected readonly fueraDePlazo = computed(() => {
    const venta = this.datos();
    return !!venta && venta.diasDesdeEntrega > venta.diasSinMotivo;
  });
  protected readonly motivos = computed(() =>
    (Object.entries(NOMBRE_MOTIVO_DEVOLUCION) as [MotivoDevolucion, string][]).map(
      ([valor, texto]) => ({
        valor,
        texto,
        admitido: !this.fueraDePlazo() || MOTIVOS_IMPUTABLES.includes(valor),
      }),
    ),
  );

  protected readonly bajada = computed(() => {
    const venta = this.datos();
    if (!venta) {
      return 'Elegir una venta entregada para cargar las unidades que se devuelven y el motivo de cada línea.';
    }
    const cliente = venta.cliente ? `, de ${venta.cliente}` : '';
    return `Venta ${venta.numero} por ${NOMBRE_CANAL[venta.canal]}${cliente}, entregada el ${fecha.transform(venta.entrega)}.`;
  });
  protected readonly textoPlazo = computed(() => {
    const venta = this.datos();
    if (!venta) return null;
    const dias = venta.diasDesdeEntrega;
    const transcurridos =
      dias === 0
        ? 'La venta se entregó hoy.'
        : `${dias === 1 ? 'Transcurrió' : 'Transcurrieron'} ${cantidad(dias, 'día', 'días')} desde la entrega.`;
    const plazo = cantidad(venta.diasSinMotivo, 'día', 'días');
    // La venta a distancia se rige por su plazo de arrepentimiento; las demás, por la política del local
    const regla = A_DISTANCIA.includes(venta.canal)
      ? `El plazo de arrepentimiento de la venta es de ${plazo}`
      : `La política admite ${plazo}`;
    return this.fueraDePlazo()
      ? `${transcurridos} ${regla}: solo se aceptan los motivos imputables al negocio, es decir, defecto de fabricación, producto equivocado o daño en el envío.`
      : `${transcurridos} ${regla} para devolver por cualquier motivo.`;
  });

  // --- Líneas ---------------------------------------------------------------------------------
  protected readonly columnas: ColumnaTabla<LineaDevolvibleDto>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'vendida', encabezado: 'Vendida', alinear: 'fin', valor: (l) => l.cantidad },
    {
      clave: 'solicitada',
      encabezado: 'Ya devuelta o solicitada',
      alinear: 'fin',
      secundaria: true,
      valor: (l) => l.solicitada,
    },
    { clave: 'cantidad', encabezado: 'A devolver', alinear: 'fin' },
    { clave: 'motivo', encabezado: 'Motivo' },
  ];
  protected readonly claveLinea = (l: LineaDevolvibleDto) => l.lineaVentaId;
  protected readonly lineas = computed(() => this.datos()?.lineas ?? []);
  protected readonly nombreDe = nombreVariante;

  private readonly carga = signal<Record<number, Carga>>({});
  protected readonly enviado = signal(false);
  protected readonly enCurso = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected cargaDe(l: LineaDevolvibleDto): Carga {
    return this.carga()[l.lineaVentaId] ?? { cantidad: '', motivo: '' };
  }

  /** Error de la línea, o null: la cantidad es un entero hasta lo que queda por devolver y requiere un motivo. */
  protected errorDe(l: LineaDevolvibleDto): string | null {
    const { cantidad: texto, motivo } = this.cargaDe(l);
    if (texto.trim() === '' || texto.trim() === '0') return null;
    if (!/^\d+$/.test(texto.trim())) return 'Ingresar una cantidad entera.';
    if (Number(texto) > l.devolvible) {
      return l.devolvible === 0
        ? 'La línea ya no tiene unidades para devolver.'
        : `Se admiten hasta ${cantidad(l.devolvible, 'unidad', 'unidades')}.`;
    }
    if (!motivo) return this.enviado() ? 'Seleccionar el motivo.' : null;
    return null;
  }

  /** Líneas con una cantidad mayor que 0. */
  private readonly elegidas = computed(() =>
    this.lineas().filter((l) => {
      const texto = this.cargaDe(l).cantidad.trim();
      return /^\d+$/.test(texto) && Number(texto) > 0;
    }),
  );
  protected readonly resumen = computed(() => {
    const elegidas = this.elegidas();
    if (elegidas.length === 0) return 'Ninguna línea con unidades a devolver';
    const unidades = elegidas.reduce((total, l) => total + Number(this.cargaDe(l).cantidad), 0);
    return `${cantidad(elegidas.length, 'línea', 'líneas')}, ${cantidad(unidades, 'unidad', 'unidades')} a devolver`;
  });

  constructor() {
    // El selector refleja la venta de la URL; al cambiar de venta, se descarta lo cargado
    effect(() => {
      const id = this.idVenta();
      untracked(() => {
        this.controlVenta.setValue(id, { emitEvent: false });
        this.carga.set({});
        this.enviado.set(false);
        this.errorAccion.set(null);
      });
    });
  }

  protected elegirVenta(venta: { id: number }): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { venta: venta.id } });
  }

  protected cambiarCantidad(l: LineaDevolvibleDto, evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.carga.update((c) => ({ ...c, [l.lineaVentaId]: { ...this.cargaDe(l), cantidad: valor } }));
  }

  protected cambiarMotivo(l: LineaDevolvibleDto, evento: Event): void {
    const valor = (evento.target as HTMLSelectElement).value as MotivoDevolucion | '';
    this.carga.update((c) => ({ ...c, [l.lineaVentaId]: { ...this.cargaDe(l), motivo: valor } }));
  }

  protected registrar(): void {
    const venta = this.datos();
    if (!venta || this.enCurso()) return;
    this.enviado.set(true);
    this.errorAccion.set(null);
    const elegidas = this.elegidas();
    if (elegidas.length === 0) {
      this.errorAccion.set('Indicar la cantidad a devolver de al menos una línea.');
      return;
    }
    if (this.lineas().some((l) => this.errorDe(l) !== null)) return;

    this.enCurso.set(true);
    this.api
      .solicitar({
        ventaId: venta.id,
        lineas: elegidas.map((l) => ({
          lineaVentaId: l.lineaVentaId,
          cantidad: Number(this.cargaDe(l).cantidad),
          motivo: this.cargaDe(l).motivo as MotivoDevolucion,
        })),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (devoluciones) => {
          this.enCurso.set(false);
          if (devoluciones.length === 1) {
            this.toast.exito(`Devolución ${devoluciones[0]!.numero} solicitada.`);
            void this.router.navigate(['/ventas/devoluciones', devoluciones[0]!.id]);
          } else {
            this.toast.exito(`${devoluciones.length} devoluciones solicitadas.`);
            void this.router.navigate(['/ventas/devoluciones'], {
              queryParams: { ventaId: venta.id },
            });
          }
        },
        error: (error: unknown) => {
          this.enCurso.set(false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
          this.detalle.reload();
        },
      });
  }
}
