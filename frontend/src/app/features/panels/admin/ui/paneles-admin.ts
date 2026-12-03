/**
 * Nombre corto y color de cada panel en los gráficos de Administración.
 * Malla y Picking ya no existen (se descartaron); quedan solo para que la
 * actividad que registraron antes se siga viendo con su nombre.
 */
export const NOMBRE_PANEL: Record<string, string> = {
  PANEL_ADMIN: 'Administración',
  PANEL_BITACORA: 'Bitácora',
  PANEL_SIMULACION: 'Simulación',
  PANEL_SIMULACION_SANTA: 'Santa Anita',
  PANEL_MALLA: 'Malla (histórico)',
  PANEL_PICKING: 'Picking (histórico)',
};

export const COLOR_PANEL: Record<string, string> = {
  PANEL_ADMIN: 'var(--violet)',
  PANEL_BITACORA: 'var(--brand)',
  PANEL_SIMULACION: 'var(--cyan)',
  PANEL_SIMULACION_SANTA: 'var(--accent)',
  PANEL_MALLA: 'var(--success)',
  PANEL_PICKING: 'var(--warning)',
};
