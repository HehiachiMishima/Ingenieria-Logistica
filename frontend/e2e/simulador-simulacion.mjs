// Respuestas de Simulación (Titan) para el simulador de la API (ver simulador-api.mjs).
// Escenario inventado con lo que más tensa la pantalla: 33 chutes (3 bloqueados), un cluster cerrado,
// uno en curso con sus diarias balanceadas, uno en espera con las tres frecuencias, rutas en DATA sin
// completar, nombres de 80 caracteres (el máximo de la base) y bultos de seis cifras.

const BLOQUEADOS = [19, 20, 21];
const BUFF = [6, 18, 22, 25];
const CLUSTERS = { 1: 'CL1', 2: 'CL3', 3: 'CL4' };
const FECHA = '2026-01-15T13:00:00Z';
const NOMBRE_LARGO = 'DISTRIBUCIÓN PROVINCIAL SUR CHICO CON PARADAS INTERMEDIAS Y RETORNO A CD SANTA A';
const NOMBRES = ['LIMA NORTE', 'SAN JUAN DE MIRAFLORES', 'ICA', null, 'DELIVERY SURQUILLO', NOMBRE_LARGO];

function ruta(id, clusterId, chuteId, frecuencia, completa = true) {
  const cluster = CLUSTERS[clusterId] ?? null;
  return {
    id, chuteId, chute: String(chuteId), chuteOriginalId: id % 5 === 0 ? 1 : chuteId,
    chuteOriginal: String(id % 5 === 0 ? 1 : chuteId),
    clusterId, cluster, clusterOriginalId: clusterId, clusterOriginal: cluster,
    clusterEditable: clusterId !== 1, codigoRuta: String(2000 + id),
    tipo: completa ? (id % 4 === 0 ? 'B2B' : 'B2C') : null,
    totalBultos: id % 11 === 0 ? 125_480 : 80 + ((id * 37) % 900), totalUnidades: id * 1250, totalLineas: id * 85,
    conteoCod: 1 + (id % 9), grupo: completa ? String(1 + (id % 4)) : null, frecuencia: completa ? frecuencia : null,
    diariaFija: clusterId !== 3 && frecuencia === 'DIARIA', dias: null, nombre: NOMBRES[id % NOMBRES.length],
  };
}

const usable = (n) => { let c = 1 + (n % 33); while (BLOQUEADOS.includes(c)) c++; return c; };
const RUTAS = [
  ...Array.from({ length: 30 }, (_, i) => ruta(i + 1, 1, usable(i % 12), 'DIARIA')),
  ...Array.from({ length: 34 }, (_, i) => ruta(i + 31, 2, usable(12 + (i % 14)), 'DIARIA')),
  ...Array.from({ length: 48 }, (_, i) => ruta(i + 65, 3, usable(i % 30), ['DIARIA', 'LXV', 'MJS'][i % 3])),
  ...Array.from({ length: 4 }, (_, i) => ruta(i + 113, null, usable(i * 2), 'LXV', i % 2 === 0)),
];

const enBalanceo = (frecuencia, balanceo) =>
  balanceo === 'DIA' ? frecuencia === 'DIARIA' : frecuencia === 'DIARIA' || frecuencia === balanceo;

const ARCHIVO = {
  id: 1, nombreRegistro: 'Simulación Titan', nombreArchivo: 'Escenario', etiqueta: null, colorHex: null,
  estado: 'EN_PROCESO', rutas: RUTAS.length, chutes: 33, bultos: 0, unidades: 0, lineas: 0, cod: 0,
  creadoEn: FECHA, actualizadoEn: FECHA, creadoPor: 1, actualizadoPor: 1,
};

const ESTADOS = {
  1: { diarias: 'CERRADO', lxv: 'CERRADO', mjs: 'CERRADO' },
  2: { diarias: 'RUTAS', lxv: 'PENDIENTE', mjs: 'PENDIENTE' },
  3: { diarias: 'PENDIENTE', lxv: 'PENDIENTE', mjs: 'PENDIENTE' },
};

function grupos(clusterId) {
  return ['1', '2', '3', '4'].map((nombre, i) => {
    const propias = RUTAS.filter((r) => r.clusterId === clusterId && r.grupo === nombre);
    return { nombre, prioridad: i + 1, rutas: propias.length, bultos: propias.reduce((t, r) => t + r.totalBultos, 0),
      chuteDesdeId: i * 3 + 1, chuteDesde: String(i * 3 + 1), chuteHastaId: i * 3 + 3, chuteHasta: String(i * 3 + 3) };
  });
}

function configuracion(balanceo) {
  const carga = new Map();
  for (const r of RUTAS) {
    if (r.clusterId === null || !enBalanceo(r.frecuencia, balanceo)) continue;
    const clave = `${r.clusterId}:${r.chuteId}`;
    const fila = carga.get(clave) ?? { clusterId: r.clusterId, chuteId: r.chuteId, rutas: 0, bultos: 0, unidades: 0,
      lineas: 0, cod: 0, operarios: r.clusterId === 1 && balanceo !== 'DIA' ? 1 + (r.chuteId % 3) : null };
    fila.rutas += 1; fila.bultos += r.totalBultos; fila.unidades += r.totalUnidades;
    fila.lineas += r.totalLineas; fila.cod += r.conteoCod;
    carga.set(clave, fila);
  }
  const cuantas = (id, f) => RUTAS.filter((r) => r.clusterId === id && r.frecuencia === f).length;
  return {
    archivo: ARCHIVO, velocidadBase: 100, operariosMaximos: 16, operariosPorChute: null, topePorChute: 16,
    clusters: Object.entries(CLUSTERS).map(([clave, nombre]) => {
      const id = Number(clave);
      const avance = ESTADOS[id];
      return { id, nombre, limiteHoras: id === 1 ? 4 : 8, estado: avance[{ DIA: 'diarias', LXV: 'lxv', MJS: 'mjs' }[balanceo]],
        diferenciaOriginal: 102, chuteDesdeId: 1, chuteHastaId: 33, operariosOla: id === 1 ? 16 : null, grupos: grupos(id), balanceo,
        avance: { ...avance, rutasDiarias: cuantas(id, 'DIARIA'), rutasLxv: cuantas(id, 'LXV'), rutasMjs: cuantas(id, 'MJS') },
        diariasFijas: avance.diarias !== 'PENDIENTE' };
    }),
    chutes: Array.from({ length: 33 }, (_, i) => ({ id: i + 1, nombre: String(i + 1), operarios: 1,
      clusterIds: [], bloqueado: false, buff: BUFF.includes(i + 1), manual: BLOQUEADOS.includes(i + 1) })),
    carga: [...carga.values()], chutesBloqueados: BLOQUEADOS.map(String), balanceo, buffBloqueado: true, balanceoGuardado: true,
  };
}

const LANZAMIENTOS = Array.from({ length: 6 }, (_, i) => ({
  id: 60 - i, clusterId: 1, cluster: 'CL1', fase: i % 2 ? 'OPERARIOS' : 'RUTAS',
  mensaje: i % 2 ? '16 operarios asignados a la ola de CL1: termina en 3 h 42 min.'
    : 'Diarias de CL1 balanceadas en los chutes 1 a 14: la diferencia entre chutes baja de 102 % a 11 %.',
  creadoEn: FECHA, creadoPor: 1, rutas: 24 - i, chutesOperarios: i % 2 ? 12 : 0,
}));

const pagina = (contenido, tamano = 25) => ({ contenido, total: contenido.length, pagina: 1, tamano, totalPaginas: 1 });

/** Datos de la respuesta, o undefined si la ruta no es de Simulación. */
export function responderSimulacion(ruta, query) {
  if (ruta === '/api/simulacion/registros/opciones') return [ARCHIVO];
  if (ruta === '/api/simulacion/predeterminados') {
    return { velocidad: 100, chutesBuff: BUFF, chutesBloqueados: BLOQUEADOS, bloqueado: false };
  }
  const m = ruta.match(/^\/api\/simulacion\/registros\/1\/(.+)$/);
  if (!m) return undefined;
  if (m[1] === 'configuracion') return configuracion(query.balanceo ?? 'LXV');
  if (m[1] === 'rutas') {
    const filtradas = RUTAS.filter((r) => r.codigoRuta.startsWith(query.texto ?? ''));
    return { contenido: filtradas, total: filtradas.length, siguiente: null };
  }
  if (m[1] === 'historial') return { lanzamientos: LANZAMIENTOS, sinLanzamiento: 3 };
  if (m[1] === 'historial/cambios') {
    return pagina(Array.from({ length: 12 }, (_, i) => ({ id: i + 1, lanzamientoId: 60, tipoAccion: 'MOVER_RUTA', motivo: 'BALANCEO',
      rutaId: i + 1, ruta: String(2001 + i), cluster: 'CL1', tipo: 'B2C', bultos: 1250 + i, chuteOrigen: '1', chuteDestino: String(i + 2),
      chuteModificado: null, clusterOrigen: null, clusterDestino: null, operariosOrigen: 1, operariosDestino: 2,
      creadoEn: FECHA, creadoPor: 1 })));
  }
  let d = m[1].match(/^historial\/(\d+)\/comparativo$/);
  if (d) {
    return { lanzamientoId: Number(d[1]), clusterId: 1, cluster: 'CL1', fase: 'RUTAS', rutas: 24, bultosMovidos: 125_480,
      chutes: Array.from({ length: 14 }, (_, i) => ({ chuteId: i + 1, chute: String(i + 1), antes: i * 900, despues: 5200 + i * 40 })) };
  }
  d = m[1].match(/^rutas\/(\d+)\/locales$/);
  if (d) {
    return { rutaId: Number(d[1]), conDetalle: true, truncado: false,
      locales: Array.from({ length: 14 }, (_, i) => ({ orden: i + 1, cod: i === 2 ? 'LOCAL-CON-CODIGO-LARGO-000123' : `L${7800 + i}`,
        filas: i === 1 ? 3 : 1, bultos: 12.5 * (i + 1), unidades: 320 * (i + 1), lineas: 18 * (i + 1) })) };
  }
  d = m[1].match(/^clusters\/(\d+)\/balanceo\/vista$/);
  if (d) {
    const id = Number(d[1]);
    return { clusterId: id, cluster: CLUSTERS[id], chutesRango: 30, chutesSinUsar: 2, aviso: null, heredadoDe: null, usadoDesde: '1', usadoHasta: '12',
      grupos: grupos(id).map((g) => ({ grupo: g.nombre, prioridad: g.prioridad, rutas: g.rutas, bultos: g.bultos, chutes: 3,
        chuteDesdeId: g.chuteDesdeId, chuteDesde: g.chuteDesde, chuteHastaId: g.chuteHastaId, chuteHasta: g.chuteHasta, rutasFuera: 2 })) };
  }
  return undefined;
}
