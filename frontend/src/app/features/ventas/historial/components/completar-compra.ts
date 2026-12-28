import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import { atributosDe } from '@core/ventas/ticket';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  Panel,
  RenglonTotal,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  SelectorReferencia,
  Sello,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  CompraCompletarDto,
  CompraParaCompletarDto,
  VarianteDto,
} from '../data-access/models/ventas.dto';
import { fuenteVariantes } from '../data-access/referencias';
import { VentasApi } from '../data-access/ventas.api';
import { DatosDelComprador } from './datos-comprador';
import { DatosDeEntrega, EntregaInicial } from './datos-entrega';

type LineaCompra = CompraParaCompletarDto['lineas'][number];
type Seccion = 'productos' | 'cliente' | 'venta';

/** Producto de la compra con la variante del sistema que le corresponde. */
interface FilaCompra extends LineaCompra {
  indice: number;
  control: FormControl<number | null>;
}

const centavos = (importe: number) => Math.round(importe * 100);

/**
 * Registro como venta de una compra de la tienda con un problema (mockup 166): se indica la variante de cada producto
 * sin vincular y se corrigen el comprador y la entrega. Las cantidades y los precios son los que cobró Tiendanube y no
 * se modifican (decisiones de implementación, `COMPRA_TIENDANUBE`).
 */
@Component({
  selector: 'app-completar-compra',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    Alerta,
    Boton,
    BarraAcciones,
    Tabla,
    CeldaTabla,
    SelectorReferencia,
    Sello,
    Totales,
    SeccionesPagina,
    SeccionDePagina,
    DatosDelComprador,
    DatosDeEntrega,
    ArsPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './completar-compra.html',
  styleUrl: './editar-venta.scss',
})
export class CompletarCompra implements OnInit {
  private readonly api = inject(VentasApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly compra = input.required<CompraParaCompletarDto>();
  /** La compra cambió en Tiendanube mientras se completaba: se piden de nuevo sus datos. */
  readonly recargar = output<void>();

  private readonly paginas = viewChild.required(SeccionesPagina);
  private readonly comprador = viewChild.required(DatosDelComprador);
  /** Tiendanube no informa el domicilio comercial del comprador: se completa si la factura lo lleva. */
  protected readonly receptorInicial = computed(() => ({
    ...this.compra().receptor,
    domicilio: null,
  }));
  private readonly entrega = viewChild(DatosDeEntrega);

  protected readonly variantes = fuenteVariantes((consulta) => this.api.buscarVariantes(consulta));
  protected readonly filas = signal<FilaCompra[]>([]);
  /** Variante elegida para cada producto, por su posición en la compra. */
  protected readonly elegidas = signal<ReadonlyMap<number, number>>(new Map());
  protected readonly erroresLinea = signal<ReadonlyMap<number, string>>(new Map());

  protected readonly columnas: ColumnaTabla<FilaCompra>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin', valor: (l) => l.cantidad },
    { clave: 'precio', encabezado: 'Precio unitario', alinear: 'fin' },
    { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
  ];
  protected readonly claveFila = (linea: FilaCompra) => linea.indice;

  protected readonly sinVincular = computed(() =>
    this.compra().lineas.filter((linea) => linea.origen === null),
  );
  protected readonly bajada = computed(() => {
    const compra = this.compra();
    const pago = compra.pagada ? 'pagada en Tiendanube' : 'pendiente de pago en Tiendanube';
    return `Compra del ${new FechaPipe().transform(compra.fechaCompra, 'hora')} por ${formatearArs(compra.total)}, ${pago}.`;
  });
  protected readonly aviso = computed(() => {
    const [primera, ...otras] = this.sinVincular();
    if (!primera) {
      return 'Corregir los datos que impidieron importarla y registrar la venta.';
    }
    const producto = otras.length ? 'a cada producto sin vincular' : `a «${primera.nombre}»`;
    return `Seleccionar el producto del sistema que corresponde ${producto} y registrar la venta.`;
  });
  protected readonly resumen = computed(() => {
    const lineas = this.compra().lineas;
    const unidades = lineas.reduce((suma, linea) => suma + linea.cantidad, 0);
    return `${lineas.length === 1 ? '1 producto' : `${lineas.length} productos`}, ${unidades === 1 ? '1 unidad' : `${unidades} unidades`}`;
  });

  protected readonly direccion = computed<EntregaInicial | null>(() => {
    const d = this.compra().direccion;
    if (this.compra().entrega === 'RETIRO') return null;
    return {
      nombreDestinatario: d?.nombreDestinatario ?? this.compra().receptor.razonSocial,
      telefonoContacto: d?.telefonoContacto,
      direccion: {
        calle: d?.calle,
        numero: d?.numero,
        piso: d?.piso,
        codigoPostal: d?.codigoPostal,
        localidad: d?.localidad,
        provincia: d?.provincia,
      },
    };
  });
  protected readonly ayudaProvincia = computed(() => {
    const d = this.compra().direccion;
    return d && !d.provincia && d.provinciaInformada
      ? `En Tiendanube: ${d.provinciaInformada}.`
      : null;
  });
  protected readonly ayudaDocumento = computed(() => {
    const informado = this.compra().receptor.documentoInformado;
    return informado ? `En Tiendanube: ${informado}.` : null;
  });

  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const compra = this.compra();
    const subtotal = compra.lineas.reduce(
      (suma, linea) => suma + centavos(linea.precioUnitario) * linea.cantidad,
      0,
    );
    const descuento = subtotal + centavos(compra.totalEnvio) - centavos(compra.total);
    const renglones = [{ etiqueta: 'Subtotal', valor: formatearArs(subtotal / 100) }];
    if (descuento > 0) {
      renglones.push({ etiqueta: 'Descuentos', valor: formatearArs(-descuento / 100) });
    }
    if (compra.totalEnvio > 0) {
      renglones.push({ etiqueta: 'Envío', valor: formatearArs(compra.totalEnvio) });
    }
    return renglones;
  });
  protected readonly nombreMedio = NOMBRE_MEDIO;

  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly desactualizada = signal(false);

  protected readonly secciones = computed<SeccionPagina[]>(() => [
    {
      id: 'productos',
      etiqueta: 'Productos',
      cuenta: this.compra().lineas.length,
      errores: this.erroresLinea().size,
    },
    {
      id: 'cliente',
      etiqueta: 'Comprador y entrega',
      errores: this.comprador().conErrores() + (this.entrega()?.conErrores() ?? 0),
    },
    { id: 'venta', etiqueta: 'Venta' },
  ]);

  ngOnInit(): void {
    const lineas = this.compra().lineas;
    this.filas.set(
      lineas.map((linea, indice) => ({
        ...linea,
        indice,
        control: new FormControl<number | null>(linea.variante?.varianteId ?? null),
      })),
    );
    this.elegidas.set(
      new Map(
        lineas.flatMap((linea, i) => (linea.variante ? [[i, linea.variante.varianteId]] : [])),
      ),
    );
  }

  /** Variante propuesta, con la forma que muestra el selector. */
  protected actualDe(linea: FilaCompra): VarianteDto | null {
    return linea.variante as VarianteDto | null;
  }

  protected descripcionDe(linea: FilaCompra): string {
    const variante = linea.variante;
    if (!variante) return '';
    const atributos = atributosDe(variante);
    return `${variante.codigoSku}${atributos ? ` · ${atributos}` : ''}`;
  }

  protected elegir(linea: FilaCompra, variante: VarianteDto): void {
    this.elegidas.update((mapa) => new Map(mapa).set(linea.indice, variante.varianteId));
    this.erroresLinea.update((mapa) => {
      const resto = new Map(mapa);
      resto.delete(linea.indice);
      return resto;
    });
  }

  protected registrar(): void {
    if (this.guardando() || !this.validar()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.api
      .completarCompra(this.compra().id, this.datos())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (compra) => {
          if (compra.venta) {
            this.toasts.exito(
              `Compra n.º ${compra.numero} registrada como venta ${compra.venta.numero}.`,
            );
            void this.router.navigate(['/ventas', compra.venta.id]);
            return;
          }
          // La compra se canceló en Tiendanube antes de registrarla
          this.toasts.info(`La compra n.º ${compra.numero} se canceló en Tiendanube.`);
          void this.router.navigate(['/config/integraciones/tiendanube/compras']);
        },
        error: (error: unknown) => this.alFallar(error),
      });
  }

  private datos(): CompraCompletarDto {
    return {
      fechaActualizacion: this.compra().fechaActualizacion,
      lineas: this.filas().map((linea) => ({ varianteId: linea.control.value ?? 0 })),
      receptor: this.comprador().valor(),
      entrega: this.entrega()?.valor() ?? null,
    };
  }

  private validar(): boolean {
    this.error.set(null);
    const faltan = this.filas().filter((linea) => linea.control.value === null);
    this.erroresLinea.set(
      new Map(faltan.map((linea) => [linea.indice, 'Seleccionar el producto que corresponde.'])),
    );
    const comprador = this.comprador().validar();
    const entrega = this.entrega()?.validar() ?? true;
    if (faltan.length > 0) {
      this.irA('productos');
      return false;
    }
    if (!comprador || !entrega) {
      this.irA('cliente', () => (comprador ? this.entrega() : this.comprador())?.enfocarError());
      return false;
    }
    return true;
  }

  private alFallar(error: unknown): void {
    this.guardando.set(false);
    const codigo = error instanceof ApiError ? error.code : '';
    const campos = error instanceof ApiError ? (error.campos ?? {}) : {};
    this.desactualizada.set(codigo === 'TIENDANUBE_COMPRA_MODIFICADA');
    const linea = Object.keys(campos)
      .map((campo) => /^lineas\.(\d+)\./.exec(campo))
      .find(Boolean);
    const comprador = this.comprador().mostrarErrores(campos);
    const entrega = this.entrega()?.mostrarErrores({ campos }) ?? false;
    if (linea) {
      this.erroresLinea.set(new Map([[Number(linea[1]), textoDeError(codigo)]]));
      this.irA('productos');
    } else if (comprador || entrega) {
      this.irA('cliente', () => (comprador ? this.comprador() : this.entrega())?.enfocarError());
    }
    this.error.set(
      textoDeErrorConDetalle(codigo, error instanceof ApiError ? error.detalle : null),
    );
    window.scrollTo?.({ top: 0 });
  }

  private irA(seccion: Seccion, enfocar?: () => void): void {
    this.paginas().irA(seccion);
    if (enfocar) afterNextRender(enfocar, { injector: this.injector });
  }
}
