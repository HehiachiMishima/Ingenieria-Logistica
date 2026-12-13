package oracle.admin.service;

import oracle.admin.repository.ObservabilidadRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Limpieza periódica de trazas y resúmenes por hora: las tablas no crecen sin límite. */
@Component
public class PurgaObservabilidad {
    static final int RETENCION_RESUMEN_DIAS = 100; // 12 semanas de adopción + la semana en curso

    private final ObservabilidadRepository repositorio;
    private final int retencion;

    public PurgaObservabilidad(ObservabilidadRepository repositorio,
                               @Value("${app.monitoreo.retencion-dias:30}") int dias) {
        this.repositorio = repositorio;
        if (dias < 1) throw new IllegalArgumentException("La retención de peticiones debe ser positiva.");
        retencion = dias;
    }

    @Scheduled(initialDelayString="PT5M", fixedDelayString="PT1M")
    public void purgar() {
        repositorio.purgarTrazas(retencion);
        // Los resúmenes por hora son pocas filas (horas × APIs) y viven más que las trazas.
        repositorio.purgarResumenes(RETENCION_RESUMEN_DIAS);
    }
}
