import { Injectable, inject } from '@angular/core';
import { Observable, filter, switchMap, tap } from 'rxjs';
import { DialogoService, ToastService } from '@shared/ui';
import { AbrirReclamo } from '../components/abrir-reclamo';
import { RegistrarPago } from '../components/registrar-pago';
import { ResolverReclamo } from '../components/resolver-reclamo';
import { CompromisosApi } from '../data-access/compromisos.api';
import { ContadorVencimientos } from '../data-access/contador-vencimientos';
import { CompromisoDetalleDto, CompromisoFilaDto } from '../data-access/models/compromiso.dto';

/**
 * Acciones sobre un compromiso, compartidas por el listado y la ficha. Cada una abre su drawer, que llama a la API y
 * muestra sus errores, y emite el compromiso actualizado; si la persona desiste, no emite.
 */
@Injectable({ providedIn: 'root' })
export class AccionesCompromiso {
  private readonly api = inject(CompromisosApi);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly contador = inject(ContadorVencimientos);

  /** Consulta el compromiso antes de abrir el drawer: el saldo a favor pudo cambiar desde que se cargó la pantalla. */
  pagar(id: number): Observable<CompromisoDetalleDto> {
    return this.api.obtener(id).pipe(
      switchMap(
        (compromiso) =>
          this.dialogo.abrirDrawer<RegistrarPago, CompromisoDetalleDto, CompromisoDetalleDto>(
            RegistrarPago,
            { data: compromiso, etiqueta: 'Registrar pago' },
          ).closed,
      ),
      filter((c): c is CompromisoDetalleDto => !!c),
      tap(() => this.completar('Pago registrado.')),
    );
  }

  reclamar(
    compromiso: Pick<CompromisoFilaDto, 'id' | 'identificador' | 'proveedor'>,
  ): Observable<CompromisoDetalleDto> {
    return this.dialogo
      .abrirDrawer<AbrirReclamo, typeof compromiso, CompromisoDetalleDto>(AbrirReclamo, {
        data: compromiso,
        etiqueta: 'Abrir reclamo',
      })
      .closed.pipe(
        filter((c): c is CompromisoDetalleDto => !!c),
        tap(() => this.completar('Reclamo abierto.')),
      );
  }

  resolver(id: number): Observable<CompromisoDetalleDto> {
    return this.api.obtener(id).pipe(
      switchMap(
        (compromiso) =>
          this.dialogo.abrirDrawer<ResolverReclamo, CompromisoDetalleDto, CompromisoDetalleDto>(
            ResolverReclamo,
            { data: compromiso, etiqueta: 'Resolver reclamo' },
          ).closed,
      ),
      filter((c): c is CompromisoDetalleDto => !!c),
      tap(() => this.completar('Reclamo resuelto.')),
    );
  }

  private completar(mensaje: string): void {
    this.toasts.exito(mensaje);
    this.contador.actualizar();
  }
}
