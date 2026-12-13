import { computed, inject, Injectable } from '@angular/core';
import { DiaBalanceo, DIAS_BALANCEO, ETIQUETA_BALANCEO } from '../../../data/simulacion.model';
import type { AccionCluster, PasoAvance } from '../configuracion.tipos';
import { AvanceClusters } from './avance';
import { DatosConfiguracion } from './datos';

/**
 * Pasos de un cluster en orden (Diarias, L-X-V, M-J-S, operarios y cierre): cuál toca y cuáles se
 * pueden hacer.
 */
@Injectable()
export class PasosCluster {
  private readonly avance = inject(AvanceClusters);
  private readonly datos = inject(DatosConfiguracion);

  /**
   * Pasos del menú, en orden, cada uno habilitado solo cuando le toca: Diarias (elige el rango),
   * L-X-V y M-J-S (en cualquier orden), operarios (los días con carga) y cerrar. Un día sin rutas
   * propias no se balancea: queda bloqueado y no frena los operarios. El siguiente que toca va
   * resaltado. Lo usan el menú «Acciones» y el botón del paso en el panel.
   */
  accionesDe(clusterId: number): AccionCluster[] {
    const a = this.avance.avanceCluster(clusterId);
    // Un cluster vacío no tiene pasos hasta que reciba rutas.
    if (a.vacio) {
      return [];
    }
    if (a.cerrado) {
      return [
        {
          clave: 'REABRIR',
          titulo: 'Reabrir cluster',
          detalle: 'Los clusters siguientes vuelven a la proyección',
          marca: 'libre',
          habilitada: this.datos.puedeModificar(),
        },
      ];
    }
    const activo = a.enCurso && this.datos.puedeModificar();
    const hecho = (estado: string) => estado !== 'PENDIENTE';
    const conDiarias = hecho(a.dia);
    const sinDiarias = a.rutas.dia === 0;
    const unDia = hecho(a.lxv) || hecho(a.mjs);
    // Listo para operarios: cada día con rutas propias, balanceado.
    const diasListos =
      (!a.requiere.lxv || hecho(a.lxv)) &&
      (!a.requiere.mjs || hecho(a.mjs)) &&
      (a.participa.lxv || a.participa.mjs);
    // Con operarios: cada día con carga, LISTO (uno sin carga no tiene operarios ni cierre).
    const conOperarios =
      (!a.participa.lxv || a.lxv === 'LISTO') && (!a.participa.mjs || a.mjs === 'LISTO');
    const conCarga = DIAS_BALANCEO.filter((b) => (b === 'LXV' ? a.participa.lxv : a.participa.mjs));
    const textoDias = conCarga.map((b) => ETIQUETA_BALANCEO[b]).join(' y ');
    const dia = (b: DiaBalanceo, estado: string): AccionCluster => {
      const etiqueta = ETIQUETA_BALANCEO[b];
      if (!(b === 'LXV' ? a.requiere.lxv : a.requiere.mjs)) {
        return {
          clave: b,
          titulo: `Balancear ${etiqueta}`,
          detalle: `Sin rutas ${etiqueta}: no hay nada que balancear`,
          marca: 'bloqueado',
          habilitada: false,
        };
      }
      return {
        clave: b,
        titulo: `${hecho(estado) ? 'Volver a balancear' : 'Balancear'} ${etiqueta}`,
        detalle: !conDiarias
          ? sinDiarias
            ? 'Después de definir el rango'
            : 'Después de las diarias'
          : hecho(estado)
            ? 'Hecho'
            : sinDiarias
              ? 'Solo sus rutas, en el rango definido'
              : 'Solo sus rutas, en el rango de las diarias',
        marca: hecho(estado) ? 'hecho' : conDiarias ? 'siguiente' : 'bloqueado',
        habilitada: activo && conDiarias,
      };
    };
    const acciones: AccionCluster[] = [
      {
        clave: 'DIARIAS',
        // Sin diarias el paso no mueve rutas, pero sigue: ahí se eligen el rango y los tramos.
        titulo: sinDiarias
          ? conDiarias
            ? 'Volver a definir rango y tramos'
            : 'Definir rango y tramos'
          : conDiarias
            ? 'Volver a balancear diarias'
            : 'Balancear diarias',
        detalle: unDia
          ? 'Restablece el cluster para rehacerlo'
          : conDiarias
            ? 'Hecho · aquí se elige el rango de chutes'
            : sinDiarias
              ? 'Sin rutas diarias: solo se elige el rango'
              : 'Primero: elige el rango de chutes',
        marca: conDiarias ? 'hecho' : 'siguiente',
        habilitada: activo && !unDia,
      },
      dia('LXV', a.lxv),
      dia('MJS', a.mjs),
      {
        clave: 'OPERARIOS',
        titulo: conOperarios ? 'Recalcular operarios' : 'Asignar operarios',
        detalle:
          conDiarias && diasListos
            ? conCarga.length > 1
              ? `Misma cantidad para ${textoDias}`
              : `Solo ${textoDias}: el otro día no tiene carga`
            : 'Después de balancear los días con rutas',
        marca: conOperarios ? 'hecho' : conDiarias && diasListos ? 'siguiente' : 'bloqueado',
        habilitada: activo && conDiarias && diasListos,
      },
      {
        clave: 'CERRAR',
        titulo: a.siguiente ? `Cerrar y pasar a ${a.siguiente}` : 'Cerrar y terminar',
        detalle: conOperarios
          ? `Cierra diarias, ${textoDias || 'L-X-V y M-J-S'}`
          : 'Después de los operarios',
        marca: conOperarios ? 'siguiente' : 'bloqueado',
        habilitada: activo && conDiarias && conOperarios,
      },
      {
        clave: 'RESTABLECER',
        titulo: 'Restablecer cluster',
        detalle: 'Deshace diarias, L-X-V y M-J-S',
        marca: 'libre',
        habilitada: activo && (conDiarias || unDia),
        peligro: true,
      },
    ];
    // Solo un paso resaltado: el primero que toca.
    let resaltado = false;
    return acciones.map((accion) => {
      if (accion.marca !== 'siguiente') {
        return accion;
      }
      if (resaltado || !accion.habilitada) {
        return { ...accion, marca: accion.habilitada ? 'libre' : 'bloqueado' };
      }
      resaltado = true;
      return accion;
    });
  }

  /**
   * Botón principal del panel: el paso que toca (un clic) o, cerrado, «Reabrir». En espera de
   * otro cluster o sin permiso, no hay paso: el botón lo dice y el menú sigue a mano.
   */
  readonly pasoPanel = computed(() => {
    this.datos.configs();
    const resultado = new Map<number, AccionCluster | null>();
    for (const cluster of this.datos.configs().LXV?.clusters ?? []) {
      const acciones = this.accionesDe(cluster.id);
      resultado.set(
        cluster.id,
        acciones.find((accion) => accion.marca === 'siguiente') ??
          acciones.find((accion) => accion.clave === 'REABRIR' && accion.habilitada) ??
          null,
      );
    }
    return resultado;
  });

  /** Avance de cada cluster para el panel (un cálculo por cambio, no por render). */
  readonly pasosPanel = computed(() => {
    const resultado = new Map<number, PasoAvance[]>();
    for (const cluster of this.datos.configs().LXV?.clusters ?? []) {
      resultado.set(cluster.id, this.pasosDe(cluster.id));
    }
    return resultado;
  });

  /**
   * Avance a la vista: Diarias, L-X-V, M-J-S, Operarios y Cerrado, cada uno hecho, siguiente,
   * pendiente u omitido (un día sin rutas propias no se balancea).
   */
  pasosDe(clusterId: number): PasoAvance[] {
    const a = this.avance.avanceCluster(clusterId);
    if (a.vacio) {
      return [];
    }
    const siguiente = this.pasoPanel().get(clusterId)?.clave ?? null;
    const hecho = (estado: string) => estado !== 'PENDIENTE';
    const conOperarios =
      (!a.participa.lxv || a.lxv === 'LISTO') && (!a.participa.mjs || a.mjs === 'LISTO');
    const estado = (listo: boolean, clave: AccionCluster['clave']): PasoAvance['estado'] =>
      a.cerrado || listo ? 'hecho' : siguiente === clave ? 'siguiente' : 'pendiente';
    const dia = (b: DiaBalanceo, est: string, requiere: boolean): PasoAvance => ({
      clave: b,
      etiqueta: ETIQUETA_BALANCEO[b],
      corta: b === 'LXV' ? 'L' : 'M',
      estado: requiere ? estado(hecho(est), b) : 'omitido',
      titulo: requiere
        ? ETIQUETA_BALANCEO[b]
        : `${ETIQUETA_BALANCEO[b]}: sin rutas propias, no se balancea`,
    });
    return [
      {
        clave: 'DIARIAS',
        etiqueta: a.rutas.dia === 0 ? 'Rango' : 'Diarias',
        corta: a.rutas.dia === 0 ? 'R' : 'D',
        estado: estado(hecho(a.dia), 'DIARIAS'),
        titulo:
          a.rutas.dia === 0 ? 'Rango y tramos (sin rutas diarias)' : 'Diarias: rango y tramos',
      },
      dia('LXV', a.lxv, a.requiere.lxv),
      dia('MJS', a.mjs, a.requiere.mjs),
      {
        clave: 'OPERARIOS',
        etiqueta: 'Operarios',
        corta: 'O',
        estado: estado(conOperarios, 'OPERARIOS'),
        titulo: 'Operarios',
      },
      {
        clave: 'CERRAR',
        etiqueta: 'Cerrado',
        corta: 'C',
        estado: a.cerrado ? 'hecho' : siguiente === 'CERRAR' ? 'siguiente' : 'pendiente',
        titulo: 'Cluster cerrado',
      },
    ];
  }
}
