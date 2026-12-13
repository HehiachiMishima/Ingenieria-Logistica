import { computed, inject, Injectable } from '@angular/core';
import { ConfiguracionSimulacion, DATA_ID } from '../../../data/simulacion.model';
import { coloresGrupos, compararChute, compararNombre } from '../../../simulacion-formato';
import { clusterVacio } from '../configuracion.logica';
import { rutasPorFrecuencia } from '../configuracion.reglas';
import type { AvanceCluster } from '../configuracion.tipos';
import { DatosConfiguracion } from './datos';

/**
 * Avance de cada cluster en Diarias, L-X-V y M-J-S, y lo que se deriva de la configuración para los
 * chutes (buff, bloqueados, bloques de DATA) y los grupos (colores).
 */
@Injectable()
export class AvanceClusters {
  private readonly datos = inject(DatosConfiguracion);

  /**
   * Avance del cluster en Diarias, L-X-V y M-J-S (viene en cualquier configuración). Los
   * clusters se trabajan en orden: el en curso es el primero sin cerrar (se cierra en los tres).
   */
  avanceCluster(clusterId: number): AvanceCluster {
    const lista = this.datos.configs().LXV?.clusters ?? [];
    const propio = lista.find((c) => c.id === clusterId);
    const avance = propio?.avance;
    // Los vacíos se saltan: el en curso es el primero con rutas sin cerrar.
    const enCurso = lista.find((c) => c.estado !== 'CERRADO' && !clusterVacio(c)) ?? null;
    const indice = lista.findIndex((c) => c.id === clusterId);
    const cerrado = propio?.estado === 'CERRADO';
    const rutas = rutasPorFrecuencia(avance);
    const vacio = !!propio && clusterVacio(propio);
    return {
      vacio,
      dia: avance?.diarias ?? 'PENDIENTE',
      lxv: avance?.lxv ?? propio?.estado ?? 'PENDIENTE',
      mjs: avance?.mjs ?? 'PENDIENTE',
      rutas,
      requiere: { lxv: rutas.lxv > 0, mjs: rutas.mjs > 0 },
      participa: { lxv: rutas.lxv > 0 || rutas.dia > 0, mjs: rutas.mjs > 0 || rutas.dia > 0 },
      cerrado,
      enCurso: enCurso?.id === clusterId,
      esperaA: !vacio && enCurso && enCurso.id !== clusterId ? enCurso.nombre : null,
      // El siguiente con rutas: los vacíos se saltan.
      siguiente: lista.slice(indice + 1).find((c) => !clusterVacio(c))?.nombre ?? null,
    };
  }

  clusterCerrado(clusterId: number): boolean {
    return (
      this.datos.config()?.clusters.find((cluster) => cluster.id === clusterId)?.estado ===
      'CERRADO'
    );
  }

  /** Ya se balanceó algo del cluster (en cualquier balanceo). */
  empezado(clusterId: number): boolean {
    const a = this.avanceCluster(clusterId);
    return a.cerrado || a.dia !== 'PENDIENTE' || a.lxv !== 'PENDIENTE' || a.mjs !== 'PENDIENTE';
  }

  /** Rutas del cluster en el registro: L-X-V + M-J-S − Diarias (cada diaria una vez). */
  rutasDelCluster(clusterId: number): number {
    const configs = this.datos.configs();
    const suma = (cfg: ConfiguracionSimulacion | null) =>
      (cfg?.carga ?? [])
        .filter((fila) => fila.clusterId === clusterId)
        .reduce((t, fila) => t + fila.rutas, 0);
    return suma(configs.LXV) + suma(configs.MJS) - suma(configs.DIA);
  }

  /**
   * El equipo ya trabajó en clusters cerrados (se cierran en los tres balanceos a la
   * vez): para cambiarlo hay que reabrir el primero de ellos.
   */
  readonly equipoBloqueado = computed(
    () =>
      (this.datos.configs().LXV?.clusters ?? []).find((cluster) => cluster.estado === 'CERRADO') ??
      null,
  );

  /** Clusters del escenario, también los vacíos. */
  readonly cantidadClusters = computed(() => this.datos.configs().LXV?.clusters.length ?? 0);

  /**
   * Chutes que usa lo automático (rango del balanceo): sin los fuera de servicio ni los bloqueados
   * guardados (la franja), igual que en el servidor.
   */
  readonly opcionesChute = computed(() =>
    [...(this.datos.config()?.chutes ?? [])]
      .filter((chute) => !chute.bloqueado && !chute.manual)
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => ({ id: chute.id, etiqueta: chute.nombre })),
  );

  /** Chutes con buff guardados. */
  readonly buffGuardado = computed(() =>
    (this.datos.configs().LXV?.chutes ?? []).filter((chute) => chute.buff).map((chute) => chute.id),
  );

  /** Ids de los chutes con buff guardados, para marcar sus cabeceras. */
  readonly chutesBuff = computed(() => new Set(this.buffGuardado()));

  /** Chutes bloqueados guardados: su cinta de peligro y la marca «a mano» en sus rutas. */
  readonly chutesManuales = computed(
    () =>
      new Set(
        (this.datos.config()?.chutes ?? [])
          .filter((chute) => chute.manual)
          .map((chute) => chute.id),
      ),
  );

  /**
   * Número fijo de cada bloque de DATA (1…n): la columna donde quedó la ruta (se guarda como su
   * chute), en orden natural y sin los bloqueados ni los de uso manual, igual que en el servidor.
   * Filtrar columnas no lo cambia.
   */
  readonly numeroBloque = computed(() => {
    const numeros = new Map<number, number>();
    (this.datos.config()?.chutes ?? [])
      .filter((chute) => !chute.bloqueado && !chute.manual)
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .forEach((chute, i) => numeros.set(chute.id, i + 1));
    return numeros;
  });

  /**
   * Color de cada grupo, por cluster (también con un solo grupo). Se
   * asigna por nombre en orden natural, no por prioridad: reordenar la prioridad
   * no le cambia el color a ningún grupo.
   */
  readonly coloresGrupo = computed(() => {
    const resultado = new Map<number, Map<string, string>>();
    for (const cluster of this.datos.config()?.clusters ?? []) {
      const grupos = cluster.grupos ?? [];
      if (grupos.length === 0) {
        continue;
      }
      resultado.set(cluster.id, coloresGrupos(grupos.map((g) => g.nombre)));
    }
    // DATA: sus grupos ya asignados, para que se vean en la ruta y en su ficha.
    const deData = [
      ...new Set(
        this.datos
          .rutasMatriz()
          .filter((ruta) => ruta.clusterId === DATA_ID && !!ruta.grupo)
          .map((ruta) => ruta.grupo as string),
      ),
    ].sort(compararNombre);
    if (deData.length > 0) {
      resultado.set(DATA_ID, coloresGrupos(deData));
    }
    return resultado;
  });
}
