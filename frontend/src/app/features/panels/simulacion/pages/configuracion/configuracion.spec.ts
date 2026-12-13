import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PERMISOS } from '../../../../../core/config/permisos';
import { SesionStore } from '../../../../../core/services/sesion';
import { SimulacionApi } from '../../data/simulacion.api';
import { SimulacionConfiguracion } from './configuracion';
import { ApiDePrueba, sesionDePrueba } from './pruebas/escenario';

/** La pantalla montada de verdad, con todos sus componentes y la API simulada. */
async function montar(
  api = new ApiDePrueba(),
  ...permisos: string[]
): Promise<ComponentFixture<SimulacionConfiguracion>> {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SimulacionApi, useValue: api }],
  });
  TestBed.inject(SesionStore).guardar(sesionDePrueba(...permisos));
  const pantalla = TestBed.createComponent(SimulacionConfiguracion);
  await pantalla.whenStable();
  return pantalla;
}

const todos = (pantalla: ComponentFixture<unknown>, selector: string) => [
  ...(pantalla.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector),
];

describe('pantalla de Configuración', () => {
  it('carga los tres balanceos una vez y pinta cada cluster con sus rutas', async () => {
    const api = new ApiDePrueba();
    const pantalla = await montar(api, PERMISOS.MODIFICAR_CONFIGURACION_SIMULACION);

    expect(api.llamadas.filter((l) => l.startsWith('configuracion'))).toEqual([
      'configuracion 7 LXV',
      'configuracion 7 MJS',
      'configuracion 7 DIA',
    ]);
    expect(api.llamadas.filter((l) => l.startsWith('rutas'))).toHaveLength(1);
    const texto = (pantalla.nativeElement as HTMLElement).textContent ?? '';
    for (const nombre of ['CL1', 'CL3', 'CL4', 'DATA']) {
      expect(texto).toContain(nombre);
    }
    // CL1 abre en Diarias (101, 102) y CL3 en L-X-V (201 a 203): la 204 es de M-J-S y no se ve.
    const ids = todos(pantalla, '[data-ruta-id]')
      .map((e) => Number(e.dataset['rutaId']))
      .sort((a, b) => a - b);
    expect(ids).toEqual([101, 102, 201, 202, 203, 901, 902]);
  });

  it('cambia la frecuencia que muestra un cluster sin volver a pedir nada', async () => {
    const api = new ApiDePrueba();
    const pantalla = await montar(api, PERMISOS.MODIFICAR_CONFIGURACION_SIMULACION);
    const antes = api.llamadas.length;

    const filtros = todos(pantalla, '[aria-label="Ver frecuencias de CL3"] button');
    filtros.find((b) => b.getAttribute('aria-label') === 'M-J-S')!.click();
    await pantalla.whenStable();

    expect(todos(pantalla, '[data-ruta-id="204"]')).toHaveLength(1);
    expect(api.llamadas).toHaveLength(antes);
  });

  it('sin registros ofrece crearlos y no pinta la matriz', async () => {
    const api = new ApiDePrueba();
    api.registros = [];
    const pantalla = await montar(api);

    expect((pantalla.nativeElement as HTMLElement).textContent).toContain('Aún no hay escenario');
    expect(todos(pantalla, 'app-cfg-matriz')).toHaveLength(0);
  });

  it('sin permiso de modificar, los pasos quedan deshabilitados', async () => {
    const pantalla = await montar(new ApiDePrueba());
    const botones = todos(pantalla, '.mz-paso__principal') as HTMLButtonElement[];
    expect(botones.length).toBeGreaterThan(0);
    expect(botones.every((b) => b.disabled)).toBe(true);
  });

  it('recién abierta no tiene cambios sin guardar', async () => {
    const pantalla = await montar(new ApiDePrueba(), PERMISOS.MODIFICAR_CONFIGURACION_SIMULACION);
    expect(pantalla.componentInstance.dirty()).toBe(false);
  });
});
