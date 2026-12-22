// Simulador de la API para verificar la interfaz sin backend ni sesión real
// (angular-responsive-guard, setup.md § Sin backend). Datos de prueba
// realistas y extremos: nombres de 50 caracteres (el máximo de la base),
// 40 sistemas para listas largas, incidencias abiertas y cerradas.
// Nunca contiene credenciales ni tokens reales.

import { responderSimulacion } from './simulador-simulacion.mjs';

export const origenes = ['http://localhost:2003'];

const AHORA = Date.now();
const iso = (msAtras) => new Date(AHORA - msAtras).toISOString();
const H = 3_600_000;
const LIMA = 5 * H;

const USUARIO = {
  id: 1, usuario: '@demo', nombre: 'Usuario', apellido: 'De Pruebas', email: 'demo@ejemplo.test',
  telefono: null, activo: true, creadoEn: iso(90 * 24 * H), actualizadoEn: null, creadoPor: 0, actualizadoPor: 0,
};

const PERMISOS = [
  'PANEL_BITACORA', 'VER_INCIDENCIAS', 'CREAR_INCIDENCIAS', 'MODIFICAR_INCIDENCIAS', 'ELIMINAR_INCIDENCIAS',
  'VER_CONTROL', 'CREAR_CONTROL', 'MODIFICAR_CONTROL', 'ELIMINAR_CONTROL', 'VER_DASHBOARD',
  'PANEL_SIMULACION', 'VER_CONFIGURACION_SIMULACION', 'MODIFICAR_CONFIGURACION_SIMULACION', 'VER_DASHBOARD_SIMULACION',
  'PANEL_SANTA_ANITA',
];

const auditoria = (i) => ({ creadoEn: iso((i + 1) * 24 * H), actualizadoEn: null, creadoPor: 1, actualizadoPor: 1 });

const CENTROS = [
  'Santa Anita - CD11', 'Punta Negra - 9040', 'CT Norte - 9020',
  'Centro de distribución regional sur con nombre larg', // 50 caracteres
].map((centro, i) => ({ id: i + 1, centro, ...auditoria(i) }));

const SISTEMAS = [
  'WMS', 'IR-TRACK', 'KISOFT', 'IP6', 'PMM', 'SAP', 'Sorter', 'Red y RF',
  'Sistema de gestión de almacenes con nombre muy larg', // 50 caracteres
  ...Array.from({ length: 31 }, (_, i) => `Sistema auxiliar ${String(i + 1).padStart(2, '0')}`),
].map((sistema, i) => ({ id: i + 1, sistema, ...auditoria(i) }));

const TIPOS = [
  'Lentitud', 'Falla de servidor', 'Interfaz WMS', 'Error en liberación', 'Caída de comunicación',
  'Pérdida de secuencia AFRAME', 'Atasco en chute', 'Etiquetas sin imprimir',
  'Tipo de incidencia con descripción extensa de prue', // 50 caracteres
  ...Array.from({ length: 11 }, (_, i) => `Tipo adicional ${i + 1}`),
];
const tiposDe = (sistemaId) =>
  TIPOS.map((incidencia, i) => ({ id: sistemaId * 100 + i + 1, idDataSistema: sistemaId, incidencia, ...auditoria(i) }));

const AREAS = ['Aplicaciones', 'Infraestructura', 'Operaciones', 'Schaefer', 'IP6',
  'Área de soporte operativo y mantenimiento preventi', // 50 caracteres
].map((area, i) => ({ id: i + 1, area, ...auditoria(i) }));

const RESPONSABLES = ['Edwin Carpio', 'Julio Oliva', 'Miguel Mauricio', 'Ronald Enciso', 'Oliver Gea',
  'María Fernanda de los Ángeles Villanueva Castañed', // 50 caracteres
];
const responsablesDe = (areaId) =>
  RESPONSABLES.map((responsable, i) => ({ id: areaId * 100 + i + 1, idDataArea: areaId, responsable, ...auditoria(i) }));

function incidencia(i, abierta) {
  // La 4 es una incidencia pasada: ocurrió hace 4 días y se registró hace media hora.
  const inicio = AHORA - (i === 4 ? 96 : i * 5 + 1) * H;
  const segundos = abierta ? null : 3600 + i * 900;
  return {
    id: 1000 + i,
    idDataCentro: CENTROS[i % CENTROS.length].id, centro: CENTROS[i % CENTROS.length].centro,
    idDataSistema: SISTEMAS[i % 9].id, sistema: SISTEMAS[i % 9].sistema,
    idDataIncidencia: SISTEMAS[i % 9].id * 100 + (i % TIPOS.length) + 1, tipoIncidencia: TIPOS[i % TIPOS.length],
    ticket: i === 3 ? 'GLPI-2026-TICKET-CON-UN-IDENTIFICADOR-MUY-LARGO-000123' : `INC-${10480 + i}`,
    idDataArea: AREAS[i % AREAS.length].id, area: AREAS[i % AREAS.length].area,
    idDataResponsable: AREAS[i % AREAS.length].id * 100 + (i % RESPONSABLES.length) + 1,
    responsable: RESPONSABLES[i % RESPONSABLES.length],
    descripcion: i === 2
      ? 'Descripción extensa: no hay comunicación entre el WMS y el sorter, las cubetas no se mueven y se acumulan en el decanting.'
      : 'Pedidos no migran a WMS',
    // Horas de negocio (Lima, UTC−5), como las guarda el backend.
    horaInicio: new Date(inicio - LIMA).toISOString().slice(11, 19),
    horaFin: abierta ? null : new Date(inicio + segundos * 1000 - LIMA).toISOString().slice(11, 19),
    tiempoSolucionSeg: segundos,
    cerradoEn: abierta ? null : new Date(inicio + segundos * 1000).toISOString(),
    estado: abierta ? 'ABIERTA' : 'CERRADA',
    creadoEn: new Date(inicio).toISOString(),
    creadoPor: 1,
    // Registro: a tiempo (10 min después), tardío (incidencia pasada, 3 días) o desconocido (antes de la auditoría).
    registradoEn: i === 5 ? null : new Date(i === 4 ? AHORA - 30 * 60_000 : inicio + 10 * 60_000).toISOString(),
    modificadoPor: i % 3 === 0 ? 1 : null,
    modificadoEn: i % 3 === 0 ? new Date(inicio + 2 * H).toISOString() : null,
    version: new Date(inicio).toISOString(),
  };
}
const INCIDENCIAS = Array.from({ length: 12 }, (_, i) => incidencia(i, i < 3));

const ANALITICA = {
  kpis: { total: 168, resueltas: 165, segundosSolucion: 619200, mttrSegundos: 3753, sistemasAfectados: 9,
    centrosAfectados: 4, totalPeriodoAnterior: 150 },
  // Rango largo: los 12 meses que admite el gráfico, el último a medias.
  tendencia: { corte: '2026-12-21', meses: Array.from({ length: 12 }, (_, i) => ({
    mes: `2026-${`${i + 1}`.padStart(2, '0')}`, total: i === 4 ? 0 : (i * 37) % 120 + 3, elegido: i > 6 })) },
  causas: { anteriorDesde: '2025-09', anteriorHasta: '2026-01', total: 160, totalAnterior: 90, detalle: [
    ['SERVIDOR_RED_DISCO', 100, 14], ['PEDIDOS_NO_MIGRAN', 40, 58], ['GTP_ADAPTO_AMR', 20, 6], ['AFRAME', 0, 6],
    ['MALLA_PMM', 0, 5], ['OTROS', 0, 1]].map(([casuistica, total, totalAnterior]) => ({ casuistica, total, totalAnterior })) },
  casosLargos: [
    'Se cayó el servidor de IP6 y ninguna estación tuvo acceso.',
    'Descripción extensa sin comunicación entre el WMS y el sorter, las cubetas no se mueven y se acumulan en el decanting, el equipo de turno reinició los servicios de Middleware, la interfaz y la red de los tres niveles, y aun así los pedidos siguieron sin pasar',
    'QRE0138966544-QRE0138676534-QRE0138530253-QRE0138530035-QRE0138966544-QRE0138676534',
    '2 pedidos no migraron a WMS',
  ].map((descripcion, i) => ({
    ticket: `INC-2048${i}`, descripcion, tipo: TIPOS[i], sistema: SISTEMAS[i].sistema, centro: CENTROS[i].centro,
    responsable: RESPONSABLES[i], casuistica: i % 2 ? 'PEDIDOS_NO_MIGRAN' : 'SERVIDOR_RED_DISCO',
    fecha: i === 3 ? '2025-12-31' : `2026-12-0${i + 1}`, horaInicio: '08:00:00', horaFin: '14:00:00',
    fechaFin: '2026-12-09', segundos: [4_500_000, 57_660, 4_440, 60][i] })),
  tipos: TIPOS.slice(0, 9).map((t, i) => ({ tipo: t, sistema: SISTEMAS[i].sistema, total: 30 - i * 3, mttrSegundos: 3000 + i * 300 })),
  centroSistema: CENTROS.flatMap((c, i) => SISTEMAS.slice(0, 9).map((s, j) => ({ fila: c.centro, columna: s.sistema, valor: (i + 1) * (j + 2) % 17 }))),
  ejecutivo: SISTEMAS.slice(0, 9).map((s, i) => ({ id: s.id, etiqueta: s.sistema, total: 40 - i * 4,
    segundos: (40 - i * 4) * 3600, mttrSegundos: 3600 + i * 600, maxSegundos: 22000 - i * 1500 })),
  abiertas: { total: 3, menosDeUnaHora: 1, deUnaACuatroHoras: 1, masDeCuatroHoras: 1,
    desdeMasAntigua: iso(11 * H), ticketMasAntiguo: 'INC-10482' },
};

const ok = (datos) => ({ json: { exito: true, mensaje: 'OK', datos, timestamp: new Date().toISOString() } });

export default function responder({ metodo, ruta, query }) {
  if (ruta === '/api/auth/refresh' && metodo === 'POST') {
    return ok({ token: 'token-de-pruebas', tipo: 'Bearer', expiraEn: new Date(AHORA + 8 * H).toISOString(),
      renovableHasta: new Date(AHORA + 12 * H).toISOString(), usuario: USUARIO, permisos: PERMISOS });
  }
  if (ruta === '/api/auth/sesion') return ok({ usuario: USUARIO, permisos: PERMISOS });
  if (ruta === '/api/usuarios/actores') return ok([{ id: 1, usuario: '@demo' }]);
  if (metodo !== 'GET') return undefined;
  if (ruta === '/api/centros') return ok(CENTROS);
  if (ruta === '/api/sistemas') return ok(SISTEMAS);
  if (ruta === '/api/areas') return ok(AREAS);
  let m = ruta.match(/^\/api\/sistemas\/(\d+)\/tipos-incidencia$/);
  if (m) return ok(tiposDe(Number(m[1])));
  m = ruta.match(/^\/api\/areas\/(\d+)\/responsables$/);
  if (m) return ok(responsablesDe(Number(m[1])));
  if (ruta === '/api/incidencias') {
    const tamano = Number(query.tamano ?? 10);
    return ok({ contenido: INCIDENCIAS.slice(0, tamano), total: INCIDENCIAS.length, pagina: 1, tamano,
      totalPaginas: Math.ceil(INCIDENCIAS.length / tamano) });
  }
  if (ruta === '/api/incidencias/analitica') return ok(ANALITICA);
  if (ruta === '/api/incidencias/analitica/casos-largos') return ok([]);
  const simulacion = responderSimulacion(ruta, query);
  return simulacion === undefined ? undefined : ok(simulacion);
}
