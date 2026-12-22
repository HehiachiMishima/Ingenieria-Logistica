import { MeshStandardMaterial, MeshStandardMaterialParameters } from 'three';
import { Texturas } from './texturas';

/** Lo pintado o pegado sobre otra cara no se mezcla con ella al alejarse. */
const ENCIMA = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const;

const mate = (p: MeshStandardMaterialParameters): MeshStandardMaterial => new MeshStandardMaterial({ roughness: 0.5, metalness: 0.1, ...p });

/** Materiales del modelo, con los colores de las fotos del almacén. */
export function crearMateriales(t: Texturas) {
  const m = {
    estructura: mate({ color: 0xe4e3dc }),
    placa: mate({ color: 0xcfcec7 }),
    chapa: mate({ color: 0x9b9f9f, metalness: 0.5 }),
    parante: mate({ color: 0x1c48a3, metalness: 0.35, roughness: 0.38 }),
    larguero: mate({ color: 0xe8531c }),
    riel: mate({ color: 0xc2c7cd, metalness: 0.85, roughness: 0.33 }),
    rodillo: mate({ color: 0xd3d7dc, metalness: 0.9, roughness: 0.25 }),
    puerta: mate({ color: 0xf4bc00, metalness: 0.25, roughness: 0.42 }),
    losa: mate({ color: 0x3c3f42, roughness: 0.55 }),
    tablero: mate({ color: 0xb98a52, roughness: 0.9, metalness: 0 }),
    tuberia: mate({ color: 0xc4122f, roughness: 0.4 }),
    luminaria: mate({ color: 0xf4f4f0 }),
    tubo: mate({ color: 0x222222, emissive: 0xfff8ee, emissiveIntensity: 3 }),
    linea: mate({ color: 0xf2c200, roughness: 0.55, ...ENCIMA }),
    suelo: mate({ color: 0x8f9391, roughness: 0.7, metalness: 0 }),
    merma: mate({ map: t.merma, metalness: 0 }),
    salida: mate({ map: t.salida, metalness: 0, transparent: true, depthWrite: false, ...ENCIMA }),
    bahia: mate({ map: t.bahias.textura, metalness: 0, ...ENCIMA }),
    codigo: mate({ map: t.codigos.textura, metalness: 0, ...ENCIMA }),
    corto: mate({ map: t.cortos.textura, metalness: 0, ...ENCIMA }),
  };
  return { ...m, liberar: (): void => Object.values(m).forEach((x) => x.dispose()) };
}

export type Materiales = ReturnType<typeof crearMateriales>;
