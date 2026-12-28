import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { formatearArs } from '@core/formatters/ars.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ClaveFila,
  ColumnaTabla,
  EstadoVacio,
  InputCampo,
  SelectorReferencia,
  Sello,
  Tabla,
} from '@shared/ui';
import {
  ProveedorConSugerenciasDto,
  SugerenciaReposicionDto,
} from '../data-access/models/orden-compra.dto';
import {
  CANTIDAD_MAXIMA,
  LINEAS_MAXIMAS,
  cantidad,
  nombreVariante,
} from '../data-access/orden-compra';
import { OrdenesCompraApi } from '../data-access/ordenes-compra.api';
import {
  AVISO_BAJA_CONFIANZA,
  CLAVE_PRECARGA,
  PrecargaOrden,
  fuenteProveedoresConSugerencias,
  leerCantidad,
  proveedorDeSugerencia,
  textoDePlazo,
  varianteDeSugerencia,
} from '../data-access/sugerencias';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const NUMERO = new Intl.NumberFormat('es-AR');

/**
 * Sugerencia de reposición por reglas (CUU5.1), con el patrón Listado (mockup 02): el proveedor se elige entre los que
 * tienen variantes bajo el stock mínimo y su sugerencia se muestra con una fila por variante, todas seleccionadas y con
 * la cantidad sugerida editable. «Crear orden con las seleccionadas» abre el alta precargada con el proveedor, su
 * condición habitual y las líneas, que se pueden editar antes de emitir la orden. La sugerencia no se guarda.
 */
@Component({
  selector: 'app-sugerencias-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Tabla,
    CeldaTabla,
    EstadoVacio,
    Alerta,
    Boton,
    InputCampo,
    SelectorReferencia,
    Sello,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sugerencias-page.html',
  styleUrl: './sugerencias-page.scss',
})
export default class SugerenciasPage {
  private readonly api = inject(OrdenesCompraApi);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Parámetro `proveedorId` de la URL: el proveedor elegido. */
  readonly proveedorId = input<string>();

  protected readonly avisoBajaConfianza = AVISO_BAJA_CONFIANZA;
  protected readonly cantidadMaxima = CANTIDAD_MAXIMA;
  protected readonly nombreVariante = nombreVariante;

  /** El alta consulta las condiciones del proveedor, que requieren `proveedores:gestionar`. */
  protected readonly puedeEmitir = computed(() => this.auth.puede('proveedores:gestionar'));

  // --- Proveedores con sugerencias ---------------------------------------------------------
  protected readonly proveedores = httpResource<Respuesta<ProveedorConSugerenciasDto[]>>(() =>
    this.api.proveedoresConSugerenciasUrl(),
  );
  protected readonly listaProveedores = computed<ProveedorConSugerenciasDto[]>(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );
  protected readonly fuenteProveedor = fuenteProveedoresConSugerencias(this.listaProveedores);
  protected readonly errorProveedores = computed(() =>
    this.proveedores.error() ? textoDeError(codigoDe(this.proveedores.error())) : null,
  );
  /** El proveedor con más variantes sugeridas: por donde se propone empezar. */
  protected readonly masUrgente = computed(() =>
    this.listaProveedores().reduce<ProveedorConSugerenciasDto | null>(
      (mayor, p) => (mayor === null || p.variantes > mayor.variantes ? p : mayor),
      null,
    ),
  );

  protected readonly idProveedor = computed(() => {
    const id = Number(this.proveedorId());
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly proveedor = computed(
    () => this.listaProveedores().find((p) => p.proveedorId === this.idProveedor()) ?? null,
  );
  protected readonly controlProveedor = new FormControl<number | null>(null);

  // --- Sugerencia del proveedor ------------------------------------------------------------
  protected readonly sugerencias = httpResource<Respuesta<SugerenciaReposicionDto[]>>(() => {
    const id = this.idProveedor();
    return id ? this.api.sugerenciasUrl(id) : undefined;
  });
  protected readonly filas = computed<SugerenciaReposicionDto[]>(() =>
    this.idProveedor() && this.sugerencias.hasValue() ? this.sugerencias.value().datos : [],
  );
  protected readonly errorCarga = computed(() =>
    this.sugerencias.error() ? textoDeError(codigoDe(this.sugerencias.error())) : null,
  );

  /** Variantes seleccionadas, por id: al cargar la sugerencia, todas. */
  protected readonly seleccion = signal<ClaveFila[]>([]);
  /** Cantidad escrita en cada fila, por id de variante: al cargar la sugerencia, la sugerida. */
  private readonly cantidades = signal<ReadonlyMap<number, string>>(new Map());

  protected readonly seleccionadas = computed(() => {
    const ids = new Set(this.seleccion());
    return this.filas().filter((s) => ids.has(s.varianteId));
  });
  /** Filas seleccionadas con una cantidad que no es un entero de 1 a 100.000. */
  protected readonly invalidas = computed(
    () => this.seleccionadas().filter((s) => this.cantidadDe(s) === null).length,
  );
  protected readonly excedeLineas = computed(() => this.seleccionadas().length > LINEAS_MAXIMAS);
  protected readonly bajaConfianza = computed(
    () => this.filas().filter((s) => s.bajaConfianza).length,
  );

  protected readonly columnas: ColumnaTabla<SugerenciaReposicionDto>[] = [
    { clave: 'variante', encabezado: 'Variante', principal: true },
    {
      clave: 'disponible',
      encabezado: 'Disponible',
      alinear: 'fin',
      valor: (s) => NUMERO.format(s.disponible),
    },
    {
      clave: 'pendiente',
      encabezado: 'Pendiente',
      alinear: 'fin',
      secundaria: true,
      valor: (s) => NUMERO.format(s.pendiente),
    },
    {
      clave: 'minimo',
      encabezado: 'Mínimo',
      alinear: 'fin',
      valor: (s) => NUMERO.format(s.stockMinimo),
    },
    {
      clave: 'vendidas',
      encabezado: 'Vendidas en 90 días',
      alinear: 'fin',
      secundaria: true,
      valor: (s) => NUMERO.format(s.vendidas),
    },
    {
      clave: 'costo',
      encabezado: 'Costo vigente',
      alinear: 'fin',
      secundaria: true,
      valor: (s) => (s.costoVigente === null ? 'Sin costo' : formatearArs(s.costoVigente)),
    },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin', ancho: '120px' },
  ];
  protected readonly claveFila = (s: SugerenciaReposicionDto) => s.varianteId;
  protected readonly descripcionFila = (s: SugerenciaReposicionDto) => nombreVariante(s);

  protected readonly bajada = computed(() => {
    const proveedor = this.proveedor();
    if (this.idProveedor() && proveedor && this.sugerencias.hasValue()) {
      const variantes = cantidad(this.filas().length, 'variante', 'variantes');
      const cobertura =
        proveedor.plazoEntregaDias === 0
          ? 'Cada cantidad cubre 30 días de venta, porque el proveedor entrega de inmediato.'
          : `Cada cantidad cubre 30 días de venta más el plazo de entrega del proveedor, de ${textoDePlazo(proveedor.plazoEntregaDias)}.`;
      return `${variantes} de ${proveedor.razonSocial} bajo el stock mínimo, contando lo pendiente de recibir. ${cobertura}`;
    }
    if (!this.proveedores.hasValue()) return null;
    const total = this.listaProveedores().length;
    if (total === 0) {
      return 'Todas las variantes de bienes alcanzan el stock mínimo, contando lo pendiente de recibir.';
    }
    const proveedores = cantidad(total, 'proveedor tiene', 'proveedores tienen');
    return `${proveedores} variantes bajo el stock mínimo. La sugerencia se calcula por proveedor, con su plazo de entrega y las ventas de los últimos 90 días.`;
  });

  constructor() {
    // El selector refleja el proveedor de la URL
    effect(() => {
      const id = this.idProveedor();
      untracked(() => this.controlProveedor.setValue(id, { emitEvent: false }));
    });
    // Cada sugerencia cargada empieza con todas sus variantes seleccionadas y las cantidades sugeridas
    effect(() => {
      const filas = this.filas();
      untracked(() => {
        this.seleccion.set(filas.map((s) => s.varianteId));
        this.cantidades.set(new Map(filas.map((s) => [s.varianteId, String(s.cantidadSugerida)])));
      });
    });
  }

  /** Lleva a la sugerencia del proveedor elegido. El proveedor queda en la URL. */
  protected elegirProveedor(proveedor: ProveedorConSugerenciasDto): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { proveedorId: proveedor.proveedorId },
    });
  }

  protected textoCantidad(s: SugerenciaReposicionDto): string {
    return this.cantidades().get(s.varianteId) ?? String(s.cantidadSugerida);
  }

  /** Cantidad elegida de la fila, o `null` si lo escrito no es un entero de 1 a 100.000. */
  protected cantidadDe(s: SugerenciaReposicionDto): number | null {
    return leerCantidad(this.textoCantidad(s));
  }

  protected cambiarCantidad(s: SugerenciaReposicionDto, evento: Event): void {
    const texto = (evento.target as HTMLInputElement).value;
    this.cantidades.update((mapa) => new Map(mapa).set(s.varianteId, texto));
  }

  /**
   * Abre el alta de una orden con el proveedor y las variantes seleccionadas, cada una con la cantidad elegida y su
   * costo vigente como precio. Los datos viajan en el estado de la navegación, no en la URL.
   */
  protected crearOrden(): void {
    const proveedor = this.proveedor();
    const seleccionadas = this.seleccionadas();
    if (!proveedor || seleccionadas.length === 0 || this.invalidas() > 0 || this.excedeLineas()) {
      return;
    }
    const precarga: PrecargaOrden = {
      proveedor: proveedorDeSugerencia(proveedor),
      lineas: seleccionadas.map((s) => ({
        variante: varianteDeSugerencia(s),
        cantidad: this.cantidadDe(s) as number,
      })),
    };
    void this.router.navigate(['/compras/ordenes/nueva'], {
      state: { [CLAVE_PRECARGA]: precarga },
    });
  }
}
