import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SimulacionApi } from '../../../data/simulacion.api';
import { ApiDePrueba } from '../pruebas/escenario';
import { PIEZAS_CONFIGURACION } from './piezas';

/** Las capas del estado: equivale en el frontend a lo que CapasTest comprueba en el backend. */
describe('piezas del estado de Configuración', () => {
  it.each(PIEZAS_CONFIGURACION.map((pieza, i) => [pieza.name.replace(/^_/, ''), i] as const))(
    '%s solo usa las piezas anteriores a ella',
    (_nombre, i) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: SimulacionApi, useValue: new ApiDePrueba() },
          ...PIEZAS_CONFIGURACION.slice(0, i + 1),
        ],
      });
      // Si dependiera de una posterior (o hubiera un ciclo), Angular no podría crearla.
      expect(() => TestBed.inject<unknown>(PIEZAS_CONFIGURACION[i])).not.toThrow();
    },
  );
});
