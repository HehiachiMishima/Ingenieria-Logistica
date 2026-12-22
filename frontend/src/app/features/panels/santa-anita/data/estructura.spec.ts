import { describe, expect, it } from 'vitest';
import { SANTA_ANITA, alturaRodillos, calcularEstructura, validarEstructura } from './estructura';

describe('estructura de Santa Anita', () => {
  const e = calcularEstructura(SANTA_ANITA);

  it('tiene los 344 canales de la plantilla: 43 por fila y piso', () => {
    expect(e.canales).toHaveLength(344);
    for (const fila of ['impar', 'par'] as const) {
      for (let piso = 1; piso <= 4; piso++) {
        expect(e.canales.filter((c) => c.fila === fila && c.piso === piso)).toHaveLength(43);
      }
    }
  });

  it('numera impares y pares desde el frente, sin repetir ni ocupar las escaleras', () => {
    const suelo = e.canales.filter((c) => c.piso === 1);
    expect(new Set(suelo.map((c) => c.bahia)).size).toBe(86);
    expect(suelo.every((c) => (c.bahia % 2 === 1) === (c.fila === 'impar'))).toBe(true);
    const bahias = suelo.map((c) => c.bahia);
    for (const escalera of [23, 25, 68, 70]) expect(bahias).not.toContain(escalera);
  });

  it('pone los rodillos del suelo más altos que los de las losas', () => {
    expect(alturaRodillos(e, 1, 0)).toBeCloseTo(0.45);
    expect(alturaRodillos(e, 2, 0)).toBeCloseTo(3.0);
  });

  it('explica una definición que no se puede armar', () => {
    const mala = { ...SANTA_ANITA, pisos: 3, escaleras: { ...SANTA_ANITA.escaleras, par: { desde: 45, hasta: 46 } } };
    expect(validarEstructura(mala)).toHaveLength(2);
    expect(() => calcularEstructura(mala)).toThrow('no se puede armar');
  });
});
