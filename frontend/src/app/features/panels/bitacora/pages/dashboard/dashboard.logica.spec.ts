import { CasoLargo, CausasBitacora } from '../../data/analitica.model';
import { barrasMes, casosTabla, causaPrincipal, compararCausas } from './dashboard.logica';
import { etiquetaMes, mesElegido, periodoElegido, periodoLargo, rangoMeses } from './periodo.logica';

const causas = (cambios: Partial<CausasBitacora> = {}): CausasBitacora => ({
  anteriorDesde: '2026-07',
  anteriorHasta: '2026-11',
  total: 8,
  totalAnterior: 58,
  detalle: [
    { casuistica: 'SERVIDOR_RED_DISCO', total: 5, totalAnterior: 9 },
    { casuistica: 'PEDIDOS_NO_MIGRAN', total: 2, totalAnterior: 37 },
    { casuistica: 'GTP_ADAPTO_AMR', total: 1, totalAnterior: 4 },
  ],
  ...cambios,
});
const DICIEMBRE = { desde: '2026-12-01', corte: '2026-12-21', hoy: '2026-12-21', total: 8 };

const caso = (cambios: Partial<CasoLargo> = {}): CasoLargo => ({
  ticket: 'INC-1',
  descripcion: 'se cayó el servidor de IP6.  Ninguna estación tuvo acceso.',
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

describe('textos de periodo', () => {
  it('dice hasta qué día se cuenta el mes solo si no está completo', () => {
    expect(etiquetaMes('2026-12', '2026-12-21')).toBe('Dic 1–21');
    expect(etiquetaMes('2026-12', '2026-12-01')).toBe('Dic 1');
    expect(etiquetaMes('2026-11', '2026-12-21')).toBe('Nov');
    expect(etiquetaMes('2028-02', '2028-02-29')).toBe('Feb');
    expect(etiquetaMes('2028-02', '2028-02-28')).toBe('Feb 1–28');
  });

  it('nombra el periodo elegido', () => {
    expect(periodoElegido('2026-12-01', '2026-12-21', '2026-12-21')).toBe('Dic');
    expect(periodoElegido('2026-12-01', '2026-12-15', '2026-12-21')).toBe('1–15 dic');
    expect(periodoElegido('2026-10-01', '2026-11-30', '2026-12-21')).toBe('Oct–nov');
    expect(periodoElegido('2026-10-10', '2026-11-30', '2026-12-21')).toBe('10 oct–30 nov');
    expect(periodoElegido('2026-12-21', '2026-12-21', '2026-12-21')).toBe('21 dic');
    expect(rangoMeses('2025-09', '2026-01')).toBe('Sep 2025–ene 2026');
    expect(rangoMeses('2025-08', '2025-12', '2026')).toBe('Ago–dic 2025');
    expect(rangoMeses('2025-12', '2025-12', '2026')).toBe('Dic 2025');
    expect(rangoMeses('2026-07', '2026-11', '2026')).toBe('Jul–nov');
  });

  it('reconoce cuando el filtro es un solo mes', () => {
    expect(mesElegido('2026-12-01', '2026-12-21', '2026-12-21')).toBe('diciembre');
    expect(mesElegido('2026-10-01', '2026-10-31', '2026-12-21')).toBe('octubre');
    expect(mesElegido('2026-12-01', '2026-12-15', '2026-12-21')).toBe('');
    expect(mesElegido('2026-10-01', '2026-11-30', '2026-12-21')).toBe('');
    expect(mesElegido('', '2026-12-21', '2026-12-21')).toBe('');
  });

  it('escribe el periodo completo al pie de la imagen', () => {
    expect(periodoLargo('2026-12-01', '2026-12-21')).toBe('1 al 21 dic 2026');
    expect(periodoLargo('2026-07-01', '2026-12-21')).toBe('1 jul al 21 dic 2026');
    expect(periodoLargo('2025-11-15', '2026-01-03')).toBe('15 nov 2025 al 3 ene 2026');
    expect(periodoLargo('2026-12-21', '2026-12-21')).toBe('21 dic 2026');
    expect(periodoLargo('', '2026-12-21')).toBe('Hasta el 21 dic 2026');
    expect(periodoLargo('2026-12-01', '')).toBe('Desde el 1 dic 2026');
    expect(periodoLargo('', '')).toBe('Todo el historial');
  });
});

describe('barrasMes', () => {
  it('escala con el mes más alto y no divide entre cero', () => {
    const meses = [
      { mes: '2026-10', total: 20, elegido: false },
      { mes: '2026-12', total: 5, elegido: true },
    ];
    expect(barrasMes({ corte: '2026-12-21', meses }).map((b) => b.proporcion)).toEqual([1, 0.25]);
    expect(barrasMes({ corte: '2026-12-21', meses: [{ mes: '2026-12', total: 0, elegido: true }] })[0].proporcion).toBe(0);
  });
});

describe('causas', () => {
  it('compara porcentajes y destaca la principal', () => {
    const c = compararCausas(causas(), DICIEMBRE);
    expect(c).toMatchObject({ periodo: 'Dic', anterior: 'Jul–nov', maximo: 64, nota: '' });
    expect(c.filas.map((f) => [f.actual, f.anterior, f.principal])).toEqual([
      [63, 16, true],
      [25, 64, false],
      [13, 7, false],
    ]);
  });

  it('sin fecha de inicio solo muestra porcentajes', () => {
    const c = compararCausas(causas({ anteriorDesde: null, anteriorHasta: null, totalAnterior: 0 }), {
      ...DICIEMBRE,
      desde: '',
    });
    expect(c).toMatchObject({ periodo: '', anterior: '', nota: '' });
  });

  it('avisa si no hay con qué comparar o si no se leyeron todos los casos', () => {
    expect(compararCausas(causas({ totalAnterior: 0 }), DICIEMBRE)).toMatchObject({
      anterior: '',
      nota: 'Sin incidencias en jul–nov para comparar.',
    });
    expect(compararCausas(causas(), { ...DICIEMBRE, total: 9 }).nota).toBe(
      'Calculado con las 8 incidencias más recientes.',
    );
  });

  it('no hay principal con empate, con «Otras causas» primero ni sin casos', () => {
    const detalle = causas().detalle;
    expect(causaPrincipal(causas())).toBe('SERVIDOR_RED_DISCO');
    expect(causaPrincipal(causas({ detalle: [detalle[0], { ...detalle[1], total: 5 }] }))).toBeNull();
    expect(causaPrincipal(causas({ detalle: [{ casuistica: 'OTROS', total: 9, totalAnterior: 0 }, ...detalle] }))).toBeNull();
    expect(causaPrincipal(causas({ detalle: [{ ...detalle[0], total: 0 }] }))).toBeNull();
    expect(causaPrincipal(causas({ detalle: [] }))).toBeNull();
  });
});

describe('casosTabla', () => {
  it('resume cada caso y mantiene la descripción completa en el detalle', () => {
    const [primero, segundo] = casosTabla(
      [caso(), caso({ ticket: 'INC-2', segundos: 4_440, casuistica: 'AFRAME' })],
      'SERVIDOR_RED_DISCO',
    );
    expect(primero).toMatchObject({
      fecha: '1 dic',
      quePaso: 'Se cayó el servidor de IP6',
      queAfecto: 'Ninguna estación tuvo acceso',
      centro: 'Punta Negra',
      causa: 'Servidor, red y disco',
      principal: true,
      duracion: '6 h',
      proporcion: 1,
    });
    expect(primero.detalle).toContain('Ninguna estación tuvo acceso.');
    expect(segundo).toMatchObject({ duracion: '1 h 14 min', principal: false });
  });

  it('sin segunda frase muestra sistema y tipo, y recorta textos largos sin partir palabras', () => {
    const [corto, largo, sinEspacios] = casosTabla(
      [caso({ descripcion: '2 pedidos no migraron a WMS' }), caso({ descripcion: 'cubetas detenidas, '.repeat(12) }), caso({ descripcion: 'Q'.repeat(200) })],
      null,
    );
    expect(corto.queAfecto).toBe('IP6 · Falla de Servidor');
    expect(largo.quePaso).toMatch(/^Cubetas detenidas.* detenidas…$/);
    expect(largo.quePaso.length).toBeLessThanOrEqual(121);
    expect(sinEspacios.quePaso).toHaveLength(121);
  });

  it('pone el año solo si hay casos de varios', () => {
    const fechas = casosTabla([caso(), caso({ fecha: '2025-12-31' })], null).map((c) => c.fecha);
    expect(fechas).toEqual(['1 dic 2026', '31 dic 2025']);
  });
});
