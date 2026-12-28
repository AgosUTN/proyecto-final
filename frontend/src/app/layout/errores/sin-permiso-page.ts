import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Boton, Cabecera, EstadoVacio } from '@shared/ui';

/** Acceso denegado: destino de permissionGuard y de las respuestas 403 (arquitectura, 5.6 y 5.7). */
@Component({
  selector: 'app-sin-permiso-page',
  imports: [Cabecera, EstadoVacio, Boton, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-cabecera titulo="Acceso restringido" />
    <div class="panel">
      <app-estado-vacio
        icono="alerta"
        titulo="El usuario no tiene permiso para acceder a esta sección"
        texto="Para solicitar acceso, contactar al administrador del sistema."
      >
        <a vacio-acciones appBoton="secundario" routerLink="/panel">Ir al inicio</a>
      </app-estado-vacio>
    </div>
  `,
})
export default class SinPermisoPage {}
