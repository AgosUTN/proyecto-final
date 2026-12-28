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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MedioPago, NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ImportePipe, formatearImporte, leerImporte } from '@core/formatters/importe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import {
  CANTIDAD_MAXIMA,
  PRECIO_MAXIMO,
  AVISO_PENDIENTES,
  LineaTicket,
  agregarVariante,
  calcularTicket,
  conDosDecimales,
  textoDeStock,
  usaPendientes,
} from '@core/ventas/ticket';
import { ayudaDeEnvio, proponerEnvio } from '@core/ventas/envio';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import {
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  Campo,
  CeldaTabla,
  ColumnaTabla,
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
  Skeleton,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  CuotaPactada,
  aCentavos,
  cuotaSegunPlazo,
  diaDeHoy,
  importeACredito,
  sumaDeCuotas,
  sumarDias,
} from '../data-access/cuotas';
import { ClienteMayoristaDetalleDto } from '../data-access/models/cliente-mayorista-detalle.dto';
import {
  CuentaCorrienteDto,
  DatosFiscalesDto,
  MedioPagoDto,
  VarianteDto,
} from '../data-access/models/ventas-mayoristas.dto';
import { VentasMayoristasApi } from '../data-access/ventas-mayoristas.api';
import { fuenteVariantes } from '../data-access/referencias';

/** Cantidad máxima de cuotas de una venta, la misma que valida la API. */
const CUOTAS_MAXIMAS = 36;

/** Días entre cuotas que se proponen a un cliente que paga de contado. */
const DIAS_ENTRE_CUOTAS = 30;

/** Fila de la tabla de cuotas: la cuota y su posición. */
interface FilaCuota extends CuotaPactada {
  indice: number;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function plural(n: number, singular: string, enPlural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${enPlural}`;
}

/**
 * Venta a un cliente mayorista (CUU7.4; patrón Punto de venta, mockups 50 a 54, sobre la disposición del Detalle). En
 * la columna principal, las líneas con sus precios específicos (RNS-VENTA-09) y las cuotas pactadas (RNS-CUO-08); en la
 * lateral, el crédito del cliente y las condiciones de la venta. Sin cuotas pactadas, la API genera una por el total
 * con el plazo de pago del cliente. La venta queda completada al registrarla.
 */
@Component({
  selector: 'app-venta-mayorista-page',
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
    Boton,
    Icono,
    Segmentado,
    Alerta,
    Totales,
    EstadoVacio,
    Skeleton,
    ArsPipe,
    ImportePipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './venta-mayorista-page.html',
  styleUrl: './venta-mayorista-page.scss',
})
export default class VentaMayoristaPage {
  private readonly api = inject(VentasMayoristasApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Identificador del cliente, tomado de la ruta. */
  readonly id = input.required<string>();

  // --- Cliente y datos del negocio -------------------------------------------------------------
  protected readonly cuenta = httpResource<Respuesta<CuentaCorrienteDto>>(() =>
    this.api.cuentaCorrienteUrl(Number(this.id())),
  );
  protected readonly cliente = computed(() =>
    this.cuenta.hasValue() ? this.cuenta.value().datos : null,
  );
  protected readonly inexistente = computed(
    () => codigoDe(this.cuenta.error()) === 'NO_ENCONTRADO',
  );
  protected readonly errorCarga = computed(() =>
    this.cuenta.error() ? textoDeError(codigoDe(this.cuenta.error())) : null,
  );
  /** Motivo por el que el cliente no registra ventas (RNS-CLI-05 y decisiones de implementación). */
  protected readonly impedimento = computed(() => {
    const c = this.cliente();
    if (!c) return null;
    if (!c.activo) return 'El cliente mayorista está inactivo.';
    if (c.suspendido) return textoDeError('VENTA_CLIENTE_SUSPENDIDO');
    if (c.condicionIva === null) return textoDeError('VENTA_CLIENTE_SIN_CONDICION_IVA');
    return null;
  });

  protected readonly fiscales = httpResource<Respuesta<DatosFiscalesDto>>(
    () => this.api.datosFiscalesUrl,
  );
  private readonly medios = httpResource<Paginado<MedioPagoDto>>(() => this.api.mediosPagoUrl());
  private readonly reglas = computed(() =>
    this.fiscales.hasValue() ? this.fiscales.value().datos : null,
  );
  protected readonly fiscalesIncompletos = computed(() => this.reglas()?.completos === false);

  protected readonly bajada = computed(() => {
    const c = this.cliente();
    if (!c) return null;
    return c.limiteCredito === 0
      ? `Venta a ${c.razonSocial}, que no opera a crédito.`
      : `Venta a ${c.razonSocial}, con un crédito disponible de ${formatearArs(c.creditoDisponible)}.`;
  });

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

  /** Costo de envío de la venta (RNS-VENTA-15): lo propone la tarifa de la provincia de entrega y se puede cambiar. */
  protected readonly envio = signal(0);
  private readonly datosCliente = httpResource<Respuesta<ClienteMayoristaDetalleDto>>(() =>
    this.api.clienteUrl(Number(this.id())),
  );
  private readonly envioPropuesto = proponerEnvio({
    consulta: computed(() => {
      const provincia = this.datosCliente.hasValue()
        ? this.datosCliente.value().datos.direccionEntrega.provincia
        : null;
      if (!provincia) return null;
      return { provincia, totalSinEnvio: calcularTicket(this.lineas(), this.reglas(), 0).total };
    }),
    pedir: (consulta) => this.api.propuestaEnvio(consulta),
    aplicar: (importe) => this.envio.set(importe),
  });
  protected readonly ayudaEnvio = computed(() => {
    const propuesta = this.envioPropuesto.propuesta();
    const sinDescuentos = 'No lleva descuentos.';
    return propuesta
      ? `${ayudaDeEnvio(propuesta, this.envioPropuesto.editado())} ${sinDescuentos}`
      : `Se informa a mano. ${sinDescuentos}`;
  });
  protected readonly totales = computed(() =>
    calcularTicket(this.lineas(), this.reglas(), this.envio()),
  );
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
    if (t.envio > 0) renglones.push({ etiqueta: 'Envío', valor: formatearArs(t.envio) });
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

  // --- Medio de pago ---------------------------------------------------------------------------
  /** La venta mayorista no admite un medio que requiere procesamiento (decisiones de implementación, VENTA). */
  protected readonly opcionesMedio = computed<OpcionSegmentado[]>(() => {
    const medios: MedioPago[] = this.medios.hasValue()
      ? this.medios
          .value()
          .datos.filter((m) => !m.requiereProcesamiento)
          .map((m) => m.nombre)
      : [];
    return medios.map((medio) => ({ valor: medio, etiqueta: NOMBRE_MEDIO[medio] }));
  });
  private readonly medioElegido = signal<MedioPago | null>(null);
  protected readonly medioPago = computed<MedioPago | null>(() => {
    const opciones = this.opcionesMedio().map((o) => o.valor as MedioPago);
    const elegido = this.medioElegido();
    if (elegido && opciones.includes(elegido)) return elegido;
    return opciones.includes('TRANSFERENCIA') ? 'TRANSFERENCIA' : (opciones[0] ?? null);
  });

  // --- Cuotas (RNS-CUO-08) ---------------------------------------------------------------------
  /** Cuotas pactadas con el cliente. `null`: una cuota por el total con su plazo de pago. */
  protected readonly pactadas = signal<CuotaPactada[] | null>(null);
  private readonly cuotaPorDefecto = computed(() =>
    cuotaSegunPlazo(this.totales().total, this.cliente()?.plazoPagoDefault ?? 0),
  );
  protected readonly cuotas = computed<FilaCuota[]>(() =>
    (this.pactadas() ?? [this.cuotaPorDefecto()]).map((cuota, indice) => ({ ...cuota, indice })),
  );
  protected readonly columnasCuotas: ColumnaTabla<FilaCuota>[] = [
    { clave: 'numero', encabezado: 'Cuota', principal: true },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
    { clave: 'vencimiento', encabezado: 'Vencimiento' },
    { clave: 'cobro', encabezado: 'Cobro' },
  ];
  protected readonly claveCuota = (cuota: FilaCuota) => cuota.indice;
  protected readonly hoy = diaDeHoy();
  protected readonly admiteOtraCuota = computed(
    () => (this.pactadas()?.length ?? 0) < CUOTAS_MAXIMAS,
  );
  /** Diferencia entre el total de la venta y la suma de las cuotas pactadas, en pesos. */
  protected readonly diferencia = computed(() => {
    const pactadas = this.pactadas();
    if (!pactadas) return 0;
    return (aCentavos(this.totales().total) - aCentavos(sumaDeCuotas(pactadas))) / 100;
  });
  protected readonly resumenCuotas = computed(() => {
    const plazo = this.cliente()?.plazoPagoDefault ?? 0;
    if (this.pactadas()) return plural(this.cuotas().length, 'cuota pactada', 'cuotas pactadas');
    return plazo === 0
      ? 'Pago de contado, según el plazo del cliente'
      : `Una cuota a ${plural(plazo, 'día', 'días')}, según el plazo del cliente`;
  });
  protected readonly errorCuotas = signal<string | null>(null);
  /** Pestaña visible en teléfono. */
  protected readonly seccion = signal<string | null>(null);
  protected readonly secciones = computed<SeccionPagina[]>(() => [
    { id: 'productos', etiqueta: 'Productos', cuenta: this.lineas().length || null },
    {
      id: 'cuotas',
      etiqueta: 'Cuotas',
      cuenta: this.cuotas().length || null,
      errores: this.errorCuotas() ? 1 : 0,
    },
    { id: 'venta', etiqueta: 'Venta' },
  ]);

  // --- Crédito (RNS-CLI-03) --------------------------------------------------------------------
  protected readonly aCredito = computed(() => importeACredito(this.cuotas()));
  /** Crédito que conserva el cliente después de la venta; negativo si la venta lo supera. */
  protected readonly creditoRestante = computed(() => {
    const c = this.cliente();
    if (!c) return 0;
    return (aCentavos(c.limiteCredito) - aCentavos(c.deuda) - aCentavos(this.aCredito())) / 100;
  });
  protected readonly excede = computed(() => this.aCredito() > 0 && this.creditoRestante() < 0);
  protected readonly excedente = computed(() => -this.creditoRestante());
  protected readonly autoriza = signal(false);

  // --- Registro --------------------------------------------------------------------------------
  protected readonly enCurso = signal(false);
  protected readonly errorVenta = signal<string | null>(null);
  protected readonly puedeRegistrar = computed(
    () =>
      this.lineas().length > 0 &&
      this.totales().total > 0 &&
      this.medioPago() !== null &&
      !this.fiscalesIncompletos(),
  );
  protected readonly textoRegistrar = computed(() =>
    this.totales().total > 0
      ? `Registrar venta por ${formatearArs(this.totales().total)}`
      : 'Registrar venta',
  );

  // --- Búsqueda --------------------------------------------------------------------------------
  /** Agrega la variante elegida a la venta y deja el buscador listo para la siguiente. */
  protected elegir(variante: VarianteDto): void {
    this.busqueda.reset();
    const lineas = agregarVariante(this.lineas(), variante);
    this.errorVenta.set(lineas ? null : textoDeError('VENTA_PRODUCTO_SIN_PRECIO'));
    if (lineas) this.lineas.set(lineas);
  }

  // --- Líneas ----------------------------------------------------------------------------------
  private cambiarLinea(
    varianteId: number,
    cambios: Partial<Pick<LineaTicket, 'cantidad' | 'precioUnitario' | 'descuento'>>,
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
  }

  /** Precio específico del cliente (RNS-VENTA-09). Un valor que no es un importe válido deja el precio anterior. */
  protected cambiarPrecio(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const precio = leerImporte(campo.value);
    if (precio === null || !(precio > 0) || precio > PRECIO_MAXIMO || !conDosDecimales(precio)) {
      campo.value = formatearImporte(linea.precioUnitario);
      return;
    }
    this.cambiarLinea(linea.varianteId, { precioUnitario: precio });
    campo.value = formatearImporte(precio);
  }

  protected cambiarDescuento(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const descuento = campo.value.trim() === '' ? 0 : leerImporte(campo.value);
    if (descuento === null || descuento > 100 || !conDosDecimales(descuento)) {
      campo.value = formatearImporte(linea.descuento);
      return;
    }
    this.cambiarLinea(linea.varianteId, { descuento });
    campo.value = formatearImporte(descuento);
  }

  protected quitar(linea: LineaTicket): void {
    this.lineas.update((lineas) => lineas.filter((l) => l.varianteId !== linea.varianteId));
  }

  protected cambiarEnvio(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const envio = campo.value.trim() === '' ? 0 : leerImporte(campo.value);
    if (envio === null || envio > PRECIO_MAXIMO || !conDosDecimales(envio)) {
      campo.value = formatearImporte(this.envio());
      return;
    }
    if (envio !== this.envio()) this.envioPropuesto.editado.set(true);
    this.envio.set(envio);
    campo.value = formatearImporte(envio);
  }

  protected elegirMedio(medio: string): void {
    this.medioElegido.set(medio as MedioPago);
  }

  // --- Cuotas ----------------------------------------------------------------------------------
  /** Pasa a pactar las cuotas a mano, a partir de la que propone el plazo del cliente. */
  protected pactar(): void {
    this.pactadas.set([this.cuotaPorDefecto()]);
    this.errorCuotas.set(null);
  }

  /** Vuelve a la cuota única con el plazo de pago del cliente. */
  protected restablecer(): void {
    this.pactadas.set(null);
    this.errorCuotas.set(null);
  }

  /** Agrega una cuota por el importe que falta pactar, a un plazo de la anterior. */
  protected agregarCuota(): void {
    const pactadas = this.pactadas();
    if (!pactadas || !this.admiteOtraCuota()) return;
    const ultima = pactadas[pactadas.length - 1];
    const dias = this.cliente()?.plazoPagoDefault || DIAS_ENTRE_CUOTAS;
    this.pactadas.set([
      ...pactadas,
      {
        importe: Math.max(this.diferencia(), 0),
        fechaVencimiento: sumarDias(ultima?.fechaVencimiento || this.hoy, dias),
        pagada: false,
      },
    ]);
    this.errorCuotas.set(null);
  }

  protected quitarCuota(cuota: FilaCuota): void {
    this.pactadas.update((pactadas) => pactadas?.filter((_, i) => i !== cuota.indice) ?? null);
    this.errorCuotas.set(null);
  }

  private cambiarCuota(indice: number, cambios: Partial<CuotaPactada>): void {
    this.pactadas.update(
      (pactadas) => pactadas?.map((c, i) => (i === indice ? { ...c, ...cambios } : c)) ?? null,
    );
    this.errorCuotas.set(null);
  }

  protected cambiarImporte(cuota: FilaCuota, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const importe = leerImporte(campo.value);
    if (
      importe === null ||
      !(importe > 0) ||
      importe > PRECIO_MAXIMO ||
      !conDosDecimales(importe)
    ) {
      campo.value = formatearImporte(cuota.importe);
      return;
    }
    this.cambiarCuota(cuota.indice, { importe });
    campo.value = formatearImporte(importe);
  }

  protected cambiarVencimiento(cuota: FilaCuota, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    if (!campo.value) {
      campo.value = cuota.fechaVencimiento;
      return;
    }
    this.cambiarCuota(cuota.indice, { fechaVencimiento: campo.value });
  }

  protected alternarCobro(cuota: FilaCuota, evento: Event): void {
    this.cambiarCuota(cuota.indice, { pagada: (evento.target as HTMLInputElement).checked });
  }

  protected alternarAutorizacion(evento: Event): void {
    this.autoriza.set((evento.target as HTMLInputElement).checked);
    this.errorVenta.set(null);
  }

  // --- Registro --------------------------------------------------------------------------------
  /** Controla las cuotas pactadas antes de registrar la venta. Los mismos controles los repite la API. */
  private validarCuotas(): boolean {
    const pactadas = this.pactadas();
    if (!pactadas) return true;
    let error: string | null = null;
    if (pactadas.length === 0) error = 'La venta requiere al menos una cuota.';
    else if (pactadas.some((c) => !(c.importe > 0))) {
      error = 'El importe de cada cuota debe ser mayor que cero.';
    } else if (this.diferencia() !== 0) error = textoDeError('VENTA_CUOTAS_NO_COINCIDEN');
    else if (
      pactadas.some(
        (c, i) =>
          c.fechaVencimiento < this.hoy ||
          (i > 0 && c.fechaVencimiento < pactadas[i - 1].fechaVencimiento),
      )
    ) {
      error = textoDeError('VENTA_VENCIMIENTO_INVALIDO');
    }
    this.errorCuotas.set(error);
    return error === null;
  }

  protected registrar(): void {
    const cliente = this.cliente();
    const medioPago = this.medioPago();
    if (!cliente || !medioPago || this.enCurso() || !this.puedeRegistrar()) return;
    this.errorVenta.set(null);
    if (!this.validarCuotas()) {
      this.seccion.set('cuotas');
      return;
    }
    // RNS-CLI-03: superar el límite de crédito requiere una autorización expresa
    if (this.excede() && !this.autoriza()) {
      this.errorVenta.set(textoDeError('VENTA_LIMITE_DE_CREDITO_SUPERADO'));
      return;
    }
    this.enCurso.set(true);
    this.api
      .registrar({
        clienteMayoristaId: cliente.clienteMayoristaId,
        medioPago,
        lineas: this.lineas().map((l) => ({
          varianteId: l.varianteId,
          cantidad: l.cantidad,
          precioUnitario: l.precioUnitario === l.precioLista ? null : l.precioUnitario,
          descuentoAplicado: l.descuento,
        })),
        totalEnvio: this.envio(),
        cuotas: this.pactadas(),
        autorizaExcesoCredito: this.excede() && this.autoriza(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => {
          this.toasts.exito(`Venta ${venta.numero} registrada.`);
          void this.router.navigate(['/ventas/mayoristas', cliente.clienteMayoristaId]);
        },
        error: (error: unknown) => {
          this.enCurso.set(false);
          const campos = error instanceof ApiError ? Object.keys(error.campos ?? {}) : [];
          const texto = textoDeError(codigoDe(error));
          if (campos.some((campo) => campo.startsWith('cuotas'))) {
            this.errorCuotas.set(texto);
            this.seccion.set('cuotas');
          } else this.errorVenta.set(texto);
          // La situación del cliente pudo cambiar desde que se abrió la pantalla
          this.cuenta.reload();
        },
      });
  }
}
