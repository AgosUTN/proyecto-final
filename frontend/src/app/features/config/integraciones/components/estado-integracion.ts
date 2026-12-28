import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Sello } from '@shared/ui';
import { fechaBreve } from '@core/formatters/fecha-breve';
import {
  ConexionTiendanubeDto,
  SincronizacionTiendanubeDto,
} from '../data-access/models/tiendanube.dto';
import { plural, textoFrecuencia } from '../tiendanube.secciones';

/**
 * Estado de la integración con Tiendanube, común a sus secciones (mockups 125 y 148): la tienda vinculada, la
 * sincronización automática, la última y la próxima sincronización y el stock de seguridad.
 */
@Component({
  selector: 'app-estado-integracion',
  imports: [Sello],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (resumen(); as r) {
      <section class="panel estado-integracion" aria-label="Estado de la integración">
        <dl class="datos estado-integracion__datos">
          <div>
            <dt>Tienda online</dt>
            <dd>
              @if (conexion().urlTienda; as url) {
                <a [href]="url" target="_blank" rel="noopener">{{ conexion().nombreTienda }}</a>
              } @else {
                {{ conexion().nombreTienda }}
              }
              <app-sello tono="exito">Vinculada</app-sello>
            </dd>
          </div>
          <div>
            <dt>Sincronización automática</dt>
            <dd>
              @if (r.automatica; as texto) {
                {{ texto }}
              } @else {
                <app-sello tono="neutro">Desactivada</app-sello>
              }
            </dd>
          </div>
          <div>
            <dt>Última sincronización</dt>
            <dd class="num">{{ r.ultima }}</dd>
          </div>
          <div>
            <dt>Próxima sincronización</dt>
            <dd class="num">{{ r.proxima }}</dd>
          </div>
          <div>
            <dt>Stock de seguridad</dt>
            <dd class="num">{{ r.stock }}</dd>
          </div>
        </dl>
      </section>
    }
  `,
  styleUrl: './estado-integracion.scss',
})
export class EstadoIntegracion {
  readonly conexion = input.required<ConexionTiendanubeDto>();
  readonly sincronizacion = input.required<SincronizacionTiendanubeDto>();

  protected readonly resumen = computed(() => {
    const datos = this.sincronizacion();
    const enCurso = datos.envio !== null;
    return {
      automatica:
        datos.automatica && datos.frecuenciaMinutos
          ? `Activa, ${textoFrecuencia(datos.frecuenciaMinutos)}`
          : null,
      ultima: enCurso
        ? 'En curso'
        : datos.ultimaEjecucion
          ? fechaBreve(datos.ultimaEjecucion)
          : 'Sin sincronizaciones',
      proxima: enCurso
        ? 'Al terminar el envío'
        : datos.proximaEjecucion
          ? fechaBreve(datos.proximaEjecucion)
          : 'Sin programar',
      stock: datos.stockSeguridad
        ? `${plural(datos.stockSeguridad, 'unidad', 'unidades')} por variante`
        : 'Sin stock de seguridad',
    };
  });
}
