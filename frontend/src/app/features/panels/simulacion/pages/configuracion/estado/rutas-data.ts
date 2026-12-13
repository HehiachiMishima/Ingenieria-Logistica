import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { SimulacionApi } from '../../../data/simulacion.api';
import { DATA_ID, RutaSimulacion } from '../../../data/simulacion.model';
import { compararNombre, formatearEntero } from '../../../simulacion-formato';
import { MAX_ASIGNAR, vistaConRutas } from '../configuracion.reglas';
import type { RutaFormInicial } from '../ruta-form/ruta-form';
import { AvanceClusters } from './avance';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';
import { FichaRutaCluster } from './ficha';
import { ParametrosSimulacion } from './parametros';
import { SeleccionRutas } from './seleccion';

/**
 * Rutas de DATA: crearlas, editarlas, eliminarlas y asignarles tipo, frecuencia y grupo.
 */
@Injectable()
export class RutasData {
  private readonly notificaciones = inject(Notificaciones);
  private readonly api = inject(SimulacionApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly datos = inject(DatosConfiguracion);
  private readonly ficha = inject(FichaRutaCluster);
  private readonly avance = inject(AvanceClusters);
  private readonly parametros = inject(ParametrosSimulacion);
  private readonly carga = inject(CargaConfiguracion);
  private readonly seleccion = inject(SeleccionRutas);

  /** Formulario de ruta abierto: una nueva (sin ruta) o una de DATA para editar. */
  readonly rutaForm = signal<RutaFormInicial | null>(null);

  /** Grupo escrito en la barra de la selección (rutas de DATA). */
  readonly grupoData = signal('');

  nuevaRuta(): void {
    this.datos.detalle.set(null);
    this.rutaForm.set({ ruta: null, locales: [] });
  }

  /** Editar la ruta de DATA abierta en su ficha, con sus locales ya cargados. */
  editarRuta(): void {
    const ruta = this.ficha.rutaDetalle()?.ruta;
    const locales = this.ficha.localesRuta();
    if (
      !ruta ||
      (ruta.clusterId !== DATA_ID && this.avance.clusterCerrado(ruta.clusterId)) ||
      locales?.estado !== 'listo'
    ) {
      return;
    }
    if (locales.datos.truncado) {
      this.notificaciones.advertencia(
        'No se puede editar aquí',
        `${ruta.codigoRuta} tiene más locales de los que muestra la ficha: al guardar se perderían los demás.`,
      );
      return;
    }
    // En un cluster, al guardar se recarga todo (cambia su carga): lo editado arriba se guarda antes.
    if (
      ruta.clusterId !== DATA_ID &&
      this.parametros.avisarCambiosSinGuardar('editar una ruta de un cluster')
    ) {
      return;
    }
    this.datos.detalle.set(null);
    this.rutaForm.set({
      ruta: {
        id: ruta.id,
        codigoRuta: ruta.codigoRuta,
        tipo: ruta.tipo ?? null,
        nombre: ruta.nombre ?? null,
      },
      locales: locales.datos.locales,
    });
  }

  eliminarRuta(): void {
    const ruta = this.ficha.rutaDetalle()?.ruta;
    const id = this.datos.seleccionado();
    if (!ruta || id === null || ruta.clusterId !== DATA_ID || this.datos.ocupado()) {
      return;
    }
    const nombre = `${ruta.codigoRuta}${ruta.tipo ? ' ' + ruta.tipo : ''}`;
    if (!window.confirm(`¿Eliminar la ruta ${nombre} y sus locales? No se puede deshacer.`)) {
      return;
    }
    this.datos.eliminando.set(true);
    this.api
      .eliminarRutaData(id, ruta.id)
      .pipe(
        finalize(() => this.datos.eliminando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (cambio) => {
          this.datos.detalle.set(null);
          this.notificaciones.exito('Ruta eliminada', cambio.mensaje);
          this.carga.recargarRutas(true);
        },
        error: () => this.carga.recargarRutas(true),
      });
  }

  rutaGuardada({ mensaje, creada }: { mensaje: string; creada: boolean }): void {
    const editada = this.rutaForm()?.ruta?.id;
    const enCluster =
      editada != null && (this.datos.rutasPorId().get(editada)?.clusterId ?? DATA_ID) !== DATA_ID;
    this.rutaForm.set(null);
    this.notificaciones.exito(creada ? 'Ruta creada' : 'Ruta guardada', mensaje);
    const id = this.datos.seleccionado();
    // En un cluster cambió su carga (y quizá su paso): configuración y matriz al día.
    if (enCluster && id !== null) {
      this.carga.recargarTodo(id);
    } else {
      this.carga.recargarRutas(true);
    }
  }

  /** Tipo, frecuencia o grupo para las rutas elegidas (DATA o clusters no cerrados). */
  asignarData(que: 'tipo' | 'frecuencia' | 'grupo', valor: string): void {
    const id = this.datos.seleccionado();
    const ids = [...this.seleccion.seleccion()];
    if (id === null || ids.length === 0 || this.datos.ocupado()) {
      return;
    }
    if (ids.length > MAX_ASIGNAR) {
      this.notificaciones.advertencia(
        'Demasiadas rutas',
        `Asigna hasta ${MAX_ASIGNAR} rutas a la vez (elegiste ${ids.length}).`,
      );
      return;
    }
    const texto = valor.trim();
    if (texto === '') {
      this.notificaciones.advertencia('Falta el grupo', 'Escribe el grupo antes de asignarlo.');
      return;
    }
    const motivo = this.motivoNoAsignar(que, ids, texto);
    if (motivo) {
      this.notificaciones.advertencia('No se puede asignar', motivo);
      return;
    }
    const porId = this.datos.rutasPorId();
    const clusters = new Set(
      ids.map((rutaId) => porId.get(rutaId)?.clusterId ?? DATA_ID).filter((c) => c !== DATA_ID),
    );
    this.datos.asignandoData.set(true);
    // En un cluster se recarga todo: lo editado se guarda antes para no perderlo.
    const { cambio: pedido, enviado } = this.parametros.trasGuardar(id, () =>
      this.api.asignarData(id, que, ids, texto),
    );
    pedido
      .pipe(
        finalize(() => this.datos.asignandoData.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (cambio) => {
          this.notificaciones.exito('Rutas asignadas', cambio.mensaje);
          if (que === 'grupo') {
            this.grupoData.set('');
          }
          if (clusters.size === 0) {
            this.carga.recargarRutas(true);
            return;
          }
          // En un cluster cambia su carga por frecuencia: se recarga todo y se muestra la nueva.
          if (que === 'frecuencia') {
            const nuevas = new Set([texto]);
            this.datos.vistas.update((actual) => {
              const siguiente = { ...actual };
              clusters.forEach(
                (c) => (siguiente[c] = vistaConRutas(this.datos.vistaDe(c), nuevas)),
              );
              return siguiente;
            });
          }
          this.carga.recargarTodo(id);
        },
        // La vista se pone al día por si otra persona cambió algo (si falló el guardado previo, no).
        error: () => {
          if (enviado()) {
            this.carga.recargarTodo(id);
          }
        },
      });
  }

  /**
   * Lo mismo que valida el servidor antes de asignar, para no mandar algo que va a rechazar: rutas en
   * un cluster que ya empezó, o dos rutas con el mismo número y tipo.
   */
  private motivoNoAsignar(
    que: 'tipo' | 'frecuencia' | 'grupo',
    ids: readonly number[],
    valor: string,
  ): string | null {
    const porId = this.datos.rutasPorId();
    const rutas = ids.map((rutaId) => porId.get(rutaId)).filter((r): r is RutaSimulacion => !!r);
    const cerrada = rutas.find(
      (r) => r.clusterId !== DATA_ID && this.avance.clusterCerrado(r.clusterId),
    );
    if (cerrada) {
      return `${cerrada.cluster} está cerrado: reábrelo para cambiar ${que === 'tipo' ? 'el tipo' : que === 'frecuencia' ? 'la frecuencia' : 'el grupo'} de sus rutas.`;
    }
    if (que !== 'tipo') {
      return null;
    }
    const elegidas = new Set(ids);
    const repetidas = new Set<string>();
    const vistos = new Set<string>();
    for (const r of rutas) {
      if (vistos.has(r.codigoRuta)) {
        repetidas.add(r.codigoRuta);
      }
      vistos.add(r.codigoRuta);
    }
    for (const otra of this.datos.rutasMatriz()) {
      if (!elegidas.has(otra.id) && otra.tipo === valor && vistos.has(otra.codigoRuta)) {
        repetidas.add(otra.codigoRuta);
      }
    }
    return repetidas.size > 0
      ? `Quedarían repetidas como ${valor} las rutas ${[...repetidas].slice(0, 5).join(', ')}${repetidas.size > 5 ? ' y ' + (repetidas.size - 5) + ' más' : ''}.`
      : null;
  }

  /** Rutas registradas (número y tipo) para que el formulario avise antes de repetir una. */
  readonly rutasExistentes = computed(() =>
    this.datos
      .rutasMatriz()
      .map((ruta) => ({ id: ruta.id, codigo: ruta.codigoRuta, tipo: ruta.tipo ?? null })),
  );

  /** Confirmación de eliminar las elegidas: cuántas, sus locales y algunos números. */
  readonly eliminarPendiente = signal<{
    ids: readonly number[];
    locales: number;
    ejemplos: string;
  } | null>(null);

  pedirEliminarSeleccion(): void {
    const sel = this.seleccion.resumenSeleccion();
    if (!sel?.eliminable || this.datos.ocupado()) {
      return;
    }
    const porId = this.datos.rutasPorId();
    const ids = [...this.seleccion.seleccion()];
    const codigos = ids
      .map((id) => porId.get(id)?.codigoRuta ?? '')
      .filter((c) => c !== '')
      .sort(compararNombre);
    const ejemplos =
      codigos.length <= 3
        ? codigos.join(', ')
        : `${codigos.slice(0, 3).join(', ')} y ${formatearEntero(codigos.length - 3)} más`;
    this.eliminarPendiente.set({ ids, locales: sel.locales, ejemplos });
  }

  /** Elimina las elegidas de DATA (todas o ninguna). No toca clusters: basta recargar las rutas. */
  eliminarSeleccion(): void {
    const pendiente = this.eliminarPendiente();
    const id = this.datos.seleccionado();
    if (!pendiente || id === null || this.datos.ocupado()) {
      return;
    }
    if (pendiente.ids.length > MAX_ASIGNAR) {
      this.notificaciones.advertencia(
        'Demasiadas rutas',
        `Elimina hasta ${MAX_ASIGNAR} rutas a la vez (elegiste ${pendiente.ids.length}).`,
      );
      return;
    }
    const ids = new Set(pendiente.ids);
    this.datos.eliminando.set(true);
    this.api
      .eliminarRutasData(id, pendiente.ids)
      .pipe(
        finalize(() => this.datos.eliminando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (cambio) => {
          this.eliminarPendiente.set(null);
          this.seleccion.limpiarSeleccion();
          const abierta = this.datos.detalle();
          if (abierta?.tipo === 'ruta' && ids.has(abierta.id)) {
            this.datos.detalle.set(null);
          }
          this.notificaciones.exito(
            ids.size === 1 ? 'Ruta eliminada' : 'Rutas eliminadas',
            cambio.mensaje,
          );
          this.carga.recargarRutas(true);
        },
        // El interceptor ya muestra el motivo (p. ej. alguna pasó a un cluster): no se borró ninguna.
        error: () => {
          this.eliminarPendiente.set(null);
          this.carga.recargarRutas(true);
        },
      });
  }
}
