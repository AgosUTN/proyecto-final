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
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, filter, of, switchMap } from 'rxjs';
import {
  CondicionIva,
  MedioPago,
  NOMBRE_CONDICION_IVA,
  NOMBRE_MEDIO,
  NOMBRE_DOCUMENTO_DESTINATARIO,
  NOMBRE_PROVINCIA,
  Provincia,
  TipoDocumentoDestinatario,
} from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { ImportePipe, formatearImporte, leerImporte } from '@core/formatters/importe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle, textoDeValidacion } from '@core/http/error-catalog';
import {
  ErroresComprador,
  Identificacion,
  campoConError,
  condicionExigeCuit,
  condicionExigeDomicilio,
  erroresDeReceptor,
  identificacionesDe,
  receptorDe,
  validarComprador,
} from '@core/ventas/receptor';
import {
  CANTIDAD_MAXIMA,
  PRECIO_MAXIMO,
  AVISO_PENDIENTES,
  LineaTicket,
  agregarVariante,
  aplicarPromocion,
  calcularTicket,
  conDosDecimales,
  descuentoIndicadoDe,
  indicarDescuento,
  precioPuntualDe,
  textoDePromocion,
  textoDeStock,
  usaPendientes,
} from '@core/ventas/ticket';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { applyServerErrors } from '@shared/forms/server-errors';
import { verificadorCuitValido } from '@shared/forms/validators/cuit';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  Campo,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  Icono,
  InputCampo,
  OpcionSegmentado,
  Panel,
  RenglonTotal,
  SelectorReferencia,
  Segmentado,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  Sello,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  CanalVentaDto,
  ComprobanteDto,
  DatosFiscalesDto,
  EntregaDto,
  MedioPagoDto,
  ReceptorDto,
  VarianteDto,
  VentaAltaDto,
  VentaDto,
} from '../data-access/models/redes-sociales.dto';
import { proponerEnvio } from '@core/ventas/envio';
import { RedesSocialesApi } from '../data-access/redes-sociales.api';
import { fuenteVariantes } from '../data-access/referencias';

type Modalidad = 'RETIRO' | 'ENVIO';
type ComprobanteElegido = 'TICKET' | 'FACTURA';

// Mismos límites que los esquemas del backend (decisiones de implementación, VENTA y Direccion)
/** Teléfono de contacto: dígitos, espacios, paréntesis, guiones y el signo más. */
const FORMATO_TELEFONO = /^[0-9+() -]*$/;
/** Código postal de 4 dígitos o CPA (letra, 4 dígitos y 3 letras), sin distinguir mayúsculas. */
const FORMATO_CODIGO_POSTAL = /^(\d{4}|[A-Za-z]\d{4}[A-Za-z]{3})$/;

/** El tipo y el número de documento del destinatario se informan juntos (decisiones de implementación, PEDIDO). */
function documentoCompleto(grupo: AbstractControl): ValidationErrors | null {
  const tipo = grupo.get('tipoDocumento')?.value as TipoDocumentoDestinatario | null;
  const numero = (grupo.get('numeroDocumento')?.value as string).trim();
  if (tipo && !numero) return { documentoIncompleto: 'numeroDocumento' };
  if (!tipo && numero) return { documentoIncompleto: 'tipoDocumento' };
  return null;
}

/** Forma de nombrar el cobro con cada medio de pago, para informar su rechazo. */
const COBRO_CON: Record<MedioPago, string> = {
  EFECTIVO: 'en efectivo',
  DEBITO: 'con tarjeta de débito',
  CREDITO: 'con tarjeta de crédito',
  TRANSFERENCIA: 'por transferencia',
};

/** Venta recién registrada, para informar su número y ofrecer su comprobante. */
interface UltimaVenta {
  id: number;
  numero: string;
  total: number;
  conEnvio: boolean;
  comprobanteId: number | null;
  /** Texto del error si la venta quedó registrada y su factura no se emitió. */
  errorFactura: string | null;
  /** ARCA no respondió: la factura se emitió y queda pendiente de autorización. */
  facturaPendiente: boolean;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function plural(n: number, singular: string, enPlural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${enPlural}`;
}

/**
 * Venta por redes sociales (CUU12.1; patrón Punto de venta, sobre la disposición del Detalle). En la columna principal,
 * los productos de la venta y su entrega: retiro en el local o envío, con el destinatario, la dirección y el costo que
 * se informan a mano. En la lateral, el cobro: totales, medio de pago, comprobante y datos del comprador. Una venta con
 * envío queda completada a la espera de su pedido; con retiro, queda entregada (decisiones de implementación, VENTA).
 */
@Component({
  selector: 'app-venta-redes-sociales-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    SeccionesPagina,
    SeccionDePagina,
    Tabla,
    CeldaTabla,
    AccionesFila,
    SelectorReferencia,
    Campo,
    InputCampo,
    InputImporte,
    Boton,
    Icono,
    Segmentado,
    Alerta,
    Sello,
    Totales,
    EstadoVacio,
    ArsPipe,
    ImportePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './venta-redes-sociales-page.html',
  styleUrl: './venta-redes-sociales-page.scss',
})
export default class VentaRedesSocialesPage {
  private readonly api = inject(RedesSocialesApi);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly paginas = viewChild.required(SeccionesPagina);

  // --- Datos del negocio -----------------------------------------------------------------------
  protected readonly fiscales = httpResource<Respuesta<DatosFiscalesDto>>(
    () => this.api.datosFiscalesUrl,
  );
  private readonly medios = httpResource<Paginado<MedioPagoDto>>(() => this.api.mediosPagoUrl());
  private readonly canales = httpResource<Paginado<CanalVentaDto>>(() => this.api.canalesUrl());
  private readonly reglas = computed(() =>
    this.fiscales.hasValue() ? this.fiscales.value().datos : null,
  );
  protected readonly fiscalesIncompletos = computed(() => this.reglas()?.completos === false);
  protected readonly errorFiscales = computed(() =>
    this.fiscales.error() ? textoDeError(codigoDe(this.fiscales.error())) : null,
  );
  private readonly canal = computed(() =>
    this.canales.hasValue()
      ? (this.canales.value().datos.find((c) => c.nombre === 'REDES_SOCIALES') ?? null)
      : null,
  );
  /** El canal admite ventas con envío (`requiere_envio`; decisiones de implementación, VENTA). */
  protected readonly admiteEnvio = computed(() => this.canal()?.requiereEnvio === true);
  protected readonly sinEnvio = computed(() => this.canal()?.requiereEnvio === false);

  // --- Búsqueda de variantes -------------------------------------------------------------------
  protected readonly busqueda = new FormControl<number | null>(null);
  /** Variantes que ofrece el buscador de la tabla, con su lista completa (selector de referencia). */
  protected readonly variantes = fuenteVariantes(this.api);

  // --- Líneas ----------------------------------------------------------------------------------
  protected readonly lineas = signal<LineaTicket[]>([]);
  protected readonly columnas: ColumnaTabla<LineaTicket>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin' },
    { clave: 'precio', encabezado: 'Precio unitario', alinear: 'fin' },
    { clave: 'descuento', encabezado: 'Descuento', alinear: 'fin' },
    { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
  ];
  protected readonly claveFila = (linea: LineaTicket) => linea.varianteId;
  protected readonly descripcionFila = (linea: LineaTicket) => linea.producto;
  protected readonly textoDeStock = textoDeStock;
  protected readonly usaPendientes = usaPendientes;
  protected readonly avisoPendientes = AVISO_PENDIENTES;
  protected readonly textoDePromocion = textoDePromocion;

  // --- Entrega (CUU12.1) -----------------------------------------------------------------------
  protected readonly opcionesEntrega: OpcionSegmentado[] = [
    { valor: 'RETIRO', etiqueta: 'Retiro en el local' },
    { valor: 'ENVIO', etiqueta: 'Envío a domicilio' },
  ];
  private readonly modalidadElegida = signal<Modalidad>('RETIRO');
  protected readonly modalidad = computed<Modalidad>(() =>
    this.admiteEnvio() ? this.modalidadElegida() : 'RETIRO',
  );
  protected readonly conEnvio = computed(() => this.modalidad() === 'ENVIO');
  protected readonly provincias = Object.entries(NOMBRE_PROVINCIA) as [Provincia, string][];
  protected readonly tiposDocumento = Object.entries(NOMBRE_DOCUMENTO_DESTINATARIO) as [
    TipoDocumentoDestinatario,
    string,
  ][];
  /** Mismas rutas que el cuerpo de la venta, para ubicar los errores por campo que informa la API. */
  protected readonly envio = this.fb.group({
    totalEnvio: this.fb.control<number | null>(0, [
      Validators.required,
      Validators.min(0),
      Validators.max(PRECIO_MAXIMO),
      maxDecimales(2),
    ]),
    entrega: this.fb.group(
      {
        nombreDestinatario: ['', [Validators.required, Validators.maxLength(150)]],
        telefonoContacto: ['', [Validators.maxLength(30), Validators.pattern(FORMATO_TELEFONO)]],
        emailDestinatario: ['', [Validators.maxLength(254), Validators.email]],
        tipoDocumento: this.fb.control<TipoDocumentoDestinatario | null>(null),
        numeroDocumento: ['', Validators.maxLength(20)],
        direccion: this.fb.group({
          calle: ['', [Validators.required, Validators.maxLength(100)]],
          numero: ['', [Validators.required, Validators.maxLength(10)]],
          piso: ['', Validators.maxLength(10)],
          departamento: ['', Validators.maxLength(10)],
          codigoPostal: ['', [Validators.required, Validators.pattern(FORMATO_CODIGO_POSTAL)]],
          localidad: ['', [Validators.required, Validators.maxLength(100)]],
          provincia: this.fb.control<Provincia | null>(null, Validators.required),
        }),
      },
      { validators: documentoCompleto },
    ),
  });
  protected readonly entrega = this.envio.controls.entrega;
  protected readonly direccion = this.entrega.controls.direccion;
  private readonly costoEnvio = toSignal(this.envio.controls.totalEnvio.valueChanges, {
    initialValue: this.envio.controls.totalEnvio.value,
  });
  /** Costo de envío que suma al total: el informado, si la venta va con envío y es un importe válido. */
  private readonly totalEnvio = computed(() => {
    const costo = this.costoEnvio();
    return this.conEnvio() && costo !== null && costo >= 0 && costo <= PRECIO_MAXIMO ? costo : 0;
  });
  private readonly entregaEnviada = signal(false);
  private readonly provinciaEntrega = toSignal(this.direccion.controls.provincia.valueChanges, {
    initialValue: this.direccion.controls.provincia.value,
  });
  /** Costo que propone la tarifa de la provincia; quien registra la venta puede informar otro (TARIFA_ENVIO). */
  protected readonly envioPropuesto = proponerEnvio({
    consulta: computed(() => {
      const provincia = this.provinciaEntrega();
      if (!this.conEnvio() || !provincia) return null;
      return { provincia, totalSinEnvio: calcularTicket(this.lineas(), this.reglas(), 0).total };
    }),
    pedir: (consulta) => this.api.propuestaEnvio(consulta),
    aplicar: (importe) => {
      if (this.envio.enabled) this.envio.controls.totalEnvio.setValue(importe);
    },
  });

  // --- Importes --------------------------------------------------------------------------------
  protected readonly totales = computed(() =>
    calcularTicket(this.lineas(), this.reglas(), this.totalEnvio()),
  );
  /** Subtotal de cada línea, por variante. */
  protected readonly subtotales = computed(() => {
    const { subtotales } = this.totales();
    return new Map(this.lineas().map((l, i) => [l.varianteId, subtotales[i] ?? 0]));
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
    if (this.conEnvio()) renglones.push({ etiqueta: 'Envío', valor: formatearArs(t.envio) });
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

  // --- Cobro -----------------------------------------------------------------------------------
  protected readonly opcionesMedio = computed<OpcionSegmentado[]>(() => {
    const medios: MedioPago[] = this.medios.hasValue()
      ? this.medios.value().datos.map((m) => m.nombre)
      : [];
    return medios.map((medio) => ({ valor: medio, etiqueta: NOMBRE_MEDIO[medio] }));
  });
  private readonly medioElegido = signal<MedioPago | null>(null);
  /** Medio de pago de la venta: el elegido o, mientras no se elige, la transferencia. */
  protected readonly medioPago = computed<MedioPago | null>(() => {
    const opciones = this.opcionesMedio().map((o) => o.valor as MedioPago);
    const elegido = this.medioElegido();
    if (elegido && opciones.includes(elegido)) return elegido;
    return opciones.includes('TRANSFERENCIA') ? 'TRANSFERENCIA' : (opciones[0] ?? null);
  });
  protected readonly opcionesComprobante: OpcionSegmentado[] = [
    { valor: 'TICKET', etiqueta: 'Ticket' },
    { valor: 'FACTURA', etiqueta: 'Factura' },
  ];
  protected readonly comprobante = signal<ComprobanteElegido>('TICKET');

  /** La venta registrada que espera su cobro: bloquea la pantalla hasta cobrarla o cancelarla. */
  protected readonly pendiente = signal<VentaDto | null>(null);
  protected readonly bloqueado = computed(() => this.pendiente() !== null);
  protected readonly cobroEnProceso = computed(() => this.pendiente()?.cobroEnProceso === true);
  protected readonly rechazado = signal(false);
  private readonly medioRechazado = signal<MedioPago | null>(null);
  protected readonly enCurso = signal(false);
  protected readonly errorVenta = signal<string | null>(null);
  protected readonly ultima = signal<UltimaVenta | null>(null);

  protected readonly total = computed(() => this.pendiente()?.totalNeto ?? this.totales().total);
  protected readonly textoRegistrar = computed(() => {
    if (this.cobroEnProceso()) return 'Confirmar cobro';
    if (this.pendiente()) return 'Cobrar con otro medio';
    return this.totales().total > 0
      ? `Registrar venta por ${formatearArs(this.totales().total)}`
      : 'Registrar venta';
  });
  protected readonly puedeRegistrar = computed(
    () =>
      this.pendiente() !== null ||
      (this.lineas().length > 0 &&
        this.totales().total > 0 &&
        this.medioPago() !== null &&
        !this.fiscalesIncompletos()),
  );

  protected readonly bajada = computed(() => {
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
    if (productos === 0) return 'La venta no tiene productos.';
    const entrega = this.conEnvio() ? 'envío a domicilio' : 'retiro en el local';
    return `Venta en curso con ${plural(productos, 'producto', 'productos')} y ${plural(unidades, 'unidad', 'unidades')}, con ${entrega}.`;
  });

  // --- Comprador -------------------------------------------------------------------------------
  protected readonly comprador = this.fb.group({
    condicionIva: 'CONSUMIDOR_FINAL' as CondicionIva,
    identificacion: 'NINGUNA' as Identificacion,
    numero: '',
    razonSocial: '',
    domicilio: '',
  });
  private readonly datosComprador = toSignal(this.comprador.valueChanges, {
    initialValue: this.comprador.getRawValue(),
  });
  protected readonly condiciones = Object.entries(NOMBRE_CONDICION_IVA) as [CondicionIva, string][];
  /** La condición lleva factura A: exige CUIT y razón social (RNS-CMP-05). */
  protected readonly exigeDomicilio = computed(() =>
    condicionExigeDomicilio(this.datosComprador().condicionIva),
  );
  protected readonly exigeCuit = computed(() =>
    condicionExigeCuit(this.datosComprador().condicionIva),
  );
  protected readonly identificaciones = computed(() =>
    identificacionesDe(this.datosComprador().condicionIva),
  );
  protected readonly sinIdentificar = computed(
    () => this.datosComprador().identificacion === 'NINGUNA',
  );
  protected readonly etiquetaNombre = computed(() =>
    this.exigeCuit() ? 'Razón social' : 'Nombre o razón social',
  );
  protected readonly errores = signal<ErroresComprador>({});
  protected readonly compradorAbierto = signal(false);

  /** El total supera el importe máximo del ticket: la venta queda pendiente de facturación. */
  protected readonly superaTicket = computed(() => {
    const maximo = this.reglas()?.montoMaximoTicket ?? null;
    return maximo !== null && this.totales().total > maximo;
  });
  /** Desde el importe que fija ARCA, la factura identifica al comprador con su CUIT o su documento. */
  protected readonly requiereIdentificacion = computed(() => {
    const reglas = this.reglas();
    if (!reglas || this.totales().total === 0) return false;
    const seFactura = this.comprobante() === 'FACTURA' || this.superaTicket();
    return seFactura && this.totales().total >= reglas.montoIdentificacionConsumidorFinal;
  });
  /** Los datos del comprador son obligatorios para la venta: no se ofrece quitarlos. */
  protected readonly compradorExigido = computed(
    () => this.comprobante() === 'FACTURA' || this.requiereIdentificacion(),
  );
  protected readonly compradorVisible = computed(
    () => !this.bloqueado() && (this.compradorExigido() || this.compradorAbierto()),
  );

  protected readonly notaComprador = computed(() => {
    if (!this.bloqueado()) return 'El ticket se emite a un consumidor final sin identificar.';
    return this.pendiente()?.receptor?.razonSocial ?? 'Consumidor final sin identificar.';
  });
  /** Pestañas de la pantalla en teléfono. */
  protected readonly secciones = computed<SeccionPagina[]>(() => [
    { id: 'productos', etiqueta: 'Productos', cuenta: this.lineas().length || null },
    {
      id: 'cliente',
      etiqueta: 'Comprador y entrega',
      errores: Object.keys(this.errores()).length,
    },
    { id: 'cobro', etiqueta: 'Cobro' },
  ]);

  constructor() {
    // Con una venta registrada que espera su cobro, la pantalla no admite cambios en sus datos
    effect(() => {
      const opciones = { emitEvent: false };
      if (this.bloqueado()) {
        this.busqueda.disable(opciones);
        this.envio.disable(opciones);
      } else {
        this.busqueda.enable(opciones);
        this.envio.enable(opciones);
      }
    });

    // La factura A va con CUIT: al elegir una condición que la lleva, la identificación pasa a ser el CUIT
    this.comprador.controls.condicionIva.valueChanges
      .pipe(filter(condicionExigeCuit), takeUntilDestroyed())
      .subscribe(() => this.comprador.controls.identificacion.setValue('CUIT'));
    this.comprador.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.errores.set({}));
  }

  // --- Búsqueda --------------------------------------------------------------------------------
  /** Agrega la variante elegida a la venta y deja el buscador listo para la siguiente. */
  protected elegir(variante: VarianteDto): void {
    this.busqueda.reset();
    if (this.bloqueado()) return;
    this.ultima.set(null);
    const lineas = agregarVariante(this.lineas(), variante);
    this.errorVenta.set(lineas ? null : textoDeError('VENTA_PRODUCTO_SIN_PRECIO'));
    if (!lineas) return;
    this.lineas.set(lineas);
    this.consultarPromocion(variante.varianteId);
  }

  /**
   * Consulta la promoción vigente de una línea para su cantidad y su precio. Si la consulta falla, la línea queda como
   * está: la promoción la aplica la API al registrar la venta.
   */
  private consultarPromocion(varianteId: number): void {
    const linea = this.lineas().find((l) => l.varianteId === varianteId);
    if (!linea) return;
    const consulta = { varianteId, cantidad: linea.cantidad, precioUnitario: linea.precioUnitario };
    this.api
      .descuentoVigente(varianteId, linea.cantidad, precioPuntualDe(linea))
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((vigente) => {
        if (vigente) {
          this.lineas.update((lineas) => aplicarPromocion(lineas, consulta, vigente.descuento));
        }
      });
  }

  // --- Líneas ----------------------------------------------------------------------------------
  private cambiarLinea(
    varianteId: number,
    cambios: Partial<Pick<LineaTicket, 'cantidad' | 'precioUnitario'>>,
  ): void {
    this.lineas.update((lineas) =>
      lineas.map((l) => (l.varianteId === varianteId ? { ...l, ...cambios } : l)),
    );
  }

  protected cambiarCantidad(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const cantidad = campo.value.trim() === '' ? NaN : Number(campo.value);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > CANTIDAD_MAXIMA) {
      campo.value = String(linea.cantidad);
      return;
    }
    this.cambiarLinea(linea.varianteId, { cantidad });
    this.consultarPromocion(linea.varianteId);
  }

  /** Precio puntual de la línea (RNS-ROL-01). Un valor que no es un importe válido deja el precio anterior. */
  protected cambiarPrecio(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const precio = leerImporte(campo.value);
    if (precio === null || !(precio > 0) || precio > PRECIO_MAXIMO || !conDosDecimales(precio)) {
      campo.value = formatearImporte(linea.precioUnitario);
      return;
    }
    this.cambiarLinea(linea.varianteId, { precioUnitario: precio });
    campo.value = formatearImporte(precio);
    this.consultarPromocion(linea.varianteId);
  }

  /** Descuento indicado, que reemplaza a la promoción. Con el campo vacío, vuelve a regir la promoción de la línea. */
  protected cambiarDescuento(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    if (campo.value.trim() === '') {
      this.lineas.update((lineas) => indicarDescuento(lineas, linea.varianteId, null));
      campo.value = formatearImporte(linea.promocion?.porcentaje ?? 0);
      return;
    }
    const descuento = leerImporte(campo.value);
    if (descuento === null || descuento > 100 || !conDosDecimales(descuento)) {
      campo.value = formatearImporte(linea.descuento);
      return;
    }
    this.lineas.update((lineas) => indicarDescuento(lineas, linea.varianteId, descuento));
    campo.value = formatearImporte(descuento);
  }

  protected quitar(linea: LineaTicket): void {
    this.lineas.update((lineas) => lineas.filter((l) => l.varianteId !== linea.varianteId));
  }

  // --- Entrega ---------------------------------------------------------------------------------
  protected elegirEntrega(modalidad: string): void {
    this.modalidadElegida.set(modalidad as Modalidad);
    this.errorVenta.set(null);
  }

  /** Texto del error de un campo de la entrega, una vez que se lo recorrió o se intentó registrar la venta. */
  protected errorDe(control: AbstractControl, formato?: string): string | null {
    if (!(control.touched || this.entregaEnviada())) return null;
    if (formato && control.errors?.['pattern']) return formato;
    return textoDeValidacion(control.errors);
  }

  /** Error del tipo o del número de documento del destinatario: se informan los dos o ninguno. */
  protected errorDocumento(campo: 'tipoDocumento' | 'numeroDocumento'): string | null {
    const control = this.entrega.controls[campo];
    const propio = this.errorDe(control);
    if (propio) return propio;
    const falta = this.entrega.errors?.['documentoIncompleto'] === campo;
    return falta && (this.entrega.touched || this.entregaEnviada())
      ? textoDeValidacion({ required: true })
      : null;
  }

  // --- Cobro -----------------------------------------------------------------------------------
  protected elegirMedio(medio: string): void {
    this.medioElegido.set(medio as MedioPago);
  }

  protected elegirComprobante(comprobante: string): void {
    this.comprobante.set(comprobante as ComprobanteElegido);
  }

  protected alternarComprador(): void {
    this.compradorAbierto.update((abierto) => !abierto);
    if (this.compradorAbierto()) this.enfocar('.redes__comprador [formcontrolname="condicionIva"]');
  }

  /** Acción principal: registra la venta, confirma su cobro en proceso o la cobra con otro medio. */
  protected registrar(): void {
    if (this.enCurso() || !this.puedeRegistrar()) return;
    this.errorVenta.set(null);
    const pendiente = this.pendiente();
    if (pendiente) {
      if (pendiente.cobroEnProceso) this.confirmar(pendiente);
      else this.cobrarConOtroMedio(pendiente);
      return;
    }
    if (!this.validarEntrega()) {
      this.paginas().irA('cliente');
      this.enfocar('.redes__entrega .ng-invalid:not(div):not(form)');
      return;
    }
    if (!this.validarComprador()) {
      this.paginas().irA('cliente');
      // El foco va al campo que tiene el error, no al primero del bloque
      this.enfocar(`.redes__comprador [formcontrolname="${campoConError(this.errores())}"]`);
      return;
    }
    this.ultima.set(null);
    this.enCurso.set(true);
    this.api
      .registrar(this.ventaEnCurso())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => this.alRegistrar(venta),
        error: (error: unknown) => this.alFallar(error),
      });
  }

  /** Cancela la venta pendiente de cobro. La pantalla conserva sus datos. */
  protected cancelarVenta(): void {
    const pendiente = this.pendiente();
    if (!pendiente || this.enCurso()) return;
    this.dialogo
      .confirmar({
        titulo: `Cancelar la venta ${pendiente.numero}`,
        mensaje:
          'La venta queda cancelada y no descuenta stock. La pantalla conserva sus productos y su entrega para registrarla nuevamente.',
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
          this.errorVenta.set(null);
          this.pendiente.set(null);
          this.toasts.exito(`Venta ${pendiente.numero} cancelada.`);
        },
        error: (error: unknown) => this.alFallar(error),
      });
  }

  protected abrirComprobante(comprobanteId: number): void {
    window.open(this.api.urlDeComprobante(comprobanteId), '_blank', 'noopener');
  }

  private ventaEnCurso(): VentaAltaDto {
    return {
      canal: 'REDES_SOCIALES',
      medioPago: this.medioPago() ?? 'TRANSFERENCIA',
      lineas: this.lineas().map((l) => ({
        varianteId: l.varianteId,
        cantidad: l.cantidad,
        precioUnitario: precioPuntualDe(l),
        descuentoAplicado: descuentoIndicadoDe(l),
      })),
      totalEnvio: this.totalEnvio(),
      entrega: this.datosDeEntrega(),
      receptor: this.receptor(),
      // La factura en el acto se emite al completar la venta; sin indicarlo, el estado lo propone el sistema
      ...(this.comprobante() === 'FACTURA'
        ? { estadoFacturacion: 'PENDIENTE_FACTURACION' as const }
        : {}),
    };
  }

  private datosDeEntrega(): EntregaDto | null {
    if (!this.conEnvio()) return null;
    const {
      nombreDestinatario,
      telefonoContacto,
      emailDestinatario,
      tipoDocumento,
      numeroDocumento,
      direccion,
    } = this.entrega.getRawValue();
    return {
      nombreDestinatario: nombreDestinatario.trim(),
      telefonoContacto: telefonoContacto.trim() || null,
      emailDestinatario: emailDestinatario.trim() || null,
      tipoDocumento,
      numeroDocumento: numeroDocumento.trim() || null,
      direccion: {
        ...direccion,
        piso: direccion.piso.trim() || null,
        departamento: direccion.departamento.trim() || null,
        codigoPostal: direccion.codigoPostal.trim().toUpperCase(),
        // El validador garantiza la provincia
        provincia: direccion.provincia as Provincia,
      },
    };
  }

  private receptor(): ReceptorDto | null {
    return this.compradorVisible() ? receptorDe(this.comprador.getRawValue()) : null;
  }

  /** Controla el destinatario, la dirección y el costo de un envío. Los mismos controles los repite la API. */
  private validarEntrega(): boolean {
    if (!this.conEnvio()) return true;
    this.entregaEnviada.set(true);
    this.envio.markAllAsTouched();
    return this.envio.valid;
  }

  /** Controla los datos del comprador antes de registrar la venta. Los mismos controles los repite la API. */
  private validarComprador(): boolean {
    if (!this.compradorVisible()) return true;
    const errores = validarComprador(this.comprador.getRawValue(), {
      requiereIdentificacion: this.requiereIdentificacion(),
      textoSinIdentificar: textoDeError('VENTA_RECEPTOR_SIN_IDENTIFICAR'),
      cuitValido: verificadorCuitValido,
    });
    this.errores.set(errores);
    return Object.keys(errores).length === 0;
  }

  private alRegistrar(venta: VentaDto): void {
    this.rechazado.set(false);
    if (venta.estado !== 'PENDIENTE') {
      this.finalizar(venta);
      return;
    }
    this.pendiente.set(venta);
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
          this.pendiente.set(actual);
          this.enCurso.set(false);
        },
        error: (error: unknown) => {
          if (codigoDe(error) !== 'VENTA_COBRO_RECHAZADO') {
            this.alFallar(error);
            return;
          }
          this.pendiente.set({ ...venta, cobroEnProceso: false });
          this.alRechazar();
          this.enCurso.set(false);
        },
      });
  }

  /** Cobro rechazado: recuerda el medio rechazado y propone otro medio de pago. */
  private alRechazar(): void {
    const rechazado = this.medioPago();
    this.medioRechazado.set(rechazado);
    const otro = this.opcionesMedio().find((opcion) => opcion.valor !== rechazado);
    if (otro) this.medioElegido.set(otro.valor as MedioPago);
    this.rechazado.set(true);
  }

  private cobrarConOtroMedio(venta: VentaDto): void {
    const medioPago = this.medioPago();
    if (!medioPago) return;
    this.enCurso.set(true);
    this.api
      .cambiarMedioPago(venta.id, medioPago)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (actual) => this.alRegistrar(actual),
        error: (error: unknown) => this.alFallar(error),
      });
  }

  /** La venta quedó cobrada: emite la factura si se eligió, ofrece el comprobante y deja la pantalla vacía. */
  private finalizar(venta: VentaDto): void {
    const cerrar = (factura: ComprobanteDto | null, errorFactura: string | null) => {
      const ticket = venta.comprobantes.find((c) => c.tipo === 'TICKET');
      this.ultima.set({
        id: venta.id,
        numero: venta.numero,
        total: venta.totalNeto,
        conEnvio: venta.entrega !== null,
        comprobanteId: factura?.id ?? ticket?.id ?? null,
        errorFactura,
        facturaPendiente: factura?.tipoAutorizacion === 'SIN_AUTORIZACION',
      });
      this.toasts.exito(`Venta ${venta.numero} registrada.`);
      this.pendiente.set(null);
      this.reiniciar();
      this.rechazado.set(false);
      this.enCurso.set(false);
      this.paginas().irA('productos');
      this.enfocar('app-selector-referencia input');
    };
    if (this.comprobante() !== 'FACTURA') {
      cerrar(null, null);
      return;
    }
    this.api
      .facturar(venta.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (factura) => cerrar(factura, null),
        error: (error: unknown) =>
          cerrar(
            null,
            textoDeErrorConDetalle(
              codigoDe(error),
              error instanceof ApiError ? error.detalle : null,
            ),
          ),
      });
  }

  /** Deja la pantalla lista para la venta siguiente. */
  private reiniciar(): void {
    this.lineas.set([]);
    this.modalidadElegida.set('RETIRO');
    this.envio.reset();
    this.envioPropuesto.editado.set(false);
    this.entregaEnviada.set(false);
    this.medioElegido.set(null);
    this.comprobante.set('TICKET');
    this.comprador.reset();
    this.compradorAbierto.set(false);
    this.errores.set({});
  }

  /** Muestra el error de la operación; si apunta a un dato de la entrega o del comprador, lo marca en su campo. */
  private alFallar(error: unknown): void {
    this.enCurso.set(false);
    const errores = erroresDeReceptor(error instanceof ApiError ? error.campos : undefined);
    if (Object.keys(errores).length > 0) {
      this.compradorAbierto.set(true);
      this.paginas().irA('cliente');
      this.errores.set(errores);
    }
    if (codigoDe(error) === 'VALIDACION' && applyServerErrors(this.envio, error)) {
      this.paginas().irA('cliente');
      this.enfocar('.redes__entrega .ng-invalid:not(div):not(form)');
    }
    this.errorVenta.set(textoDeError(codigoDe(error)));
  }

  /** Enfoca el primer control que coincide, cuando la plantilla ya refleja el estado nuevo. */
  private enfocar(selector: string): void {
    setTimeout(() => this.elemento.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
}
