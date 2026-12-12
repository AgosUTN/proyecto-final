import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { estadoDePublicacion } from '@core/estados/estados';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { Alerta, Boton, Sello, Skeleton } from '@shared/ui';
import { PublicacionTiendaDto } from '../data-access/models/producto-detalle.dto';

/** Texto de cada dato que falta para que Tiendanube calcule el envío. */
const TEXTO_AVISO: Record<PublicacionTiendaDto['avisos'][number], string> = {
  PESO: 'el peso del producto',
  MEDIDAS: 'las medidas de alguna variante',
};

/**
 * Bloque «Tienda online» del formulario de producto: estado de la publicación en Tiendanube y la acción de publicar o
 * actualizar (decisiones de implementación, `PUBLICACION_TIENDANUBE`). Presentacional: la página consulta y publica.
 */
@Component({
  selector: 'app-publicacion-tienda',
  imports: [Sello, Alerta, Boton, Skeleton, FechaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="bloque-formulario" aria-labelledby="titulo-tienda">
      <div class="bloque-formulario__cabecera">
        <h2 class="bloque-formulario__titulo" id="titulo-tienda">Tienda online</h2>
        @if (publicacion() !== undefined) {
          <span class="bloque-formulario__resumen">
            <app-sello [tono]="estado().tono">{{ estado().texto }}</app-sello>
          </span>
        }
      </div>

      @if (cargando()) {
        <app-skeleton [anchos]="['70%', '40%']" />
      } @else if (errorCarga()) {
        <app-alerta tono="error" titulo="No fue posible consultar la publicación.">{{
          errorCarga()
        }}</app-alerta>
      } @else {
        @if (publicacion(); as p) {
          @if (p.ultimoError) {
            <app-alerta tono="error" titulo="La última solicitud a Tiendanube no se completó.">{{
              p.ultimoError
            }}</app-alerta>
          }
          @if (p.fechaSincronizacion) {
            <p class="formulario__nota">
              Última sincronización: {{ p.fechaSincronizacion | fecha: 'hora' }}.
              @if (p.url && p.estado === 'PUBLICADO') {
                <a [href]="p.url" target="_blank" rel="noopener">Ver en la tienda</a>
              }
            </p>
          }
        }
        @if (avisos(); as texto) {
          <app-alerta tono="adv" titulo="Tiendanube no podrá calcular el envío.">
            Falta {{ texto }}.
          </app-alerta>
        }
        @if (error(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="La publicación no se completó.">{{
            mensaje
          }}</app-alerta>
        }
        <p class="formulario__nota">{{ nota() }}</p>
        @if (puedePublicar() && accion(); as texto) {
          <div>
            <button
              appBoton="secundario"
              type="button"
              [cargando]="publicando()"
              (click)="publicar.emit()"
            >
              {{ texto }}
            </button>
          </div>
        }
      }
    </section>
  `,
})
export class PublicacionTienda {
  /** Publicación con su estado (nulo si el producto nunca se publicó); `undefined` mientras no se consultó. */
  readonly publicacion = input<PublicacionTiendaDto | undefined>(undefined);
  readonly cargando = input(false);
  readonly errorCarga = input<string | null>(null);
  readonly activo = input(false);
  readonly puedePublicar = input(false);
  readonly publicando = input(false);
  readonly error = input<string | null>(null);
  readonly publicar = output<void>();

  protected readonly estado = computed(() =>
    estadoDePublicacion(this.publicacion()?.estado ?? null),
  );

  /** Datos que faltan para el envío, en una oración. */
  protected readonly avisos = computed(() => {
    const avisos = this.publicacion()?.avisos ?? [];
    return avisos.length ? avisos.map((aviso) => TEXTO_AVISO[aviso]).join(' y ') : null;
  });

  /** Si el producto tiene una publicación vigente en Tiendanube, aunque esté oculta. */
  private readonly enTienda = computed(() => {
    const p = this.publicacion();
    return !!p?.idExterno && p.estado !== 'DESVINCULADO';
  });

  protected readonly accion = computed(() => {
    if (!this.activo()) {
      // Un producto inactivo no se publica; si quedó visible por una falla, se reintenta ocultarlo
      return this.enTienda() && this.publicacion()?.estado === 'ERROR'
        ? 'Ocultar en la tienda'
        : null;
    }
    return this.enTienda() ? 'Actualizar en la tienda' : 'Publicar en la tienda';
  });

  protected readonly nota = computed(() => {
    if (!this.activo())
      return this.enTienda()
        ? 'El producto está inactivo y se muestra oculto en la tienda. Al activarlo, se publica nuevamente.'
        : 'Un producto inactivo no se publica en la tienda.';
    if (this.publicacion()?.estado === 'DESVINCULADO')
      return 'El producto ya no existe en Tiendanube. Puede publicarse nuevamente.';
    return 'Se publican los datos guardados: variantes activas, precio vigente, stock, fotos y categoría. Los cambios hechos en el panel de Tiendanube se reemplazan.';
  });
}
