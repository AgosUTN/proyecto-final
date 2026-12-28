import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Boton,
  Cabecera,
  DialogoService,
  EstadoVacio,
  Panel,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { abrirActivarAutenticador } from '../components/activar-autenticador';
import { abrirCambiarContrasena } from '../components/cambiar-contrasena';
import { abrirDesactivarAutenticador } from '../components/desactivar-autenticador';
import { PerfilDto } from '../data-access/models/perfil.dto';
import { PerfilApi } from '../data-access/perfil.api';

/**
 * Perfil del usuario de la sesión (patrón Detalle): datos de la cuenta, cambio de la propia contraseña y verificación
 * en dos pasos con una aplicación de autenticador (decisiones de implementación, USUARIO). Las tres operaciones se
 * resuelven en un drawer, que recibe de esta página las llamadas a la API.
 */
@Component({
  selector: 'app-perfil-page',
  imports: [
    Cabecera,
    Panel,
    Sello,
    Boton,
    EstadoVacio,
    Skeleton,
    SeccionesPagina,
    SeccionDePagina,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './perfil-page.html',
  styleUrl: './perfil-page.scss',
})
export default class PerfilPage {
  private readonly api = inject(PerfilApi);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Pestañas de la pantalla en teléfono. */
  protected readonly secciones: SeccionPagina[] = [
    { id: 'contrasena', etiqueta: 'Contraseña' },
    { id: 'verificacion', etiqueta: 'Verificación' },
    { id: 'datos', etiqueta: 'Datos' },
  ];

  protected readonly carga = httpResource<Respuesta<PerfilDto>>(() => this.api.perfilUrl);
  /** Perfil que devolvió la última operación: evita volver a consultarlo. */
  private readonly actualizado = signal<PerfilDto | null>(null);

  protected readonly perfil = computed(
    () => this.actualizado() ?? (this.carga.hasValue() ? this.carga.value().datos : null),
  );
  protected readonly errorCarga = computed(() => {
    const error = this.carga.error();
    return error ? textoDeError(error instanceof ApiError ? error.code : '') : null;
  });
  protected readonly bajada = computed(() => {
    const perfil = this.perfil();
    if (!perfil) return null;
    const verificacion = perfil.autenticadorActivo
      ? 'El inicio de sesión solicita la contraseña y un código de la aplicación de autenticador.'
      : 'El inicio de sesión solicita solo la contraseña.';
    return `Cuenta «${perfil.nombreUsuario}», con el rol ${perfil.rol}. ${verificacion}`;
  });

  protected reintentar(): void {
    this.actualizado.set(null);
    this.carga.reload();
  }

  protected cambiarContrasena(): void {
    const perfil = this.perfil();
    if (!perfil) return;
    abrirCambiarContrasena(this.dialogo, {
      autenticadorActivo: perfil.autenticadorActivo,
      enviarCodigo: () => this.api.enviarCodigoDeContrasena(),
      cambiar: (dto) => this.api.cambiarContrasena(dto),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((nuevo) => {
        this.actualizado.set(nuevo);
        this.toasts.exito('Contraseña cambiada.');
      });
  }

  protected activarAutenticador(): void {
    abrirActivarAutenticador(this.dialogo, {
      iniciar: (contrasena) => this.api.iniciarAutenticador(contrasena),
      activar: (codigo) => this.api.activarAutenticador(codigo),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((nuevo) => {
        this.actualizado.set(nuevo);
        this.toasts.exito('Verificación en dos pasos activada.');
      });
  }

  protected desactivarAutenticador(): void {
    abrirDesactivarAutenticador(this.dialogo, {
      enviarCodigo: () => this.api.enviarCodigoDeAutenticador(),
      desactivar: (dto) => this.api.desactivarAutenticador(dto),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((nuevo) => {
        this.actualizado.set(nuevo);
        this.toasts.exito('Verificación en dos pasos desactivada.');
      });
  }
}
