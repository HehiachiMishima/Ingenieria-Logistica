import { computed, inject, Injectable, signal } from '@angular/core';
import { ChipFiltro } from '../../../../../../shared/ui/panel-filtros/filtros-activos';
import { compararChute, compararNombre } from '../../../simulacion-formato';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';

/**
 * Búsqueda y filtros de la matriz (chutes, clusters y texto), con sus chips.
 */
@Injectable()
export class FiltrosRutas {
  private readonly datos = inject(DatosConfiguracion);
  private readonly carga = inject(CargaConfiguracion);

  readonly filtrosAbierto = signal(false);

  /** Chutes para filtrar las columnas: sin los fuera de servicio; los bloqueados (la franja) sí. */
  readonly opcionesFiltroChute = computed(() =>
    [...(this.datos.config()?.chutes ?? [])]
      .filter((chute) => !chute.bloqueado)
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => ({ id: chute.id, etiqueta: chute.nombre })),
  );

  readonly opcionesCluster = computed(() =>
    [...(this.datos.config()?.clusters ?? [])]
      .sort((a, b) => compararNombre(a.nombre, b.nombre))
      .map((cluster) => ({ id: cluster.id, etiqueta: cluster.nombre })),
  );

  readonly filtrosActivos = computed(
    () =>
      this.datos.filtroChute().length +
      this.datos.filtroCluster().length +
      (this.datos.filtroTexto().trim() ? 1 : 0),
  );

  readonly chips = computed<ChipFiltro[]>(() => {
    const chips: ChipFiltro[] = [];
    for (const chute of this.opcionesFiltroChute()) {
      if (this.datos.filtroChute().includes(Number(chute.id))) {
        chips.push({
          clave: `chute:${chute.id}`,
          etiqueta: 'Chute',
          valor: chute.etiqueta,
          icono: 'layers',
        });
      }
    }
    for (const cluster of this.opcionesCluster()) {
      if (this.datos.filtroCluster().includes(Number(cluster.id))) {
        chips.push({
          clave: `cluster:${cluster.id}`,
          etiqueta: 'Cluster',
          valor: cluster.etiqueta,
          icono: 'area',
        });
      }
    }
    const texto = this.datos.filtroTexto().trim();
    if (texto) {
      chips.push({ clave: 'texto:', etiqueta: 'Ruta', valor: texto, icono: 'search' });
    }
    return chips;
  });

  alternarFiltros(): void {
    this.filtrosAbierto.update((abierto) => !abierto);
  }

  setFiltroChute(ids: (number | string)[]): void {
    this.datos.filtroChute.set(ids.map(Number));
    this.carga.recargarRutas();
  }

  setFiltroCluster(ids: (number | string)[]): void {
    this.datos.filtroCluster.set(ids.map(Number));
    this.carga.recargarRutas();
  }

  quitarFiltro(clave: string): void {
    const [tipo, valor] = clave.split(':');
    const id = Number(valor);
    if (tipo === 'chute') {
      this.setFiltroChute(this.datos.filtroChute().filter((item) => item !== id));
    } else if (tipo === 'cluster') {
      this.setFiltroCluster(this.datos.filtroCluster().filter((item) => item !== id));
    } else if (tipo === 'texto') {
      this.datos.busqueda$.next('');
      this.datos.textoBusqueda.set('');
      this.datos.filtroTexto.set('');
      this.carga.recargarRutas();
    }
  }

  buscarRuta(texto: string): void {
    this.datos.textoBusqueda.set(texto);
    this.datos.busqueda$.next(texto);
  }

  limpiarFiltros(): void {
    this.datos.reiniciarFiltros();
    this.carga.recargarRutas();
  }
}
