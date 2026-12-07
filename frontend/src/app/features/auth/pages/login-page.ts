import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MetodoVerificacion } from '@core/auth/auth.api';
import { AuthStore } from '@core/auth/auth.store';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { NOMBRE_APP } from '@core/navigation/titulo.strategy';
import { applyServerErrors } from '@shared/forms/server-errors';
import { Alerta, Boton, Campo, InputCampo, Panel } from '@shared/ui';

type CampoLogin = 'nombreUsuario' | 'contrasena';

/** Código de 6 dígitos, de la aplicación de autenticador o del correo electrónico. */
const FORMATO_CODIGO = /^\d{6}$/;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Inicio de sesión del personal (arquitectura-frontend.md, sección 5.6). Sin mockup propio: un panel centrado con los
 * componentes del sistema de diseño. Si el usuario activó la verificación en dos pasos, el mismo panel pide después el
 * código de la aplicación de autenticador o, como alternativa, uno enviado por correo electrónico. Al ingresar, vuelve
 * a la ruta pedida (`volver`) o al panel.
 */
@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, Panel, Campo, InputCampo, Boton, Alerta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export default class LoginPage {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Ruta a la que se vuelve después de iniciar sesión (query param `volver`). */
  readonly volver = input<string>();

  protected readonly nombreApp = NOMBRE_APP;
  protected readonly form = this.fb.group({
    nombreUsuario: ['', [Validators.required, Validators.maxLength(50)]],
    contrasena: ['', [Validators.required, Validators.maxLength(72)]],
  });
  protected readonly formCodigo = this.fb.group({
    codigo: ['', [Validators.required, Validators.pattern(FORMATO_CODIGO)]],
  });

  /** `codigo`: la contraseña fue aceptada y falta el segundo paso. */
  protected readonly paso = signal<'credenciales' | 'codigo'>('credenciales');
  protected readonly metodo = signal<MetodoVerificacion>('APLICACION');
  /** Dirección, con su parte local oculta, a la que se envió el código. */
  protected readonly destino = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly enviandoCorreo = signal(false);
  protected readonly enviado = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly descripcionCodigo = computed(() =>
    this.metodo() === 'CORREO'
      ? `Se envió un código de 6 dígitos a ${this.destino()}. Vence a los 10 minutos.`
      : 'La cuenta tiene activa la verificación en dos pasos. Ingresar el código de 6 dígitos de la aplicación de autenticador.',
  );

  protected errorDe(campo: CampoLogin): string | null {
    const control = this.form.controls[campo];
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected errorCodigo(): string | null {
    const control = this.formCodigo.controls.codigo;
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['pattern']) return 'El código tiene 6 dígitos.';
    return textoDeValidacion(control.errors);
  }

  protected async ingresar(): Promise<void> {
    this.enviado.set(true);
    if (this.form.invalid || this.enviando()) return;

    this.enviando.set(true);
    this.error.set(null);
    try {
      const segundoPaso = await this.auth.iniciarSesion(this.form.getRawValue());
      if (segundoPaso) this.pedirCodigo();
      else await this.router.navigateByUrl(this.destinoDeIngreso());
    } catch (error) {
      this.error.set(textoDeError(codigoDe(error)));
    } finally {
      this.enviando.set(false);
    }
  }

  protected async verificar(): Promise<void> {
    this.enviado.set(true);
    if (this.formCodigo.invalid || this.enviando()) return;

    this.enviando.set(true);
    this.error.set(null);
    try {
      await this.auth.verificarInicio({
        codigo: this.formCodigo.controls.codigo.value,
        metodo: this.metodo(),
      });
      await this.router.navigateByUrl(this.destinoDeIngreso());
    } catch (error) {
      if (codigoDe(error) === 'VERIFICACION_VENCIDA') {
        this.volverAlInicio();
        this.error.set(textoDeError('VERIFICACION_VENCIDA'));
      } else if (!applyServerErrors(this.formCodigo, error)) {
        this.error.set(textoDeError(codigoDe(error)));
      }
    } finally {
      this.enviando.set(false);
    }
  }

  /** Alternativa para quien no tiene el teléfono: un código enviado al correo electrónico del usuario. */
  protected async enviarPorCorreo(): Promise<void> {
    if (this.enviandoCorreo()) return;
    this.enviandoCorreo.set(true);
    this.error.set(null);
    try {
      const envio = await this.auth.enviarCodigoDeInicio();
      this.destino.set(envio.destino);
      this.metodo.set('CORREO');
      this.limpiarCodigo();
    } catch (error) {
      if (codigoDe(error) === 'VERIFICACION_VENCIDA') this.volverAlInicio();
      this.error.set(textoDeError(codigoDe(error)));
    } finally {
      this.enviandoCorreo.set(false);
    }
  }

  protected usarAplicacion(): void {
    this.metodo.set('APLICACION');
    this.error.set(null);
    this.limpiarCodigo();
  }

  protected volverAlInicio(): void {
    this.paso.set('credenciales');
    this.metodo.set('APLICACION');
    this.destino.set(null);
    this.error.set(null);
    this.enviado.set(false);
    this.form.controls.contrasena.reset();
    this.limpiarCodigo();
  }

  private pedirCodigo(): void {
    this.paso.set('codigo');
    this.enviado.set(false);
    this.limpiarCodigo();
  }

  private limpiarCodigo(): void {
    this.formCodigo.reset();
    this.enviado.set(false);
  }

  /** Solo rutas internas: evita redirigir a otro sitio con un `volver` manipulado. */
  private destinoDeIngreso(): string {
    const volver = this.volver();
    return volver?.startsWith('/') && !volver.startsWith('//') ? volver : '/panel';
  }
}
