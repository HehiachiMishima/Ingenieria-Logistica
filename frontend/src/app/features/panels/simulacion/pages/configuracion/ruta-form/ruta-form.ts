import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { finalize } from 'rxjs';
import { Icon } from '../../../../../../shared/ui/icon/icon';
import { Modal } from '../../../../../../shared/ui/modal/modal';
import { SimulacionApi } from '../../../data/simulacion.api';
import { LocalRuta, RutaDataRequest } from '../../../data/simulacion.model';
import { NumeroPipe } from '../../../numero.pipe';

/** La ruta que se edita (de DATA o de un cluster no cerrado): su número, su tipo (si ya lo tiene) y su nombre. */
export interface RutaFormRuta {
  id: number;
  codigoRuta: string;
  tipo: string | null;
  nombre: string | null;
}

/** Lo más largo que admite el nombre de una ruta (como la columna en la base). */
export const MAX_NOMBRE_RUTA = 80;

/** Lo que abre el formulario: una ruta para editar (con sus locales) o ninguna para crear (en DATA). */
export interface RutaFormInicial {
  ruta: RutaFormRuta | null;
  locales: LocalRuta[];
}

type Campo = 'cod' | 'bultos' | 'unidades' | 'lineas';

interface LineaForm {
  clave: number;
  /** Veces que ya se había ingresado ese código (al editar se conserva). */
  filas: number;
  cod: string;
  bultos: string;
  unidades: string;
  lineas: string;
}

type ErroresLinea = Record<Campo, string | null>;

/** Lo más que cabe en la base (NUMERIC(12,2)). */
const MAXIMO = 9_999_999_999.99;
const CAMPOS: readonly Campo[] = ['cod', 'bultos', 'unidades', 'lineas'];

/**
 * Crear una ruta en DATA o editar una (de DATA o de un cluster no cerrado). Al crear, primero se elige si tiene un local o varios
 * (con uno, los volúmenes escritos son los de la ruta; con varios, una línea por código y los
 * totales se suman solos). Se pueden pegar filas copiadas del Excel. Un código repetido se suma
 * al guardar, como en el Excel.
 */
@Component({
  selector: 'app-ruta-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Modal, Icon, NumeroPipe],
  templateUrl: './ruta-form.html',
  styleUrl: './ruta-form.scss',
})
export class RutaForm {
  private readonly api = inject(SimulacionApi);

  /** Escenario donde se crea o edita la ruta. */
  readonly registroId = input<number | null>(null);
  readonly inicial = input<RutaFormInicial | null>(null);
  /** Rutas ya registradas (número y tipo): avisa antes de repetir una, como el servidor. */
  readonly existentes = input<readonly { id: number; codigo: string; tipo: string | null }[]>([]);
  readonly cerrar = output<void>();
  readonly guardado = output<{ mensaje: string; creada: boolean }>();

  private claves = 0;

  readonly editando = computed(() => this.inicial()?.ruta ?? null);

  /** «uno» o «varios» locales; null mientras no se elige (solo al crear). */
  readonly modo = linkedSignal<RutaFormInicial | null, 'uno' | 'varios' | null>({
    source: this.inicial,
    computation: (ini) => (ini?.ruta ? (ini.locales.length > 1 ? 'varios' : 'uno') : null),
  });
  readonly codigo = linkedSignal({ source: this.inicial, computation: (ini) => ini?.ruta?.codigoRuta ?? '' });
  /** Opcional: vacío = sin nombre. */
  readonly nombre = linkedSignal({ source: this.inicial, computation: (ini) => ini?.ruta?.nombre ?? '' });
  readonly maxNombre = MAX_NOMBRE_RUTA;
  readonly lineas = linkedSignal<RutaFormInicial | null, LineaForm[]>({
    source: this.inicial,
    computation: (ini) =>
      ini && ini.locales.length > 0
        ? ini.locales.map((l) =>
            this.linea(l.cod ?? '', texto(l.bultos), texto(l.unidades), texto(l.lineas), Math.max(1, l.filas || 1)),
          )
        : [this.linea()],
  });
  /** Se intentó guardar: desde ahí se muestran los errores. */
  readonly intento = linkedSignal({ source: this.inicial, computation: () => false });
  readonly guardando = signal(false);

  readonly errores = computed(() => {
    const codigo = this.codigo().trim();
    const lineas = this.lineas().map(
      (l): ErroresLinea => ({
        cod: l.cod.trim() === '' ? 'escribe el código' : l.cod.trim().length > 100 ? 'el código admite hasta 100 caracteres' : null,
        bultos: errorNumero(l.bultos, true),
        unidades: errorNumero(l.unidades, false),
        lineas: errorNumero(l.lineas, false),
      }),
    );
    const errorCodigo = codigo === '' ? 'Escribe el número de ruta.' : this.repetida(codigo);
    const errorNombre =
      limpiarNombre(this.nombre()).length > MAX_NOMBRE_RUTA ? `El nombre admite hasta ${MAX_NOMBRE_RUTA} caracteres.` : null;
    return {
      codigo: errorCodigo,
      nombre: errorNombre,
      lineas,
      hay: errorCodigo !== null || errorNombre !== null || lineas.some((e) => CAMPOS.some((c) => e[c] !== null)),
    };
  });

  /** Totales de la ruta: la suma de sus líneas (lo inválido cuenta como 0). */
  readonly totales = computed(() => {
    let bultos = 0;
    let unidades = 0;
    let lineas = 0;
    for (const l of this.lineas()) {
      bultos += valido(l.bultos);
      unidades += valido(l.unidades);
      lineas += valido(l.lineas);
    }
    return { bultos, unidades, lineas };
  });

  /** Códigos que aparecen más de una vez (se sumarán al guardar). */
  readonly repetidos = computed(() => {
    const cuenta = new Map<string, number>();
    for (const l of this.lineas()) {
      const cod = normalizar(l.cod);
      if (cod !== '') {
        cuenta.set(cod, (cuenta.get(cod) ?? 0) + 1);
      }
    }
    return [...cuenta].filter(([, n]) => n > 1).map(([cod, n]) => `${cod} (×${n})`);
  });

  readonly titulo = computed(() => {
    const r = this.editando();
    return r ? `Editar ruta ${r.codigoRuta}${r.tipo ? ' ' + r.tipo : ''}` : 'Nueva ruta';
  });

  readonly subtitulo = computed(() => {
    if (this.editando()) {
      return 'El tipo, la frecuencia, el grupo y el lugar de la ruta no cambian.';
    }
    return this.modo() === null
      ? 'Primero indica si la ruta tiene un local o varios.'
      : 'Se crea en DATA, sin tipo, frecuencia ni grupo: se los asignas ahí antes de pasarla a un cluster.';
  });

  /**
   * La ruta quedaría repetida: mismo número y mismo tipo que otra (sin tipo: otra ruta de DATA sin
   * tipo con ese número).
   */
  private repetida(codigo: string): string | null {
    const editando = this.editando();
    const tipo = editando?.tipo ?? null;
    const clave = normalizar(codigo);
    const otra = this.existentes().find(
      (r) => r.id !== editando?.id && normalizar(r.codigo) === clave && (r.tipo ?? null) === tipo,
    );
    if (!otra) {
      return null;
    }
    return tipo === null
      ? `Ya hay una ruta ${clave} sin tipo en DATA: asígnale un tipo antes de registrar otra.`
      : `Ya existe la ruta ${clave} ${tipo}.`;
  }

  private linea(cod = '', bultos = '', unidades = '', lineas = '', filas = 1): LineaForm {
    return { clave: ++this.claves, filas, cod, bultos, unidades, lineas };
  }

  elegirModo(modo: 'uno' | 'varios'): void {
    this.modo.set(modo);
    if (modo === 'varios' && this.lineas().length === 1) {
      this.lineas.update((l) => [...l, this.linea()]);
    }
  }

  escribirCodigo(evento: Event): void {
    this.codigo.set((evento.target as HTMLInputElement).value);
  }

  escribirNombre(evento: Event): void {
    this.nombre.set((evento.target as HTMLInputElement).value);
  }

  cambiar(clave: number, campo: Campo, evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    // Otro código ya no es el local que se había ingresado varias veces: cuenta como uno.
    this.lineas.update((lista) =>
      lista.map((l) => (l.clave === clave ? { ...l, [campo]: valor, ...(campo === 'cod' ? { filas: 1 } : {}) } : l)),
    );
  }

  agregarLinea(): void {
    this.modo.set('varios');
    this.lineas.update((l) => [...l, this.linea()]);
  }

  quitarLinea(clave: number): void {
    this.lineas.update((l) => (l.length > 1 ? l.filter((x) => x.clave !== clave) : l));
  }

  /**
   * Pegar varias celdas copiadas del Excel: se escriben desde la línea y la columna donde se pegó,
   * como en una planilla (en «Bultos», la primera celda es bultos y el código no cambia). Un pegado
   * normal (un solo valor) no se toca.
   */
  pegar(evento: ClipboardEvent, indice: number, campo: Campo = 'cod'): void {
    const textoPegado = evento.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\n]/.test(textoPegado.trim())) {
      return;
    }
    evento.preventDefault();
    const filas = textoPegado
      .replace(/\r/g, '')
      .split('\n')
      .map((f) => f.split('\t').map((c) => c.trim()))
      .filter((f) => f.some((c) => c !== ''));
    const desde = CAMPOS.indexOf(campo);
    // Encabezado («COD BULTOS…»): su primera celda numérica no es un número.
    const numerica = desde === 0 ? 1 : 0;
    if (filas.length > 0 && filas[0].length > numerica && Number.isNaN(parsearNumero(filas[0][numerica]) ?? 0)) {
      filas.shift();
    }
    if (filas.length === 0) {
      return;
    }
    this.lineas.update((lista) => {
      const copia = [...lista];
      filas.forEach((celdas, n) => {
        const actual = copia[indice + n] ?? this.linea();
        // Lo pegado reemplaza la línea: ya no es la suma de varias.
        const nueva: LineaForm = { ...actual, filas: 1 };
        celdas.forEach((valor, c) => {
          const destino = CAMPOS[desde + c];
          if (destino) {
            nueva[destino] = valor;
          }
        });
        copia[indice + n] = nueva;
      });
      return copia;
    });
    if (this.lineas().length > 1) {
      this.modo.set('varios');
    }
  }

  primerError(e: ErroresLinea): string | null {
    return e.cod ?? e.bultos ?? e.unidades ?? e.lineas;
  }

  cerrarFormulario(): void {
    if (!this.guardando()) {
      this.cerrar.emit();
    }
  }

  guardar(): void {
    this.intento.set(true);
    if (this.errores().hay || this.guardando()) {
      return;
    }
    const registro = this.registroId();
    if (registro === null) {
      return;
    }
    const nombre = limpiarNombre(this.nombre());
    const peticion: RutaDataRequest = {
      codigoRuta: this.codigo().trim(),
      nombre: nombre === '' ? null : nombre,
      locales: this.lineas().map((l) => ({
        cod: l.cod.trim(),
        bultos: parsearNumero(l.bultos) ?? 0,
        unidades: parsearNumero(l.unidades) ?? 0,
        lineas: parsearNumero(l.lineas) ?? 0,
        ...(l.filas > 1 ? { filas: l.filas } : {}),
      })),
    };
    const editando = this.editando();
    this.guardando.set(true);
    (editando
      ? this.api.actualizarRutaData(registro, editando.id, peticion)
      : this.api.crearRutaData(registro, peticion)
    )
      .pipe(finalize(() => this.guardando.set(false)))
      .subscribe({
        next: (cambio) => this.guardado.emit({ mensaje: cambio.mensaje, creada: !editando }),
        // El interceptor ya muestra el motivo; el formulario queda abierto para corregir.
        error: () => undefined,
      });
  }
}

/**
 * Número escrito a mano o pegado del Excel: «5878.11», «5,878.11» o «12,5». Null si está vacío;
 * NaN si no es un número mayor o igual a 0 con hasta dos decimales.
 */
export function parsearNumero(valor: string): number | null {
  let t = valor.trim().replace(/\s/g, '');
  if (t === '') {
    return null;
  }
  if (t.includes(',') && t.includes('.')) {
    t = t.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(t)) {
    t = t.replace(',', '.');
  } else {
    t = t.replace(/,/g, '');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) {
    return Number.NaN;
  }
  const n = Number(t);
  return n > MAXIMO ? Number.NaN : n;
}

function errorNumero(valor: string, obligatorio: boolean): string | null {
  const n = parsearNumero(valor);
  if (n === null) {
    return obligatorio ? 'escribe los bultos' : null;
  }
  return Number.isNaN(n) ? 'usa números mayores o iguales a 0 con hasta 2 decimales' : null;
}

function valido(valor: string): number {
  const n = parsearNumero(valor);
  return n === null || Number.isNaN(n) ? 0 : n;
}

/** El nombre como se guarda: en mayúsculas, sin espacios al borde ni dobles y con sus tildes. */
function limpiarNombre(nombre: string): string {
  return nombre.replace(/\s+/g, ' ').trim().toLocaleUpperCase('es');
}

function normalizar(cod: string): string {
  return cod.trim().replace(/\s+/g, ' ').toUpperCase();
}

/** 100 → «100»; 122.5 → «122.5»; 5878.11 → «5878.11». */
function texto(n: number): string {
  return Number(n)
    .toFixed(2)
    .replace(/\.?0+$/, '');
}
