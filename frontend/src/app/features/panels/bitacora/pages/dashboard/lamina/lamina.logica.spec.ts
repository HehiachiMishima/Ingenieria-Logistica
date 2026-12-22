import { AnaliticaBitacora, CasoLargo } from '../../../data/analitica.model';
import { armarLamina } from './lamina.logica';

const HOY = '2026-12-21';
const DICIEMBRE = { alcance: '', desde: '2026-12-01', hoy: HOY };
const TODO = { alcance: '', desde: '', hoy: HOY };

const caso = (cambios: Partial<CasoLargo> = {}): CasoLargo => ({
  ticket: 'INC-1',
  descripcion: 'Se cayó el servidor. Ninguna estación tuvo acceso.',
  tipo: 'Falla de Servidor',
  sistema: 'IP6',
  centro: 'Punta Negra - 9040',
  responsable: 'Mesa',
  casuistica: 'SERVIDOR_RED_DISCO',
  fecha: '2026-12-01',
  horaInicio: '08:00:00',
  horaFin: '14:00:00',
  fechaFin: '2026-12-01',
  segundos: 21_600,
  ...cambios,
});

/** Tres casos de diciembre: dos caídas en Punta Negra y un pedido en Santa Anita. */
const datos = (cambios: Partial<AnaliticaBitacora> = {}): AnaliticaBitacora => ({
  kpis: {
    total: 3,
    resueltas: 3,
    segundosSolucion: 46_800,
    mttrSegundos: 15_600,
    sistemasAfectados: 2,
    centrosAfectados: 2,
    totalPeriodoAnterior: null,
  },
  tendencia: { corte: HOY, meses: [{ mes: '2026-12', total: 3, elegido: true }] },
  causas: {
    anteriorDesde: '2026-07',
    anteriorHasta: '2026-11',
    total: 3,
    totalAnterior: 58,
    detalle: [
      { casuistica: 'SERVIDOR_RED_DISCO', total: 2, totalAnterior: 9 },
      { casuistica: 'PEDIDOS_NO_MIGRAN', total: 1, totalAnterior: 37 },
    ],
  },
  casosLargos: [
    caso(),
    caso({ ticket: 'INC-2', segundos: 18_000 }),
    caso({ ticket: 'INC-3', segundos: 7_200, centro: 'Santa Anita - CD11', casuistica: 'PEDIDOS_NO_MIGRAN' }),
  ],
  tipos: [],
  centroSistema: [
    { fila: 'Santa Anita - CD11', columna: 'WMS', valor: 1 },
    { fila: 'Punta Negra - 9040', columna: 'IP6', valor: 1 },
    { fila: 'Punta Negra - 9040', columna: 'AMR', valor: 1 },
  ],
  ejecutivo: [],
  abiertas: {
    total: 0,
    menosDeUnaHora: 0,
    deUnaACuatroHoras: 0,
    masDeCuatroHoras: 0,
    desdeMasAntigua: null,
    ticketMasAntiguo: null,
  },
  ...cambios,
});

const conCausas = (...totales: number[]): AnaliticaBitacora => {
  const base = datos();
  const total = totales.reduce((a, b) => a + b, 0);
  const nombres = ['SERVIDOR_RED_DISCO', 'PEDIDOS_NO_MIGRAN', 'AFRAME'] as const;
  return {
    ...base,
    kpis: { ...base.kpis, total, resueltas: total },
    causas: { ...base.causas, total, detalle: totales.map((t, i) => ({ casuistica: nombres[i], total: t, totalAnterior: 0 })) },
  };
};

describe('armarLamina', () => {
  it('redacta un mes en curso', () => {
    const l = armarLamina(datos(), DICIEMBRE);
    expect(l.titulo).toBe('En diciembre predominan las caídas de servidor, red y disco');
    expect(l.subtitulo).toBe('Incidencias en centros de distribución, al 21 dic 2026');
    expect(l.tituloCasos).toBe('Los 3 casos de diciembre');
    expect(l.resto).toBe('');
    expect(l.indicadores).toEqual([
      { etiqueta: 'Incidencias en diciembre', valor: '3', unidad: '', nota: 'Todas cerradas' },
      { etiqueta: 'Horas de afectación', valor: '13', unidad: 'h', nota: 'La más larga, 6 h en IP6' },
      { etiqueta: 'Caídas de servidor, red y disco', valor: '2', unidad: 'de 3', nota: 'Jul–nov: 9 de 58', destacado: true },
      { etiqueta: 'En Punta Negra', valor: '2', unidad: 'de 3', nota: 'Incluye todas las caídas' },
    ]);
  });

  it('un mes pasado va en pasado', () => {
    const l = armarLamina(datos({ tendencia: { corte: '2026-10-31', meses: [] } }), { ...DICIEMBRE, desde: '2026-10-01' });
    expect(l.titulo).toBe('En octubre predominaron las caídas de servidor, red y disco');
    expect(l.subtitulo).toContain('al 31 oct 2026');
  });

  it('sin fechas o con otro rango no nombra un mes', () => {
    const todo = armarLamina(datos(), TODO);
    expect(todo.titulo).toBe('Predominan las caídas de servidor, red y disco');
    expect(todo.indicadores[0].etiqueta).toBe('Incidencias');
    expect(todo.tituloCasos).toBe('Los 3 casos');
    const rango = armarLamina(datos(), { ...DICIEMBRE, desde: '2026-12-10', alcance: 'Punta Negra - 9040 · IP6' });
    expect(rango.subtitulo).toBe('Punta Negra - 9040 · IP6, del 10 al 21 dic 2026');
  });

  it('solo dice «predominan» con la mitad o más, y no elige causa si hay empate', () => {
    expect(armarLamina(conCausas(4, 3, 2), TODO).titulo).toBe(
      'Lo más frecuente son las caídas de servidor, red y disco',
    );
    const empate = armarLamina(conCausas(2, 2), DICIEMBRE);
    expect(empate.titulo).toBe('En diciembre hubo 4 incidencias, sin una causa principal');
    expect(empate.indicadores[2].destacado).toBe(false);
  });

  it('dice cuántos casos no entran y no afirma lo que no ve', () => {
    const base = datos();
    const l = armarLamina(datos({ kpis: { ...base.kpis, total: 10, resueltas: 8, segundosSolucion: 118_800 } }), DICIEMBRE);
    expect(l.tituloCasos).toBe('Los 3 casos más largos de diciembre');
    expect(l.resto).toBe('y 7 casos más, que suman 20 h');
    const uno = armarLamina(datos({ kpis: { ...base.kpis, total: 4, resueltas: 4, segundosSolucion: 48_300 } }), DICIEMBRE);
    expect(uno.resto).toBe('y 1 caso más, que suma 25 min');
    expect(l.indicadores[0].nota).toBe('2 siguen abiertas');
    expect(l.indicadores[3].nota).toBe('Santa Anita: 1');
  });

  it('con solo abiertas no inventa horas ni casos', () => {
    const base = datos();
    const l = armarLamina(
      datos({ casosLargos: [], kpis: { ...base.kpis, resueltas: 0, segundosSolucion: 0 } }),
      { ...DICIEMBRE, alcance: 'Solo abiertas' },
    );
    expect(l.indicadores[1]).toMatchObject({ valor: '0', unidad: 'h', nota: 'Sin casos cerrados' });
    expect(l.tituloCasos).toBe('Casos más largos de diciembre');
    expect(l.resto).toBe('');
  });
});
