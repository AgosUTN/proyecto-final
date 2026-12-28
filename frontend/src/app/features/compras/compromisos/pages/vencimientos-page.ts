import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { estadosDeCompromiso } from '@core/estados/estados';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { sumarImportes } from '@core/compras/documento';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  Boton,
  Cabecera,
  CeldaGrupo,
  CeldaTabla,
  ColumnaTabla,
  EstadoVacio,
  InputCampo,
  Pestanas,
  Sello,
  Tabla,
} from '@shared/ui';
import { RUTA_SECCION, SECCIONES_COMPROMISOS, SeccionCompromisos } from '../compromisos.secciones';
import { FilaAgenda, filasDeAgenda, textoDeVencidasYPorVencer } from '../data-access/compromiso';
import { CompromisosApi } from '../data-access/compromisos.api';
import { ProveedorOpcionDto, VencimientosDto } from '../data-access/models/compromiso.dto';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Agenda de vencimientos (CUU6.2): las cuotas vencidas y las que vencen dentro de los días de anticipación, agrupadas
 * por día, con el total de cada uno (mockup 02 con las filas de grupo del 41).
 */
@Component({
  selector: 'app-vencimientos-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    CeldaGrupo,
    EstadoVacio,
    Boton,
    InputCampo,
    Sello,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vencimientos-page.html',
  styleUrl: './compromisos-page.scss',
})
export default class VencimientosPage {
  private readonly api = inject(CompromisosApi);
  private readonly router = inject(Router);

  protected readonly secciones = SECCIONES_COMPROMISOS;
  protected readonly cantidad = cantidad;
  private readonly query = pageQueryDesdeUrl();
  protected readonly proveedorId = computed(() => this.query().filtros?.['proveedorId'] ?? '');

  protected readonly agenda = httpResource<Respuesta<VencimientosDto>>(() =>
    this.api.vencimientosUrl(this.proveedorId()),
  );
  private readonly vencimientos = computed(() =>
    this.agenda.hasValue() ? this.agenda.value().datos : null,
  );
  protected readonly filas = computed(() => {
    const vencimientos = this.vencimientos();
    return vencimientos ? filasDeAgenda(vencimientos) : [];
  });
  protected readonly errorCarga = computed(() =>
    this.agenda.error() ? textoDeError(codigoDe(this.agenda.error())) : null,
  );

  private readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.api.proveedoresUrl(),
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );

  protected readonly bajada = computed(() => {
    const vencimientos = this.vencimientos();
    if (!vencimientos) return null;
    const cuotas = vencimientos.dias.flatMap((d) => d.compromisos);
    const vencidas = cuotas.filter((c) => c.vencido).length;
    const total = sumarImportes(cuotas.map((c) => c.montoPendiente));
    const dias = vencimientos.diasAnticipacion;
    const plazo =
      dias === 0
        ? 'Se incluyen las que vencen hoy.'
        : `Se incluyen las que vencen dentro de ${cantidad(dias, 'día', 'días')}.`;
    const resumen = textoDeVencidasYPorVencer(vencidas, cuotas.length - vencidas);
    return cuotas.length === 0
      ? `${resumen}. ${plazo}`
      : `${resumen}, por ${formatearArs(total)}. ${plazo}`;
  });

  protected readonly columnas: ColumnaTabla<FilaAgenda>[] = [
    { clave: 'titulo', encabezado: 'Vencimiento', principal: true },
    { clave: 'proveedor', encabezado: 'Proveedor', valor: (f) => f.compromiso.proveedor },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'interes', encabezado: 'Interés a hoy', alinear: 'fin' },
    { clave: 'pendiente', encabezado: 'Pendiente', alinear: 'fin' },
  ];
  protected readonly claveFila = (f: FilaAgenda) => f.compromiso.id;
  protected readonly claveDia = (f: FilaAgenda) => f.dia.fecha;
  protected readonly estadosDe = (f: FilaAgenda) => estadosDeCompromiso(f.compromiso);

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionCompromisos]]);
  }

  protected filtrarProveedor(evento: Event): void {
    const proveedorId = (evento.target as HTMLSelectElement).value;
    this.query.actualizar({ filtros: { ...this.query().filtros, proveedorId } });
  }
}
