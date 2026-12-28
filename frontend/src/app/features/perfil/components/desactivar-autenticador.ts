import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { applyServerErrors } from '@shared/forms/server-errors';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import {
  AutenticadorBajaDto,
  CodigoEnviadoDto,
  MetodoVerificacion,
  PerfilDto,
} from '../data-access/models/perfil.dto';
import { CodigoVerificacion, VALIDADORES_CODIGO } from './codigo-verificacion';

/** Operaciones que resuelve quien abre el drawer: el componente no llama a la API. */
export interface DatosDesactivacion {
  enviarCodigo: () => Observable<CodigoEnviadoDto>;
  desactivar: (dto: AutenticadorBajaDto) => Observable<PerfilDto>;
}

/**
 * Drawer para desactivar la verificación en dos pasos (decisiones de implementación, USUARIO): contraseña y un código,
 * de la aplicación de autenticador o del correo electrónico. Cierra con el perfil una vez desactivada.
 */
@Component({
  selector: 'app-desactivar-autenticador',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Alerta, CodigoVerificacion],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Desactivar verificación en dos pasos">
      <form
        id="form-desactivacion"
        class="formulario cuenta-drawer"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          El inicio de sesión volverá a solicitar solo la contraseña y la clave registrada en la
          aplicación de autenticador dejará de servir. La verificación puede activarse nuevamente en
          cualquier momento.
        </p>
        @if (error(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="La verificación no se desactivó.">{{
            mensaje
          }}</app-alerta>
        }
        <app-campo etiqueta="Contraseña" obligatorio [error]="errorContrasena()">
          <input
            appInput
            type="password"
            formControlName="contrasena"
            autocomplete="current-password"
            maxlength="72"
          />
        </app-campo>
        <app-codigo-verificacion
          [control]="form.controls.codigo"
          [(metodo)]="metodo"
          [conAplicacion]="true"
          [enviar]="datos.enviarCodigo"
          [mostrarErrores]="enviado()"
        />
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="peligro" type="submit" form="form-desactivacion" [cargando]="guardando()">
          Desactivar verificación
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .cuenta-drawer {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class DesactivarAutenticador {
  protected readonly datos = inject<DatosDesactivacion>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PerfilDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly metodo = signal<MetodoVerificacion>('APLICACION');
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group({
    contrasena: ['', [Validators.required, Validators.maxLength(72)]],
    codigo: ['', VALIDADORES_CODIGO],
  });

  protected errorContrasena(): string | null {
    const control = this.form.controls.contrasena;
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.guardando()) return;

    this.guardando.set(true);
    this.error.set(null);
    this.datos
      .desactivar({ ...this.form.getRawValue(), metodo: this.metodo() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (perfil) => this.ref.close(perfil),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error)) {
            this.error.set(textoDeError((error as { code?: string } | null)?.code ?? ''));
          }
        },
      });
  }
}

/** Abre el drawer y emite el perfil una vez desactivada la verificación. Si se cancela, no emite. */
export function abrirDesactivarAutenticador(
  dialogo: DialogoService,
  datos: DatosDesactivacion,
): Observable<PerfilDto> {
  return dialogo
    .abrirDrawer<DesactivarAutenticador, DatosDesactivacion, PerfilDto>(DesactivarAutenticador, {
      data: datos,
      etiqueta: 'Desactivar la verificación en dos pasos',
    })
    .closed.pipe(filter((perfil): perfil is PerfilDto => perfil !== undefined));
}
