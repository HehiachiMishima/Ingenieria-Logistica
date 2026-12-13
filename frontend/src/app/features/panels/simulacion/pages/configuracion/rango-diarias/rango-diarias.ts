import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, of, Subject, switchMap } from 'rxjs';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { Modal } from '../../../../../../shared/ui/modal/modal';
import { SelectBuscable } from '../../../../../../shared/ui/select-buscable/select-buscable';
import { SimulacionApi } from '../../../data/simulacion.api';
import { DIAS_BALANCEO, ETIQUETA_BALANCEO } from '../../../data/simulacion.model';
import { EnteroPipe, NumeroPipe } from '../../../numero.pipe';
import { numeroChute } from '../../../simulacion-formato';
import { AvanceClusters } from '../estado/avance';
import { BalanceoClusters } from '../estado/balanceo';
import { DatosConfiguracion } from '../estado/datos';

/**
 * Modal del paso «Diarias»: elige el rango de chutes del cluster y muestra cómo quedan los tramos.
 * Se descarga aparte, al abrirlo.
 */
@Component({
  selector: 'app-cfg-rango',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EnteroPipe, Icon, Modal, NumeroPipe, SelectBuscable],
  templateUrl: './rango-diarias.html',
  styleUrls: ['../estilos/comunes.scss', '../estilos/paso-modal.scss', './rango-diarias.scss'],
})
export class RangoDiarias {
  private readonly api = inject(SimulacionApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly avance = inject(AvanceClusters);
  protected readonly balanceo = inject(BalanceoClusters);

  /** El cluster del modal no tiene diarias: el paso solo define el rango y los tramos. */
  readonly rangoSinDiarias = computed(() => {
    const cluster = this.balanceo.rangoPendiente();
    return cluster !== null && this.avance.avanceCluster(cluster.id).rutas.dia === 0;
  });

  readonly cargandoGrupos = signal(false);

  private readonly pedidosVistaGrupos = new Subject<{
    id: number;
    clusterId: number;
    desde: number | null;
    hasta: number | null;
  } | null>();

  /** Cada cambio de rango pide la vista previa de los tramos (la última gana). */
  private readonly vistaGruposSuscripcion = this.pedidosVistaGrupos
    .pipe(
      debounceTime(150),
      switchMap((pedido) =>
        pedido === null
          ? of(null)
          : this.api
              .vistaBalanceo(pedido.id, pedido.clusterId, pedido.desde, pedido.hasta, 'DIA')
              .pipe(catchError(() => of(null))),
      ),
      takeUntilDestroyed(this.destroyRef),
    )
    .subscribe((vista) => {
      this.balanceo.vistaGrupos.set(vista);
      this.cargandoGrupos.set(false);
    });

  private readonly pedirVistaGrupos = effect(() => {
    const cluster = this.balanceo.rangoPendiente();
    const id = this.datos.seleccionado();
    const grupos = this.balanceo.gruposRango();
    const desde = this.balanceo.rangoDesde();
    const hasta = this.balanceo.rangoHasta();
    // También con un solo grupo: el servidor dice cuántos chutes del rango se pueden llenar.
    if (!cluster || id === null || grupos.length < 1) {
      this.cargandoGrupos.set(false);
      this.balanceo.vistaGrupos.set(null);
      this.pedidosVistaGrupos.next(null);
      return;
    }
    this.cargandoGrupos.set(true);
    this.pedidosVistaGrupos.next({ id, clusterId: cluster.id, desde, hasta });
  });

  /**
   * Se puede balancear: con un solo grupo, basta el rango; con varios, la vista previa del
   * servidor llegó para este cluster y no tiene aviso.
   */
  readonly rangoListo = computed(() => {
    if (this.balanceo.gruposRango().length < 2) {
      return true;
    }
    const vista = this.balanceo.vistaGrupos();
    return (
      !this.cargandoGrupos() &&
      vista !== null &&
      vista.aviso === null &&
      vista.clusterId === this.balanceo.rangoPendiente()?.id
    );
  });

  /**
   * Resumen del rango de las diarias, para decidir de un vistazo: chutes del rango, las
   * diarias del cluster (rutas y bultos), cuántas entrarán y el mínimo de operarios (uno por
   * chute con carga). Con varios grupos, la barra de tramos sale de la vista del servidor.
   */
  readonly vistaRango = computed(() => {
    const cluster = this.balanceo.rangoPendiente();
    const cfg = this.datos.configs().DIA;
    const desde = this.balanceo.rangoDesde();
    const hasta = this.balanceo.rangoHasta();
    if (!cluster || !cfg || desde === null || hasta === null) {
      return null;
    }
    const orden = this.avance.opcionesChute();
    const a = orden.findIndex((chute) => chute.id === desde);
    const b = orden.findIndex((chute) => chute.id === hasta);
    if (a < 0 || b < 0) {
      return null;
    }
    const inicio = Math.min(a, b);
    const fin = Math.max(a, b);
    const incluidos = new Set(orden.slice(inicio, fin + 1).map((chute) => chute.id));
    // Carga de las diarias del cluster (la configuración de Diarias solo trae diarias).
    const filas = cfg.carga.filter((fila) => fila.clusterId === cluster.id && fila.rutas > 0);
    const rutas = filas.reduce((total, fila) => total + fila.rutas, 0);
    // Bloqueados que quedan entre «desde» y «hasta»: el rango se los salta.
    const numero = (nombre: string) => numeroChute(nombre) ?? Number.NaN;
    const n1 = numero(orden[inicio].etiqueta);
    const n2 = numero(orden[fin].etiqueta);
    const saltados = (cfg.chutesBloqueados ?? []).filter((nombre) => {
      const n = numero(nombre);
      return n > n1 && n < n2;
    });
    const tramos = this.balanceo.gruposRango().length > 0 ? this.balanceo.vistaGrupos() : null;
    const conTramos = tramos !== null && tramos.aviso === null && tramos.clusterId === cluster.id;
    const colores = this.avance.coloresGrupo().get(cluster.id);
    // El rango se recorta a lo que llena la frecuencia con más rutas (cada una es independiente).
    const sinUsar = conTramos ? tramos.chutesSinUsar : 0;
    const chutesUtiles = incluidos.size - sinUsar;
    const conDiarias = conTramos ? tramos.grupos.reduce((total, g) => total + g.chutes, 0) : 0;
    // Cada día reparte solo sus rutas (las diarias se apilan): con menos rutas que chutes, deja
    // libres los de un extremo. Solo informa.
    const { rutas: porFrecuencia } = this.avance.avanceCluster(cluster.id);
    const cortos = DIAS_BALANCEO.map((dia) => ({
      dia,
      propias: dia === 'LXV' ? porFrecuencia.lxv : porFrecuencia.mjs,
    }))
      .filter((d) => d.propias > 0)
      .map((d) => ({ etiqueta: ETIQUETA_BALANCEO[d.dia], rutas: d.propias }))
      .filter((d) => d.rutas < chutesUtiles)
      .map((d) => ({ ...d, libres: chutesUtiles - d.rutas }));
    return {
      chutesUtiles,
      cortos,
      primero: orden[inicio].etiqueta,
      ultimo: orden[fin].etiqueta,
      saltados,
      chutes: incluidos.size,
      rutas,
      bultos: filas.reduce((total, fila) => total + Number(fila.bultos), 0),
      fuera: conTramos
        ? tramos.grupos.reduce((total, t) => total + t.rutasFuera, 0)
        : filas
            .filter((fila) => !incluidos.has(fila.chuteId))
            .reduce((total, fila) => total + fila.rutas, 0),
      // Con menos rutas que chutes, algunos quedan vacíos: no necesitan gente.
      minimo: conTramos ? chutesUtiles : Math.min(incluidos.size, rutas),
      /** Barra de tramos: un segmento por grupo, del ancho de sus chutes. */
      tramos: conTramos
        ? tramos.grupos.map((t) => ({
            grupo: t.grupo,
            chutes: t.chutes,
            desde: t.chuteDesde,
            hasta: t.chuteHasta,
            color: colores?.get(t.grupo) ?? null,
          }))
        : [],
      /** Chutes del rango sin diarias (los usan L-X-V y M-J-S): el resto de la barra de tramos. */
      libres: conTramos ? Math.max(0, incluidos.size - conDiarias) : 0,
      /** Chutes del rango que ninguna frecuencia llena: el rango se recorta. */
      sinUsar,
      /** Chutes que de verdad se usan (el rango recortado). */
      usados:
        conTramos && tramos.usadoDesde
          ? { desde: tramos.usadoDesde, hasta: tramos.usadoHasta ?? null }
          : null,
    };
  });

  /** Confirma el modal de rango y balancea las diarias con esos chutes. */
  confirmarRango(): void {
    const cluster = this.balanceo.rangoPendiente();
    const desde = this.balanceo.rangoDesde();
    const hasta = this.balanceo.rangoHasta();
    if (!cluster || desde === null || hasta === null || !this.rangoListo()) {
      return;
    }
    this.balanceo.rangoPendiente.set(null);
    this.balanceo.ejecutarPaso(
      'RUTAS',
      cluster,
      { chuteDesdeId: desde, chuteHastaId: hasta },
      'DIA',
    );
  }
}
