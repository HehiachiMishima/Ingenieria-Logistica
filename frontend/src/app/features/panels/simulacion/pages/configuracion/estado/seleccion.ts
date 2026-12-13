import { computed, inject, Injectable, signal } from '@angular/core';
import { Notificaciones } from '../../../../../../core/services/notificaciones';
import { DATA_ID } from '../../../data/simulacion.model';
import { ES_MAC, esDiaria } from '../configuracion.reglas';
import { AvanceClusters } from './avance';
import { BloquesMatriz } from './bloques';
import { DatosConfiguracion } from './datos';
import { FichaRutaCluster } from './ficha';
import { ResumenClusters } from './resumen';

/**
 * Selección de varias rutas de la matriz (Ctrl/⌘+clic y Mayús+clic).
 */
@Injectable()
export class SeleccionRutas {
  private readonly notificaciones = inject(Notificaciones);
  private readonly resumen = inject(ResumenClusters);
  private readonly matriz = inject(BloquesMatriz);
  private readonly datos = inject(DatosConfiguracion);
  private readonly avance = inject(AvanceClusters);
  private readonly ficha = inject(FichaRutaCluster);

  /** Rutas elegidas con Ctrl/⌘+clic o Mayús+clic para moverlas juntas. */
  private readonly seleccionElegida = signal<ReadonlySet<number>>(new Set());

  /** Última ruta pulsada: Mayús+clic elige desde ella hasta otra de la misma celda. */
  private anclaSeleccion: number | null = null;

  /**
   * Cada ruta que se puede mover, con la columna de su celda (cluster y chute) en el orden en
   * que se ve: Mayús+clic elige un tramo de esa columna.
   */
  private readonly columnasMovibles = computed(() => {
    const chutes = this.resumen.chutesMatriz();
    const columnaDe = new Map<number, readonly number[]>();
    for (const bloque of this.matriz.bloquesMatriz()) {
      chutes.forEach((_, c) => {
        const columna: number[] = [];
        for (const fila of bloque.filas) {
          const celda = fila[c];
          if (celda?.movible) {
            columna.push(celda.ruta.id);
          }
        }
        for (const id of columna) {
          columnaDe.set(id, columna);
        }
      });
    }
    return columnaDe;
  });

  /** La selección vigente: sin las rutas que ya no se ven o ya no se pueden mover. */
  readonly seleccion = computed<ReadonlySet<number>>(() => {
    const elegidas = this.seleccionElegida();
    const movibles = this.columnasMovibles();
    const vigentes = [...elegidas].filter((id) => movibles.has(id));
    return vigentes.length === elegidas.size ? elegidas : new Set(vigentes);
  });

  /** Lo que muestra la barra flotante (solo informa: se mueven arrastrando): rutas, bultos y diarias. */
  readonly resumenSeleccion = computed(() => {
    const ids = this.seleccion();
    if (ids.size === 0) {
      return null;
    }
    const porId = this.datos.rutasPorId();
    let bultos = 0;
    let diarias = 0;
    let asignables = 0;
    let enData = 0;
    let locales = 0;
    for (const id of ids) {
      const ruta = porId.get(id);
      if (ruta) {
        bultos += Number(ruta.totalBultos ?? 0);
        enData += ruta.clusterId === DATA_ID ? 1 : 0;
        locales += Number(ruta.conteoCod ?? 0);
        asignables +=
          ruta.clusterId === DATA_ID || !this.avance.clusterCerrado(ruta.clusterId) ? 1 : 0;
        diarias += ruta.clusterId !== DATA_ID && esDiaria(ruta) ? 1 : 0;
      }
    }
    // Tipo, frecuencia y grupo: si ninguna está en un cluster cerrado (control manual, como el servidor).
    // Eliminar: solo si todas están en DATA (todo o nada, como el servidor).
    return {
      rutas: ids.size,
      bultos,
      diarias,
      locales,
      asignable: asignables === ids.size,
      eliminable: enData === ids.size,
      mixta: enData > 0 && enData < ids.size,
    };
  });

  /**
   * Clic en una ruta: solo, abre su ficha; con Ctrl/⌘ la suma o la quita de la selección; con
   * Mayús elige el tramo desde la última pulsada (si están en la misma celda).
   */
  clicRuta(evento: Event, rutaId: number): void {
    const teclas = evento as MouseEvent;
    // En Mac, Ctrl+clic es el clic derecho: lo atiende `menuRuta` (aquí ni abre la ficha).
    if (ES_MAC && teclas.ctrlKey && !teclas.metaKey) {
      evento.preventDefault();
      return;
    }
    if (!teclas.ctrlKey && !teclas.metaKey && !teclas.shiftKey) {
      this.ficha.abrirDetalleRuta(evento, rutaId);
      return;
    }
    evento.preventDefault();
    this.alternarSeleccion(rutaId, teclas.shiftKey);
  }

  /**
   * Mayús+clic no debe seleccionar el texto de la matriz. Sin Mayús no se toca: cancelar el
   * mousedown impediría arrastrar la ruta. (Un manejador que devuelve false lo cancela.)
   */
  presionarRuta(evento: MouseEvent): void {
    if (evento.shiftKey) {
      evento.preventDefault();
    }
  }

  /** Ctrl+clic en Mac llega como menú contextual: también suma o quita la ruta de la selección. */
  menuRuta(evento: MouseEvent, rutaId: number): void {
    if (ES_MAC && evento.ctrlKey && evento.button === 0) {
      evento.preventDefault();
      this.alternarSeleccion(rutaId, evento.shiftKey);
    }
  }

  private alternarSeleccion(rutaId: number, tramo: boolean): void {
    const columnas = this.columnasMovibles();
    const columna = columnas.get(rutaId);
    if (!columna) {
      this.notificaciones.advertencia(
        'No se puede seleccionar',
        'Esa ruta no se puede mover: su cluster está cerrado o no tienes permiso.',
      );
      return;
    }
    this.datos.detalle.set(null);
    const nueva = new Set(this.seleccion());
    const ancla = this.anclaSeleccion;
    if (tramo && ancla !== null && columnas.get(ancla) === columna) {
      const desde = columna.indexOf(ancla);
      const hasta = columna.indexOf(rutaId);
      for (const id of columna.slice(Math.min(desde, hasta), Math.max(desde, hasta) + 1)) {
        nueva.add(id);
      }
    } else if (nueva.has(rutaId)) {
      nueva.delete(rutaId);
    } else {
      nueva.add(rutaId);
    }
    this.anclaSeleccion = rutaId;
    this.seleccionElegida.set(nueva);
  }

  limpiarSeleccion(): void {
    this.seleccionElegida.set(new Set());
    this.anclaSeleccion = null;
  }

  /** Rutas de DATA que se ven y se pueden elegir (respeta la búsqueda y el filtro de chutes). */
  private readonly idsDataVisibles = computed(() => {
    const data = this.matriz.bloquesMatriz().find((bloque) => bloque.data);
    const ids: number[] = [];
    for (const fila of data?.filas ?? []) {
      for (const celda of fila) {
        if (celda?.movible) {
          ids.push(celda.ruta.id);
        }
      }
    }
    return ids;
  });

  /** Ya están elegidas todas las rutas de DATA que se ven: el botón las quita. */
  readonly todasDataElegidas = computed(() => {
    const ids = this.idsDataVisibles();
    const elegidas = this.seleccion();
    return ids.length > 0 && ids.every((id) => elegidas.has(id));
  });

  /** «Elegir todas» de DATA: la selección pasa a ser todas las que se ven (o ninguna si ya lo eran). */
  elegirTodasData(): void {
    const ids = this.idsDataVisibles();
    this.seleccionElegida.set(this.todasDataElegidas() ? new Set() : new Set(ids));
    this.anclaSeleccion = null;
  }

  /** Al tomar una ruta seleccionada viaja toda la selección; si no, solo ella. */
  readonly grupoArrastre = (rutaId: number): readonly number[] => {
    const seleccion = this.seleccion();
    return seleccion.size > 1 && seleccion.has(rutaId) ? [...seleccion] : [rutaId];
  };
}
