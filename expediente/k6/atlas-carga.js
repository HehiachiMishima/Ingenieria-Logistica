// Prueba de carga de Atlas con k6. Solo lee datos: no crea, cambia ni borra nada.
//
// Cada usuario virtual abre un panel, espera de 3 a 7 segundos (como una persona que lee) y abre otro.
//
//   ATLAS_URL   Dirección de Atlas. Usa una copia temporal con datos inventados, nunca producción.
//   CUENTAS     Archivo JSON con cuentas de prueba: [{"usuario":"...","contrasena":"..."}]. No lo subas a Git.
//   ESCENARIO   humo | normal | pico | limite | resistencia  (por defecto, humo)
//   REGISTRO    Número del escenario de Titan que se consulta (por defecto, 1)
//
//   k6 run -e ATLAS_URL=https://... -e CUENTAS=./cuentas.json -e ESCENARIO=normal atlas-carga.js
//
// Atlas admite 30 ingresos por minuto desde una misma red. Por eso las personas entran de a poco
// (25 por minuto) y cada una renueva su sesión sin volver a ingresar. Bastan 20 cuentas para 300 personas.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import exec from 'k6/execution';
import { SharedArray } from 'k6/data';

const URL = (__ENV.ATLAS_URL || '').replace(/\/$/, '');
const REG = __ENV.REGISTRO || '1';
const cuentas = new SharedArray('cuentas', () => JSON.parse(open(__ENV.CUENTAS || './cuentas.json')));

const ESCENARIOS = {
  humo: [{ duration: '30s', target: 5 }, { duration: '90s', target: 5 }],
  normal: [{ duration: '2m', target: 25 }, { duration: '13m', target: 25 }],
  pico: [{ duration: '4m', target: 100 }, { duration: '11m', target: 100 }],
  limite: [{ duration: '12m', target: 300 }, { duration: '8m', target: 300 }],
  resistencia: [{ duration: '2m', target: 50 }, { duration: '118m', target: 50 }],
};
const etapas = ESCENARIOS[__ENV.ESCENARIO || 'humo'];

export const options = {
  scenarios: { personas: { executor: 'ramping-vus', startVUs: 1, stages: etapas, gracefulRampDown: '30s', exec: 'persona' } },
  noCookiesReset: true, // la sesión de cada persona vive en una cookie, como en el navegador
  thresholds: {
    'http_req_duration{tipo:consulta}': ['p(95)<200'], // meta: el 95 % responde en 200 ms o menos
    // Si falla más del 10 % durante un minuto, la prueba se detiene sola.
    'http_req_failed{tipo:consulta}': ['rate<0.01', { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '1m' }],
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
};

// Qué abre cada persona. El número indica con qué frecuencia: 4 es el doble que 2.
const T = `/api/simulacion/registros/${REG}`;
const PANELES = [
  ['Bitácora', 4, ['/api/incidencias?tamano=20', '/api/centros', '/api/sistemas', '/api/areas']],
  ['Dashboard de Bitácora', 2, ['/api/incidencias/analitica']],
  ['Configuración de Titan', 3, ['/api/simulacion/registros/opciones', `${T}/configuracion`, `${T}/rutas/todas`]],
  ['Dashboard de Titan', 2, [`${T}/dashboard`]],
  ['Usuarios', 1, ['/api/usuarios', '/api/roles']],
  ['Monitoreo', 1, ['/api/admin/monitoreo?dias=1', '/api/admin/monitoreo/resumen?dias=1']],
].flatMap((p) => Array(p[1]).fill(p));

let token = null;
let vence = 0;
let intento = 0;
const ajax = { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

// La primera vez ingresa con su cuenta; después renueva la sesión antes de que venza.
function sesion() {
  if (token && Date.now() < vence - 120000) return true;
  if (Date.now() < intento) return token !== null;
  intento = Date.now() + 15000;
  const c = cuentas[(exec.vu.idInTest - 1) % cuentas.length];
  const ruta = token ? '/api/auth/refresh' : '/api/auth/login';
  const cuerpo = token ? null : JSON.stringify({ usuario: c.usuario, contrasena: c.contrasena });
  const r = http.post(URL + ruta, cuerpo, { headers: ajax, tags: { tipo: 'sesion', name: ruta } });
  if (!check(r, { 'sesión vigente': (x) => x.status === 200 })) return token !== null && Date.now() < vence;
  token = r.json('datos.token');
  vence = Date.parse(r.json('datos.expiraEn'));
  return true;
}

export function setup() {
  if (!URL) throw new Error('Falta ATLAS_URL');
}

export function persona() {
  if (!sesion()) {
    sleep(5);
    return;
  }
  const [nombre, , rutas] = PANELES[Math.floor(Math.random() * PANELES.length)];
  group(nombre, () => {
    const pedidos = rutas.map((u) => ['GET', URL + u, null, {
      headers: { Authorization: `Bearer ${token}`, 'Accept-Encoding': 'gzip' },
      timeout: '30s', tags: { tipo: 'consulta', name: u.split('?')[0] },
    }]);
    for (const r of http.batch(pedidos)) check(r, { 'responde bien': (x) => x.status === 200 });
  });
  sleep(3 + Math.random() * 4);
}
