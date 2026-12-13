import { computed, inject, Injectable, signal } from '@angular/core';
import {
  CargaSimulacion,
  DATA_ID,
  DIAS_BALANCEO,
  ETIQUETA_BALANCEO,
  rutaEnBalanceo,
} from '../../../data/simulacion.model';
import { compararChute, formatearHoras, VELOCIDAD_INICIAL } from '../../../simulacion-formato';
import { nivelesDeFila, resumirClusters } from '../configuracion.logica';
import { etiquetaChute } from '../configuracion.reglas';
import type { CampoCarga, MetricasCluster, TotalesChute } from '../configuracion.tipos';
import { DatosConfiguracion } from './datos';

/**
 * Resumen de cada cluster y totales por chute, con los filtros vigentes.
 */
@Injectable()
export class ResumenClusters {
  private readonly datos = inject(DatosConfiguracion);

  /**
   * Columnas de la matriz: los chutes del filtro (sin filtro, todos), en orden
   * natural (CHUTE 2 antes que CHUTE 10). Celdas y totales usan este mismo
   * orden, así que filtrar columnas no desalinea nada.
   */
  readonly chutesMatriz = computed(() => {
    const elegidos = new Set(this.datos.filtroChute());
    return (this.datos.config()?.chutes ?? [])
      .filter((chute) => elegidos.size === 0 || elegidos.has(chute.id))
      .sort((a, b) => compararChute(a.nombre, b.nombre))
      .map((chute) => ({ ...chute, etiqueta: etiquetaChute(chute.nombre) }));
  });

  /** Rutas que se ven en la matriz: las del balanceo de cada cluster (en «Ambos», todas). */
  readonly rutasVisibles = computed(() => {
    const vistas = this.datos.vistasEfectivas();
    return this.datos.rutasMatriz().filter((ruta) => {
      // DATA no tiene vista: se ven todas sus rutas.
      if (ruta.clusterId === DATA_ID) {
        return true;
      }
      const vista = vistas[ruta.clusterId] ?? 'LXV';
      return vista === 'AMBOS' || rutaEnBalanceo(ruta.frecuencia, vista);
    });
  });

  /** Cada cluster en el orden de las olas, tal como lo muestra su tarjeta. */
  readonly resumenClusters = computed(() => {
    const cfg = this.datos.config();
    if (!cfg) {
      return [];
    }
    // La configuración compuesta ya trae, por cluster, el avance y la carga de lo que
    // muestra; el límite es uno solo para los tres balanceos.
    return resumirClusters(cfg, this.datos.velocidad() || VELOCIDAD_INICIAL, this.datos.limites());
  });

  /**
   * Resumen de cada día (L-X-V y M-J-S) con su propia carga y operarios, sea cual sea la
   * vista: el cierre de un cluster es el de cada día, no el de la vista que se mira.
   */
  readonly resumenPorDia = computed(() => {
    const configs = this.datos.configs();
    const velocidad = this.datos.velocidad() || VELOCIDAD_INICIAL;
    const limites = this.datos.limites();
    return DIAS_BALANCEO.map((balanceo) => {
      const cfg = configs[balanceo];
      return {
        etiqueta: ETIQUETA_BALANCEO[balanceo],
        porCluster: new Map(
          (cfg ? resumirClusters(cfg, velocidad, limites) : []).map((resumen) => [
            resumen.id,
            resumen,
          ]),
        ),
        balanceo,
      };
    });
  });

  /**
   * Hora conseguida junto al límite de cada cluster (la establecida): la del día que se mira;
   * en «Ambos» o «Diarias», la del día que más tarda, que es la que decide si cumple. El
   * title trae los dos días. Solo clusters con operarios asignados en algún día.
   */
  readonly cierrePanel = computed(() => {
    const dias = this.resumenPorDia();
    const mapa = new Map<
      number,
      { tiempo: number; fuera: boolean; conLimite: boolean; titulo: string }
    >();
    for (const cluster of this.datos.configs().LXV?.clusters ?? []) {
      const vista = this.datos.vistaDe(cluster.id);
      const conTiempo = dias.flatMap(({ etiqueta, balanceo, porCluster }) => {
        const dia = porCluster.get(cluster.id);
        return dia?.conOperarios ? [{ etiqueta, balanceo, ...dia }] : [];
      });
      const mirados =
        vista === 'LXV' || vista === 'MJS'
          ? conTiempo.filter((d) => d.balanceo === vista)
          : conTiempo;
      if (mirados.length === 0) {
        continue;
      }
      const peor = mirados.reduce((a, b) => (b.tiempo > a.tiempo ? b : a));
      mapa.set(cluster.id, {
        tiempo: peor.tiempo,
        fuera: mirados.some((d) => d.limite > 0 && !d.cumple),
        conLimite: mirados.some((d) => d.limite > 0),
        titulo:
          'Hora conseguida · ' +
          conTiempo.map((d) => `${d.etiqueta} ${formatearHoras(d.tiempo)}`).join(' · '),
      });
    }
    return mapa;
  });

  /** «Diarias», «L-X-V», «M-J-S» o «L-X-V + M-J-S», para títulos y fichas. */
  etiquetaVista(clusterId: number): string {
    const vista = this.datos.vistaDe(clusterId);
    return vista === 'AMBOS' ? 'L-X-V + M-J-S' : ETIQUETA_BALANCEO[vista];
  }

  /** Totales por chute (en el orden de las columnas) de un cluster. */
  private totalesPorChute(clusterId: number): TotalesChute {
    return this.totalesDeCarga(
      (this.datos.config()?.carga ?? []).filter((fila) => fila.clusterId === clusterId),
      false,
    );
  }

  /**
   * Suma por chute de unas filas de carga. En el total general (`general`), los
   * operarios de un chute son el máximo de sus olas: el mismo equipo pasa de un
   * cluster al siguiente, sumarlas lo contaría varias veces.
   */
  private totalesDeCarga(carga: CargaSimulacion[], general: boolean): TotalesChute {
    const chutes = this.chutesMatriz();
    const porChute = new Map<number, CargaSimulacion[]>();
    for (const fila of carga) {
      const lista = porChute.get(fila.chuteId);
      if (lista) {
        lista.push(fila);
      } else {
        porChute.set(fila.chuteId, [fila]);
      }
    }
    const columna = (campo: CampoCarga) =>
      chutes.map((chute) =>
        (porChute.get(chute.id) ?? []).reduce((total, fila) => {
          const valor = Number(fila[campo] ?? 0);
          return general && campo === 'operarios' ? Math.max(total, valor) : total + valor;
        }, 0),
      );
    const valores = {
      operarios: columna('operarios'),
      bultos: columna('bultos'),
      unidades: columna('unidades'),
      lineas: columna('lineas'),
      cod: columna('cod'),
    };
    return {
      ...valores,
      niveles: {
        operarios: nivelesDeFila(valores.operarios),
        bultos: nivelesDeFila(valores.bultos),
        unidades: nivelesDeFila(valores.unidades),
        lineas: nivelesDeFila(valores.lineas),
        cod: nivelesDeFila(valores.cod),
      },
    };
  }

  /**
   * Total general por chute con los filtros vigentes: solo los clusters y
   * chutes elegidos (sin filtro, todos). Sale de `carga`, ya agregada por
   * cluster y chute, así que no depende de que la matriz termine de cargar.
   * Con búsqueda por código, la carga agregada no sirve: se suman las rutas
   * que trajo el servidor con todos los filtros, y los operarios siguen siendo
   * los de la ola de cada (cluster, chute).
   */
  readonly totalesMatriz = computed(() => {
    const clusters = new Set(this.datos.filtroCluster());
    const chutes = new Set(this.datos.filtroChute());
    const carga = (this.datos.config()?.carga ?? []).filter(
      (fila) =>
        (clusters.size === 0 || clusters.has(fila.clusterId)) &&
        (chutes.size === 0 || chutes.has(fila.chuteId)),
    );
    if (!this.datos.filtroTexto().trim()) {
      return this.totalesDeCarga(carga, true);
    }
    const operarios = new Map(
      carga.map((fila) => [`${fila.clusterId}:${fila.chuteId}`, fila.operarios]),
    );
    const porPar = new Map<string, CargaSimulacion>();
    for (const ruta of this.rutasVisibles()) {
      // DATA no se balancea: no cuenta en los totales (igual que sin búsqueda).
      if (ruta.clusterId === DATA_ID) {
        continue;
      }
      const clave = `${ruta.clusterId}:${ruta.chuteId}`;
      let fila = porPar.get(clave);
      if (!fila) {
        fila = {
          clusterId: ruta.clusterId,
          chuteId: ruta.chuteId,
          rutas: 0,
          bultos: 0,
          unidades: 0,
          lineas: 0,
          cod: 0,
          operarios: operarios.get(clave) ?? null,
        };
        porPar.set(clave, fila);
      }
      fila.rutas += 1;
      fila.bultos += Number(ruta.totalBultos ?? 0);
      fila.unidades += Number(ruta.totalUnidades ?? 0);
      fila.lineas += Number(ruta.totalLineas ?? 0);
      fila.cod += Number(ruta.conteoCod ?? 0);
    }
    return this.totalesDeCarga([...porPar.values()], true);
  });

  /**
   * Panel de cada cluster (como la columna izquierda de la planilla): rutas,
   * bultos, líneas, unidades y códigos, más sus totales por chute para el
   * desplegable «Totales». También salen de `carga`, no de las rutas filtradas.
   */
  readonly metricasCluster = computed(() => {
    const carga = this.datos.config()?.carga ?? [];
    const metricas = new Map<number, MetricasCluster>();
    for (const cluster of this.resumenClusters()) {
      const filas = carga.filter((fila) => fila.clusterId === cluster.id);
      const suma = (campo: CampoCarga) =>
        filas.reduce((total, fila) => total + Number(fila[campo] ?? 0), 0);
      metricas.set(cluster.id, {
        rutas: suma('rutas'),
        bultos: suma('bultos'),
        lineas: suma('lineas'),
        unidades: suma('unidades'),
        cod: suma('cod'),
        porChute: this.totalesPorChute(cluster.id),
      });
    }
    return metricas;
  });

  /** Clusters con el desplegable de totales por chute abierto. */
  readonly totalesAbiertos = signal<ReadonlySet<number>>(new Set());

  alternarTotales(clusterId: number): void {
    this.totalesAbiertos.update((abiertos) => {
      const siguiente = new Set(abiertos);
      if (!siguiente.delete(clusterId)) {
        siguiente.add(clusterId);
      }
      return siguiente;
    });
  }
}
