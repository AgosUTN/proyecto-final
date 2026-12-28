import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { NOMBRE_CONDICION_IVA } from '@core/estados/nombres';
import { formatearArs } from '@core/formatters/ars.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { cantidad } from '@core/formatters/texto';
import { textoDeError } from '@core/http/error-catalog';
import { ApiError } from '@core/http/api-error';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Alerta,
  Boton,
  Cabecera,
  FuenteReferencia,
  OpcionSegmentado,
  Panel,
  Segmentado,
  SelectorReferencia,
  Skeleton,
} from '@shared/ui';
import {
  ClienteMayoristaOpcionDto,
  CuentaCorrienteDto,
} from '../data-access/models/nueva-venta.dto';
import { NuevaVentaApi } from '../data-access/nueva-venta.api';

export type TipoVenta = 'redes' | 'mayorista';

const TIPOS: (OpcionSegmentado<TipoVenta> & {
  permiso: 'ventas:registrar' | 'mayoristas:administrar';
})[] = [
  { valor: 'redes', etiqueta: 'Redes sociales', permiso: 'ventas:registrar' },
  { valor: 'mayorista', etiqueta: 'Cliente mayorista', permiso: 'mayoristas:administrar' },
];

/** Descripción de cada tipo de venta, debajo del segmentado. */
export const AYUDA_TIPO: Record<TipoVenta, string> = {
  redes:
    'Venta registrada a mano por un pedido recibido en las redes sociales, con retiro en el local o envío a domicilio.',
  mayorista: 'Venta con los precios mayoristas, el crédito y las cuotas pactadas con el cliente.',
};

/**
 * Motivo por el que el cliente no puede comprar, o null si puede: el cliente activo, sin mora y con su condición
 * frente al IVA (RNS-CLI-05 y decisiones de implementación; la misma condición de la ficha del cliente).
 */
export function motivoSinCompra(c: CuentaCorrienteDto): string | null {
  if (!c.activo) return 'El cliente está inactivo y no admite ventas.';
  if (c.suspendido)
    return 'El cliente está suspendido por mora: las ventas se habilitan al regularizar las cuotas vencidas.';
  if (c.condicionIva === null)
    return 'El cliente no tiene registrada su condición frente al IVA, que se completa en su ficha.';
  return null;
}

function fuenteClientes(api: NuevaVentaApi): FuenteReferencia<ClienteMayoristaOpcionDto> {
  const cuit = (c: ClienteMayoristaOpcionDto) => `CUIT ${formatearCuit(c.cuit)}`;
  return {
    nombre: { singular: 'cliente mayorista', plural: 'clientes mayoristas' },
    clave: (c) => c.id,
    etiqueta: (c) => c.razonSocial,
    codigo: cuit,
    columnas: [
      {
        clave: 'razonSocial',
        encabezado: 'Razón social',
        principal: true,
        valor: (c) => c.razonSocial,
      },
      { clave: 'cuit', encabezado: 'CUIT', valor: (c) => formatearCuit(c.cuit) },
      {
        clave: 'localidadEntrega',
        encabezado: 'Localidad de entrega',
        secundaria: true,
        valor: (c) => c.localidadEntrega,
      },
    ],
    buscar: (consulta) => api.buscarClientes(consulta),
    paginada: true,
    descripcion: 'Clientes mayoristas activos.',
    ficha: 'cliente-mayorista',
  };
}

/**
 * Ventas › Nueva venta (mockups 230 y 231): elige el tipo de venta que no se registra en el mostrador y abre su
 * pantalla. Solo ofrece los tipos que admite el permiso de la sesión; con uno solo, queda elegido.
 */
@Component({
  selector: 'app-nueva-venta-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    Segmentado,
    SelectorReferencia,
    Alerta,
    Boton,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nueva-venta-page.html',
  styleUrl: './nueva-venta-page.scss',
})
export default class NuevaVentaPage {
  private readonly api = inject(NuevaVentaApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);

  protected readonly tipos = TIPOS.filter((t) => this.auth.puede(t.permiso));
  protected readonly tipo = signal<TipoVenta>(this.tipos[0]?.valor ?? 'redes');
  protected readonly ayuda = computed(() => AYUDA_TIPO[this.tipo()]);
  protected readonly volver = this.auth.puede('ventas:leer') ? '/ventas' : '/panel';

  protected readonly fuente = fuenteClientes(this.api);
  protected readonly cliente = new FormControl<number | null>(null);
  private readonly clienteId = toSignal(this.cliente.valueChanges, { initialValue: null });

  protected readonly cuenta = httpResource<Respuesta<CuentaCorrienteDto>>(() => {
    const id = this.clienteId();
    return this.tipo() === 'mayorista' && id !== null ? this.api.cuentaCorrienteUrl(id) : undefined;
  });
  protected readonly datos = computed(() =>
    this.cuenta.hasValue() && this.clienteId() !== null ? this.cuenta.value().datos : null,
  );
  protected readonly errorCuenta = computed(() => {
    const error = this.cuenta.error();
    if (!error) return null;
    return textoDeError(error instanceof ApiError ? error.code : '');
  });
  protected readonly motivo = computed(() => {
    const c = this.datos();
    return c ? motivoSinCompra(c) : null;
  });

  protected readonly condicion = computed(() => {
    const c = this.datos()?.condicionIva;
    return c ? NOMBRE_CONDICION_IVA[c] : 'Sin registrar';
  });
  protected readonly credito = computed(() => {
    const c = this.datos();
    if (!c) return null;
    return c.limiteCredito === 0 ? 'No opera a crédito' : formatearArs(c.creditoDisponible);
  });
  protected readonly vencidas = computed(() => {
    const cuotas = this.datos()?.cuotasPendientes.filter((c) => c.vencida) ?? [];
    if (!cuotas.length) return 'Ninguna';
    const saldo = cuotas.reduce((total, c) => total + c.saldo, 0);
    return `${cantidad(cuotas.length, 'cuota', 'cuotas')}, por ${formatearArs(saldo)}`;
  });

  /** Redes sociales continúa siempre; el cliente mayorista, una vez elegido y en condiciones de comprar. */
  protected readonly puedeContinuar = computed(
    () => this.tipo() === 'redes' || (this.datos() !== null && this.motivo() === null),
  );

  protected elegirTipo(valor: string): void {
    this.tipo.set(valor as TipoVenta);
  }

  protected continuar(): void {
    if (!this.puedeContinuar()) return;
    const id = this.clienteId();
    void this.router.navigate(
      this.tipo() === 'redes' ? ['/ventas/redes-sociales'] : ['/ventas/mayoristas', id, 'venta'],
    );
  }
}
