import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { applyServerErrors } from '@shared/forms/server-errors';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import {
  CambioContrasenaDto,
  CodigoEnviadoDto,
  MetodoVerificacion,
  PerfilDto,
} from '../data-access/models/perfil.dto';
import { CodigoVerificacion, VALIDADORES_CODIGO } from './codigo-verificacion';

/** Operaciones que resuelve quien abre el drawer: el componente no llama a la API. */
export interface DatosCambioContrasena {
  /** Si el usuario tiene activa la aplicación de autenticador: su código reemplaza al del correo. */
  autenticadorActivo: boolean;
  enviarCodigo: () => Observable<CodigoEnviadoDto>;
  cambiar: (dto: CambioContrasenaDto) => Observable<PerfilDto>;
}

type CampoContrasena = 'contrasenaActual' | 'contrasenaNueva' | 'repeticion';

/** La repetición tiene que coincidir con la contraseña nueva. */
function coincide(grupo: AbstractControl): ValidationErrors | null {
  const { contrasenaNueva, repeticion } = grupo.value as {
    contrasenaNueva: string;
    repeticion: string;
  };
  return repeticion && contrasenaNueva !== repeticion ? { distintas: true } : null;
}

/**
 * Drawer del cambio de la propia contraseña (decisiones de implementación, USUARIO): contraseña actual, contraseña
 * nueva y un código de verificación, del correo electrónico o de la aplicación de autenticador. Cierra con el perfil
 * una vez cambiada la contraseña; los errores del servidor se muestran sin cerrarlo.
 */
@Component({
  selector: 'app-cambiar-contrasena',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Alerta, CodigoVerificacion],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Cambiar contraseña">
      <form
        id="form-contrasena"
        class="formulario cuenta-drawer"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          El cambio cierra las sesiones iniciadas en otros dispositivos y se informa por correo
          electrónico.
        </p>
        @if (error(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="La contraseña no se cambió.">{{
            mensaje
          }}</app-alerta>
        }
        <app-campo etiqueta="Contraseña actual" obligatorio [error]="errorDe('contrasenaActual')">
          <input
            appInput
            type="password"
            formControlName="contrasenaActual"
            autocomplete="current-password"
            maxlength="72"
          />
        </app-campo>
        <app-campo
          etiqueta="Contraseña nueva"
          obligatorio
          ayuda="Entre 8 y 72 caracteres."
          [error]="errorDe('contrasenaNueva')"
        >
          <input
            appInput
            type="password"
            formControlName="contrasenaNueva"
            autocomplete="new-password"
            maxlength="72"
          />
        </app-campo>
        <app-campo etiqueta="Repetir contraseña nueva" obligatorio [error]="errorRepeticion()">
          <input
            appInput
            type="password"
            formControlName="repeticion"
            autocomplete="new-password"
            maxlength="72"
          />
        </app-campo>
        <app-codigo-verificacion
          [control]="form.controls.codigo"
          [(metodo)]="metodo"
          [conAplicacion]="datos.autenticadorActivo"
          [enviar]="datos.enviarCodigo"
          [mostrarErrores]="enviado()"
        />
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-contrasena" [cargando]="guardando()">
          Cambiar contraseña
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
export class CambiarContrasena {
  protected readonly datos = inject<DatosCambioContrasena>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PerfilDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly metodo = signal<MetodoVerificacion>(
    this.datos.autenticadorActivo ? 'APLICACION' : 'CORREO',
  );
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group(
    {
      contrasenaActual: ['', [Validators.required, Validators.maxLength(72)]],
      contrasenaNueva: [
        '',
        [Validators.required, Validators.minLength(8), Validators.maxLength(72)],
      ],
      repeticion: ['', Validators.required],
      codigo: ['', VALIDADORES_CODIGO],
    },
    { validators: coincide },
  );

  protected errorDe(campo: CampoContrasena): string | null {
    const control = this.form.controls[campo];
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected errorRepeticion(): string | null {
    const control = this.form.controls.repeticion;
    if (!(control.touched || this.enviado())) return null;
    if (this.form.hasError('distintas')) return 'Las contraseñas no coinciden.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.guardando()) return;

    const { contrasenaActual, contrasenaNueva, codigo } = this.form.getRawValue();
    this.guardando.set(true);
    this.error.set(null);
    this.datos
      .cambiar({ contrasenaActual, contrasenaNueva, codigo, metodo: this.metodo() })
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

/** Abre el drawer y emite el perfil una vez cambiada la contraseña. Si se cancela, no emite. */
export function abrirCambiarContrasena(
  dialogo: DialogoService,
  datos: DatosCambioContrasena,
): Observable<PerfilDto> {
  return dialogo
    .abrirDrawer<CambiarContrasena, DatosCambioContrasena, PerfilDto>(CambiarContrasena, {
      data: datos,
      etiqueta: 'Cambiar la contraseña de la cuenta',
    })
    .closed.pipe(filter((perfil): perfil is PerfilDto => perfil !== undefined));
}
