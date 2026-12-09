import { DoubleSide, LineBasicMaterial, Material, MeshStandardMaterial } from 'three';
import { Texturas, VARIANTES } from './texturas';

const estandar = (p: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial =>
  new MeshStandardMaterial(p);

/** Materiales del modelo (acero, chapa, madera, cargas, señalética, personas). */
export function crearMateriales(t: Texturas) {
  const m = {
    estructura: estandar({ color: 0x5a5f67, metalness: 0.55, roughness: 0.42 }),
    chapa: estandar({ color: 0xffffff, map: t.chapa, metalness: 0.6, roughness: 0.5 }),
    peldano: estandar({ color: 0xffffff, map: t.peldano, metalness: 0.6, roughness: 0.5 }),
    losa: estandar({ color: 0xffffff, map: t.losa, metalness: 0.6, roughness: 0.5 }),
    bajoLosa: estandar({ color: 0xffffff, map: t.bajoLosa, metalness: 0.2, roughness: 0.6 }),
    galv: estandar({ color: 0xc2c7cd, metalness: 0.85, roughness: 0.33 }),
    rodillo: estandar({ color: 0xd3d7dc, metalness: 0.9, roughness: 0.25 }),
    azul: estandar({ color: 0x1c48a3, metalness: 0.35, roughness: 0.38 }),
    amarillo: estandar({ color: 0xf4bc00, metalness: 0.25, roughness: 0.42 }),
    poli: estandar({ color: 0xffb100, metalness: 0, roughness: 0.28 }),
    negro: estandar({ color: 0x1b1c1f, metalness: 0.1, roughness: 0.5 }),
    madera: estandar({ color: 0xffffff, map: t.madera, roughness: 0.88 }),
    film: estandar({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.06,
      metalness: 0,
      depthWrite: false,
      envMapIntensity: 2.4,
    }),
    linea: estandar({
      color: 0xf2c200,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    rojo: estandar({ color: 0xc42a2f, metalness: 0.2, roughness: 0.45 }),
    letrero: estandar({ color: 0xd61f2a, roughness: 0.5 }),
    vigaTecho: estandar({ color: 0x70757d, metalness: 0.45, roughness: 0.5 }),
    panel: estandar({ color: 0xffffff, map: t.panel, roughness: 0.7, metalness: 0.1 }),
    lampCaja: estandar({ color: 0x3a3d42, metalness: 0.6, roughness: 0.4 }),
    lampLuz: estandar({ color: 0x222222, emissive: 0xfff8ee, emissiveIntensity: 3.2 }),
    zocalo: estandar({ color: 0x9aa0a7, roughness: 0.8 }),
    piel: estandar({ color: 0xc98f68, roughness: 0.7 }),
    chaleco: estandar({ color: 0xff5a1e, roughness: 0.6 }),
    reflect: estandar({ color: 0xe6eaee, metalness: 0.7, roughness: 0.2 }),
    pantalon: estandar({ color: 0x1f2b45, roughness: 0.85 }),
    casco: estandar({ color: 0xf6c400, roughness: 0.35 }),
    piso: estandar({ color: 0xffffff, map: t.piso, roughness: 0.34, metalness: 0, envMapIntensity: 1.3 }),
    obligatorio: estandar({ map: t.obligatorio, roughness: 0.5, side: DoubleSide }),
    salida: estandar({ map: t.salida, roughness: 0.5, side: DoubleSide }),
    cota: new LineBasicMaterial({ color: 0x1d63ed, depthTest: false, transparent: true }),
    cargas: VARIANTES.map(
      ([, , tipo], i) =>
        new MeshStandardMaterial({ color: 0xffffff, map: t.cargas[i], roughness: tipo === 'caja' ? 0.85 : 0.5 }),
    ),
  };
  return {
    ...m,
    liberar: (): void => {
      for (const v of Object.values(m)) {
        if (Array.isArray(v)) v.forEach((x: Material) => x.dispose());
        else v.dispose();
      }
    },
  };
}

export type Materiales = ReturnType<typeof crearMateriales>;
