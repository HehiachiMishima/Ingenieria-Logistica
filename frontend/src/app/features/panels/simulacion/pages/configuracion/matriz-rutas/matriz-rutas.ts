import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { EmptyState } from '../../../../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { IconoSim } from '../../../icono-sim/icono-sim';
import { EnteroPipe } from '../../../numero.pipe';
import { ArrastreLocales } from '../arrastre-locales.directive';
import { ArrastreRutas } from '../arrastre-rutas.directive';
import { BarraSeleccion } from '../barra-seleccion/barra-seleccion';
import { CintaNombre } from '../cinta-nombre/cinta-nombre';
import { MIN_FILAS } from '../configuracion.reglas';
import { type CampoTotal } from '../configuracion.tipos';
import { AvanceClusters } from '../estado/avance';
import { BloquesMatriz } from '../estado/bloques';
import { CargaConfiguracion } from '../estado/carga';
import { DatosConfiguracion } from '../estado/datos';
import { FichaRutaCluster } from '../estado/ficha';
import { FiltrosRutas } from '../estado/filtros';
import { MovimientosRutas } from '../estado/movimientos';
import { ResumenClusters } from '../estado/resumen';
import { SeleccionRutas } from '../estado/seleccion';
import { PanelCluster } from '../panel-cluster/panel-cluster';
import { FalloCarga } from '../fallo-carga/fallo-carga';
import { ScrollMatriz } from '../scroll-matriz.directive';

/**
 * Planilla de rutas: una tabla por cluster (y la de DATA) con las mismas columnas de chutes, sus totales
 * y el arrastre de rutas y locales.
 */
@Component({
  selector: 'app-cfg-matriz',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ArrastreLocales,
    ArrastreRutas,
    BarraSeleccion,
    CintaNombre,
    EmptyState,
    EnteroPipe,
    FalloCarga,
    Icon,
    IconoSim,
    NgTemplateOutlet,
    PanelCluster,
    ScrollMatriz,
  ],
  templateUrl: './matriz-rutas.html',
  styleUrls: ['../estilos/comunes.scss', './matriz-rutas.scss', '../configuracion-ficha.scss'],
})
export class MatrizRutas {
  protected readonly datos = inject(DatosConfiguracion);
  protected readonly avance = inject(AvanceClusters);
  protected readonly carga = inject(CargaConfiguracion);
  protected readonly filtros = inject(FiltrosRutas);
  protected readonly resumen = inject(ResumenClusters);
  protected readonly matriz = inject(BloquesMatriz);
  protected readonly ficha = inject(FichaRutaCluster);
  protected readonly seleccion = inject(SeleccionRutas);
  protected readonly movimientos = inject(MovimientosRutas);

  /**
   * Filas de las tablas de totales (por cluster y general). Cada una se
   * identifica con su ícono a color y sus celdas llevan el semáforo por línea.
   * Los valores se muestran enteros, redondeados hacia arriba (pipe `entero`).
   */
  readonly filasTotales: { clave: CampoTotal; etiqueta: string; corta: string }[] = [
    { clave: 'operarios', etiqueta: 'Total operarios', corta: 'Ope.' },
    { clave: 'bultos', etiqueta: 'Total bultos', corta: 'Bul.' },
    { clave: 'lineas', etiqueta: 'Total líneas', corta: 'Lín.' },
    { clave: 'unidades', etiqueta: 'Total unidades', corta: 'Uni.' },
    { clave: 'cod', etiqueta: 'Total locales', corta: 'Loc.' },
  ];

  /** Filas visibles de cada cluster antes del scroll vertical (las fija MIN_FILAS). */
  readonly filasVisibles = MIN_FILAS;
}
