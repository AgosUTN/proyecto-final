import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Alerta, Boton, Campo, InputCampo } from '@shared/ui';
import { CodigoEnviadoDto, MetodoVerificacion } from '../data-access/models/perfil.dto';

/** Código de 6 dígitos, de la aplicación de autenticador o del correo electrónico. */
export const VALIDADORES_CODIGO = [Validators.required, Validators.pattern(/^\d{6}$/)];

/** Texto del error de un campo de código; `null` si no tiene errores. */
export function textoDeCodigo(control: FormControl<string>): string | null {
  if (control.errors?.['pattern']) return 'El código tiene 6 dígitos.';
  return textoDeValidacion(control.errors);
}

/**
 * Campo del código de verificación de una operación sobre la propia cuenta, con la elección de su origen: el correo
 * electrónico del usuario o, si la tiene activa, la aplicación de autenticador. El envío por correo lo resuelve quien
 * usa el componente (`enviar`).
 *
 * <app-codigo-verificacion [control]="form.controls.codigo" [(metodo)]="metodo" [enviar]="datos.enviarCodigo" />
 */
@Component({
  selector: 'app-codigo-verificacion',
  imports: [ReactiveFormsModule, Campo, InputCampo, Boton, Alerta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'codigo' },
  template: `
    <app-campo
      etiqueta="Código de verificación"
      obligatorio
      [ayuda]="ayuda()"
      [error]="mostrarErrores() || control().touched ? error() : null"
    >
      <input
        appInput
        [formControl]="control()"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
      />
    </app-campo>
    @if (aviso(); as mensaje) {
      <app-alerta tono="info" rol="status">{{ mensaje }}</app-alerta>
    }
    @if (errorEnvio(); as mensaje) {
      <app-alerta tono="error" rol="alert">{{ mensaje }}</app-alerta>
    }
    <div class="codigo__acciones">
      @if (metodo() === 'APLICACION') {
        <button
          appBoton="terciario"
          tamanio="sm"
          type="button"
          [cargando]="enviando()"
          (click)="enviarPorCorreo()"
        >
          Enviar un código por correo electrónico
        </button>
      } @else {
        <button
          appBoton="secundario"
          tamanio="sm"
          type="button"
          [cargando]="enviando()"
          (click)="enviarPorCorreo()"
        >
          {{ destino() ? 'Enviar otro código' : 'Enviar código' }}
        </button>
        @if (conAplicacion()) {
          <button appBoton="terciario" tamanio="sm" type="button" (click)="usarAplicacion()">
            Usar la aplicación de autenticador
          </button>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--esp-3);
    }

    .codigo__acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--esp-2);
    }
  `,
})
export class CodigoVerificacion {
  private readonly destroyRef = inject(DestroyRef);

  readonly control = input.required<FormControl<string>>();
  /** Origen del código. Con `APLICACION`, el envío por correo queda como alternativa. */
  readonly metodo = model.required<MetodoVerificacion>();
  /** Si el usuario tiene activa la aplicación de autenticador. */
  readonly conAplicacion = input(false);
  /** Envía el código al correo electrónico del usuario. */
  readonly enviar = input.required<() => Observable<CodigoEnviadoDto>>();
  /** Muestra el error del campo aunque no se haya tocado (formulario enviado). */
  readonly mostrarErrores = input(false);

  protected readonly enviando = signal(false);
  /** Dirección, con su parte local oculta, a la que se envió el último código. */
  protected readonly destino = signal<string | null>(null);
  protected readonly errorEnvio = signal<string | null>(null);

  protected readonly ayuda = computed(() =>
    this.metodo() === 'APLICACION'
      ? 'Código de 6 dígitos de la aplicación de autenticador.'
      : 'Código de 6 dígitos enviado al correo electrónico de la cuenta.',
  );
  protected readonly aviso = computed(() => {
    const destino = this.destino();
    return this.metodo() === 'CORREO' && destino
      ? `Se envió un código a ${destino}. Vence a los 10 minutos y se utiliza una sola vez.`
      : null;
  });

  protected error(): string | null {
    return textoDeCodigo(this.control());
  }

  protected enviarPorCorreo(): void {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.errorEnvio.set(null);
    this.enviar()()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (envio) => {
          this.enviando.set(false);
          this.destino.set(envio.destino);
          if (this.metodo() !== 'CORREO') {
            this.metodo.set('CORREO');
            this.control().reset();
          }
        },
        error: (error: unknown) => {
          this.enviando.set(false);
          this.errorEnvio.set(textoDeError((error as { code?: string } | null)?.code ?? ''));
        },
      });
  }

  protected usarAplicacion(): void {
    this.metodo.set('APLICACION');
    this.errorEnvio.set(null);
    this.control().reset();
  }
}
