import { Routes } from '@angular/router';
import { PANEL_MEZANINE } from '../../../core/config/paneles';
import { PERMISOS } from '../../../core/config/permisos';
import { permisoGuard } from '../../../core/guards/permiso.guard';
import { PanelShell } from '../panel-shell';
import { aPrimerModulo } from '../panel-rutas';

export const MEZANINE_ROUTES: Routes = [
  {
    path: '',
    component: PanelShell,
    data: { panel: PANEL_MEZANINE },
    children: [
      { path: '', pathMatch: 'full', redirectTo: aPrimerModulo(PANEL_MEZANINE) },
      {
        path: 'layout',
        canActivate: [permisoGuard(PERMISOS.PANEL_MEZANINE)],
        loadComponent: () => import('./pages/layout/layout').then((m) => m.MezanineLayout),
      },
    ],
  },
];
