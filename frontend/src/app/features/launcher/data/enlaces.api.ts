import { HttpContext } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { PETICION_SILENCIOSA } from '../../../core/interceptors/error.interceptor';
import { Api } from '../../../core/services/api';

/** GET /api/enlaces/{panelId}: `url` es null si el panel no tiene página externa. */
interface EnlaceResponse {
  url: string | null;
}

@Service()
export class EnlacesApi {
  private readonly api = inject(Api);
  /** Se pide en segundo plano: si falla, el panel abre su contenido interno sin avisos. */
  private readonly silenciosa = new HttpContext().set(PETICION_SILENCIOSA, true);

  /** URL externa del panel (variable de entorno del backend) o null. */
  urlDe(panelId: string): Observable<string | null> {
    return this.api
      .get<EnlaceResponse>(`/enlaces/${panelId}`, undefined, this.silenciosa)
      .pipe(map((enlace) => enlace?.url ?? null));
  }
}
