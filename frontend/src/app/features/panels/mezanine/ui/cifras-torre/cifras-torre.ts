import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ResumenTorre } from '../../data/torre';

interface Cifra {
  readonly etiqueta: string;
  readonly valor: string;
  readonly detalle: string;
}

const entero = (n: number): string => n.toLocaleString('es-PE');
const decimal = (n: number, d: number): string =>
  n.toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Cifras de solo lectura de la torre: canales, posiciones y medidas. */
@Component({
  selector: 'app-cifras-torre',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cifras-torre.html',
  styleUrl: './cifras-torre.scss',
})
export class CifrasTorre {
  readonly resumen = input.required<ResumenTorre>();

  protected readonly cifras = computed<Cifra[]>(() => {
    const r = this.resumen();
    return [
      { etiqueta: 'Canales por piso', valor: entero(r.canalesPorPiso), detalle: `B ${r.canalesB} · H ${r.canalesH}` },
      { etiqueta: 'Canales totales', valor: entero(r.canalesTotales), detalle: `${r.niveles} niveles` },
      { etiqueta: 'Posiciones de paleta', valor: entero(r.posiciones), detalle: '' },
      { etiqueta: 'Largo', valor: decimal(r.largo, 1), detalle: 'm' },
      { etiqueta: 'Ancho total', valor: decimal(r.ancho, 1), detalle: 'm' },
      { etiqueta: 'Losa por piso', valor: decimal(r.losaPorPiso, 0), detalle: 'm²' },
      { etiqueta: 'Altura total', valor: decimal(r.alturaTotal, 2), detalle: 'm' },
    ];
  });
}
