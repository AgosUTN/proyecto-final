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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import {
  NOMBRE_FORMA_REINTEGRO,
  NOMBRE_MOTIVO_NOTA,
  NOMBRE_TIPO_DOCUMENTO,
} from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { CuitPipe } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  OpcionSegmentado,
  Panel,
  RenglonTotal,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  Segmentado,
  Skeleton,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  AcreditacionDto,
  FormaReintegro,
  MotivoNota,
  NotaCreditoAltaDto,
} from '../data-access/models/ventas.dto';
import {
  Devolucion,
  LineaAcreditable,
  alStockPropuesto,
  aplicarACuotas,
  importeDevuelto,
  importesDeAjuste,
  importesDeDevolucion,
  porDevolver,
} from '../data-access/nota-credito';
import { VentasApi } from '../data-access/ventas.api';

type Clase = NotaCreditoAltaDto['clase'];

/** Motivos de cada clase de nota, en el orden en que se ofrecen. */
const MOTIVOS: Record<Clase, MotivoNota[]> = {
  DEVOLUCION: [
    'CAMBIO_OPINION',
    'DEFECTO_FABRICACION',
    'PRODUCTO_EQUIVOCADO',
    'DANADO_EN_ENVIO',
    'OTRO',
  ],
  AJUSTE: ['DESCUENTO', 'BONIFICACION', 'DIFERENCIA_PRECIO', 'OTRO'],
};

/** Por qué la venta no admite una nota de crédito, y qué corresponde hacer. */
const IMPEDIMENTO: Record<NonNullable<AcreditacionDto['motivo']>, string> = {
  VENTA_NO_ADMITE:
    'Se emiten notas de crédito de las ventas completadas o entregadas. La venta cancelada ya tiene la suya por el total.',
  SIN_FACTURA:
    'La venta está pendiente de facturación. Corresponde emitir antes la factura, que es el comprobante que se acredita.',
  FACTURA_PENDIENTE:
    'La factura está pendiente de autorización de ARCA. La nota de crédito se emite cuando esté autorizada.',
  SIN_SALDO: 'Las notas de crédito emitidas ya acreditan el total del comprobante.',
};

const AYUDA_REINTEGRO: Record<FormaReintegro, string> = {
  DINERO_EFECTIVO: 'El importe se entrega al cliente al emitir la nota.',
  TRANSFERENCIA_BANCARIA: 'La transferencia se realiza al emitir la nota.',
  REINTEGRO_PROCESADOR:
    'El procesador de pagos reintegra el importe a la tarjeta con la que se pagó.',
  TIENDA_ONLINE: 'La venta se cobró en la tienda online. El reintegro se realiza desde Tiendanube.',
};

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Nota de crédito parcial de una venta (mockups 175 a 188): por los productos que devuelve el cliente, con las unidades
 * que vuelven al stock, o por un descuento o ajuste. Muestra el saldo que resulta del comprobante y cómo se devuelve el
 * importe o, en una venta mayorista, las cuotas que descuenta.
 */
@Component({
  selector: 'app-nota-credito-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    Tabla,
    CeldaTabla,
    Segmentado,
    SeccionesPagina,
    SeccionDePagina,
    Totales,
    Alerta,
    Boton,
    Campo,
    InputCampo,
    InputImporte,
    BarraAcciones,
    EstadoVacio,
    Skeleton,
    ArsPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nota-credito-page.html',
  styleUrl: './nota-credito-page.scss',
})
export default class NotaCreditoPage {
  private readonly api = inject(VentasApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Identificador de la venta, tomado de la ruta. */
  readonly id = input.required<string>();

  protected readonly recurso = httpResource<Respuesta<AcreditacionDto>>(() =>
    this.api.acreditacionUrl(Number(this.id())),
  );
  protected readonly datos = computed(() =>
    this.recurso.hasValue() ? this.recurso.value().datos : null,
  );
  protected readonly inexistente = computed(
    () => codigoDe(this.recurso.error()) === 'NO_ENCONTRADO',
  );
  protected readonly errorCarga = computed(() =>
    this.recurso.error() ? textoDeError(codigoDe(this.recurso.error())) : null,
  );
  protected readonly impedimento = computed(() => {
    const motivo = this.datos()?.motivo;
    return motivo ? IMPEDIMENTO[motivo] : null;
  });

  protected readonly titulo = computed(() => {
    const datos = this.datos();
    return datos ? `Nota de crédito de la venta ${datos.venta}` : 'Nota de crédito';
  });
  protected readonly bajada = computed(() => {
    const c = this.datos()?.comprobante;
    if (!c) return null;
    const fecha = new FechaPipe().transform(c.fechaEmision);
    const identificacion = c.cuitReceptor
      ? `CUIT ${new CuitPipe().transform(c.cuitReceptor)}`
      : c.tipoDocumentoReceptor && c.numeroDocumentoReceptor
        ? `${NOMBRE_TIPO_DOCUMENTO[c.tipoDocumentoReceptor]} ${c.numeroDocumentoReceptor}`
        : null;
    const receptor =
      [c.razonSocialReceptor, identificacion].filter(Boolean).join(', ') || 'consumidor final';
    const articulo = c.tipo === 'FACTURA' ? 'la' : 'el';
    return `Sobre ${articulo} ${c.denominacion} del ${fecha}, por ${formatearArs(c.importeTotal)}. Receptor: ${receptor}.`;
  });

  // --- Clase de nota ---------------------------------------------------------------------------
  protected readonly clases: OpcionSegmentado<Clase>[] = [
    { valor: 'DEVOLUCION', etiqueta: 'Devolución de productos' },
    { valor: 'AJUSTE', etiqueta: 'Descuento o ajuste' },
  ];
  protected readonly clase = signal<Clase>('DEVOLUCION');
  protected readonly esDevolucion = computed(() => this.clase() === 'DEVOLUCION');

  protected elegirClase(clase: string): void {
    this.clase.set(clase as Clase);
    // Los motivos dependen de la clase de nota; el detalle escrito se conserva
    this.form.controls.motivo.setValue('');
    this.form.controls.motivo.markAsUntouched();
    this.enviado.set(false);
    this.error.set(null);
  }

  protected readonly motivos = computed(() =>
    MOTIVOS[this.clase()].map((motivo) => [motivo, NOMBRE_MOTIVO_NOTA[motivo]] as const),
  );
  protected readonly form = this.fb.group({
    motivo: this.fb.control<MotivoNota | ''>('', Validators.required),
    detalle: this.fb.control('', Validators.maxLength(255)),
    importe: this.fb.control<number | null>(null, [Validators.min(0.01), maxDecimales(2)]),
  });
  private readonly valores = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly motivo = computed(() => this.valores().motivo ?? '');
  /** «Otro» no informa el motivo por sí solo, y un ajuste explica siempre qué corrige. */
  protected readonly exigeDetalle = computed(
    () => !this.esDevolucion() || this.motivo() === 'OTRO',
  );

  // --- Productos devueltos ---------------------------------------------------------------------
  protected readonly columnas: ColumnaTabla<LineaAcreditable>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'facturado', encabezado: 'Facturado', alinear: 'fin' },
    { clave: 'devueltas', encabezado: 'Devueltas', alinear: 'fin' },
    { clave: 'stock', encabezado: 'Vuelven al stock', alinear: 'fin' },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
  ];
  protected readonly claveLinea = (l: LineaAcreditable) => l.lineaVentaId;
  protected readonly lineas = computed(() => this.datos()?.lineas ?? []);
  private readonly cargadas = signal<ReadonlyMap<number, Devolucion>>(new Map());
  protected readonly porDevolver = porDevolver;

  private readonly unidades = computed(
    () => new Map([...this.cargadas()].map(([id, { cantidad }]) => [id, cantidad])),
  );
  protected readonly totalUnidades = computed(() =>
    [...this.unidades().values()].reduce((suma, cantidad) => suma + cantidad, 0),
  );
  protected readonly resumenUnidades = computed(() => {
    const unidades = this.totalUnidades();
    if (unidades === 0) return 'Sin unidades devueltas';
    return unidades === 1 ? '1 unidad devuelta' : `${unidades} unidades devueltas`;
  });

  protected atributosDe(linea: LineaAcreditable): string {
    return [linea.color, linea.material, linea.tamanio].filter(Boolean).join(' · ');
  }
  protected facturado(linea: LineaAcreditable): string {
    const unitario = Math.round((linea.importe * 100) / linea.cantidad) / 100;
    return `${linea.cantidad} × ${formatearArs(unitario)}`;
  }
  protected devueltasDe(linea: LineaAcreditable): number {
    return this.unidades().get(linea.lineaVentaId) ?? 0;
  }
  protected alStockDe(linea: LineaAcreditable): number {
    const { cantidad, alStock } = this.cargadas().get(linea.lineaVentaId) ?? {
      cantidad: 0,
      alStock: null,
    };
    return Math.min(alStock ?? alStockPropuesto(cantidad, this.motivo()), cantidad);
  }
  protected importeDe(linea: LineaAcreditable): number {
    return importeDevuelto(linea, this.devueltasDe(linea));
  }

  /** Una cantidad que no es válida deja la anterior. */
  protected cambiarDevueltas(linea: LineaAcreditable, evento: Event): void {
    const cantidad = this.leerUnidades(evento, porDevolver(linea), this.devueltasDe(linea));
    if (cantidad === null) return;
    const alStock = this.cargadas().get(linea.lineaVentaId)?.alStock ?? null;
    // Al cambiar las unidades devueltas se proponen de nuevo las que vuelven al stock, salvo que se hayan indicado
    this.cargar(linea, { cantidad, alStock: cantidad === 0 ? null : alStock });
  }
  protected cambiarAlStock(linea: LineaAcreditable, evento: Event): void {
    const cantidad = this.devueltasDe(linea);
    const alStock = this.leerUnidades(evento, cantidad, this.alStockDe(linea));
    if (alStock !== null) this.cargar(linea, { cantidad, alStock });
  }
  private cargar(linea: LineaAcreditable, devolucion: Devolucion): void {
    this.cargadas.update((cargadas) => new Map(cargadas).set(linea.lineaVentaId, devolucion));
    this.error.set(null);
  }
  private leerUnidades(evento: Event, maximo: number, anterior: number): number | null {
    const campo = evento.target as HTMLInputElement;
    const cantidad = campo.value.trim() === '' ? 0 : Number(campo.value);
    if (Number.isInteger(cantidad) && cantidad >= 0 && cantidad <= maximo) {
      campo.value = String(cantidad);
      return cantidad;
    }
    campo.value = String(anterior);
    return null;
  }

  // --- Envío -----------------------------------------------------------------------------------
  protected readonly envio = computed(() => {
    const envio = this.datos()?.envio;
    return envio && envio.importe > 0 && envio.acreditado === 0 ? envio : null;
  });
  private readonly envioIndicado = signal<boolean | null>(null);
  /** El arrepentimiento de una venta a distancia incluye el envío (Ley 24.240, artículo 34). */
  private readonly correspondeEnvio = computed(
    () => !!this.datos()?.arrepentimiento?.vigente && this.motivo() === 'CAMBIO_OPINION',
  );
  protected readonly acreditaEnvio = computed(
    () => !!this.envio() && (this.envioIndicado() ?? this.correspondeEnvio()),
  );
  protected readonly notaEnvio = computed(() => {
    const plazo = this.datos()?.arrepentimiento;
    if (!plazo?.vigente || !this.correspondeEnvio()) return null;
    const hasta = plazo.hasta
      ? `hasta el ${new FechaPipe().transform(plazo.hasta)}`
      : `durante ${plazo.dias} días desde la entrega`;
    return `La venta admite arrepentimiento ${hasta} y corresponde acreditarlo.`;
  });
  protected alternarEnvio(evento: Event): void {
    this.envioIndicado.set((evento.target as HTMLInputElement).checked);
  }

  // --- Importes --------------------------------------------------------------------------------
  protected readonly importes = computed(() => {
    const datos = this.datos();
    if (!datos) return null;
    return this.esDevolucion()
      ? importesDeDevolucion(datos, this.unidades(), this.acreditaEnvio())
      : importesDeAjuste(datos, this.valores().importe ?? 0);
  });
  protected readonly total = computed(() => this.importes()?.total ?? 0);

  protected readonly tituloImporte = computed(() => {
    const letra = this.datos()?.comprobante?.letra;
    return letra && letra !== 'NO_APLICA' ? `Nota de crédito ${letra}` : 'Nota de crédito';
  });
  /** Solo la letra A discrimina el IVA. */
  private readonly discriminaIva = computed(() => this.datos()?.comprobante?.letra === 'A');
  private readonly totalIva = computed(() =>
    (this.importes()?.iva ?? []).reduce((suma, { importe }) => suma + importe, 0),
  );
  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const importes = this.importes();
    if (!importes) return [];
    if (this.discriminaIva()) {
      const neto = Math.round((importes.total - this.totalIva()) * 100) / 100;
      return [
        { etiqueta: 'Importe neto', valor: formatearArs(neto) },
        ...importes.iva.map(({ alicuota, importe }) => ({
          etiqueta: alicuota > 0 ? `IVA ${new PorcentajePipe().transform(alicuota)}` : 'IVA',
          valor: formatearArs(importe),
        })),
      ];
    }
    if (!this.esDevolucion()) {
      const motivo = this.motivo();
      const etiqueta = motivo && motivo !== 'OTRO' ? NOMBRE_MOTIVO_NOTA[motivo] : 'Ajuste';
      return [{ etiqueta, valor: formatearArs(importes.total) }];
    }
    const renglones = [{ etiqueta: 'Productos', valor: formatearArs(importes.productos) }];
    if (importes.envio > 0)
      renglones.push({ etiqueta: 'Envío', valor: formatearArs(importes.envio) });
    const excedente =
      Math.round((importes.productos + importes.envio - importes.total) * 100) / 100;
    if (excedente > 0)
      renglones.push({ etiqueta: 'Acreditado antes', valor: formatearArs(-excedente) });
    return renglones;
  });
  protected readonly notaIva = computed(() =>
    this.discriminaIva() || this.totalIva() === 0
      ? null
      : `IVA contenido: ${formatearArs(Math.round(this.totalIva() * 100) / 100)}`,
  );
  protected readonly acreditadoAntes = computed(() => {
    const datos = this.datos();
    if (!datos?.comprobante) return 0;
    return Math.round((datos.comprobante.importeTotal - datos.saldo) * 100) / 100;
  });
  protected readonly saldoResultante = computed(
    () => Math.round(((this.datos()?.saldo ?? 0) - this.total()) * 100) / 100,
  );

  // --- Cuenta corriente y reintegro ------------------------------------------------------------
  protected readonly cuotas = computed(() => this.datos()?.cuotasPendientes ?? []);
  private readonly aplicacion = computed(() => aplicarACuotas(this.cuotas(), this.total()));
  protected readonly descuentos = computed(() => this.aplicacion().descuentos);
  protected readonly aDevolver = computed(() => this.aplicacion().aDevolver);
  protected readonly saldoCuotas = computed(
    () => Math.round(this.cuotas().reduce((suma, c) => suma + c.saldo, 0) * 100) / 100,
  );
  protected readonly saldoCuotasResultante = computed(
    () => Math.round((this.saldoCuotas() - this.total() + this.aDevolver()) * 100) / 100,
  );

  /** El reintegro se indica salvo que la nota solo descuente cuotas sin cobrar. */
  protected readonly conReintegro = computed(
    () => this.cuotas().length === 0 || this.aDevolver() > 0,
  );
  protected readonly formas = computed<OpcionSegmentado<FormaReintegro>[]>(() =>
    (this.datos()?.formasReintegro ?? []).map((valor) => ({
      valor,
      etiqueta: NOMBRE_FORMA_REINTEGRO[valor],
    })),
  );
  private readonly formaElegida = signal<FormaReintegro | null>(null);
  protected readonly forma = computed(
    () => this.formaElegida() ?? this.datos()?.formasReintegro[0] ?? null,
  );
  /** El procesador de pagos no reintegra más de lo que cobró. */
  protected readonly superaCobro = computed(() => {
    const reintegrable = this.datos()?.reintegrable ?? null;
    return (
      this.conReintegro() &&
      this.forma() === 'REINTEGRO_PROCESADOR' &&
      reintegrable !== null &&
      this.aDevolver() > reintegrable
    );
  });
  protected readonly ayudaReintegro = computed(() => {
    const forma = this.forma();
    if (this.superaCobro()) {
      return `El procesador de pagos puede reintegrar hasta ${formatearArs(this.datos()?.reintegrable ?? 0)}. Seleccionar otra forma.`;
    }
    return forma ? AYUDA_REINTEGRO[forma] : null;
  });
  protected elegirForma(forma: string): void {
    this.formaElegida.set(forma as FormaReintegro);
  }

  /** En teléfono, los paneles se reparten en pestañas. */
  protected readonly secciones = computed<SeccionPagina[]>(() => [
    this.esDevolucion()
      ? { id: 'carga', etiqueta: 'Productos', cuenta: this.lineas().length }
      : { id: 'carga', etiqueta: 'Ajuste' },
    {
      id: 'importe',
      etiqueta: this.cuotas().length > 0 ? 'Importe y cuotas' : 'Importe y reintegro',
    },
  ]);

  // --- Emisión ---------------------------------------------------------------------------------
  protected readonly enviado = signal(false);
  protected readonly emitiendo = signal(false);
  protected readonly error = signal<string | null>(null);

  protected errorDe(campo: 'motivo' | 'detalle' | 'importe'): string | null {
    this.valores();
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (campo === 'detalle' && this.exigeDetalle() && !String(control.value).trim()) {
      return textoDeValidacion({ required: true });
    }
    if (campo === 'importe') {
      const saldo = this.datos()?.saldo ?? 0;
      if (control.value === null && !control.errors) return textoDeValidacion({ required: true });
      if (Number(control.value) > saldo) {
        return `El importe no puede superar lo que resta acreditar, de ${formatearArs(saldo)}.`;
      }
    }
    return textoDeValidacion(control.errors);
  }
  private readonly conErrores = computed(() => {
    if (!this.enviado()) return 0;
    const campos = this.esDevolucion()
      ? (['motivo', 'detalle'] as const)
      : (['motivo', 'importe', 'detalle'] as const);
    return campos.filter((campo) => this.errorDe(campo)).length;
  });
  protected readonly aviso = computed(() => {
    const errores = this.conErrores();
    if (errores === 0) return null;
    return errores === 1
      ? '1 campo requiere corrección.'
      : `${errores} campos requieren corrección.`;
  });

  protected emitir(paginas: SeccionesPagina): void {
    const datos = this.datos();
    if (!datos || this.emitiendo()) return;
    this.enviado.set(true);
    this.error.set(null);
    if (this.esDevolucion() && this.totalUnidades() === 0) {
      this.error.set('Corresponde indicar al menos una unidad devuelta.');
      paginas.irA('carga');
      return;
    }
    if (this.conErrores() > 0) {
      paginas.irA('carga');
      return;
    }
    if (this.superaCobro()) {
      paginas.irA('importe');
      return;
    }
    const dto = this.alta(datos);
    const factura = datos.comprobante?.tipo === 'FACTURA';
    this.dialogo
      .confirmar({
        titulo: 'Emitir nota de crédito',
        mensaje:
          `La nota de crédito acredita ${formatearArs(this.total())}. ` +
          (factura
            ? 'Se presenta ante ARCA en el acto y, una vez autorizada, no se anula.'
            : 'Una vez emitida, no se anula.'),
        accion: 'Emitir nota de crédito',
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.emitiendo.set(true);
          return this.api.emitirNotaParcial(dto);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (nota) => {
          if (nota.tipoAutorizacion === 'SIN_AUTORIZACION') {
            this.toast.info('Nota de crédito emitida. Queda pendiente de autorización de ARCA.');
          } else {
            this.toast.exito('Nota de crédito emitida.');
          }
          void this.router.navigate(['/ventas', datos.ventaId]);
        },
        error: (error: unknown) => {
          this.emitiendo.set(false);
          this.error.set(
            textoDeErrorConDetalle(
              codigoDe(error),
              error instanceof ApiError ? error.detalle : undefined,
            ),
          );
        },
      });
  }

  private alta(datos: AcreditacionDto): NotaCreditoAltaDto {
    const { motivo, detalle, importe } = this.form.getRawValue();
    const comun = {
      ventaId: datos.ventaId,
      formaReintegro: this.conReintegro() ? this.forma() : null,
    };
    if (!this.esDevolucion()) {
      return {
        ...comun,
        clase: 'AJUSTE',
        motivo: motivo as Extract<NotaCreditoAltaDto, { clase: 'AJUSTE' }>['motivo'],
        detalle: detalle.trim(),
        importe: importe ?? 0,
      };
    }
    return {
      ...comun,
      clase: 'DEVOLUCION',
      motivo: motivo as Extract<NotaCreditoAltaDto, { clase: 'DEVOLUCION' }>['motivo'],
      detalle: detalle.trim() || null,
      lineas: datos.lineas
        .filter((linea) => this.devueltasDe(linea) > 0)
        .map((linea) => ({
          lineaVentaId: linea.lineaVentaId,
          cantidad: this.devueltasDe(linea),
          cantidadAlStock: this.alStockDe(linea),
        })),
      acreditaEnvio: this.acreditaEnvio(),
    };
  }
}
