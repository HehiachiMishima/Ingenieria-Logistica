import { normalizarTexto } from '../../../../../../core/utils/texto.util';

/**
 * Lógica pura del alta rápida de catálogos de Bitácora desde el registro de
 * incidencias: textos de la confirmación y nombres parecidos que ya existen
 * (para no crear «Lentitd» cuando existe «Lentitud»). Sin estado.
 */

export type CatalogoBitacora = 'centro' | 'sistema' | 'tipo' | 'area' | 'responsable';

/** Lo que pide el formulario: qué crear, con qué nombre y bajo qué padre. */
export interface PedidoAlta {
  catalogo: CatalogoBitacora;
  nombre: string;
  /** Sistema del tipo o área del responsable; null en centro, sistema y área. */
  padre: { id: number; nombre: string } | null;
  /** Nombres que ya existen en ese catálogo (bajo el mismo padre). */
  existentes: readonly string[];
}

/** Resultado del alta: el formulario elige el nuevo id. */
export interface AltaCatalogo {
  catalogo: CatalogoBitacora;
  id: number;
  nombre: string;
}

const TITULOS: Record<CatalogoBitacora, string> = {
  centro: 'Nuevo centro',
  sistema: 'Nuevo sistema',
  tipo: 'Nuevo tipo de incidencia',
  area: 'Nueva área',
  responsable: 'Nuevo responsable',
};

const DONDE: Record<CatalogoBitacora, string> = {
  centro: 'Control › Centros',
  sistema: 'Control › Sistemas',
  tipo: 'Control › Sistemas',
  area: 'Control › Áreas',
  responsable: 'Control › Áreas',
};

export function tituloAlta(pedido: PedidoAlta): string {
  return TITULOS[pedido.catalogo] + (pedido.padre ? ` · ${pedido.padre.nombre}` : '');
}

/** Dónde queda guardado, para que se sepa que es el mismo catálogo de Control. */
export function dondeQueda(pedido: PedidoAlta): string {
  return DONDE[pedido.catalogo] + (pedido.padre ? ` › ${pedido.padre.nombre}` : '');
}

/** Clave de comparación: sin tildes, sin mayúsculas y con espacios simples. */
export function clave(texto: string): string {
  return normalizarTexto(texto).trim().replace(/\s+/g, ' ');
}

/** true si ya existe exactamente (sin mayúsculas, tildes ni espacios extra): la base lo rechazaría. */
export function yaExiste(nombre: string, existentes: readonly string[]): boolean {
  const c = clave(nombre);
  return c.length > 0 && existentes.some((e) => clave(e) === c);
}

/**
 * Hasta `maximo` nombres parecidos: uno contiene al otro, o difieren en pocas
 * letras (distancia de edición ≤ 1 cada 5 caracteres, mínimo 1). Ordenados del
 * más al menos parecido. Excluye el idéntico (eso es «ya existe»).
 */
export function parecidos(nombre: string, existentes: readonly string[], maximo = 4): string[] {
  const c = clave(nombre);
  if (c.length < 2) {
    return [];
  }
  const tope = Math.max(1, Math.floor(c.length / 5));
  return existentes
    .map((e) => ({ e, k: clave(e) }))
    .filter(({ k }) => k !== c)
    .map(({ e, k }) => ({
      e,
      // Contenido uno en otro (con al menos 3 letras, para no emparejar con siglas sueltas).
      d: (k.length >= 3 && c.includes(k)) || (c.length >= 3 && k.includes(c)) ? 0 : distancia(c, k, tope),
    }))
    .filter(({ d }) => d <= tope)
    .sort((a, b) => a.d - b.d || a.e.localeCompare(b.e, 'es'))
    .slice(0, maximo)
    .map(({ e }) => e);
}

/** Distancia de Levenshtein con corte: devuelve `tope + 1` en cuanto la supera. */
export function distancia(a: string, b: string, tope: number): number {
  if (Math.abs(a.length - b.length) > tope) {
    return tope + 1;
  }
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    let minimoFila = i;
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      actual[j] = Math.min(previa[j] + 1, actual[j - 1] + 1, previa[j - 1] + costo);
      minimoFila = Math.min(minimoFila, actual[j]);
    }
    if (minimoFila > tope) {
      return tope + 1;
    }
    previa = actual;
  }
  return previa[b.length];
}
