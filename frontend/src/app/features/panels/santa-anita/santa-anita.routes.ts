import { Routes } from '@angular/router';
import { PANEL_SANTA_ANITA } from '../../../core/config/paneles';
import { PERMISOS } from '../../../core/config/permisos';
import { permisoGuard } from '../../../core/guards/permiso.guard';
import { PanelShell } from '../panel-shell';
import { aPrimerModulo } from '../panel-rutas';

export const SANTA_ANITA_ROUTES: Routes = [
  {
    path: '',
    component: PanelShell,
    data: { panel: PANEL_SANTA_ANITA },
    children: [
      { path: '', pathMatch: 'full', redirectTo: aPrimerModulo(PANEL_SANTA_ANITA) },
      {
        path: 'layout',
        canActivate: [permisoGuard(PERMISOS.PANEL_SANTA_ANITA)],
        loadComponent: () => import('./pages/layout/layout').then((m) => m.SantaAnitaLayout),
      },
    ],
  },
];
