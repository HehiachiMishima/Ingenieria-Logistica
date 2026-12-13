import { computed, inject, Injectable, signal } from '@angular/core';
import { Balanceo, DATA_ID, RutaSimulacion } from '../../../data/simulacion.model';
import { formatearEntero } from '../../../simulacion-formato';
import {
  bloqueData,
  faltaParaCluster,
  MIN_FILAS,
  nombreEnTitulo,
  pestanaFrecuencia,
  textoFrecuencia,
} from '../configuracion.reglas';
import type { BloqueMatriz, CeldaRuta, FiltrosCluster, VistaCluster } from '../configuracion.tipos';
import { AvanceClusters } from './avance';
import { DatosConfiguracion } from './datos';
import { ResumenClusters } from './resumen';

/**
 * Bloques de la matriz: una tabla por cluster (y DATA), con sus rutas apiladas por chute.
 */
@Injectable()
export class BloquesMatriz {
  private readonly resumen = inject(ResumenClusters);
  private readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);

  /**
   * Celdas de cada cluster (filas × chutes). Solo dependen de las rutas, los
   * chutes y qué clusters están cerrados: cambiar un límite o la velocidad
   * (que sí cambian el panel) no vuelve a armar miles de celdas.
   */
  private readonly celdasPorCluster = computed(() => {
    const chutes = this.resumen.chutesMatriz();
    const cerrados = new Set(
      (this.datos.config()?.clusters ?? []).filter((c) => c.estado === 'CERRADO').map((c) => c.id),
    );
    const editable = this.datos.puedeModificar();
    // Toda ruta muestra su grupo, aunque el cluster tenga uno solo.
    const colores = this.avance.coloresGrupo();
    const porCluster = new Map<number, Map<number, RutaSimulacion[]>>();

    // DATA también: cada ruta se apila en el bloque (columna) donde se soltó.
    for (const ruta of this.resumen.rutasVisibles()) {
      let celdas = porCluster.get(ruta.clusterId);
      if (!celdas) {
        celdas = new Map<number, RutaSimulacion[]>();
        porCluster.set(ruta.clusterId, celdas);
      }
      const lista = celdas.get(ruta.chuteId);
      if (lista) {
        lista.push(ruta);
      } else {
        celdas.set(ruta.chuteId, [ruta]);
      }
    }

    const vista = (ruta: RutaSimulacion): CeldaRuta => ({
      ruta,
      titulo: this.tituloEnCache(ruta),
      movible: editable && !cerrados.has(ruta.clusterId),
      movida: ruta.chuteId !== ruta.chuteOriginalId || ruta.clusterId !== ruta.clusterOriginalId,
      cambioCluster: ruta.clusterId !== ruta.clusterOriginalId,
      grupo:
        ruta.grupo !== null && colores.get(ruta.clusterId)?.has(ruta.grupo) ? ruta.grupo : null,
      grupoColor:
        ruta.grupo === null ? null : (colores.get(ruta.clusterId)?.get(ruta.grupo) ?? null),
      bultos: formatearEntero(ruta.totalBultos),
      frecuencia: pestanaFrecuencia(ruta),
    });

    const resultado = new Map<number, (CeldaRuta | null)[][]>();
    for (const [clusterId, celdas] of porCluster) {
      // Las rutas llegan por id (keyset): dentro de cada chute se apilan por código.
      const columnas = chutes.map((chute) =>
        (celdas.get(chute.id) ?? [])
          .sort((a, b) =>
            a.codigoRuta < b.codigoRuta ? -1 : a.codigoRuta > b.codigoRuta ? 1 : a.id - b.id,
          )
          .map(vista),
      );
      const alto = Math.max(MIN_FILAS, ...columnas.map((columna) => columna.length));
      resultado.set(
        clusterId,
        Array.from({ length: alto }, (_, f) => columnas.map((columna) => columna[f] ?? null)),
      );
    }
    return resultado;
  });

  /**
   * Rutas agrupadas por cluster y chute. Cada bloque ocupa tantas filas como
   * la celda más cargada, para que las rutas se apilen en su columna como en
   * el Excel de referencia.
   */
  readonly bloquesMatriz = computed<BloqueMatriz[]>(() => {
    const celdas = this.celdasPorCluster();
    const vacias = (): (CeldaRuta | null)[][] => {
      const columnas = this.resumen.chutesMatriz().length;
      return Array.from({ length: MIN_FILAS }, () => Array<CeldaRuta | null>(columnas).fill(null));
    };
    // Solo los clusters del filtro. Con búsqueda por código, además, solo los que
    // tienen alguna ruta que coincide (cuando ya terminó de cargar, para que los
    // bloques no aparezcan y desaparezcan mientras llegan las páginas).
    const elegidos = new Set(this.datos.filtroCluster());
    const conBusqueda = this.datos.filtroTexto().trim() !== '' && !this.datos.cargandoRutas();
    const clusters: BloqueMatriz[] = this.resumen
      .resumenClusters()
      .filter((cluster) => elegidos.size === 0 || elegidos.has(cluster.id))
      .filter((cluster) => !conBusqueda || celdas.has(cluster.id))
      .map((cluster) => ({
        cluster,
        data: false,
        vista: this.datos.vistaDe(cluster.id),
        filtros: this.filtrosDe(cluster.id),
        ...this.estadoBloque(cluster.id),
        filas: celdas.get(cluster.id) ?? vacias(),
        fuera: this.fueraPorCluster().get(cluster.id) ?? [],
      }));
    // DATA va arriba (las rutas sin balancear): se ve sin filtro de clusters y, al buscar, si tiene
    // alguna que coincide.
    const filasData = celdas.get(DATA_ID);
    if (elegidos.size > 0 || (conBusqueda && !filasData)) {
      return clusters;
    }
    let enData = 0;
    for (const ruta of this.datos.rutasMatriz()) {
      enData += ruta.clusterId === DATA_ID ? 1 : 0;
    }
    const data: BloqueMatriz = {
      cluster: bloqueData(enData),
      data: true,
      vista: 'AMBOS',
      filtros: {
        lxv: true,
        mjs: true,
        diaria: true,
        sinLxv: false,
        sinMjs: false,
        sinDiarias: false,
      },
      cerrado: false,
      estado: 'Rutas que no se balancean',
      filas: filasData ?? vacias(),
      fuera: [],
    };
    return [data, ...clusters];
  });

  /**
   * Chutes del rango de cada cluster que el día que muestra no usa: cada día arma sus tramos solo
   * con sus rutas (las diarias quedan fijas y se apilan) y lo que no ocupa queda fuera de ese día
   * (sin rutas ni operarios). Solo en L-X-V y M-J-S ya balanceados; no depende de la búsqueda ni
   * de filtros.
   */
  private readonly fueraPorCluster = computed(() => {
    const chutes = this.resumen.chutesMatriz();
    const indice = new Map(chutes.map((chute, i) => [chute.id, i]));
    const vistas = this.datos.vistasEfectivas();
    const delDia = (vista: VistaCluster | undefined): vista is 'LXV' | 'MJS' =>
      vista === 'LXV' || vista === 'MJS';
    const conRutas = new Map<number, Set<number>>();
    for (const ruta of this.datos.rutasMatriz()) {
      const vista = vistas[ruta.clusterId];
      if (delDia(vista) && (ruta.frecuencia === vista || ruta.frecuencia === 'DIARIA')) {
        let usados = conRutas.get(ruta.clusterId);
        if (!usados) {
          usados = new Set<number>();
          conRutas.set(ruta.clusterId, usados);
        }
        usados.add(ruta.chuteId);
      }
    }
    const resultado = new Map<number, boolean[]>();
    for (const cluster of this.datos.config()?.clusters ?? []) {
      if (!delDia(vistas[cluster.id]) || cluster.estado === 'PENDIENTE') {
        continue;
      }
      const usados = conRutas.get(cluster.id) ?? new Set<number>();
      const fuera = Array<boolean>(chutes.length).fill(false);
      // El rango del cluster (cada día arma sus tramos dentro de él): sus chutes sin rutas de ese
      // día quedan fuera del día. Sin rango, los tramos de sus grupos.
      const tramos =
        cluster.chuteDesdeId !== null && cluster.chuteHastaId !== null
          ? [{ desde: cluster.chuteDesdeId, hasta: cluster.chuteHastaId }]
          : cluster.grupos.map((g) => ({ desde: g.chuteDesdeId, hasta: g.chuteHastaId }));
      for (const tramo of tramos) {
        const a = indice.get(tramo.desde ?? -1);
        const b = indice.get(tramo.hasta ?? -1);
        if (a === undefined || b === undefined) {
          continue;
        }
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
          fuera[i] = !usados.has(chutes[i].id);
        }
      }
      resultado.set(cluster.id, fuera);
    }
    return resultado;
  });

  /** Títulos por ruta: cada objeto ruta es inmutable (moverla crea otro), así que se calculan una vez. */
  private readonly titulos = new WeakMap<RutaSimulacion, string>();

  private tituloEnCache(ruta: RutaSimulacion): string {
    let titulo = this.titulos.get(ruta);
    if (titulo === undefined) {
      titulo = this.tituloRuta(ruta);
      this.titulos.set(ruta, titulo);
    }
    return titulo;
  }

  /** Detalle de la ruta al pasar el mouse y, si no se puede mover, el motivo. */
  tituloRuta(ruta: RutaSimulacion): string {
    const n = (valor: number) => formatearEntero(valor);
    if (ruta.clusterId === DATA_ID) {
      const falta = faltaParaCluster(ruta);
      const bloque = this.avance.numeroBloque().get(ruta.chuteId);
      return (
        nombreEnTitulo(ruta) +
        `${ruta.codigoRuta} · DATA · Bloque ${bloque ?? '—'} · ${ruta.tipo ?? 'sin tipo'}${ruta.grupo ? ` · Grupo ${ruta.grupo}` : ''} · ` +
        `${ruta.frecuencia ? textoFrecuencia(ruta.frecuencia, ruta.dias) : 'sin frecuencia'}\n` +
        `Bultos: ${n(ruta.totalBultos)} · Unidades: ${n(ruta.totalUnidades)} · Líneas: ${n(ruta.totalLineas)} · ` +
        `Locales: ${formatearEntero(ruta.conteoCod)}\n` +
        (falta
          ? `Falta ${falta} para pasarla a un cluster.`
          : 'Arrástrala a un cluster para balancearla.')
      );
    }
    const detalle =
      nombreEnTitulo(ruta) +
      `${ruta.codigoRuta} · ${ruta.tipo}${ruta.grupo ? ` · Grupo ${ruta.grupo}` : ''} · ${textoFrecuencia(ruta.frecuencia, ruta.dias)}${ruta.diariaFija ? ' (fija)' : ''}\n` +
      `Bultos: ${n(ruta.totalBultos)} · Unidades: ${n(ruta.totalUnidades)} · ` +
      `Líneas: ${n(ruta.totalLineas)} · COD: ${formatearEntero(ruta.conteoCod)}`;
    const origen =
      ruta.chuteId !== ruta.chuteOriginalId || ruta.clusterId !== ruta.clusterOriginalId
        ? `\nAl entrar: ${ruta.clusterOriginal} · chute ${ruta.chuteOriginal}`
        : '';
    if (!this.datos.puedeModificar()) {
      return detalle + origen;
    }
    const fijo = this.avance.clusterCerrado(ruta.clusterId)
      ? `\n${ruta.cluster} está cerrado: reábrelo para mover sus rutas.`
      : '\nArrástrala a otro chute o cluster para moverla.';
    return detalle + origen + fijo;
  }

  /** Filtros del cluster: qué rutas muestra (siempre al menos uno pulsado). */
  filtrosDe(clusterId: number): FiltrosCluster {
    const vista = this.datos.vistaDe(clusterId);
    const { rutas } = this.avance.avanceCluster(clusterId);
    return {
      lxv: vista === 'LXV' || vista === 'AMBOS',
      mjs: vista === 'MJS' || vista === 'AMBOS',
      diaria: vista === 'DIA',
      // Cada frecuencia (también Diarias) se ve solo si el cluster tiene rutas propias de ella.
      sinLxv: rutas.lxv === 0,
      sinMjs: rutas.mjs === 0,
      sinDiarias: rutas.dia === 0,
    };
  }

  /**
   * Pulsa o suelta un filtro. L-X-V y M-J-S se combinan (los dos = Ambos); Diarias va sola:
   * pulsarla suelta las otras y pulsar otra la suelta. Nunca quedan todos sueltos.
   */
  alternarFiltro(clusterId: number, filtro: Balanceo): void {
    const filtros = this.filtrosDe(clusterId);
    const bloqueado =
      filtro === 'DIA' ? filtros.sinDiarias : filtro === 'LXV' ? filtros.sinLxv : filtros.sinMjs;
    if (bloqueado) {
      return;
    }
    if (filtro === 'DIA') {
      // Soltar Diarias vuelve al primer día con rutas; un cluster solo de diarias se queda en D.
      const vuelta = filtros.diaria
        ? !filtros.sinLxv
          ? 'LXV'
          : !filtros.sinMjs
            ? 'MJS'
            : null
        : 'DIA';
      if (vuelta) {
        this.datos.cambiarVista(clusterId, vuelta);
      }
      return;
    }
    if (filtros.diaria) {
      this.datos.cambiarVista(clusterId, filtro);
      return;
    }
    const lxv = filtro === 'LXV' ? !filtros.lxv : filtros.lxv;
    const mjs = filtro === 'MJS' ? !filtros.mjs : filtros.mjs;
    if (!lxv && !mjs) {
      return;
    }
    this.datos.cambiarVista(clusterId, lxv && mjs ? 'AMBOS' : lxv ? 'LXV' : 'MJS');
  }

  /** Cerrado y texto del estado del cluster (título de su nombre). */
  private estadoBloque(clusterId: number): { cerrado: boolean; estado: string } {
    const a = this.avance.avanceCluster(clusterId);
    const marca = (estado: string, requiere = true) =>
      !requiere ? 'sin rutas' : estado === 'PENDIENTE' ? 'pendiente' : '✓';
    return {
      cerrado: a.cerrado,
      estado: a.cerrado
        ? 'Cerrado'
        : a.vacio
          ? 'Sin rutas'
          : a.esperaA
            ? `En espera de ${a.esperaA}`
            : `En curso · Diarias ${marca(a.dia)} · L-X-V ${marca(a.lxv, a.requiere.lxv)} · M-J-S ${marca(a.mjs, a.requiere.mjs)}`,
    };
  }

  /**
   * Un solo interruptor para toda la matriz: minimizado, el panel de cada
   * cluster y la columna de etiquetas de todos los totales (también el
   * general) pasan a un riel delgado y los chutes ganan ese ancho.
   */
  readonly minimizado = signal(false);

  alternarMinimizado(): void {
    this.minimizado.update((valor) => !valor);
  }
}
