import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PERMISOS } from '../../../../../../core/config/permisos';
import { SesionStore } from '../../../../../../core/services/sesion';
import { SimulacionApi } from '../../../data/simulacion.api';
import { DATA_ID } from '../../../data/simulacion.model';
import { SIN_CAMBIO } from '../configuracion.reglas';
import {
  ApiDePrueba,
  AvancePrueba,
  CHUTE_19,
  CL1,
  CL3,
  CL4,
  sesionDePrueba,
} from '../pruebas/escenario';
import { CargaConfiguracion } from './carga';
import { DatosConfiguracion } from './datos';
import { MovimientosRutas } from './movimientos';
import { PasosCluster } from './pasos';
import { PIEZAS_CONFIGURACION } from './piezas';

function abrir(avances: Record<number, AvancePrueba> = {}) {
  const api = new ApiDePrueba();
  api.avances = avances;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SimulacionApi, useValue: api },
      ...PIEZAS_CONFIGURACION,
    ],
  });
  TestBed.inject(SesionStore).guardar(sesionDePrueba(PERMISOS.MODIFICAR_CONFIGURACION_SIMULACION));
  TestBed.inject(CargaConfiguracion).cargarOpciones();
  return {
    api,
    datos: TestBed.inject(DatosConfiguracion),
    mover: TestBed.inject(MovimientosRutas),
    pasos: TestBed.inject(PasosCluster),
  };
}

describe('mover rutas a mano', () => {
  it('deja mover dentro del cluster y al chute bloqueado, y no hace nada en la misma celda', () => {
    const { mover } = abrir();
    expect(mover.motivoNoMover(202, CL3, 1)).toBeNull();
    expect(mover.motivoNoMover(202, CL3, CHUTE_19)).toBeNull();
    expect(mover.motivoNoMover(202, CL3, 2)).toBe(SIN_CAMBIO);
  });

  it('no saca ni recibe rutas de un cluster cerrado', () => {
    const { mover } = abrir({
      [CL1]: { cerrado: true, diarias: 'CERRADO', lxv: 'CERRADO', mjs: 'CERRADO' },
    });
    const salir = 'CL1 está cerrado: reábrelo para mover sus rutas.';
    expect(mover.motivoNoMover(101, CL3, 3)).toBe(salir);
    expect(mover.motivoNoMover(101, CL1, 3)).toBe(salir);
    expect(mover.motivoNoMover(201, CL1, 3)).toBe('CL1 está cerrado: reábrelo para recibir rutas.');
  });

  it('un cluster no se queda sin rutas, ni de a una ni en grupo', () => {
    const { mover } = abrir();
    expect(mover.motivoNoMoverRutas([101, 102], CL3, 1)).toContain(
      'un cluster no puede quedarse sin rutas',
    );
    expect(mover.motivoNoMoverRutas([101], CL3, 1)).toBeNull();
  });

  it('de DATA solo sale una ruta completa', () => {
    const { mover } = abrir();
    expect(mover.motivoNoMover(901, CL3, 1)).toBeNull();
    expect(mover.motivoNoMover(902, CL3, 1)).toContain('asígnale tipo, frecuencia y grupo');
  });

  it('a DATA solo vuelve la ruta de un cluster sin empezar', () => {
    expect(abrir().mover.motivoNoMover(202, DATA_ID, 1)).toBeNull();
    TestBed.resetTestingModule();
    expect(abrir({ [CL3]: { diarias: 'RUTAS' } }).mover.motivoNoMover(202, DATA_ID, 1)).toContain(
      'ya empezó a balancearse',
    );
  });

  it('un cluster vacío recibe rutas si ninguno posterior empezó', () => {
    expect(abrir().mover.motivoNoMover(901, CL4, 1)).toBeNull();
  });
});

describe('pasos de un cluster', () => {
  const estado = (pasos: PasosCluster, id: number) =>
    Object.fromEntries(pasos.accionesDe(id).map((a) => [a.clave, a.marca]));

  it('empieza por las diarias y resalta un solo paso', () => {
    const { pasos } = abrir();
    expect(estado(pasos, CL1)).toMatchObject({
      DIARIAS: 'siguiente',
      LXV: 'bloqueado',
      OPERARIOS: 'bloqueado',
      CERRAR: 'bloqueado',
    });
  });

  it('un día sin rutas propias no frena los operarios', () => {
    const { pasos } = abrir({ [CL1]: { diarias: 'RUTAS' } });
    expect(estado(pasos, CL1)).toMatchObject({
      DIARIAS: 'hecho',
      LXV: 'bloqueado',
      MJS: 'bloqueado',
      OPERARIOS: 'siguiente',
    });
  });

  it('un cluster espera a que cierre el anterior', () => {
    const { pasos } = abrir();
    expect(pasos.accionesDe(CL3).every((a) => !a.habilitada)).toBe(true);
  });

  it('cerrado solo se puede reabrir; vacío no tiene pasos', () => {
    const { pasos } = abrir({
      [CL1]: { cerrado: true, diarias: 'CERRADO', lxv: 'CERRADO', mjs: 'CERRADO' },
    });
    expect(pasos.accionesDe(CL1).map((a) => a.clave)).toEqual(['REABRIR']);
    expect(pasos.accionesDe(CL4)).toEqual([]);
  });
});
