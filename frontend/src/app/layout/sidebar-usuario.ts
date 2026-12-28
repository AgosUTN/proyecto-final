import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { Boton } from '@shared/ui';

/**
 * Bloque del usuario al pie del menú lateral: lleva a su perfil y cierra la sesión. Queda a la vista aunque el menú no
 * entre en la ventana. Dentro del drawer de teléfono, lo cierra al navegar.
 */
@Component({
  selector: 'app-sidebar-usuario',
  imports: [RouterLink, RouterLinkActive, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (usuario(); as u) {
      <a
        class="usuario__datos"
        routerLink="/perfil"
        routerLinkActive
        ariaCurrentWhenActive="page"
        (click)="drawer?.close()"
      >
        <span class="usuario__nombre"><span class="sr-only">Perfil de </span>{{ u.nombre }}</span>
        <span class="usuario__rol">{{ u.rol }}</span>
      </a>
      <button
        appBoton="terciario"
        tamanio="sm"
        type="button"
        [cargando]="cerrando()"
        (click)="cerrarSesion()"
      >
        Cerrar sesión
      </button>
    }
  `,
  styleUrl: './sidebar-usuario.scss',
})
export class SidebarUsuario {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  protected readonly drawer = inject(DialogRef, { optional: true });
  protected readonly usuario = this.auth.usuario;
  protected readonly cerrando = signal(false);

  protected async cerrarSesion(): Promise<void> {
    this.cerrando.set(true);
    try {
      await this.auth.cerrarSesion();
    } finally {
      this.cerrando.set(false);
      this.drawer?.close();
      await this.router.navigate(['/login']);
    }
  }
}
