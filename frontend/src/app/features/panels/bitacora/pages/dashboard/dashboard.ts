import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { tap } from 'rxjs';
import { hoy } from '../../../../../core/utils/fecha.util';
import { valorTexto } from '../../../../../core/utils/evento.util';
import { RecursoRemoto } from '../../../../../core/utils/listado-remoto';
import { OpcionesDependientes } from '../../../../../core/utils/opciones-dependientes';
import { AnaliticaBitacora } from '../../data/analitica.model';
import { IncidenciaFiltros, Responsable } from '../../data/bitacora.model';
import { AreasApi } from '../../data/areas.api';
import { BitacoraCatalogos } from '../../state/bitacora-catalogos';
import { IncidenciasApi } from '../../data/incidencias.api';
import { entero } from '../../../../../shared/ui/charts/formato';
import { CeldaCalor, Heatmap } from '../../../../../shared/ui/charts/heatmap';
import { Kpi } from '../../../../../shared/ui/charts/kpi';
import { RankingTiles } from '../../../../../shared/ui/charts/ranking-tiles';
import { CopiarImagen } from '../../../../../shared/ui/copiar-imagen/copiar-imagen';
import { EmptyState } from '../../../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../../../shared/ui/icon/icon';
import {
  EstadoFiltros,
  filtroCatalogo,
  filtroFecha,
} from '../../../../../shared/ui/panel-filtros/estado-filtros';
import { FiltrosActivos } from '../../../../../shared/ui/panel-filtros/filtros-activos';
import { PanelFiltros } from '../../../../../shared/ui/panel-filtros/panel-filtros';
import { RangoFechas, RangoRapido } from '../../../../../shared/ui/panel-filtros/rango-rapido';
import { rankingTipos, tarjetasBitacora } from './dashboard.logica';
import { periodoLargo } from './periodo.logica';
import { CuadroEjecutivo } from './cuadro-ejecutivo/cuadro-ejecutivo';
import { horas } from './cuadro-ejecutivo/cuadro-ejecutivo.logica';
import { KpiAbiertas } from './kpi-abiertas/kpi-abiertas';
import { LaminaPeriodo } from './lamina/lamina';
import { armarLamina } from './lamina/lamina.logica';
import { OpcionSeleccion, SelectBuscable } from '../../../../../shared/ui/select-buscable/select-buscable';
import { estadoDeEvento, filtroEstado } from '../../data/estado-incidencia';

/**
 * Dashboard Bitácora. Responde: ¿cómo viene el mes frente a los anteriores?,
 * ¿qué causas pesan más?, ¿qué casos duraron más?, ¿qué centro falla y en qué
 * sistema?, ¿dónde se van las horas?, ¿qué incidencias se repiten? Las tres
 * primeras forman la lámina del periodo, que se copia completa; los demás
 * gráficos se copian por separado, con sus filtros escritos al pie.
 */
@Component({
  selector: 'app-bitacora-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CopiarImagen,
    CuadroEjecutivo,
    KpiAbiertas,
    LaminaPeriodo,
    SelectBuscable,
    EmptyState,
    Heatmap,
    Icon,
    Kpi,
    RankingTiles,
    PanelFiltros,
    FiltrosActivos,
    RangoRapido,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class DashboardBitacora {
  private readonly incidenciasApi = inject(IncidenciasApi);
  private readonly catalogos = inject(BitacoraCatalogos);
  private readonly areasApi = inject(AreasApi);

  /** Filtros con los que se pidió la analítica visible: el detalle del cuadro usa los mismos. */
  readonly filtrosCargados = signal<IncidenciaFiltros>({});

  private readonly recurso = new RecursoRemoto<AnaliticaBitacora>(() => {
    const filtros = this.filtros();
    // Se fija al llegar la respuesta: así nunca se combinan datos viejos con filtros nuevos.
    return this.incidenciasApi.analitica(filtros).pipe(tap(() => this.filtrosCargados.set(filtros)));
  });
  readonly cargando = this.recurso.cargando;
  readonly error = this.recurso.error;
  readonly datos = this.recurso.valor;

  readonly centros = this.catalogos.centros;
  readonly sistemas = this.catalogos.sistemas;
  readonly areas = this.catalogos.areas;

  private readonly responsablesDelFiltro = new OpcionesDependientes(
    (areaId) => this.areasApi.responsablesDe(areaId),
    'No se pudieron cargar los responsables',
  );
  readonly responsablesFiltro = this.responsablesDelFiltro.opciones;
  readonly cargandoResponsablesFiltro = this.responsablesDelFiltro.cargando;

  readonly panelFiltros = new EstadoFiltros({
    centro: filtroCatalogo('Centro', 'centro', this.centros, (c) => c.centro),
    sistema: filtroCatalogo('Sistema', 'sistema', this.sistemas, (s) => s.sistema),
    area: filtroCatalogo('Área', 'area', this.areas, (a) => a.area),
    responsable: filtroCatalogo(
      'Responsable',
      'responsable',
      this.responsablesFiltro,
      (r) => r.responsable,
    ),
    desde: filtroFecha('Desde'),
    hasta: filtroFecha('Hasta'),
    estado: filtroEstado(),
  });
  readonly filtroCentro = this.panelFiltros.valores.centro;
  readonly filtroSistema = this.panelFiltros.valores.sistema;
  readonly filtroArea = this.panelFiltros.valores.area;
  readonly filtroResponsable = this.panelFiltros.valores.responsable;
  readonly filtroDesde = this.panelFiltros.valores.desde;
  readonly filtroHasta = this.panelFiltros.valores.hasta;
  readonly filtroEstado = this.panelFiltros.valores.estado;
  readonly filtrosAbierto = this.panelFiltros.abierto;
  /** Filtros del panel aplicados, como chips removibles. */
  readonly chips = this.panelFiltros.chips;
  readonly filtrosActivos = this.panelFiltros.activos;

  // ---------------- KPIs ----------------
  readonly kpis = computed(() => this.datos()?.kpis ?? null);
  readonly hayDatos = computed(() => (this.kpis()?.total ?? 0) > 0);

  readonly tarjetas = computed(() => tarjetasBitacora(this.kpis()));

  // ---------------- Gráficos ----------------
  /** Tipos más repetidos, con el sistema al que pertenecen. */
  readonly rankingTipos = computed(() => rankingTipos(this.datos()?.tipos ?? []));

  readonly matriz = computed<CeldaCalor[]>(() => this.datos()?.centroSistema ?? []);

  /** Meses, causas y casos en una sola tarjeta, la que se pega en la presentación. */
  readonly lamina = computed(() => {
    const datos = this.datos();
    return datos
      ? armarLamina(datos, { alcance: this.alcance(), desde: this.filtrosCargados().desde ?? '', hoy: hoy() })
      : null;
  });

  /** Cuadro ejecutivo por sistema (mismo filtro que el resto). */
  readonly ejecutivo = computed(() => this.datos()?.ejecutivo ?? []);
  readonly abiertas = computed(() => this.datos()?.abiertas ?? null);
  readonly mttrGeneral = computed(() => this.kpis()?.mttrSegundos ?? 0);

  // ---------------- Pie de las imágenes copiadas ----------------
  /** Filtros de los datos visibles, sin las fechas: «Punta Negra - 9040 · IP6». Vacío si no hay. */
  private readonly alcance = computed(() => {
    const f = this.filtrosCargados();
    const partes = [
      this.centros().find((c) => c.id === f.centro)?.centro,
      this.sistemas().find((s) => s.id === f.sistema)?.sistema,
      this.areas().find((a) => a.id === f.area)?.area,
      this.responsablesFiltro().find((r) => r.id === f.responsable)?.responsable,
      f.estado ? (f.estado === 'ABIERTA' ? 'Solo abiertas' : 'Solo cerradas') : undefined,
    ];
    return partes.filter((parte) => !!parte).join(' · ');
  });

  readonly pieCopia = computed(() => {
    const f = this.filtrosCargados();
    const k = this.kpis();
    const total = k?.total ?? 0;
    return [
      this.alcance() || 'Todos los centros y sistemas',
      periodoLargo(f.desde ?? '', f.hasta ?? ''),
      `${entero(total)} ${total === 1 ? 'incidencia' : 'incidencias'}, ${horas(k?.segundosSolucion ?? 0)}`,
    ].join(' · ');
  });

  constructor() {
    this.cargarCatalogos();
    this.cargar();
  }

  cargarCatalogos(): void {
    this.catalogos.cargar();
  }

  cargar(): void {
    this.recurso.recargar();
  }

  private filtros(): IncidenciaFiltros {
    return {
      centro: this.filtroCentro(),
      sistema: this.filtroSistema(),
      area: this.filtroArea(),
      responsable: this.filtroResponsable(),
      desde: this.filtroDesde(),
      hasta: this.filtroHasta(),
      estado: this.filtroEstado(),
    };
  }

  setFiltroEstado(evento: Event): void {
    this.filtroEstado.set(estadoDeEvento(evento));
    this.cargar();
  }

  alternarFiltros(): void {
    this.panelFiltros.alternar();
  }

  // Filtros con buscador: reciben el id elegido (null = todos). Elegir el mismo no recarga.
  setFiltroCentro(id: number | null): void {
    if (id !== this.filtroCentro()) {
      this.filtroCentro.set(id);
      this.cargar();
    }
  }

  setFiltroSistema(id: number | null): void {
    if (id !== this.filtroSistema()) {
      this.filtroSistema.set(id);
      this.cargar();
    }
  }

  setFiltroArea(areaId: number | null): void {
    if (areaId === this.filtroArea()) {
      return;
    }
    this.filtroArea.set(areaId);
    this.filtroResponsable.set(null);
    this.responsablesDelFiltro.elegir(areaId);
    this.cargar();
  }

  setFiltroResponsable(id: number | null): void {
    if (id !== this.filtroResponsable()) {
      this.filtroResponsable.set(id);
      this.cargar();
    }
  }

  /** Opciones de los buscadores de filtros. */
  readonly opcionesCentros = computed<OpcionSeleccion[]>(() =>
    this.centros().map((c) => ({ id: c.id, etiqueta: c.centro })),
  );
  readonly opcionesSistemas = computed<OpcionSeleccion[]>(() =>
    this.sistemas().map((s) => ({ id: s.id, etiqueta: s.sistema })),
  );
  readonly opcionesAreas = computed<OpcionSeleccion[]>(() =>
    this.areas().map((a) => ({ id: a.id, etiqueta: a.area })),
  );
  readonly opcionesResponsablesFiltro = computed<OpcionSeleccion[]>(() =>
    this.responsablesFiltro().map((r) => ({ id: r.id, etiqueta: r.responsable })),
  );

  setFiltroDesde(evento: Event): void {
    this.filtroDesde.set(valorTexto(evento));
    this.cargar();
  }

  setFiltroHasta(evento: Event): void {
    this.filtroHasta.set(valorTexto(evento));
    this.cargar();
  }

  quitarFiltro(clave: string): void {
    this.panelFiltros.quitar(clave);
    if (clave === 'area') {
      this.filtroResponsable.set(null);
      this.responsablesDelFiltro.elegir(null);
    }
    this.cargar();
  }

  setRango(rango: RangoFechas): void {
    this.filtroDesde.set(rango.desde);
    this.filtroHasta.set(rango.hasta);
    this.cargar();
  }

  limpiarFiltros(): void {
    this.panelFiltros.limpiar();
    this.responsablesDelFiltro.elegir(null);
    this.cargar();
  }
}
