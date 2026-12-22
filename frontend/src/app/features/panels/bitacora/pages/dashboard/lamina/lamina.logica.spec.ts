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

const fila = (etiqueta: string, total: number, segundos: number) => ({
  id: total,
  etiqueta,
  total,
  segundos,
  mttrSegundos: segundos / total,
  maxSegundos: segundos,
});

/** Los mismos tres casos, todos en Santa Anita y por pedidos que no migran. */
const unCentro = (kpis: Partial<AnaliticaBitacora['kpis']> = {}, cambios: Partial<AnaliticaBitacora> = {}): AnaliticaBitacora => {
  const base = datos();
  const enSantaAnita = { centro: 'Santa Anita - CD11', casuistica: 'PEDIDOS_NO_MIGRAN', descripcion: 'No migró un pedido' } as const;
  return datos({
    kpis: { ...base.kpis, centrosAfectados: 1, ...kpis },
    centroSistema: [
      { fila: 'Santa Anita - CD11', columna: 'KISOFT', valor: 2 },
      { fila: 'Santa Anita - CD11', columna: 'WMS', valor: 1 },
    ],
    causas: {
      ...base.causas,
      detalle: [
        { casuistica: 'PEDIDOS_NO_MIGRAN', total: 3, totalAnterior: 16 },
        { casuistica: 'SERVIDOR_RED_DISCO', total: 0, totalAnterior: 1 },
        { casuistica: 'AFRAME', total: 0, totalAnterior: 1 },
      ],
    },
    casosLargos: base.casosLargos.map((c, i) => ({ ...c, ...enSantaAnita, sistema: i ? 'KISOFT' : 'WMS' })),
    ejecutivo: [fila('KISOFT', 2, 9_000), fila('WMS', 1, 37_800)],
    ...cambios,
  });
};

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

  it('con un solo centro muestra el sistema que más horas suma y no repite columnas', () => {
    const l = armarLamina(unCentro(), { ...DICIEMBRE, alcance: 'Santa Anita - CD11' });
    expect(l.indicadores[3]).toEqual({
      etiqueta: 'Sistema más afectado', valor: 'WMS', unidad: '', esNombre: true, nota: '11 de las 13 h',
    });
    expect(l.columnas).toEqual({ lugar: 'Sistema', causa: false });
    expect(l.casos.map((c) => c.lugar)).toEqual(['WMS', 'KISOFT', 'KISOFT']);
    expect(l.casos[0].queAfecto).toBe('Falla de Servidor');
    expect(l.causas.filas.map((f) => f.nombre)).toEqual(['Pedidos que no migran']);
    expect(l.causas.sinCasos).toBe('Sin casos en dic: Servidor, red y disco · Aframe');
  });

  it('si el único centro no se filtró, lo nombra el subtítulo', () => {
    expect(armarLamina(unCentro(), DICIEMBRE).subtitulo).toBe('Incidencias en Santa Anita, al 21 dic 2026');
    expect(armarLamina(unCentro(), { ...DICIEMBRE, alcance: 'WMS' }).subtitulo).toBe('WMS · Santa Anita - CD11, al 21 dic 2026');
    expect(armarLamina(unCentro(), { ...DICIEMBRE, alcance: 'Santa Anita - CD11' }).subtitulo).toBe('Santa Anita - CD11, al 21 dic 2026');
  });

  it('con un centro y un sistema quita la columna y da el promedio', () => {
    const uno = { sistemasAfectados: 1 };
    const l = armarLamina(unCentro(uno, { ejecutivo: [fila('WMS', 3, 46_800)] }), DICIEMBRE);
    expect(l.columnas.lugar).toBeNull();
    expect(l.indicadores[3]).toMatchObject({ etiqueta: 'Único sistema afectado', valor: 'WMS', nota: 'En promedio, 4 h 20 min por caso' });
    const solo = armarLamina(unCentro({ ...uno, total: 1, resueltas: 1 }, { ejecutivo: [fila('WMS', 1, 600)] }), DICIEMBRE);
    expect(solo.indicadores[3].nota).toBe('Un solo caso');
  });

  it('el sistema más afectado también se entiende con poco tiempo o solo abiertas', () => {
    const corto = armarLamina(
      unCentro({ segundosSolucion: 4_200 }, { ejecutivo: [fila('WMS', 1, 2_700), fila('KISOFT', 2, 1_500)] }),
      DICIEMBRE,
    );
    expect(corto.indicadores[3].nota).toBe('45 min de 1 h 10 min');
    const abiertas = armarLamina(
      unCentro({ segundosSolucion: 0, mttrSegundos: 0, resueltas: 0 }, { casosLargos: [], ejecutivo: [fila('WMS', 1, 0), fila('KISOFT', 2, 0)] }),
      DICIEMBRE,
    );
    expect(abiertas.indicadores[3]).toMatchObject({ valor: 'KISOFT', nota: '2 de 3 casos' });
  });

  it('mantiene la columna de causa si no se analizaron todos los casos', () => {
    expect(armarLamina(unCentro({ total: 10 }), DICIEMBRE).columnas.causa).toBe(true);
    expect(armarLamina(datos(), DICIEMBRE).columnas).toEqual({ lugar: 'Centro', causa: true });
  });
});
