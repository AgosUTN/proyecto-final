import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { ImportePipe, formatearImporte, leerImporte } from '@core/formatters/importe';
import { textoDeError } from '@core/http/error-catalog';
import {
  AVISO_PENDIENTES,
  CANTIDAD_MAXIMA,
  LineaTicket,
  PRECIO_MAXIMO,
  agregarVariante,
  conDosDecimales,
  indicarDescuento,
  textoDePromocion,
  textoDeStock,
  usaPendientes,
} from '@core/ventas/ticket';
import {
  AccionesFila,
  Boton,
  CeldaTabla,
  ColumnaTabla,
  EstadoVacio,
  FuenteReferencia,
  Icono,
  InputCampo,
  SelectorReferencia,
  Tabla,
} from '@shared/ui';
import { disponibleParaLinea } from '../data-access/edicion';
import { VarianteDto } from '../data-access/models/ventas.dto';

/**
 * Líneas de una venta que se edita (mockups 162 y 168): el buscador de variantes y una fila editable por producto, con
 * lo que tenía registrado cuando cambia. No llama a la API: informa en `consultar` la línea nueva cuya promoción hay que
 * consultar.
 */
@Component({
  selector: 'app-editor-lineas',
  imports: [
    ReactiveFormsModule,
    Tabla,
    CeldaTabla,
    AccionesFila,
    SelectorReferencia,
    InputCampo,
    Boton,
    Icono,
    EstadoVacio,
    ArsPipe,
    ImportePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './editor-lineas.html',
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .lineas__buscar {
      flex: 1;
      min-width: 0;
    }

    .lineas__precio {
      display: inline-flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
    }
  `,
})
export class EditorLineas {
  readonly lineas = model.required<LineaTicket[]>();
  /** Líneas con las que se abrió la edición: una que se quita y se vuelve a agregar recupera lo registrado. */
  readonly registradas = input.required<readonly LineaTicket[]>();
  readonly fuente = input.required<FuenteReferencia<VarianteDto>>();
  /** Subtotal de cada línea, por variante. */
  readonly subtotales = input.required<ReadonlyMap<number, number>>();
  /** La venta ya descontó el stock de sus líneas registradas. */
  readonly cobrada = input.required<boolean>();
  /** Muestra el precio de lista junto a uno específico (venta mayorista). */
  readonly conPrecioDeLista = input(false);
  /** Variante de una línea nueva cuya promoción depende de su cantidad y su precio. */
  readonly consultar = output<number>();
  /** Motivo por el que no se agregó el producto elegido, o `null` si se agregó. */
  readonly aviso = output<string | null>();

  protected readonly busqueda = new FormControl<number | null>(null);
  protected readonly columnas: ColumnaTabla<LineaTicket>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin' },
    { clave: 'precio', encabezado: 'Precio unitario', alinear: 'fin' },
    { clave: 'descuento', encabezado: 'Descuento', alinear: 'fin' },
    { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
  ];
  protected readonly claveFila = (linea: LineaTicket) => linea.varianteId;
  protected readonly descripcionFila = (linea: LineaTicket) => linea.producto;
  protected readonly textoDePromocion = textoDePromocion;
  protected readonly textoDeStock = textoDeStock;
  protected readonly avisoPendientes = AVISO_PENDIENTES;

  private readonly porVariante = computed(
    () => new Map(this.registradas().map((linea) => [linea.varianteId, linea])),
  );

  protected falta(linea: LineaTicket): boolean {
    return linea.cantidad > disponibleParaLinea(linea, this.cobrada());
  }

  protected usaPendientes(linea: LineaTicket): boolean {
    return usaPendientes({ ...linea, disponible: disponibleParaLinea(linea, this.cobrada()) });
  }

  protected elegir(variante: VarianteDto): void {
    this.busqueda.reset();
    const enLaVenta = this.lineas().some((l) => l.varianteId === variante.varianteId);
    const registrada = this.porVariante().get(variante.varianteId);
    if (!enLaVenta && registrada) {
      this.lineas.update((lineas) => [...lineas, registrada]);
      this.aviso.emit(null);
      return;
    }
    const lineas = agregarVariante(this.lineas(), variante);
    this.aviso.emit(lineas ? null : textoDeError('VENTA_PRODUCTO_SIN_PRECIO'));
    if (!lineas) return;
    this.lineas.set(lineas);
    this.consultarPromocion(variante.varianteId);
  }

  protected cambiarCantidad(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const cantidad = campo.value.trim() === '' ? NaN : Number(campo.value);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > CANTIDAD_MAXIMA) {
      campo.value = String(linea.cantidad);
      return;
    }
    this.cambiar(linea.varianteId, { cantidad });
    this.consultarPromocion(linea.varianteId);
  }

  /** Un valor que no es un importe válido deja el precio anterior. */
  protected cambiarPrecio(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const precio = leerImporte(campo.value);
    if (precio === null || !(precio > 0) || precio > PRECIO_MAXIMO || !conDosDecimales(precio)) {
      campo.value = formatearImporte(linea.precioUnitario);
      return;
    }
    this.cambiar(linea.varianteId, { precioUnitario: precio });
    campo.value = formatearImporte(precio);
    this.consultarPromocion(linea.varianteId);
  }

  /** Con el campo vacío vuelve a regir el descuento registrado o, en una línea nueva, la promoción vigente. */
  protected cambiarDescuento(linea: LineaTicket, evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const vacio = campo.value.trim() === '';
    const descuento = vacio ? null : leerImporte(campo.value);
    if (!vacio && (descuento === null || descuento > 100 || !conDosDecimales(descuento))) {
      campo.value = formatearImporte(linea.descuento);
      return;
    }
    const lineas = indicarDescuento(this.lineas(), linea.varianteId, descuento);
    this.lineas.set(lineas);
    campo.value = formatearImporte(
      lineas.find((l) => l.varianteId === linea.varianteId)?.descuento ?? 0,
    );
  }

  protected quitar(linea: LineaTicket): void {
    this.lineas.update((lineas) => lineas.filter((l) => l.varianteId !== linea.varianteId));
  }

  private cambiar(
    varianteId: number,
    cambios: Partial<Pick<LineaTicket, 'cantidad' | 'precioUnitario'>>,
  ): void {
    this.lineas.update((lineas) =>
      lineas.map((l) => (l.varianteId === varianteId ? { ...l, ...cambios } : l)),
    );
  }

  /** La línea registrada conserva su descuento: solo la nueva toma la promoción vigente. */
  private consultarPromocion(varianteId: number): void {
    const linea = this.lineas().find((l) => l.varianteId === varianteId);
    if (linea && !linea.registrada) this.consultar.emit(varianteId);
  }
}
