package oracle.admin.service;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PreDestroy;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import oracle.admin.model.TrazaPeticion;
import oracle.admin.repository.ObservabilidadRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Las trazas técnicas se agrupan fuera del hilo HTTP. La auditoría usa la transacción del cambio. */
@Component
public class ColaPeticiones {
    private static final Logger LOG = LoggerFactory.getLogger(ColaPeticiones.class);
    private final ArrayBlockingQueue<TrazaPeticion> pendientes = new ArrayBlockingQueue<>(8192);
    private final Counter descartadas;
    private final ObservabilidadRepository repositorio;

    public ColaPeticiones(ObservabilidadRepository repositorio, MeterRegistry metricas) {
        this.repositorio = repositorio;
        descartadas = metricas.counter("atlas.trazas.descartadas");
        metricas.gauge("atlas.trazas.pendientes", pendientes, ArrayBlockingQueue::size);
    }

    /** Evento de auditoría de una escritura reconocida; se guarda con el cambio o al terminar con error. */
    public EventoAdministrativo evento(UUID solicitud, Long actor, String usuario, String accion, String entidad,
                                       String registro, String correlacion) {
        return new EventoAdministrativo(repositorio, solicitud, actor, usuario, accion, entidad, registro, correlacion);
    }

    public void ofrecer(TrazaPeticion traza) {
        if (!pendientes.offer(traza)) descartadas.increment();
    }

    private static final int LOTE = 500;
    /**
     * Lotes por pasada mientras la cola siga llena. Con un solo lote cada 250 ms la cola
     * absorbía ~1 700 trazas/s por instancia (lote de 500 ≈ 45 ms); así llega a ~7 000/s.
     */
    private static final int LOTES_POR_PASADA = 10;

    @Scheduled(fixedDelayString="PT0.25S")
    public synchronized void escribir() {
        for (int i = 0; i < LOTES_POR_PASADA; i++) {
            List<TrazaPeticion> lote = new ArrayList<>();
            pendientes.drainTo(lote, LOTE);
            if (lote.isEmpty()) return;
            try {
                repositorio.guardarTrazas(lote);
            } catch (DataAccessException e) {
                lote.forEach(this::ofrecer);
                LOG.warn("No se pudo escribir el lote de trazas: {}", e.getClass().getSimpleName());
                return; // la base falla: se reintenta en la próxima pasada
            }
            if (lote.size() < LOTE) return;
        }
    }

    @PreDestroy
    public synchronized void vaciar() {
        // Una pasada acotada, también si la base sigue indisponible durante el cierre.
        int pasadas = (pendientes.size() + LOTE * LOTES_POR_PASADA - 1) / (LOTE * LOTES_POR_PASADA);
        for (int i = 0; i < pasadas; i++) escribir();
    }
}
