import { Observable, of } from 'rxjs';
import { Sesion } from '../../../../../../core/models';
import {
  ArchivoSimulacion,
  AvanceCluster,
  Balanceo,
  CargaSimulacion,
  ConfiguracionSimulacion,
  DATA_ID,
  FrecuenciaRuta,
  PaginaRutas,
  PredeterminadosSimulacion,
  RutaSimulacion,
  RutasSimulacionFiltros,
  VistaBalanceo,
  rutaEnBalanceo,
} from '../../../data/simulacion.model';

/**
 * Escenario mínimo para las pruebas de Configuración, con lo que distingue a cada caso:
 * CL1 (id 1) solo diarias, CL3 (id 2) de las tres frecuencias, CL4 (id 3) vacío y dos rutas en DATA
 * (una completa y otra sin datos). Chutes 1, 2 y 3 (buff) y el 19 bloqueado («a mano»).
 */

export const CL1 = 1;
export const CL3 = 2;
export const CL4 = 3;
export const CHUTE_19 = 19;

const CLUSTERS: Record<number, string> = {
  [DATA_ID]: '',
  [CL1]: 'CL1',
  [CL3]: 'CL3',
  [CL4]: 'CL4',
};

function ruta(
  id: number,
  clusterId: number,
  chuteId: number,
  frecuencia: FrecuenciaRuta | null,
  bultos: number,
): RutaSimulacion {
  const completa = frecuencia !== null;
  return {
    id,
    chuteId,
    chute: String(chuteId),
    chuteOriginalId: chuteId,
    chuteOriginal: String(chuteId),
    clusterId,
    cluster: CLUSTERS[clusterId],
    clusterOriginalId: clusterId,
    clusterOriginal: CLUSTERS[clusterId],
    clusterEditable: true,
    codigoRuta: String(id),
    tipo: completa ? 'B2C' : null,
    totalBultos: bultos,
    totalUnidades: 0,
    totalLineas: 0,
    conteoCod: 1,
    grupo: completa ? '1' : null,
    frecuencia,
  };
}

export function rutasDePrueba(): RutaSimulacion[] {
  return [
    ruta(101, CL1, 1, 'DIARIA', 120),
    ruta(102, CL1, 2, 'DIARIA', 80),
    ruta(201, CL3, 1, 'DIARIA', 300),
    ruta(202, CL3, 2, 'LXV', 200),
    ruta(203, CL3, 3, 'LXV', 100),
    ruta(204, CL3, 2, 'MJS', 50),
    ruta(901, DATA_ID, 1, 'LXV', 10),
    ruta(902, DATA_ID, 2, null, 10),
  ];
}

const ARCHIVO: ArchivoSimulacion = {
  id: 7,
  nombreRegistro: 'Escenario de prueba',
  nombreArchivo: 'Escenario',
  etiqueta: null,
  colorHex: null,
  estado: 'PROYECCION',
  rutas: 8,
  chutes: 4,
  bultos: 860,
  unidades: 0,
  lineas: 0,
  cod: 8,
  creadoEn: '2026-01-01T00:00:00Z',
  actualizadoEn: null,
  creadoPor: null,
  actualizadoPor: null,
};

/** Avance de un cluster en las pruebas: por defecto, sin empezar. */
export type AvancePrueba = Partial<Pick<AvanceCluster, 'diarias' | 'lxv' | 'mjs'>> & {
  cerrado?: boolean;
};

/** Configuración de un balanceo, calculada de las rutas como la manda el servidor. */
export function configuracionDePrueba(
  balanceo: Balanceo,
  avances: Record<number, AvancePrueba> = {},
  rutas = rutasDePrueba(),
): ConfiguracionSimulacion {
  const cuantas = (clusterId: number, frecuencia: FrecuenciaRuta) =>
    rutas.filter((r) => r.clusterId === clusterId && r.frecuencia === frecuencia).length;
  const carga = new Map<string, CargaSimulacion>();
  for (const r of rutas) {
    if (r.clusterId === DATA_ID || !rutaEnBalanceo(r.frecuencia, balanceo)) {
      continue;
    }
    const clave = `${r.clusterId}:${r.chuteId}`;
    const fila = carga.get(clave) ?? {
      clusterId: r.clusterId,
      chuteId: r.chuteId,
      rutas: 0,
      bultos: 0,
      unidades: 0,
      lineas: 0,
      cod: 0,
      operarios: null,
    };
    fila.rutas += 1;
    fila.bultos += r.totalBultos;
    fila.cod += r.conteoCod;
    carga.set(clave, fila);
  }
  return {
    archivo: ARCHIVO,
    velocidadBase: 100,
    operariosMaximos: 0,
    operariosPorChute: null,
    topePorChute: 16,
    clusters: [CL1, CL3, CL4].map((id) => {
      const {
        cerrado = false,
        diarias = 'PENDIENTE',
        lxv = 'PENDIENTE',
        mjs = 'PENDIENTE',
      } = avances[id] ?? {};
      const del: Record<Balanceo, string> = { DIA: diarias, LXV: lxv, MJS: mjs };
      const rutasDiarias = cuantas(id, 'DIARIA');
      const rutasLxv = cuantas(id, 'LXV');
      const rutasMjs = cuantas(id, 'MJS');
      return {
        id,
        nombre: CLUSTERS[id],
        limiteHoras: 4,
        estado: cerrado ? 'CERRADO' : del[balanceo],
        diferenciaOriginal: null,
        chuteDesdeId: null,
        chuteHastaId: null,
        operariosOla: null,
        grupos:
          rutasDiarias + rutasLxv + rutasMjs === 0
            ? []
            : [
                {
                  nombre: '1',
                  prioridad: 1,
                  rutas: rutasDiarias + rutasLxv + rutasMjs,
                  bultos: 0,
                  chuteDesdeId: null,
                  chuteDesde: null,
                  chuteHastaId: null,
                  chuteHasta: null,
                },
              ],
        balanceo,
        avance: { diarias, lxv, mjs, rutasDiarias, rutasLxv, rutasMjs },
      };
    }),
    chutes: [1, 2, 3, CHUTE_19].map((id) => ({
      id,
      nombre: String(id),
      operarios: 1,
      clusterIds: [],
      bloqueado: false,
      buff: id === 3,
      manual: id === CHUTE_19,
    })),
    carga: [...carga.values()],
    chutesBloqueados: [String(CHUTE_19)],
    balanceo,
    buffBloqueado: false,
    balanceoGuardado: false,
  };
}

/** API de mentira: responde el escenario y anota lo que se le pide. */
export class ApiDePrueba {
  readonly llamadas: string[] = [];
  avances: Record<number, AvancePrueba> = {};
  registros: ArchivoSimulacion[] = [ARCHIVO];

  private anotar<T>(texto: string, respuesta: T): Observable<T> {
    this.llamadas.push(texto);
    return of(respuesta);
  }

  opciones(): Observable<ArchivoSimulacion[]> {
    return this.anotar('opciones', this.registros);
  }

  predeterminados(): Observable<PredeterminadosSimulacion> {
    return this.anotar('predeterminados', {
      velocidad: 100,
      chutesBuff: [],
      chutesBloqueados: [],
      bloqueado: false,
    });
  }

  configuracion(id: number, balanceo: Balanceo = 'LXV'): Observable<ConfiguracionSimulacion> {
    return this.anotar(
      `configuracion ${id} ${balanceo}`,
      configuracionDePrueba(balanceo, this.avances),
    );
  }

  rutas(id: number, filtros: RutasSimulacionFiltros): Observable<PaginaRutas> {
    const contenido = rutasDePrueba().filter(
      (r) =>
        r.codigoRuta.startsWith(filtros.texto.trim()) &&
        (filtros.clusterIds.length === 0 || filtros.clusterIds.includes(r.clusterId)) &&
        (filtros.chuteIds.length === 0 || filtros.chuteIds.includes(r.chuteId)),
    );
    const pide = JSON.stringify({
      texto: filtros.texto,
      clusters: filtros.clusterIds,
      chutes: filtros.chuteIds,
    });
    return this.anotar(`rutas ${id} ${pide}`, {
      contenido,
      total: contenido.length,
      siguiente: null,
    });
  }

  vistaBalanceo(_id: number, clusterId: number): Observable<VistaBalanceo> {
    return this.anotar(`vistaBalanceo ${clusterId}`, {
      clusterId,
      cluster: CLUSTERS[clusterId],
      chutesRango: 3,
      chutesSinUsar: 0,
      aviso: null,
      grupos: [],
    });
  }

  moverRuta(id: number, rutaId: number, chuteId: number): Observable<ConfiguracionSimulacion> {
    return this.anotar(
      `moverRuta ${id} ${rutaId} ${chuteId}`,
      configuracionDePrueba('LXV', this.avances),
    );
  }
}

/** Sesión de prueba con los permisos indicados. */
export function sesionDePrueba(...permisos: string[]): Sesion {
  return {
    token: 'prueba',
    tipo: 'Bearer',
    expiraEn: '2100-01-01T00:00:00Z',
    renovableHasta: '2100-01-01T00:00:00Z',
    usuario: {
      id: 1,
      usuario: '@prueba',
      nombre: 'Prueba',
      apellido: 'Atlas',
      email: 'prueba@example.com',
      telefono: null,
      activo: true,
      creadoEn: '2026-01-01T00:00:00Z',
      actualizadoEn: null,
      creadoPor: null,
      actualizadoPor: null,
    },
    permisos,
  };
}
