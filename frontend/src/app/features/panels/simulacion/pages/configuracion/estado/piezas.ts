import { AvanceClusters } from './avance';
import { BalanceoClusters } from './balanceo';
import { BloquesMatriz } from './bloques';
import { CargaConfiguracion } from './carga';
import { ClustersEscenario } from './clusters';
import { DatosConfiguracion } from './datos';
import { FichaRutaCluster } from './ficha';
import { FiltrosRutas } from './filtros';
import { MenusConfiguracion } from './menus';
import { MovimientosRutas } from './movimientos';
import { ParametrosSimulacion } from './parametros';
import { PasosCluster } from './pasos';
import { ResumenClusters } from './resumen';
import { RutasData } from './rutas-data';
import { SeleccionRutas } from './seleccion';

/**
 * Piezas del estado de la pantalla, de la base hacia arriba: cada una solo puede usar las que están
 * antes que ella en esta lista (lo comprueba piezas.spec.ts). La página las provee todas: hay una
 * instancia de cada una por pantalla abierta y sus componentes las comparten.
 */
export const PIEZAS_CONFIGURACION = [
  DatosConfiguracion,
  AvanceClusters,
  CargaConfiguracion,
  FiltrosRutas,
  ParametrosSimulacion,
  ResumenClusters,
  BloquesMatriz,
  PasosCluster,
  FichaRutaCluster,
  SeleccionRutas,
  MovimientosRutas,
  BalanceoClusters,
  MenusConfiguracion,
  RutasData,
  ClustersEscenario,
];
