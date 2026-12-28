import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ContadorNav } from '@core/navigation/feature.types';
import { Respuesta } from '@shared/data-access/api.types';
import { textoDeVencidasYPorVencer } from './compromiso';
import { ContadorVencimientosDto } from './models/compromiso.dto';

/**
 * Aviso del menú con las cuotas vencidas y por vencer (CUU6.2). Se actualiza al registrar un pago y al recorrer las
 * pantallas de compras, donde una factura o su anulación cambian los compromisos. Si la consulta falla, no se muestra.
 */
@Injectable({ providedIn: 'root' })
export class ContadorVencimientos {
  private readonly recurso = httpResource<Respuesta<ContadorVencimientosDto>>(
    () => 'compromisos-pago/vencimientos/contador',
  );

  readonly aviso = computed<ContadorNav | null>(() => {
    if (!this.recurso.hasValue()) return null;
    const { vencidos, porVencer } = this.recurso.value().datos;
    const total = vencidos + porVencer;
    return total === 0
      ? null
      : {
          cantidad: total,
          descripcion: textoDeVencidasYPorVencer(vencidos, porVencer),
          tono: vencidos > 0 ? 'error' : 'adv',
        };
  });

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd && e.urlAfterRedirects.startsWith('/compras')),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.actualizar());
  }

  actualizar(): void {
    this.recurso.reload();
  }
}
