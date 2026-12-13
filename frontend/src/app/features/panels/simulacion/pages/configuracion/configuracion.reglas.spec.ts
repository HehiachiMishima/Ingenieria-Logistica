import {
  etiquetaChute,
  faltaParaCluster,
  numeroCluster,
  pestanaFrecuencia,
  posicionDetalle,
  posicionMenu,
  rutasPorFrecuencia,
  vistaConRutas,
  vistaInicial,
  vistaValida,
} from './configuracion.reglas';
import { rutasDePrueba } from './pruebas/escenario';

const ruta = (id: number) => rutasDePrueba().find((r) => r.id === id)!;

describe('reglas de la pantalla de Configuración', () => {
  it('lee el número de un cluster solo si su nombre tiene la forma CLn', () => {
    expect(numeroCluster('CL3')).toBe(3);
    expect(numeroCluster(' cl 12 ')).toBe(12);
    expect(numeroCluster('DATA')).toBe(0);
  });

  it('antepone CHUTE sin repetirlo', () => {
    expect(etiquetaChute('7')).toBe('CHUTE 7');
    expect(etiquetaChute('Chute 7')).toBe('Chute 7');
  });

  it('dice qué le falta a una ruta de DATA para pasar a un cluster', () => {
    expect(faltaParaCluster(ruta(901))).toBeNull();
    expect(faltaParaCluster(ruta(902))).toBe('tipo, frecuencia y grupo');
    expect(faltaParaCluster({ ...ruta(901), grupo: null })).toBe('grupo');
  });

  it('muestra la frecuencia de cada ruta', () => {
    expect(pestanaFrecuencia(ruta(101)).dias).toBe('Diaria');
    expect(pestanaFrecuencia(ruta(202)).dias).toBe('L-X-V');
    expect(pestanaFrecuencia(ruta(204)).tipo).toBe('MJS');
    expect(pestanaFrecuencia(ruta(902)).tipo).toBe('SIN');
  });

  it('abre cada cluster en su primera frecuencia con rutas y descarta las vacías', () => {
    const soloDiarias = { dia: 2, lxv: 0, mjs: 0 };
    expect(vistaInicial(soloDiarias)).toBe('DIA');
    expect(vistaValida('LXV', soloDiarias)).toBe(false);
    expect(vistaValida('AMBOS', { dia: 0, lxv: 1, mjs: 1 })).toBe(true);
    expect(vistaValida('AMBOS', { dia: 0, lxv: 1, mjs: 0 })).toBe(false);
  });

  it('sin el dato de frecuencias no omite ninguna', () => {
    expect(rutasPorFrecuencia(undefined)).toEqual({ dia: 1, lxv: 1, mjs: 1 });
  });

  it('la ficha no se sale de la ventana, tampoco con la letra del navegador al 150 %', () => {
    Object.assign(window, { innerWidth: 1366, innerHeight: 657 });
    const ancla = document.createElement('button');
    ancla.getBoundingClientRect = () => new DOMRect(1300, 100, 30, 30);
    const raiz = document.documentElement;
    expect(posicionDetalle(ancla, 300, 320).left).toBe(1366 - 320 - 12);
    raiz.style.fontSize = '24px';
    try {
      expect(posicionDetalle(ancla, 300, 320).left).toBe(1366 - 480 - 12);
    } finally {
      raiz.style.fontSize = '';
    }
  });

  describe('menú flotante junto a su botón', () => {
    /** Botón de 30 px de alto en esa posición de una ventana de 1366 × 657 (laptop común). */
    const boton = (top: number, left = 476) => {
      Object.assign(window, { innerWidth: 1366, innerHeight: 657 });
      const elemento = document.createElement('button');
      elemento.getBoundingClientRect = () => new DOMRect(left, top, 30, 30);
      return elemento;
    };
    const opciones = { ancho: 300, altoEstimado: 380, alinear: 'izquierda' } as const;

    it('debajo, sin pasar del borde de la ventana aunque no entre completo', () => {
      const menu = posicionMenu(boton(310), opciones);
      expect(menu.top).toBe(346);
      expect(menu.top! + menu.maxAlto).toBeLessThanOrEqual(657);
    });

    it('encima cuando abajo no cabe y arriba hay más sitio', () => {
      const menu = posicionMenu(boton(500), opciones);
      expect(menu.top).toBeNull();
      expect(657 - menu.bottom! - menu.maxAlto).toBeGreaterThanOrEqual(0);
    });

    it('no se sale por los lados', () => {
      expect(posicionMenu(boton(100, 1330), opciones).left).toBe(1366 - 300 - 16);
      expect(posicionMenu(boton(100, 0), { ...opciones, alinear: 'derecha' }).left).toBe(16);
    });
  });

  it('al recibir rutas, la vista suma la frecuencia que llegó', () => {
    expect(vistaConRutas('LXV', new Set(['MJS']))).toBe('AMBOS');
    expect(vistaConRutas('DIA', new Set(['LXV']))).toBe('LXV');
    expect(vistaConRutas('MJS', new Set(['DIARIA']))).toBe('MJS');
  });
});
