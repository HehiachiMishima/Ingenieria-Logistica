import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, finalize, map } from 'rxjs';
import { mensajeDeError } from '../../../../../../core/errors/error.util';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { Modal } from '../../../../../../shared/ui/modal/modal';
import { AreasApi } from '../../../data/areas.api';
import { CentrosApi } from '../../../data/centros.api';
import { SistemasApi } from '../../../data/sistemas.api';
import { BitacoraCatalogos } from '../../../state/bitacora-catalogos';
import { MAX_NOMBRE, PieCampo, textoRequerido } from '../../../ui/pie-campo';
import {
  AltaCatalogo,
  PedidoAlta,
  dondeQueda,
  parecidos,
  tituloAlta,
  yaExiste,
} from './agregar-catalogo.logica';

/**
 * Alta rápida de un catálogo de Bitácora (centro, sistema, tipo, área o
 * responsable) sin salir del registro de incidencias. Nada se crea con un solo
 * clic: confirma el nombre, avisa si ya existe y muestra los parecidos. Usa las
 * mismas APIs, validaciones y permisos (CREAR_CONTROL) que Control.
 */
@Component({
  selector: 'app-agregar-catalogo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Modal, ReactiveFormsModule, PieCampo],
  template: `
    <ui-modal
      [abierto]="pedido() !== null"
      ancho="sm"
      [compacto]="true"
      [titulo]="titulo()"
      [subtitulo]="donde()"
      (cerrar)="cancelar()"
    >
      <form class="ac" (ngSubmit)="guardar()" novalidate>
        <div class="ui-field">
          <label class="ui-label" for="ac-nombre">Nombre <span class="ui-required">*</span></label>
          <input
            id="ac-nombre"
            class="ui-input"
            [class.ui-input--invalid]="duplicado() || (nombre.touched && nombre.invalid)"
            [formControl]="nombre"
            autocomplete="off"
          />
          <app-pie-campo [control]="nombre" obligatorio="El nombre es obligatorio." [max]="maxNombre" />
        </div>

        @if (duplicado()) {
          <p class="ac__aviso ac__aviso--error" role="alert">Ya existe con ese nombre: elígelo en la lista.</p>
        } @else if (similares().length > 0) {
          <div class="ac__aviso" role="status">
            <span>Parecidos que ya existen:</span>
            <ul class="ac__similares">
              @for (s of similares(); track s) {
                <li>{{ s }}</li>
              }
            </ul>
            <span>Revisa que no sea uno de ellos antes de agregarlo.</span>
          </div>
        }
      </form>

      <div modal-footer class="modal-foot">
        <button type="button" class="ui-btn ui-btn--ghost" (click)="cancelar()">Cancelar</button>
        <button type="button" class="ui-btn ui-btn--primary" (click)="guardar()" [disabled]="guardando()">
          @if (guardando()) { <span class="ui-spinner" style="width:16px;height:16px"></span> }
          Agregar y elegir
        </button>
      </div>
    </ui-modal>
  `,
  styles: `
    .ac { display: flex; flex-direction: column; gap: var(--space-3); }
    .ac__aviso {
      display: flex; flex-direction: column; gap: 4px;
      padding: var(--space-2) var(--space-3);
      border: 1px solid color-mix(in srgb, var(--warning) 35%, var(--border));
      background: var(--warning-soft);
      color: var(--text-2);
      font-size: var(--fs-xs);
    }
    .ac__aviso--error { border-color: color-mix(in srgb, var(--danger) 35%, var(--border)); background: var(--danger-soft); color: var(--danger); font-weight: 600; }
    .ac__similares { display: flex; flex-wrap: wrap; gap: 4px 6px; margin: 0; padding: 0; list-style: none; }
    .ac__similares li {
      max-width: 100%; padding: 2px 8px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      border: 1px solid var(--border); background: var(--surface);
      font-weight: 600; color: var(--text);
    }
  `,
})
export class AgregarCatalogo {
  private readonly centrosApi = inject(CentrosApi);
  private readonly sistemasApi = inject(SistemasApi);
  private readonly areasApi = inject(AreasApi);
  private readonly catalogos = inject(BitacoraCatalogos);
  private readonly notificaciones = inject(Notificaciones);

  /** Qué agregar; null = cerrado. */
  readonly pedido = input<PedidoAlta | null>(null);
  readonly creado = output<AltaCatalogo>();
  readonly cerrado = output<void>();

  readonly maxNombre = MAX_NOMBRE;
  readonly nombre = new FormControl('', { nonNullable: true, validators: textoRequerido(MAX_NOMBRE) });
  readonly guardando = signal(false);

  private readonly valor = toSignal(this.nombre.valueChanges, { initialValue: '' });

  readonly titulo = computed(() => {
    const p = this.pedido();
    return p ? tituloAlta(p) : '';
  });
  readonly donde = computed(() => {
    const p = this.pedido();
    return p ? `Se guarda en ${dondeQueda(p)}` : '';
  });
  readonly duplicado = computed(() => yaExiste(this.valor(), this.pedido()?.existentes ?? []));
  readonly similares = computed(() => parecidos(this.valor(), this.pedido()?.existentes ?? []));

  constructor() {
    // Cada pedido nuevo empieza con el nombre que se escribió en el buscador.
    effect(() => {
      const p = this.pedido();
      if (p) {
        this.nombre.reset(p.nombre);
      }
    });
  }

  cancelar(): void {
    if (!this.guardando()) {
      this.cerrado.emit();
    }
  }

  guardar(): void {
    const p = this.pedido();
    if (!p || this.guardando()) {
      return;
    }
    if (this.nombre.invalid || this.duplicado()) {
      this.nombre.markAsTouched();
      return;
    }
    const nombre = this.nombre.value.trim();
    this.guardando.set(true);
    this.crear(p, nombre)
      .pipe(finalize(() => this.guardando.set(false)))
      .subscribe({
        next: (id) => {
          // El resto del panel (Control, filtros, Dashboard) verá el nuevo al recargar los catálogos.
          this.catalogos.invalidar();
          this.notificaciones.exito('Agregado', `«${nombre}» quedó en ${dondeQueda(p)}.`);
          this.creado.emit({ catalogo: p.catalogo, id, nombre });
        },
        error: (err: unknown) => this.notificaciones.error('No se pudo agregar', mensajeDeError(err)),
      });
  }

  private crear(p: PedidoAlta, nombre: string): Observable<number> {
    switch (p.catalogo) {
      case 'centro':
        return this.centrosApi.crear({ centro: nombre }).pipe(map((c) => c.id));
      case 'sistema':
        return this.sistemasApi.crear({ sistema: nombre }).pipe(map((s) => s.id));
      case 'area':
        return this.areasApi.crear({ area: nombre }).pipe(map((a) => a.id));
      case 'tipo':
        return this.sistemasApi.crearTipo(p.padre!.id, { incidencia: nombre }).pipe(map((t) => t.id));
      case 'responsable':
        return this.areasApi.crearResponsable(p.padre!.id, { responsable: nombre }).pipe(map((r) => r.id));
    }
  }
}
