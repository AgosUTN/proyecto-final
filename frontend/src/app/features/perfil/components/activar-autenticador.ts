import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { applyServerErrors } from '@shared/forms/server-errors';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { ClaveAutenticadorDto, PerfilDto } from '../data-access/models/perfil.dto';
import { VALIDADORES_CODIGO, textoDeCodigo } from './codigo-verificacion';

/** Operaciones que resuelve quien abre el drawer: el componente no llama a la API. */
export interface DatosActivacion {
  iniciar: (contrasena: string) => Observable<ClaveAutenticadorDto>;
  activar: (codigo: string) => Observable<PerfilDto>;
}

function codigoDe(error: unknown): string {
  return (error as { code?: string } | null)?.code ?? '';
}

/**
 * Drawer de la activación de la verificación en dos pasos (decisiones de implementación, USUARIO). Primero pide la
 * contraseña; después muestra la clave como código QR y como texto, y confirma con un código de la aplicación de
 * autenticador. Cierra con el perfil una vez activada.
 */
@Component({
  selector: 'app-activar-autenticador',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Alerta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Activar verificación en dos pasos">
      @if (clave(); as c) {
        <form
          id="form-activacion"
          class="formulario cuenta-drawer"
          [formGroup]="formCodigo"
          (ngSubmit)="activar()"
          novalidate
        >
          <p class="t-sec">
            Escanear el código QR con la aplicación de autenticador. Si no es posible escanearlo,
            ingresar la clave en la aplicación.
          </p>
          @if (error(); as mensaje) {
            <app-alerta tono="error" rol="alert" titulo="La verificación no se activó.">{{
              mensaje
            }}</app-alerta>
          }
          <img
            class="activacion__qr"
            [src]="c.qr"
            width="200"
            height="200"
            alt="Código QR con la clave de la cuenta para la aplicación de autenticador"
          />
          <dl class="datos activacion__clave">
            <div>
              <dt>Clave para ingreso manual</dt>
              <dd class="activacion__clave-valor">{{ claveLegible() }}</dd>
            </div>
          </dl>
          <app-campo
            etiqueta="Código de verificación"
            obligatorio
            ayuda="Código de 6 dígitos que muestra la aplicación después de registrar la cuenta."
            [error]="errorCodigo()"
          >
            <input
              appInput
              formControlName="codigo"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
            />
          </app-campo>
        </form>
      } @else {
        <form
          id="form-activacion"
          class="formulario cuenta-drawer"
          [formGroup]="formContrasena"
          (ngSubmit)="iniciar()"
          novalidate
        >
          <p class="t-sec">
            La verificación en dos pasos requiere una aplicación de autenticador instalada en el
            teléfono, como Google Authenticator o Microsoft Authenticator. Una vez activa, el inicio
            de sesión solicita, además de la contraseña, el código de 6 dígitos que genera la
            aplicación.
          </p>
          @if (error(); as mensaje) {
            <app-alerta tono="error" rol="alert" titulo="La activación no se inició.">{{
              mensaje
            }}</app-alerta>
          }
          <app-campo
            etiqueta="Contraseña"
            obligatorio
            ayuda="Contraseña de la cuenta, para confirmar la identidad."
            [error]="errorContrasena()"
          >
            <input
              appInput
              type="password"
              formControlName="contrasena"
              autocomplete="current-password"
              maxlength="72"
            />
          </app-campo>
        </form>
      }
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-activacion" [cargando]="guardando()">
          {{ clave() ? 'Activar verificación' : 'Continuar' }}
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

    .activacion__qr {
      align-self: center;
      border: 1px solid var(--borde);
      border-radius: var(--r-md);
    }

    .activacion__clave {
      border: 1px solid var(--borde);
      border-radius: var(--r-md);
    }

    .activacion__clave-valor {
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }
  `,
})
export class ActivarAutenticador {
  protected readonly datos = inject<DatosActivacion>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PerfilDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formContrasena = this.fb.group({
    contrasena: ['', [Validators.required, Validators.maxLength(72)]],
  });
  protected readonly formCodigo = this.fb.group({ codigo: ['', VALIDADORES_CODIGO] });

  /** Clave generada: con ella, el drawer pasa al segundo paso. */
  protected readonly clave = signal<ClaveAutenticadorDto | null>(null);
  /** La clave en grupos de cuatro caracteres, para copiarla a mano. */
  protected readonly claveLegible = computed(
    () =>
      this.clave()
        ?.clave.match(/.{1,4}/g)
        ?.join(' ') ?? '',
  );
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected errorContrasena(): string | null {
    const control = this.formContrasena.controls.contrasena;
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected errorCodigo(): string | null {
    const control = this.formCodigo.controls.codigo;
    return control.touched || this.enviado() ? textoDeCodigo(control) : null;
  }

  protected iniciar(): void {
    this.enviado.set(true);
    if (this.formContrasena.invalid || this.guardando()) return;

    this.guardando.set(true);
    this.error.set(null);
    this.datos
      .iniciar(this.formContrasena.controls.contrasena.value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (clave) => {
          this.guardando.set(false);
          this.enviado.set(false);
          this.clave.set(clave);
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.formContrasena, error))
            this.error.set(textoDeError(codigoDe(error)));
        },
      });
  }

  protected activar(): void {
    this.enviado.set(true);
    if (this.formCodigo.invalid || this.guardando()) return;

    this.guardando.set(true);
    this.error.set(null);
    this.datos
      .activar(this.formCodigo.controls.codigo.value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (perfil) => this.ref.close(perfil),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.formCodigo, error))
            this.error.set(textoDeError(codigoDe(error)));
        },
      });
  }
}

/** Abre el drawer y emite el perfil una vez activada la verificación. Si se cancela, no emite. */
export function abrirActivarAutenticador(
  dialogo: DialogoService,
  datos: DatosActivacion,
): Observable<PerfilDto> {
  return dialogo
    .abrirDrawer<ActivarAutenticador, DatosActivacion, PerfilDto>(ActivarAutenticador, {
      data: datos,
      etiqueta: 'Activar la verificación en dos pasos',
    })
    .closed.pipe(filter((perfil): perfil is PerfilDto => perfil !== undefined));
}
