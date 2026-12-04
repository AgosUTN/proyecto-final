import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, Signal, computed, inject } from '@angular/core';
import { Alerta, Boton, DialogoService, Drawer } from '@shared/ui';
import {
  FotoDto,
  ProductoDetalleDto,
  VarianteDto,
} from '../data-access/models/producto-detalle.dto';
import { FotosVariante } from './fotos-variante';

/**
 * Datos del drawer. El producto llega como signal: cada operación de fotos lo reemplaza con la respuesta del backend y
 * el drawer muestra el resultado sin cerrarse.
 */
export interface DatosFotosDrawer {
  producto: Signal<ProductoDetalleDto | null>;
  varianteId: number;
  editable: boolean;
  /** Variante con una operación de fotos en curso. */
  ocupada: Signal<number | null>;
  /** Error de la última operación: se muestra dentro del drawer, que tapa el aviso de la página. */
  error: Signal<string | null>;
  subir: (varianteId: number, archivo: File) => void;
  ordenar: (varianteId: number, ids: number[]) => void;
  eliminar: (variante: VarianteDto, foto: FotoDto) => void;
}

/** Atributos de la variante para el subtítulo: «Ámbar · 350 ml · Variante principal». */
function descripcion(variante: VarianteDto): string {
  const partes = [variante.color, variante.material, variante.tamanio].filter(
    (p): p is string => !!p,
  );
  if (variante.esPrincipal) partes.push('Variante principal');
  return partes.join(' · ');
}

/**
 * Drawer con las fotos de una variante (RNS-STK-04/06, mockup 25): agregar, quitar y reordenar. Los cambios se guardan al
 * momento; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-fotos-drawer',
  imports: [Drawer, Alerta, Boton, FotosVariante],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Fotos de la variante">
      @if (variante(); as v) {
        <div class="fotos-drawer">
          @if (detalle(); as d) {
            <p class="t-peq t-sec fotos-drawer__variante">{{ d }}</p>
          }
          <p class="t-peq t-sec fotos-drawer__nota">
            JPG, PNG o WebP de hasta 5 MB, hasta 10 por variante. La primera es la que se muestra
            primero. Los cambios se guardan al momento.
          </p>
          @if (datos.error(); as mensaje) {
            <app-alerta tono="error" rol="alert" titulo="La operación no se completó.">{{
              mensaje
            }}</app-alerta>
          }
          <app-fotos-variante
            [sku]="v.codigoSku"
            [fotos]="v.fotos"
            [esPrincipal]="v.esPrincipal"
            [editable]="datos.editable"
            [ocupado]="datos.ocupada() === v.id"
            (subir)="datos.subir(v.id, $event)"
            (ordenar)="datos.ordenar(v.id, $event)"
            (eliminar)="datos.eliminar(v, $event)"
          />
        </div>
      }
      <ng-container drawer-pie>
        <button appBoton="secundario" type="button" (click)="ref.close()">Cerrar</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .fotos-drawer {
      display: flex;
      flex-direction: column;
      gap: var(--esp-4);
    }

    .fotos-drawer__variante {
      margin: calc(-1 * var(--esp-2)) 0 0;
    }

    .fotos-drawer__nota {
      margin: 0;
    }
  `,
})
export class FotosDrawer {
  protected readonly datos = inject<DatosFotosDrawer>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);

  protected readonly variante = computed(
    () => this.datos.producto()?.variantes.find((v) => v.id === this.datos.varianteId) ?? null,
  );
  protected readonly detalle = computed(() => {
    const v = this.variante();
    return v ? descripcion(v) : null;
  });
}

/** Abre el drawer de fotos de la variante. */
export function abrirFotosVariante(dialogo: DialogoService, datos: DatosFotosDrawer): void {
  dialogo.abrirDrawer<FotosDrawer, DatosFotosDrawer, void>(FotosDrawer, {
    data: datos,
    etiqueta: 'Fotos de la variante',
  });
}
