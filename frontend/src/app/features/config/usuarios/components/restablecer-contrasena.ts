import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';

/** Contraseña de un empleado: de 8 a 72 caracteres, igual que en el backend. */
export const VALIDADORES_CONTRASENA = [
  Validators.required,
  Validators.minLength(8),
  Validators.maxLength(72),
];

interface DatosRestablecer {
  nombreUsuario: string;
}

/** La repetición tiene que coincidir con la contraseña. */
function coincide(grupo: AbstractControl): ValidationErrors | null {
  const { contrasena, repeticion } = grupo.value as { contrasena: string; repeticion: string };
  return repeticion && contrasena !== repeticion ? { distintas: true } : null;
}

/**
 * Drawer para definir una nueva contraseña (RNS-USU-03). Cierra con la contraseña elegida; quien lo abre llama a la
 * API. No requiere mockup: usa `app-drawer` del sistema de diseño.
 */
@Component({
  selector: 'app-restablecer-contrasena',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Restablecer contraseña">
      <form
        id="form-restablecer"
        class="formulario restablecer"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          Nueva contraseña para «{{ datos.nombreUsuario }}». Reemplaza a la anterior de inmediato y
          debe comunicarse al usuario por un medio seguro.
        </p>
        <app-campo
          etiqueta="Nueva contraseña"
          obligatorio
          ayuda="Entre 8 y 72 caracteres."
          [error]="errorDe('contrasena')"
        >
          <input
            appInput
            type="password"
            formControlName="contrasena"
            autocomplete="new-password"
            maxlength="72"
          />
        </app-campo>
        <app-campo etiqueta="Repetir contraseña" obligatorio [error]="errorRepeticion()">
          <input
            appInput
            type="password"
            formControlName="repeticion"
            autocomplete="new-password"
            maxlength="72"
          />
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-restablecer">
          Restablecer contraseña
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .restablecer {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class RestablecerContrasena {
  protected readonly datos = inject<DatosRestablecer>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<string>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group(
    {
      contrasena: ['', VALIDADORES_CONTRASENA],
      repeticion: ['', Validators.required],
    },
    { validators: coincide },
  );

  protected errorDe(campo: 'contrasena' | 'repeticion'): string | null {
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
    this.ref.close(this.form.controls.contrasena.value);
  }
}

/** Abre el drawer y emite la nueva contraseña si se confirma. Si se cancela, no emite. */
export function abrirRestablecerContrasena(
  dialogo: DialogoService,
  nombreUsuario: string,
): Observable<string> {
  return dialogo
    .abrirDrawer<RestablecerContrasena, DatosRestablecer, string>(RestablecerContrasena, {
      data: { nombreUsuario },
      etiqueta: `Restablecer la contraseña de ${nombreUsuario}`,
    })
    .closed.pipe(
      filter(
        (contrasena): contrasena is string =>
          typeof contrasena === 'string' && contrasena.length > 0,
      ),
    );
}
