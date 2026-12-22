/**
 * Códigos de ubicación de Santa Anita, tal como están en «plantilla mezanine santa anita.xlsx»
 * (22/12/2026): MZ1-01-bahía-nivel, con el nivel en 10, 20, 30 y 40 para los pisos 1 a 4.
 */

const PREFIJO = 'MZ1-01-';

/** Los que se apartan de la regla: `null` = el canal existe, pero la plantilla no le da código. */
const EXCEPCIONES: Readonly<Record<string, string | null>> = {
  '07-20': '07-20-01',
  '09-20': '09-20-01',
  '44-20': null,
  '44-30': null,
  '44-40': null,
  '46-20': null,
  '46-30': null,
  '46-40': null,
};

/** Código de un canal (piso 1 = suelo), o `null` si no tiene. */
export function codigoUbicacion(bahia: number, piso: number): string | null {
  const regla = `${String(bahia).padStart(2, '0')}-${piso * 10}`;
  const corto = regla in EXCEPCIONES ? EXCEPCIONES[regla] : regla;
  return corto === null ? null : PREFIJO + corto;
}

/** Lo que va en la placa azul del lado de carga: el código sin almacén ni pasillo (02-10). */
export const codigoCorto = (codigo: string): string => codigo.slice(PREFIJO.length);
