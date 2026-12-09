import {
  ACESFilmicToneMapping,
  BufferGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Material,
  Mesh,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { GeometriaTorre } from '../data/torre';
import { Torre, construirTorre } from './construccion';
import { crearCotas } from './cotas';
import { Materiales, crearMateriales } from './materiales';
import { COMPARTIDAS, Pincel } from './pincel';
import { Texturas, crearTexturas } from './texturas';

const FONDO = 0xdde1e6;
/** Con la cámara más lejos que esto la neblina se apaga: solo da profundidad en vistas cercanas. */
const DISTANCIA_SIN_NIEBLA = 45;
/** Campo de visión vertical de la vista inicial. */
const FOV = 36;

/**
 * Visor 3D de la torre: escena, luces, sombras, cotas y cámara orbital. Dibuja solo cuando algo
 * cambia (al girar, acercar o cambiar de tamaño): quieto no consume CPU ni GPU. Al montarse
 * encuadra la torre entera y, mientras nadie mueva la cámara, la reencuadra al cambiar el tamaño.
 */
export class VisorTorre {
  private readonly renderer: WebGLRenderer;
  private readonly etiquetas = new CSS2DRenderer();
  private readonly escena = new Scene();
  private readonly escenaCotas = new Scene();
  private readonly camara = new PerspectiveCamera(FOV, 1, 0.1, 500);
  private readonly controles: OrbitControls;
  private readonly niebla = new Fog(FONDO, 55, 130);
  private readonly tex: Texturas;
  private readonly M: Materiales;
  private readonly torre: Torre;
  private readonly entorno: PMREMGenerator;
  private readonly ambiente: WebGLRenderTarget;
  private readonly observador: ResizeObserver;
  private raf = 0;
  private movido = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly g: GeometriaTorre,
    descripcion: string,
  ) {
    // Lanza si el navegador no tiene WebGL: quien crea el visor muestra el aviso.
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap; // en three 0.187 ya es la sombra suave (PCFSoft quedó retirado)
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    const lienzo = r.domElement;
    // Fuera del flujo: el tamaño del lienzo nunca empuja el alto del visor (evita el bucle del ResizeObserver).
    lienzo.style.cssText =
      'position:absolute;inset:0;display:block;width:100%;height:100%;outline:none;touch-action:none';
    lienzo.setAttribute('role', 'img');
    lienzo.setAttribute('aria-label', descripcion);
    this.etiquetas.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    host.append(lienzo, this.etiquetas.domElement);

    this.escena.background = new Color(FONDO);
    this.escena.fog = this.niebla;
    this.entorno = new PMREMGenerator(r);
    this.ambiente = this.entorno.fromScene(new RoomEnvironment(), 0.04);
    this.escena.environment = this.ambiente.texture;
    this.escena.environmentIntensity = 0.55;

    const reducir = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.controles = new OrbitControls(this.camara, lienzo);
    this.controles.enableDamping = !reducir;
    this.controles.dampingFactor = 0.08;
    this.controles.maxDistance = 260;
    this.controles.minDistance = 1.5;
    this.controles.maxPolarAngle = Math.PI * 0.97;
    this.controles.screenSpacePanning = true;
    this.controles.addEventListener('change', this.pedir);
    this.controles.addEventListener('start', this.alMover);

    this.tex = crearTexturas(r.capabilities.getMaxAnisotropy());
    this.M = crearMateriales(this.tex);
    this.luces();
    const piso = new Mesh(new PlaneGeometry(240, 240), this.M.piso);
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(g.Lt / 2, 0, g.A / 2);
    piso.receiveShadow = true;
    this.escena.add(piso);
    this.torre = construirTorre(g, new Pincel(this.M, g.m.losa.baranda), this.tex);
    this.escena.add(this.torre.grupo);
    this.escenaCotas.add(crearCotas(g, this.M.cota));
    r.shadowMap.needsUpdate = true;

    this.observador = new ResizeObserver(() => this.ajustar());
    this.observador.observe(host);
    this.ajustar();
  }

  /** Libera la GPU y quita el lienzo y las etiquetas del DOM. */
  liberar(): void {
    cancelAnimationFrame(this.raf);
    this.observador.disconnect();
    this.controles.removeEventListener('change', this.pedir);
    this.controles.removeEventListener('start', this.alMover);
    this.controles.dispose();
    const materiales = new Set<Material>();
    const liberar = (o: Object3D): void => {
      if (o instanceof InstancedMesh) o.dispose();
      const malla = o as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
      if (malla.geometry && !COMPARTIDAS.has(malla.geometry)) malla.geometry.dispose();
      if (Array.isArray(malla.material)) malla.material.forEach((m) => materiales.add(m));
      else if (malla.material) materiales.add(malla.material);
    };
    this.escena.traverse(liberar);
    this.escenaCotas.traverse(liberar);
    materiales.forEach((m) => m.dispose());
    this.M.liberar();
    this.tex.liberar();
    this.ambiente.dispose();
    this.entorno.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.etiquetas.domElement.remove();
  }

  private readonly alMover = (): void => {
    this.movido = true;
  };

  /** Pide un cuadro; mientras la cámara siga moviéndose (inercia) se piden más. */
  private readonly pedir = (): void => {
    if (!this.raf) this.raf = requestAnimationFrame(this.cuadro);
  };

  private readonly cuadro = (): void => {
    this.raf = 0;
    const sigue = this.controles.update();
    this.dibujar();
    if (sigue) this.pedir();
  };

  private dibujar(): void {
    const c = this.camara;
    if (c.position.y < 0.25) c.position.y = 0.25;
    this.torre.nave.visible = c.position.y < this.torre.alturaNave - 0.3;
    this.escena.fog = c.position.distanceTo(this.controles.target) > DISTANCIA_SIN_NIEBLA ? null : this.niebla;
    this.renderer.clear();
    this.renderer.render(this.escena, c);
    this.renderer.clearDepth();
    this.renderer.render(this.escenaCotas, c);
    this.etiquetas.render(this.escenaCotas, c);
  }

  private ajustar(): void {
    // Área interior del visor (sin el borde), la misma que cubre el lienzo con inset:0.
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (width < 1 || height < 1) return;
    this.renderer.setSize(width, height, false);
    this.etiquetas.setSize(width, height);
    this.camara.aspect = width / height;
    this.camara.updateProjectionMatrix();
    if (!this.movido) this.encuadrar();
    this.pedir();
  }

  /**
   * Vista 3/4 desde el lado de la fila B, a la distancia justa para que entre la torre entera.
   * En pantallas verticales mira más desde el extremo, para que el largo entre.
   */
  private encuadrar(): void {
    const g = this.g;
    const xa = 0;
    const xb = g.Lt;
    const za = g.zMin;
    const zb = g.zMax;
    const esquinas: Vector3[] = [];
    for (const x of [xa, xb]) for (const y of [0, g.Hr]) for (const z of [za, zb]) esquinas.push(new Vector3(x, y, z));
    const centro = new Vector3((xa + xb) / 2, g.Hr * 0.3, (za + zb) / 2);
    const dir = (this.camara.aspect < 0.9 ? new Vector3(0.62, 0.7, 0.36) : new Vector3(0.32, 0.62, 0.72)).normalize();
    const prueba = new PerspectiveCamera(FOV, this.camara.aspect, 0.1, 1000);
    const v = new Vector3();
    let cerca = 5;
    let lejos = 250;
    for (let i = 0; i < 40; i++) {
      const d = (cerca + lejos) / 2;
      prueba.position.copy(centro).addScaledVector(dir, d);
      prueba.lookAt(centro);
      prueba.updateMatrixWorld();
      const cabe = esquinas.every((p) => {
        v.copy(p).project(prueba);
        return Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.86;
      });
      if (cabe) lejos = d;
      else cerca = d;
    }
    this.camara.fov = FOV;
    this.camara.updateProjectionMatrix();
    this.camara.position.copy(centro).addScaledVector(dir, lejos);
    this.controles.target.copy(centro);
    this.controles.update();
  }

  private luces(): void {
    const g = this.g;
    this.escena.add(new HemisphereLight(0xf4f7fc, 0x9a9c9e, 1.25));
    const sol = new DirectionalLight(0xffffff, 2.1);
    sol.castShadow = true;
    const mapa = Math.min(this.host.clientWidth < 600 ? 2048 : 4096, this.renderer.capabilities.maxTextureSize);
    sol.shadow.mapSize.set(mapa, mapa);
    sol.shadow.bias = -0.0003;
    sol.shadow.normalBias = 0.035;
    const c = new Vector3(g.Lt / 2, 0, g.A / 2);
    const ext = Math.max(g.Lt + 6, g.zMax - g.zMin + 8) / 2 + 8;
    sol.position.set(c.x + 10, 40, c.z + 14);
    sol.target.position.copy(c);
    const sc = sol.shadow.camera;
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.near = 1;
    sc.far = 90;
    sc.updateProjectionMatrix();
    this.escena.add(sol, sol.target);
    // Dos luces cálidas bajo cada losa: el pasillo de abajo no queda en sombra plana.
    for (let piso = 1; piso <= g.N; piso++) {
      for (const f of [0.28, 0.72]) {
        const l = new PointLight(0xfff6e8, 16, 16, 1.6);
        l.position.set(g.Lt * f, piso * g.h - 0.7, g.A / 2);
        this.escena.add(l);
      }
    }
  }
}
