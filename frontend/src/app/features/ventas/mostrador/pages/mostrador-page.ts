import { BreakpointObserver } from '@angular/cdk/layout';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, filter, map, of, switchMap } from 'rxjs';
import {
  CondicionIva,
  MedioPago,
  NOMBRE_CONDICION_IVA,
  NOMBRE_MEDIO,
  NOMBRE_TIPO_DOCUMENTO,
  TipoDocumento,
} from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { ImportePipe, formatearImporte, leerImporte } from '@core/formatters/importe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import {
  CANTIDAD_MAXIMA,
  LineaTicket,
  PRECIO_MAXIMO,
  atributosDe,
  calcularTicket,
  conDosDecimales,
} from '@core/ventas/ticket';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { verificadorCuitValido } from '@shared/forms/validators/cuit';
import {
  AccionesFila,
  Alerta,
  Atajo,
  Atajos,
  Autocompletar,
  Boton,
  Cabecera,
  Campo,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  Icono,
  InputCampo,
  OpcionAutocompletar,
  OpcionSegmentado,
  Panel,
  RenglonTotal,
  Segmentado,
  Sello,
  Tabla,
  Tecla,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  ComprobanteDto,
  DatosFiscalesDto,
  MedioPagoDto,
  ReceptorDto,
  VarianteDto,
  VentaAltaDto,
  VentaDto,
} from '../data-access/models/mostrador.dto';
import { MostradorApi } from '../data-access/mostrador.api';
import { ComprobanteElegido, TicketStore } from '../data-access/ticket.store';

const ESPERA_BUSQUEDA_MS = 250;

/** Teléfono: debajo del breakpoint sm (640 px) solo se consultan el precio y el stock. */
const TELEFONO = '(max-width: 639px)';

/** Orden de los medios de pago mientras se carga el catálogo. */
const MEDIOS: MedioPago[] = ['EFECTIVO', 'DEBITO', 'CREDITO', 'TRANSFERENCIA'];

/** Forma de nombrar el cobro con cada medio de pago, para informar su rechazo. */
const COBRO_CON: Record<MedioPago, string> = {
  EFECTIVO: 'en efectivo',
  DEBITO: 'con tarjeta de débito',
  CREDITO: 'con tarjeta de crédito',
  TRANSFERENCIA: 'por transferencia',
};

/** Condiciones frente al IVA que llevan factura A: exigen CUIT y razón social (RNS-CMP-05). */
const CONDICIONES_CON_CUIT: CondicionIva[] = ['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTISTA'];

/** Cómo se identifica al comprador: sin identificar, con su CUIT o con un documento. */
type Identificacion = 'NINGUNA' | 'CUIT' | TipoDocumento;

const ATAJOS: Atajo[] = [
  { tecla: 'F2', accion: 'Buscar producto' },
  { tecla: 'F4', accion: 'Datos del comprador' },
  { tecla: 'F8', accion: 'Medio de pago' },
  { tecla: 'F12', accion: 'Cobrar' },
  { tecla: 'Esc', accion: 'Quitar la última línea' },
];

/** Venta recién registrada, para informar su número y ofrecer su comprobante. */
interface UltimaVenta {
  id: number;
  numero: string;
  total: number;
  comprobanteId: number | null;
  /** Texto del error si la venta quedó registrada y su factura no se emitió. */
  errorFactura: string | null;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function plural(n: number, singular: string, enPlural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${enPlural}`;
}

/**
 * Venta en mostrador (CUU1.1 a 1.3; patrón Punto de venta, mockups 50 a 54). A la izquierda, el ticket: búsqueda de
 * variantes y una línea editable por producto. A la derecha, el cobro: totales, medio de pago, comprobante, datos del
 * comprador y la acción principal. Un medio con procesamiento deja la venta pendiente hasta confirmar su cobro; si se
 * rechaza, se cobra con otro medio o se cancela. En teléfono solo se consultan el precio y el stock.
 */
@Component({
  selector: 'app-mostrador-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Autocompletar,
    Campo,
    InputCampo,
    Boton,
    Icono,
    Segmentado,
    Alerta,
    Sello,
    Totales,
    Atajos,
    Tecla,
    EstadoVacio,
    ArsPipe,
    ImportePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'atajo($event)' },
  templateUrl: './mostrador-page.html',
  styleUrl: './mostrador-page.scss',
})
export default class MostradorPage {
  private readonly api = inject(MostradorApi);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly store = inject(TicketStore);

  protected readonly atajos = ATAJOS;

  protected readonly telefono = toSignal(
    inject(BreakpointObserver)
      .observe(TELEFONO)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  // --- Datos del negocio -----------------------------------------------------------
  protected readonly fiscales = httpResource<Respuesta<DatosFiscalesDto>>(
    () => this.api.datosFiscalesUrl,
  );
  private readonly medios = httpResource<Paginado<MedioPagoDto>>(() => this.api.mediosPagoUrl());
  private readonly reglas = computed(() =>
    this.fiscales.hasValue() ? this.fiscales.value().datos : null,
  );
  protected readonly fiscalesIncompletos = computed(() => this.reglas()?.completos === false);
  protected readonly errorFiscales = computed(() =>
    this.fiscales.error() ? textoDeError(codigoDe(this.fiscales.error())) : null,
  );

  // --- Búsqueda de variantes ---------------------------------------------------------
  protected readonly busqueda = new FormControl<number | null>(null);
  private readonly textos = new Subject<string>();
  private readonly resultados = signal<VarianteDto[]>([]);
  protected readonly buscando = signal(false);
  protected readonly opciones = computed<OpcionAutocompletar<number>[]>(() =>
    this.resultados().map((v) => {
      const atributos = atributosDe(v);
      const precio = v.precioVigente === null ? 'Sin precio' : formatearArs(v.precioVigente);
      return {
        valor: v.varianteId,
        etiqueta: atributos ? `${v.producto} · ${atributos}` : v.producto,
        detalle: `${precio} · ${plural(v.disponible, 'disponible', 'disponibles')}`,
      };
    }),
  );
  /** Variante consultada en teléfono. */
  protected readonly consultada = signal<VarianteDto | null>(null);
  protected readonly atributosDe = atributosDe;

  // --- Ticket ------------------------------------------------------------------------------
  protected readonly columnas: ColumnaTabla<LineaTicket>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin' },
    { clave: 'precio', encabezado: 'Precio unitario', alinear: 'fin' },
    { clave: 'descuento', encabezado: 'Descuento', alinear: 'fin' },
    { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
  ];
  protected readonly claveFila = (linea: LineaTicket) => linea.varianteId;
  protected readonly descripcionFila = (linea: LineaTicket) => linea.producto;

  protected readonly totales = computed(() => calcularTicket(this.store.lineas(), this.reglas()));
  /** Subtotal de cada línea, por variante. */
  protected readonly subtotales = computed(() => {
    const { subtotales } = this.totales();
    return new Map(this.store.lineas().map((l, i) => [l.varianteId, subtotales[i] ?? 0]));
  });
  protected readonly resumen = computed(() => {
    const { productos, unidades } = this.totales();
    return productos === 0
      ? null
      : `${plural(productos, 'producto', 'productos')}, ${plural(unidades, 'unidad', 'unidades')}`;
  });
  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const t = this.totales();
    const renglones: RenglonTotal[] = [{ etiqueta: 'Subtotal', valor: formatearArs(t.bruto) }];
    if (t.descuentos > 0) {
      renglones.push({ etiqueta: 'Descuentos', valor: formatearArs(-t.descuentos) });
    }
    if (this.reglas()?.preciosIncluyenIva === false) {
      renglones.push({ etiqueta: 'IVA', valor: formatearArs(t.iva) });
    }
    return renglones;
  });
  protected readonly notaTotales = computed(() => {
    const reglas = this.reglas();
    if (!reglas?.preciosIncluyenIva || this.totales().total === 0) return null;
    return `Precios con IVA incluido. IVA contenido: ${formatearArs(this.totales().iva)}`;
  });

  // --- Cobro ---------------------------------------------------------------------------------
  protected readonly opcionesMedio = computed<OpcionSegmentado[]>(() => {
    const medios = this.medios.hasValue() ? this.medios.value().datos.map((m) => m.nombre) : MEDIOS;
    return medios.map((medio) => ({ valor: medio, etiqueta: NOMBRE_MEDIO[medio] }));
  });
  protected readonly opcionesComprobante: OpcionSegmentado<ComprobanteElegido>[] = [
    { valor: 'TICKET', etiqueta: 'Ticket' },
    { valor: 'FACTURA', etiqueta: 'Factura' },
  ];

  /** La venta registrada que espera su cobro: bloquea el ticket hasta cobrarla o cancelarla. */
  protected readonly pendiente = this.store.pendiente;
  protected readonly bloqueado = computed(() => this.pendiente() !== null);
  protected readonly cobroEnProceso = computed(() => this.pendiente()?.cobroEnProceso === true);
  protected readonly rechazado = signal(false);
  private readonly medioRechazado = signal<MedioPago | null>(null);
  protected readonly enCurso = signal(false);
  protected readonly errorCobro = signal<string | null>(null);
  protected readonly ultima = signal<UltimaVenta | null>(null);

  protected readonly total = computed(() => this.pendiente()?.totalNeto ?? this.totales().total);
  protected readonly textoCobrar = computed(() => {
    if (this.cobroEnProceso()) return 'Confirmar cobro';
    if (this.pendiente()) return 'Cobrar con otro medio';
    return this.totales().total > 0 ? `Cobrar ${formatearArs(this.totales().total)}` : 'Cobrar';
  });
  protected readonly puedeCobrar = computed(
    () =>
      this.pendiente() !== null ||
      (this.store.lineas().length > 0 && this.totales().total > 0 && !this.fiscalesIncompletos()),
  );

  protected readonly bajada = computed(() => {
    if (this.telefono()) return 'Consulta de precios y de stock disponible.';
    const pendiente = this.pendiente();
    if (pendiente) {
      if (this.rechazado()) {
        const medio = this.medioRechazado();
        const cobro = medio ? `su cobro ${COBRO_CON[medio]}` : 'su cobro';
        return `La venta ${pendiente.numero} quedó registrada y ${cobro} fue rechazado.`;
      }
      return pendiente.cobroEnProceso
        ? `La venta ${pendiente.numero} quedó registrada y su cobro está en proceso.`
        : `La venta ${pendiente.numero} quedó registrada y todavía no fue cobrada.`;
    }
    const { productos, unidades } = this.totales();
    if (productos === 0) return 'El ticket no tiene productos.';
    return `Ticket en curso con ${plural(productos, 'producto', 'productos')} y ${plural(unidades, 'unidad', 'unidades')}.`;
  });

  // --- Comprador -----------------------------------------------------------------------------
  protected readonly comprador = inject(NonNullableFormBuilder).group({
    condicionIva: 'CONSUMIDOR_FINAL' as CondicionIva,
    identificacion: 'NINGUNA' as Identificacion,
    numero: '',
    razonSocial: '',
  });
  private readonly datosComprador = toSignal(this.comprador.valueChanges, {
    initialValue: this.comprador.getRawValue(),
  });
  protected readonly condiciones = Object.entries(NOMBRE_CONDICION_IVA) as [CondicionIva, string][];
  protected readonly exigeCuit = computed(() =>
    CONDICIONES_CON_CUIT.includes(this.datosComprador().condicionIva ?? 'CONSUMIDOR_FINAL'),
  );
  protected readonly identificaciones = computed<[Identificacion, string][]>(() =>
    this.exigeCuit()
      ? [['CUIT', 'CUIT']]
      : [
          ['NINGUNA', 'Sin identificar'],
          ['CUIT', 'CUIT'],
          ...(Object.entries(NOMBRE_TIPO_DOCUMENTO) as [TipoDocumento, string][]),
        ],
  );
  protected readonly sinIdentificar = computed(
    () => this.datosComprador().identificacion === 'NINGUNA',
  );
  protected readonly etiquetaNombre = computed(() =>
    this.exigeCuit() ? 'Razón social' : 'Nombre o razón social',
  );
  protected readonly errores = signal<{
    identificacion?: string;
    numero?: string;
    razonSocial?: string;
  }>({});
  private readonly compradorAbierto = signal(false);

  /** El total supera el importe máximo del ticket: la venta queda pendiente de facturación. */
  protected readonly superaTicket = computed(() => {
    const maximo = this.reglas()?.montoMaximoTicket ?? null;
    return maximo !== null && this.totales().total > maximo;
  });
  /** Desde el importe que fija ARCA, la factura identifica al comprador con su CUIT o su documento. */
  protected readonly requiereIdentificacion = computed(() => {
    const reglas = this.reglas();
    if (!reglas || this.totales().total === 0) return false;
    const seFactura = this.store.comprobante() === 'FACTURA' || this.superaTicket();
    return seFactura && this.totales().total >= reglas.montoIdentificacionConsumidorFinal;
  });
  protected readonly compradorVisible = computed(
    () =>
      !this.bloqueado() &&
      (this.store.comprobante() === 'FACTURA' ||
        this.compradorAbierto() ||
        this.requiereIdentificacion()),
  );

  constructor() {
    // Con una venta registrada que espera su cobro, el ticket no admite más productos
    effect(() => {
      if (this.bloqueado() && !this.telefono()) this.busqueda.disable({ emitEvent: false });
      else this.busqueda.enable({ emitEvent: false });
    });
    this.textos
      .pipe(
        debounceTime(ESPERA_BUSQUEDA_MS),
        switchMap((texto) => {
          if (texto.trim().length < 2) return of<VarianteDto[]>([]);
          this.buscando.set(true);
          return this.api.buscarVariantes(texto.trim()).pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((variantes) => {
        this.buscando.set(false);
        this.resultados.set(variantes);
      });

    // La factura A va con CUIT: al elegir una condición que la lleva, la identificación pasa a ser el CUIT
    this.comprador.controls.condicionIva.valueChanges
      .pipe(
        filter((condicion) => CONDICIONES_CON_CUIT.includes(condicion)),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.comprador.controls.identificacion.setValue('CUIT'));
    this.comprador.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.errores.set({}));
  }

  // --- Búsqueda --------------------------------------------------------------------------------
  protected buscar(texto: string): void {
    this.textos.next(texto);
  }

  /** Agrega la variante elegida al ticket y deja el buscador listo para la siguiente. */
  protected elegir(opcion: OpcionAutocompletar<number>): void {
    const variante = this.resultados().find((v) => v.varianteId === opcion.valor);
    if (variante && this.telefono()) {
      // En teléfono el campo conserva el producto consultado
      this.consultada.set(variante);
      return;
    }
    this.busqueda.reset();
    this.resultados.set([]);
    if (!variante) return;
    if (this.bloqueado()) return;
    this.errorCobro.set(null);
    this.ultima.set(null);
    if (!this.store.agregar(variante)) {
      this.errorCobro.set(textoDeError('VENTA_PRODUCTO_SIN_PRECIO'));
    }
  }

  // --- Líneas ----------------------------------------------------------------------------------
  protected cambiarCantidad(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const cantidad = campo.value.trim() === '' ? NaN : Number(campo.value);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > CANTIDAD_MAXIMA) {
      campo.value = String(linea.cantidad);
      return;
    }
    this.store.cambiar(linea.varianteId, { cantidad });
  }

  /** Precio puntual de la línea (RNS-ROL-01). Un valor que no es un importe válido deja el precio anterior. */
  protected cambiarPrecio(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const precio = leerImporte(campo.value);
    if (precio === null || !(precio > 0) || precio > PRECIO_MAXIMO || !conDosDecimales(precio)) {
      campo.value = formatearImporte(linea.precioUnitario);
      return;
    }
    this.store.cambiar(linea.varianteId, { precioUnitario: precio });
    campo.value = formatearImporte(precio);
  }

  protected cambiarDescuento(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const descuento = campo.value.trim() === '' ? 0 : leerImporte(campo.value);
    if (descuento === null || descuento > 100 || !conDosDecimales(descuento)) {
      campo.value = formatearImporte(linea.descuento);
      return;
    }
    this.store.cambiar(linea.varianteId, { descuento });
    campo.value = formatearImporte(descuento);
  }

  protected vaciar(): void {
    this.store.vaciar();
    this.reiniciarComprador();
    this.errorCobro.set(null);
    this.enfocarBusqueda();
  }

  // --- Cobro -----------------------------------------------------------------------------------
  protected elegirMedio(medio: string): void {
    this.store.medioPago.set(medio as MedioPago);
  }

  protected elegirComprobante(comprobante: string): void {
    this.store.comprobante.set(comprobante as ComprobanteElegido);
  }

  protected alternarImpresion(evento: Event): void {
    this.store.imprimir.set((evento.target as HTMLInputElement).checked);
  }

  /** Acción principal: registra la venta, confirma su cobro en proceso o la cobra con otro medio. */
  protected cobrar(): void {
    if (this.enCurso() || !this.puedeCobrar()) return;
    this.errorCobro.set(null);
    const pendiente = this.pendiente();
    if (pendiente) {
      if (pendiente.cobroEnProceso) this.confirmar(pendiente);
      else this.cobrarConOtroMedio(pendiente);
      return;
    }
    if (!this.validarComprador()) {
      this.enfocar(
        '.mostrador__comprador [formcontrolname="numero"], .mostrador__comprador [formcontrolname="identificacion"]',
      );
      return;
    }
    this.ultima.set(null);
    this.enCurso.set(true);
    this.api
      .registrar(this.ventaDelTicket())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => this.alRegistrar(venta),
        error: (error: unknown) => this.alFallar(error),
      });
  }

  /** Cancela la venta pendiente de cobro. El ticket conserva sus productos. */
  protected cancelarVenta(): void {
    const pendiente = this.pendiente();
    if (!pendiente || this.enCurso()) return;
    this.dialogo
      .confirmar({
        titulo: `Cancelar la venta ${pendiente.numero}`,
        mensaje:
          'La venta queda cancelada y no descuenta stock. El ticket conserva sus productos para registrarla nuevamente.',
        accion: 'Cancelar venta',
        cancelar: 'Volver',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.enCurso.set(true);
          return this.api.cancelar(pendiente.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.enCurso.set(false);
          this.rechazado.set(false);
          this.errorCobro.set(null);
          this.store.fijarPendiente(null);
          this.toasts.exito(`Venta ${pendiente.numero} cancelada.`);
        },
        error: (error: unknown) => this.alFallar(error),
      });
  }

  protected abrirComprobante(comprobanteId: number): void {
    window.open(this.api.urlDeComprobante(comprobanteId), '_blank', 'noopener');
  }

  private ventaDelTicket(): VentaAltaDto {
    return {
      canal: 'MOSTRADOR',
      medioPago: this.store.medioPago(),
      lineas: this.store.lineas().map((l) => ({
        varianteId: l.varianteId,
        cantidad: l.cantidad,
        precioUnitario: l.precioUnitario === l.precioLista ? null : l.precioUnitario,
        descuentoAplicado: l.descuento,
      })),
      totalEnvio: 0,
      receptor: this.receptor(),
      // La factura en el acto se emite al completar la venta; sin indicarlo, el estado lo propone el sistema
      ...(this.store.comprobante() === 'FACTURA'
        ? { estadoFacturacion: 'PENDIENTE_FACTURACION' as const }
        : {}),
    };
  }

  private receptor(): ReceptorDto | null {
    if (!this.compradorVisible()) return null;
    const { condicionIva, identificacion, numero, razonSocial } = this.comprador.getRawValue();
    const nombre = razonSocial.trim();
    if (identificacion === 'NINGUNA' && !nombre && condicionIva === 'CONSUMIDOR_FINAL') return null;
    const conDocumento = identificacion !== 'NINGUNA' && identificacion !== 'CUIT';
    return {
      cuit: identificacion === 'CUIT' ? numero.replace(/\D/g, '') : null,
      razonSocial: nombre || null,
      condicionIva,
      tipoDocumento: conDocumento ? identificacion : null,
      numeroDocumento: conDocumento ? numero.trim() : null,
    };
  }

  /** Controla los datos del comprador antes de registrar la venta. Los mismos controles los repite la API. */
  private validarComprador(): boolean {
    if (!this.compradorVisible()) return true;
    const { identificacion, numero, razonSocial } = this.comprador.getRawValue();
    const errores: { identificacion?: string; numero?: string; razonSocial?: string } = {};
    const valor = numero.trim();
    if (identificacion === 'NINGUNA') {
      if (this.requiereIdentificacion()) {
        errores.identificacion = textoDeError('VENTA_RECEPTOR_SIN_IDENTIFICAR');
      }
    } else if (!valor) {
      errores.numero = 'Campo obligatorio.';
    } else if (identificacion === 'CUIT') {
      if (!/^\d{2}-?\d{8}-?\d$/.test(valor)) errores.numero = 'El CUIT tiene 11 dígitos.';
      else if (!verificadorCuitValido(valor)) {
        errores.numero = 'El dígito verificador del CUIT no es válido. Revisar el número.';
      }
    } else if (!/^[0-9A-Za-z]{1,20}$/.test(valor)) {
      errores.numero = 'Hasta 20 letras o números, sin espacios ni puntos.';
    }
    if (this.exigeCuit() && !razonSocial.trim()) errores.razonSocial = 'Campo obligatorio.';
    this.errores.set(errores);
    return Object.keys(errores).length === 0;
  }

  private reiniciarComprador(): void {
    this.comprador.reset();
    this.compradorAbierto.set(false);
    this.errores.set({});
  }

  private alRegistrar(venta: VentaDto): void {
    this.rechazado.set(false);
    if (venta.estado !== 'PENDIENTE') {
      this.finalizar(venta);
      return;
    }
    this.store.fijarPendiente(venta);
    if (venta.cobroEnProceso) this.confirmar(venta);
    else this.enCurso.set(false);
  }

  /** Consulta el resultado del cobro: aprobado, completa la venta; rechazado, habilita otro medio de pago. */
  private confirmar(venta: VentaDto): void {
    this.enCurso.set(true);
    this.api
      .confirmarCobro(venta.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (actual) => {
          if (actual.estado !== 'PENDIENTE') {
            this.finalizar(actual);
            return;
          }
          this.store.fijarPendiente(actual);
          this.enCurso.set(false);
        },
        error: (error: unknown) => {
          if (codigoDe(error) !== 'VENTA_COBRO_RECHAZADO') {
            this.alFallar(error);
            return;
          }
          this.store.fijarPendiente({ ...venta, cobroEnProceso: false });
          this.alRechazar();
          this.enCurso.set(false);
        },
      });
  }

  /** Cobro rechazado (CUU1.2, camino 2.a): recuerda el medio rechazado y propone otro medio de pago. */
  private alRechazar(): void {
    const rechazado = this.store.medioPago();
    this.medioRechazado.set(rechazado);
    const otro = this.opcionesMedio().find((opcion) => opcion.valor !== rechazado);
    if (otro) this.store.medioPago.set(otro.valor as MedioPago);
    this.rechazado.set(true);
  }

  private cobrarConOtroMedio(venta: VentaDto): void {
    this.enCurso.set(true);
    this.api
      .cambiarMedioPago(venta.id, this.store.medioPago())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (actual) => this.alRegistrar(actual),
        error: (error: unknown) => this.alFallar(error),
      });
  }

  /** La venta quedó cobrada: emite la factura si se eligió, ofrece el comprobante y deja el ticket vacío. */
  private finalizar(venta: VentaDto): void {
    const cerrar = (factura: ComprobanteDto | null, errorFactura: string | null) => {
      const ticket = venta.comprobantes.find((c) => c.tipo === 'TICKET');
      const comprobanteId = factura?.id ?? ticket?.id ?? null;
      this.ultima.set({
        id: venta.id,
        numero: venta.numero,
        total: venta.totalNeto,
        comprobanteId,
        errorFactura,
      });
      if (this.store.imprimir() && comprobanteId !== null) this.abrirComprobante(comprobanteId);
      this.toasts.exito(`Venta ${venta.numero} registrada.`);
      this.store.fijarPendiente(null);
      this.store.vaciar();
      this.reiniciarComprador();
      this.rechazado.set(false);
      this.enCurso.set(false);
      this.enfocarBusqueda();
    };
    if (this.store.comprobante() !== 'FACTURA') {
      cerrar(null, null);
      return;
    }
    this.api
      .facturar(venta.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (factura) => cerrar(factura, null),
        error: (error: unknown) => cerrar(null, textoDeError(codigoDe(error))),
      });
  }

  /** Muestra el error de la operación; si apunta a un dato del comprador, lo marca en su campo. */
  private alFallar(error: unknown): void {
    this.enCurso.set(false);
    const campos = error instanceof ApiError ? (error.campos ?? {}) : {};
    const errores: { identificacion?: string; numero?: string; razonSocial?: string } = {};
    for (const [campo, codigo] of Object.entries(campos)) {
      if (campo === 'receptor.razonSocial') errores.razonSocial = textoDeCampo(codigo);
      else if (campo === 'receptor.condicionIva') errores.identificacion = textoDeCampo(codigo);
      else if (campo.startsWith('receptor.')) errores.numero = textoDeCampo(codigo);
    }
    if (Object.keys(errores).length > 0) {
      this.compradorAbierto.set(true);
      this.errores.set(errores);
    }
    this.errorCobro.set(textoDeError(codigoDe(error)));
  }

  // --- Atajos de teclado -----------------------------------------------------------------------
  protected atajo(evento: KeyboardEvent): void {
    // Con un diálogo abierto, las teclas son del diálogo
    if (this.telefono() || document.querySelector('.cdk-overlay-backdrop')) return;
    switch (evento.key) {
      case 'F2':
        evento.preventDefault();
        this.enfocarBusqueda();
        break;
      case 'F4':
        evento.preventDefault();
        if (this.bloqueado()) return;
        this.compradorAbierto.update((abierto) => !abierto);
        if (this.compradorVisible())
          this.enfocar('.mostrador__comprador [formcontrolname="condicionIva"]');
        break;
      case 'F8':
        evento.preventDefault();
        if (!this.cobroEnProceso()) this.siguienteMedio();
        break;
      case 'F12':
        evento.preventDefault();
        this.cobrar();
        break;
      case 'Escape': {
        // Si otro control ya atendió la tecla (lista del buscador) o hay texto por borrar, no quita la línea
        const destino = evento.target;
        if (evento.defaultPrevented || this.bloqueado()) return;
        if (destino instanceof HTMLInputElement && destino.role === 'combobox' && destino.value) {
          return;
        }
        this.store.quitarUltima();
        break;
      }
    }
  }

  private siguienteMedio(): void {
    const medios = this.opcionesMedio().map((o) => o.valor as MedioPago);
    const actual = medios.indexOf(this.store.medioPago());
    this.store.medioPago.set(medios[(actual + 1) % medios.length] ?? 'EFECTIVO');
  }

  private enfocarBusqueda(): void {
    this.enfocar('app-autocompletar input');
  }

  /** Enfoca el primer control que coincide, cuando la plantilla ya refleja el estado nuevo. */
  private enfocar(selector: string): void {
    setTimeout(() => this.elemento.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
}

/** Texto de un error de campo de la API para los datos del comprador. */
function textoDeCampo(codigo: string): string {
  if (codigo === 'REQUERIDO') return 'Campo obligatorio.';
  if (codigo === 'FORMATO_INVALIDO' || codigo === 'VALOR_NO_PERMITIDO') {
    return 'El valor no tiene un formato válido.';
  }
  return textoDeError(codigo);
}
