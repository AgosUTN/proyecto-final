import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ESTADO_ORDEN_COMPRA, ESTADO_PRODUCTO, Estado } from '@core/estados/estados';
import { NOMBRE_RESOLUCION, NOMBRE_TIPO_MOVIMIENTO } from '@core/estados/nombres';
import { cantidadConSigno } from '@core/formatters/cantidad';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { nombreVariante } from '@core/formatters/texto';
import { CeldaGrupo, CeldaTabla, ColumnaTabla, Sello, Tabla } from '@shared/ui';
import { LineaRecepcionDto, RecepcionDetalleDto } from '../data-access/models/recepcion.dto';
import { textoDeIncidencia } from '../data-access/recepcion';

type Movimiento = RecepcionDetalleDto['movimientos'][number];

const fecha = new FechaPipe();

/**
 * Contenido de una recepción guardada (mockup 40): sus líneas agrupadas por orden, con su estado y la resolución de cada
 * incidencia, y los movimientos con los que las unidades entraron al stock. Con `enlaces`, el número de cada orden
 * lleva a su ficha, desde donde puede cerrarse con faltante.
 */
@Component({
  selector: 'app-detalle-recepcion',
  imports: [RouterLink, Tabla, CeldaTabla, CeldaGrupo, Sello],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-tabla
      etiqueta="Líneas de la recepción"
      [columnas]="columnas"
      [filas]="lineas()"
      [claveFila]="claveLinea"
      [grupoFila]="grupoLinea"
      densidad="compacta"
    >
      <ng-template appCeldaGrupo="variante" let-l>
        @if (ordenDe(l); as orden) {
          <span class="detalle-recepcion__orden">
            @if (enlaces()) {
              <a class="celda-principal num" [routerLink]="['/compras/ordenes', orden.id, 'ver']">{{
                orden.numeroOrden
              }}</a>
            } @else {
              <span class="celda-principal num">{{ orden.numeroOrden }}</span>
            }
            <app-sello [tono]="estadosOrden[orden.estado].tono">{{
              estadosOrden[orden.estado].texto
            }}</app-sello>
          </span>
        } @else {
          <span class="celda-principal">{{
            recepcion().ordenes.length ? 'Fuera de las órdenes' : 'Sin orden de compra'
          }}</span>
        }
      </ng-template>
      <ng-template appCelda="variante" let-l>
        <span class="celda-principal">{{ nombreVariante(l) }}</span>
        <span class="celda-secundaria num">{{ l.codigoSku }}</span>
      </ng-template>
      <ng-template appCelda="estado" let-l>
        <app-sello [tono]="estadoDe(l).tono">{{ estadoDe(l).texto }}</app-sello>
      </ng-template>
      <ng-template appCelda="resolucion" let-l>
        @if (l.resolucion) {
          <span>{{ resolucionDe(l) }}</span>
          <span class="celda-secundaria">{{ detalleResolucion(l) }}</span>
          @if (l.observacionResolucion) {
            <span class="celda-secundaria">{{ l.observacionResolucion }}</span>
          }
        } @else if (l.incidencia) {
          <app-sello tono="adv">Para resolver</app-sello>
          <span class="celda-secundaria">{{ incidencia(l) }}</span>
        } @else {
          <span class="t-sec">—</span>
        }
      </ng-template>
    </app-tabla>

    @if (recepcion().movimientos.length) {
      <h3 class="bloque-formulario__titulo">Movimientos de stock</h3>
      <app-tabla
        etiqueta="Movimientos de stock de la recepción"
        [columnas]="columnasMovimientos"
        [filas]="recepcion().movimientos"
        [claveFila]="claveMovimiento"
        densidad="compacta"
      />
    } @else {
      <p class="formulario__nota">La recepción no ingresó unidades al stock.</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--esp-4);
      min-width: 0;
    }
    .detalle-recepcion__orden {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--esp-1) var(--esp-3);
    }
  `,
})
export class DetalleRecepcion {
  readonly recepcion = input.required<RecepcionDetalleDto>();
  readonly enlaces = input(false);

  protected readonly estadosOrden = ESTADO_ORDEN_COMPRA;
  protected readonly nombreVariante = nombreVariante;
  protected readonly incidencia = textoDeIncidencia;

  /** Líneas de cada orden juntas, en el orden de la recepción; las que no tienen orden, al final. */
  protected readonly lineas = computed(() => {
    const posicion = new Map(this.recepcion().ordenes.map((o, i) => [o.id, i]));
    const lugar = (l: LineaRecepcionDto) =>
      l.ordenId === null ? posicion.size : (posicion.get(l.ordenId) ?? posicion.size);
    return [...this.recepcion().lineas].sort((a, b) => lugar(a) - lugar(b));
  });

  protected readonly columnas: ColumnaTabla<LineaRecepcionDto>[] = [
    { clave: 'variante', encabezado: 'Variante', principal: true },
    {
      clave: 'solicitada',
      encabezado: 'Pedida',
      alinear: 'fin',
      secundaria: true,
      valor: (l) => (l.lineaOrdenId === null ? '—' : l.cantidadSolicitada.toLocaleString('es-AR')),
    },
    {
      clave: 'remito',
      encabezado: 'Remito',
      alinear: 'fin',
      valor: (l) => l.cantidadRemito.toLocaleString('es-AR'),
    },
    {
      clave: 'recibida',
      encabezado: 'Recibida',
      alinear: 'fin',
      valor: (l) => l.cantidadRecibida.toLocaleString('es-AR'),
    },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'observacion', encabezado: 'Observación', valor: (l) => l.observacion ?? '—' },
    { clave: 'resolucion', encabezado: 'Resolución' },
  ];
  protected readonly claveLinea = (l: LineaRecepcionDto) => l.id;
  protected readonly grupoLinea = (l: LineaRecepcionDto) => l.ordenId ?? 0;

  protected readonly columnasMovimientos: ColumnaTabla<Movimiento>[] = [
    { clave: 'fecha', encabezado: 'Fecha', valor: (m) => fecha.transform(m.fecha, 'hora') },
    { clave: 'tipo', encabezado: 'Tipo', valor: (m) => NOMBRE_TIPO_MOVIMIENTO[m.tipo] },
    {
      clave: 'variante',
      encabezado: 'Variante',
      principal: true,
      valor: (m) => `${m.producto} · ${m.codigoSku}`,
    },
    {
      clave: 'cantidad',
      encabezado: 'Cantidad',
      alinear: 'fin',
      valor: (m) => cantidadConSigno(m.cantidad),
    },
    { clave: 'usuario', encabezado: 'Usuario', secundaria: true, valor: (m) => m.usuario ?? '—' },
  ];
  protected readonly claveMovimiento = (m: Movimiento) => m.id;

  protected ordenDe(linea: LineaRecepcionDto) {
    return this.recepcion().ordenes.find((o) => o.id === linea.ordenId) ?? null;
  }

  protected estadoDe(linea: LineaRecepcionDto): Estado {
    return ESTADO_PRODUCTO[linea.estadoProducto];
  }

  protected resolucionDe(linea: LineaRecepcionDto): string {
    return linea.resolucion ? NOMBRE_RESOLUCION[linea.resolucion] : '—';
  }

  /** «jperez, 14/12/2026. Entrega comprometida para el 20/12/2026.» */
  protected detalleResolucion(linea: LineaRecepcionDto): string {
    const registro = `${linea.usuarioResolucion ?? '—'}, ${fecha.transform(linea.fechaResolucion)}.`;
    return linea.fechaEntregaComprometida
      ? `${registro} Entrega comprometida para el ${fecha.transform(linea.fechaEntregaComprometida)}.`
      : registro;
  }
}
