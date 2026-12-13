import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { estadosDeCompromiso } from '@core/estados/estados';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Boton,
  CeldaGrupo,
  CeldaTabla,
  Cifras,
  ColumnaTabla,
  EstadoVacio,
  Sello,
  Skeleton,
  Tabla,
} from '@shared/ui';
import {
  FilaCuota,
  cifrasDeCuenta,
  detalleDeMovimiento,
  fechaDeMovimiento,
  filasDeCuotas,
} from '../data-access/cuenta-corriente';
import {
  CuentaCorrienteDto,
  MovimientoCuentaDto,
} from '../data-access/models/cuenta-corriente.dto';

/**
 * Cuenta corriente de un proveedor en su ficha (CUU5.3): los saldos, las cuotas agrupadas por factura y los
 * movimientos, con acceso a cada título y a cada comprobante. Los saldos los calcula la API.
 */
@Component({
  selector: 'app-cuenta-corriente-proveedor',
  imports: [
    RouterLink,
    Cifras,
    Tabla,
    CeldaTabla,
    CeldaGrupo,
    Sello,
    Skeleton,
    EstadoVacio,
    Boton,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (errorCarga(); as mensaje) {
      <app-estado-vacio
        icono="alerta"
        titulo="No fue posible cargar la cuenta corriente"
        [texto]="mensaje"
      >
        <button vacio-acciones appBoton="secundario" type="button" (click)="recurso.reload()">
          Reintentar
        </button>
      </app-estado-vacio>
    } @else if (cuenta(); as c) {
      <app-cifras etiqueta="Saldos del proveedor" [cifras]="cifras()" />

      <app-tabla
        etiqueta="Cuotas por factura"
        [columnas]="columnasCuotas"
        [filas]="cuotas()"
        [claveFila]="claveCuota"
        [grupoFila]="claveFactura"
        densidad="compacta"
      >
        <h3 tabla-herramientas class="t-panel">Cuotas por factura</h3>
        <ng-template appCeldaGrupo="titulo" let-f>
          <a
            class="celda-principal num sin-corte"
            [routerLink]="['/compras/facturas', f.factura.id, 'ver']"
            >{{ f.factura.denominacion }}</a
          >
          <span class="celda-secundaria"
            >Emitida el {{ f.factura.fechaEmision | fecha }}, por
            {{ f.factura.importeTotal | ars }}</span
          >
        </ng-template>
        <ng-template appCeldaGrupo="pendiente" let-f>
          <span class="num celda-principal">{{ f.factura.montoPendiente | ars }}</span>
        </ng-template>
        <ng-template appCelda="titulo" let-f>
          <a
            class="num sin-corte"
            [routerLink]="['/compras/compromisos', f.compromiso.id, 'ver']"
            >{{ f.compromiso.identificador }}</a
          >
        </ng-template>
        <ng-template appCelda="vencimiento" let-f>
          <span class="num sin-corte">{{ f.compromiso.fechaVencimiento | fecha }}</span>
        </ng-template>
        <ng-template appCelda="estado" let-f>
          @for (estado of estadosDe(f); track estado.texto) {
            <app-sello [tono]="estado.tono">{{ estado.texto }}</app-sello>
          }
        </ng-template>
        <ng-template appCelda="interes" let-f>
          <span class="num">{{
            f.compromiso.interesMora ? (f.compromiso.interesMora | ars) : '—'
          }}</span>
        </ng-template>
        <ng-template appCelda="pendiente" let-f>
          <span class="num">{{ f.compromiso.montoPendiente | ars }}</span>
        </ng-template>
        <app-estado-vacio
          tabla-vacia
          titulo="Sin cuotas"
          texto="Las facturas del proveedor generan sus cuotas cuando quedan imputadas."
        />
      </app-tabla>

      <app-tabla
        etiqueta="Movimientos de la cuenta corriente"
        [columnas]="columnasMovimientos"
        [filas]="c.movimientos"
        [claveFila]="claveMovimiento"
        densidad="compacta"
      >
        <h3 tabla-herramientas class="t-panel">Movimientos</h3>
        <ng-template appCelda="descripcion" let-m>
          @if (enlaceDe(m); as enlace) {
            <a class="celda-principal" [routerLink]="enlace">{{ m.descripcion }}</a>
          } @else {
            <span class="celda-principal">{{ m.descripcion }}</span>
          }
          @if (detalleDe(m); as detalle) {
            <span class="celda-secundaria">{{ detalle }}</span>
          }
        </ng-template>
        <ng-template appCelda="importe" let-m>
          <span class="num">{{ m.importe | ars }}</span>
        </ng-template>
        <app-estado-vacio
          tabla-vacia
          titulo="Sin movimientos"
          texto="Las facturas, las notas de crédito y los pagos del proveedor figuran en esta sección."
        />
      </app-tabla>
    } @else {
      <app-skeleton [anchos]="['90%', '80%', '60%']" />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    h3 {
      margin: 0;
      padding: var(--esp-3) var(--esp-4);
    }
  `,
})
export class CuentaCorrienteProveedor {
  readonly proveedorId = input.required<number>();

  protected readonly recurso = httpResource<Respuesta<CuentaCorrienteDto>>(
    () => `proveedores/${this.proveedorId()}/cuenta-corriente`,
  );
  protected readonly cuenta = computed(() =>
    this.recurso.hasValue() ? this.recurso.value().datos : null,
  );
  protected readonly errorCarga = computed(() => {
    const error = this.recurso.error();
    return error ? textoDeError(error instanceof ApiError ? error.code : '') : null;
  });

  protected readonly cifras = computed(() => {
    const cuenta = this.cuenta();
    return cuenta ? cifrasDeCuenta(cuenta) : [];
  });
  protected readonly cuotas = computed(() => filasDeCuotas(this.cuenta()?.facturas ?? []));

  protected readonly columnasCuotas: ColumnaTabla<FilaCuota>[] = [
    { clave: 'titulo', encabezado: 'Factura y cuota', principal: true },
    { clave: 'vencimiento', encabezado: 'Vencimiento' },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'interes', encabezado: 'Interés a hoy', alinear: 'fin' },
    { clave: 'pendiente', encabezado: 'Pendiente', alinear: 'fin' },
  ];
  protected readonly claveCuota = (f: FilaCuota) => f.compromiso.id;
  protected readonly claveFactura = (f: FilaCuota) => f.factura.id;
  protected readonly estadosDe = (f: FilaCuota) => estadosDeCompromiso(f.compromiso);

  protected readonly columnasMovimientos: ColumnaTabla<MovimientoCuentaDto>[] = [
    { clave: 'descripcion', encabezado: 'Movimiento', principal: true },
    { clave: 'fecha', encabezado: 'Fecha', valor: fechaDeMovimiento },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
  ];
  protected readonly claveMovimiento = (m: MovimientoCuentaDto) =>
    `${m.tipo} ${m.compromisoId ?? m.comprobante?.id}`;
  protected readonly detalleDe = detalleDeMovimiento;

  /** Un pago lleva a su título; una factura o una nota de crédito, a su ficha. */
  protected enlaceDe(m: MovimientoCuentaDto): (string | number)[] | null {
    if (m.compromisoId !== null) return ['/compras/compromisos', m.compromisoId, 'ver'];
    return m.comprobante ? ['/compras/facturas', m.comprobante.id, 'ver'] : null;
  }
}
