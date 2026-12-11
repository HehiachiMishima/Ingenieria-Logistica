import { PERMISOS } from './permisos';

export interface ModuloPanel {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  ruta: string;
  permiso: string;
}

export interface PanelDef {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  ruta: string;
  permiso: string;
  /** Color de señal del panel (CSS): tarjeta del launcher y detalles del panel. */
  acento: string;
  /**
   * El panel abre una página ya levantada en una pestaña nueva. La URL la da el
   * backend (`GET /api/enlaces/{id}`, variable de entorno); si no está
   * configurada, el launcher abre `ruta` como siempre.
   */
  enlaceExterno?: boolean;
  modulos: ModuloPanel[];
}

export const PANEL_ADMIN: PanelDef = {
  id: 'admin',
  nombre: 'Control de accesos',
  descripcion: 'Gobierno de identidades, accesos y trazabilidad del sistema.',
  icono: 'shield',
  ruta: '/admin',
  permiso: PERMISOS.PANEL_ADMIN,
  acento: 'var(--violet)',
  modulos: [
    {
      id: 'dashboard',
      nombre: 'Dashboard',
      descripcion: 'Resumen operativo del control de accesos.',
      icono: 'dashboard',
      ruta: 'dashboard',
      permiso: PERMISOS.DASHBOARD_ADMIN,
    },
    {
      id: 'usuarios',
      nombre: 'Usuarios',
      descripcion: 'Altas, edición, estado y asignación de roles.',
      icono: 'usuarios',
      ruta: 'usuarios',
      permiso: PERMISOS.VER_USUARIOS,
    },
    {
      id: 'roles',
      nombre: 'Roles',
      descripcion: 'Roles y los permisos que conceden.',
      icono: 'roles',
      ruta: 'roles',
      permiso: PERMISOS.VER_ROLES,
    },
    {
      id: 'permisos',
      nombre: 'Permisos',
      descripcion: 'Catálogo de permisos del sistema.',
      icono: 'permisos',
      ruta: 'permisos',
      permiso: PERMISOS.VER_PERMISOS,
    },
    {
      id: 'auditoria', nombre: 'Auditoría', descripcion: 'Cambios administrativos y de distribución Titan.',
      icono: 'bitacora', ruta: 'auditoria', permiso: PERMISOS.VER_AUDITORIA,
    },
    {
      id: 'monitoreo', nombre: 'Monitoreo', descripcion: 'Volumen, errores y tiempos de respuesta por API.',
      icono: 'dashboard', ruta: 'monitoreo', permiso: PERMISOS.VER_MONITOREO,
    },
    {
      id: 'actividad', nombre: 'Actividad', descripcion: 'Peticiones y acciones de cada usuario.',
      icono: 'reloj', ruta: 'actividad', permiso: PERMISOS.VER_ACTIVIDAD,
    },
  ],
};

export const PANEL_BITACORA: PanelDef = {
  id: 'bitacora',
  nombre: 'Bitácora de incidencias',
  descripcion: 'Registro de incidencias, catálogos de control y métricas operativas.',
  icono: 'bitacora',
  ruta: '/bitacora',
  permiso: PERMISOS.PANEL_BITACORA,
  acento: 'var(--brand)',
  modulos: [
    {
      id: 'incidencias',
      nombre: 'Incidencias',
      descripcion: 'Registro y seguimiento de incidencias.',
      icono: 'incidencias',
      ruta: 'incidencias',
      permiso: PERMISOS.VER_INCIDENCIAS,
    },
    {
      id: 'control',
      nombre: 'Control',
      descripcion: 'Centros, sistemas, áreas y responsables.',
      icono: 'control',
      ruta: 'control',
      permiso: PERMISOS.VER_CONTROL,
    },
    {
      id: 'dashboard',
      nombre: 'Dashboard',
      descripcion: 'Indicadores de la bitácora.',
      icono: 'dashboard',
      ruta: 'dashboard',
      permiso: PERMISOS.VER_DASHBOARD,
    },
  ],
};

export const PANEL_SIMULACION: PanelDef = {
  id: 'simulacion',
  nombre: 'Simulación Titan',
  descripcion: 'Proyección de rutas, balanceo por chutes y análisis de tiempos.',
  icono: 'engranaje',
  ruta: '/simulacion',
  permiso: PERMISOS.PANEL_SIMULACION,
  acento: 'var(--cyan)',
  modulos: [
    {
      id: 'configuracion',
      nombre: 'Configuración',
      descripcion: 'Rutas en DATA y balanceo por cluster para igualar los bultos de sus chutes.',
      icono: 'control',
      ruta: 'configuracion',
      permiso: PERMISOS.VER_CONFIGURACION_SIMULACION,
    },
    {
      id: 'dashboard',
      nombre: 'Dashboard',
      descripcion: 'Comparativo de tiempos antes y después del balanceo.',
      icono: 'dashboard',
      ruta: 'dashboard',
      permiso: PERMISOS.VER_DASHBOARD_SIMULACION,
    },
  ],
};

export const PANEL_SIMULACION_SANTA: PanelDef = {
  id: 'simulacion-santa',
  nombre: 'Simulación Santa Anita',
  descripcion: 'Despacho de Santa Anita: rampas 15–33, pasillos 1–24 y avance por envío.',
  icono: 'almacen',
  ruta: '/simulacion-santa',
  permiso: PERMISOS.PANEL_SIMULACION_SANTA,
  acento: 'var(--accent)',
  modulos: [
    {
      id: 'registro',
      nombre: 'Registro',
      descripcion: 'Carga y administración de los Excel de despacho.',
      icono: 'almacen',
      ruta: 'registro',
      permiso: PERMISOS.VER_REGISTRO_SIMULACION_SANTA,
    },
    {
      id: 'configuracion',
      nombre: 'Configuración',
      descripcion: 'Clusters por rampa y pasillo, y simulación de los envíos en el plano.',
      icono: 'control',
      ruta: 'configuracion',
      permiso: PERMISOS.VER_CONFIGURACION_SIMULACION_SANTA,
    },
    {
      id: 'dashboard',
      nombre: 'Dashboard',
      descripcion: 'Envíos, tiempos, avance por cluster y operarios necesarios.',
      icono: 'dashboard',
      ruta: 'dashboard',
      permiso: PERMISOS.VER_DASHBOARD_SIMULACION_SANTA,
    },
  ],
};

/**
 * Paneles que todavía no tienen módulos con lógica propia: misma estructura
 * que los paneles reales (permiso, módulos, acento) para que su acceso se
 * valide igual que el resto.
 */
export const PANEL_ANALISIS: PanelDef = {
  id: 'analisis',
  nombre: 'Daily Operativo',
  descripcion: 'Indicadores, Fill Rate, incidencias y desempeño operativo.',
  icono: 'analisis',
  ruta: '/analisis',
  permiso: PERMISOS.PANEL_ANALISIS,
  acento: 'var(--brand)',
  enlaceExterno: true,
  modulos: [
    {
      id: 'resumen',
      nombre: 'Resumen',
      descripcion: 'Vista general del panel de análisis.',
      icono: 'dashboard',
      ruta: 'resumen',
      permiso: PERMISOS.PANEL_ANALISIS,
    },
  ],
};

export const PANEL_TRAZABILIDAD: PanelDef = {
  id: 'trazabilidad',
  nombre: 'Productividad',
  descripcion: 'Seguimiento de pedidos, rutas, procesos e incidencias.',
  icono: 'trazabilidad',
  ruta: '/trazabilidad',
  permiso: PERMISOS.PANEL_TRAZABILIDAD,
  acento: 'var(--accent)',
  enlaceExterno: true,
  modulos: [
    {
      id: 'resumen',
      nombre: 'Resumen',
      descripcion: 'Vista general del panel de trazabilidad.',
      icono: 'dashboard',
      ruta: 'resumen',
      permiso: PERMISOS.PANEL_TRAZABILIDAD,
    },
  ],
};

export const PANEL_LOGISTICA: PanelDef = {
  id: 'logistica',
  nombre: 'Logística',
  descripcion: 'Gestión de las herramientas y procesos de la operación.',
  icono: 'logistica',
  ruta: '/logistica',
  permiso: PERMISOS.PANEL_LOGISTICA,
  acento: 'var(--success)',
  modulos: [
    {
      id: 'resumen',
      nombre: 'Resumen',
      descripcion: 'Vista general del panel de logística.',
      icono: 'dashboard',
      ruta: 'resumen',
      permiso: PERMISOS.PANEL_LOGISTICA,
    },
  ],
};

export const PANEL_AUTOMATIZACION: PanelDef = {
  id: 'automatizacion',
  nombre: 'Automatización',
  descripcion: 'Reducción de tareas manuales y consolidación de reportes.',
  icono: 'automatizacion',
  ruta: '/automatizacion',
  permiso: PERMISOS.PANEL_AUTOMATIZACION,
  acento: 'var(--violet)',
  modulos: [
    {
      id: 'resumen',
      nombre: 'Resumen',
      descripcion: 'Vista general del panel de automatización.',
      icono: 'dashboard',
      ruta: 'resumen',
      permiso: PERMISOS.PANEL_AUTOMATIZACION,
    },
  ],
};

export const PANEL_SINCRONIZACION: PanelDef = {
  id: 'sincronizacion',
  nombre: 'Sincronización',
  descripcion: 'Integración de información de diferentes sistemas y fuentes.',
  icono: 'sincronizacion',
  ruta: '/sincronizacion',
  permiso: PERMISOS.PANEL_SINCRONIZACION,
  acento: '#f59e0b',
  modulos: [
    {
      id: 'resumen',
      nombre: 'Resumen',
      descripcion: 'Vista general del panel de sincronización.',
      icono: 'dashboard',
      ruta: 'resumen',
      permiso: PERMISOS.PANEL_SINCRONIZACION,
    },
  ],
};

export const PANEL_MEZANINE: PanelDef = {
  id: 'mezanine',
  nombre: 'Mezanine',
  descripcion: 'Layout 3D de la torre de picking con deslizante de 3 niveles.',
  icono: 'mezanine',
  ruta: '/mezanine',
  permiso: PERMISOS.PANEL_MEZANINE,
  acento: 'var(--warning)',
  modulos: [
    {
      id: 'layout',
      nombre: 'Layout 3D',
      descripcion: 'Torre de picking: canales, losas y medidas.',
      icono: 'mezanine',
      ruta: 'layout',
      permiso: PERMISOS.PANEL_MEZANINE,
    },
  ],
};

export const PANELES: PanelDef[] = [
  PANEL_ADMIN,
  PANEL_BITACORA,
  PANEL_SIMULACION,
  PANEL_SIMULACION_SANTA,
  PANEL_ANALISIS,
  PANEL_TRAZABILIDAD,
  PANEL_LOGISTICA,
  PANEL_AUTOMATIZACION,
  PANEL_SINCRONIZACION,
  PANEL_MEZANINE,
];

/** Módulos del panel que el usuario puede abrir. */
export function modulosAccesibles(panel: PanelDef, permisos: readonly string[]): ModuloPanel[] {
  return panel.modulos.filter((modulo) => permisos.includes(modulo.permiso));
}

export function primerModuloAccesible(panel: PanelDef, permisos: readonly string[]): ModuloPanel | undefined {
  return modulosAccesibles(panel, permisos)[0];
}

export function panelAccesible(panel: PanelDef, permisos: readonly string[]): boolean {
  return permisos.includes(panel.permiso);
}

export function tienePermiso(permisos: readonly string[], permiso: string): boolean {
  return permisos.includes(permiso);
}
