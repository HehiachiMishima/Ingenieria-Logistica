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
    expect(Math.max(...bahias)).toBe(86);
    // A cada lado de las escaleras la numeración sigue de corrido.
    const modulo = (bahia: number) => suelo.find((c) => c.bahia === bahia)?.modulo;
    expect([21, 23, 66, 68].map(modulo).join()).toBe('11,14,33,36');
  });

  it('da a cada canal el código de la plantilla: 338, sin repetidos', () => {
    const codigos = e.canales.flatMap((c) => c.codigo ?? []);
    expect(codigos).toHaveLength(338);
    expect(new Set(codigos).size).toBe(338);
    expect(e.canales.find((c) => c.bahia === 77 && c.piso === 2)?.codigo).toBe('MZ1-01-77-20');
    expect(e.canales.find((c) => c.bahia === 7 && c.piso === 2)?.codigo).toBe('MZ1-01-07-20-01');
    const sin = e.canales.filter((c) => c.codigo === null).map((c) => `${c.bahia}/${c.piso}`);
    expect(sin.join()).toBe('44/2,44/3,44/4,46/2,46/3,46/4');
  });

  it('pone los rodillos del suelo más altos que los de las losas', () => {
    expect(alturaRodillos(e, 1, 0)).toBeCloseTo(0.45);
    expect(alturaRodillos(e, 2, 0)).toBeCloseTo(3.0);
  });

  it('explica una definición que no se puede armar', () => {
    const mala = { ...SANTA_ANITA, franjas: [{ desde: 40, hasta: 50 }], escaleras: { ...SANTA_ANITA.escaleras, par: { desde: 45, hasta: 46 } } };
    expect(validarEstructura(mala)).toHaveLength(2);
    expect(() => calcularEstructura(mala)).toThrow('no se puede armar');
  });
});
