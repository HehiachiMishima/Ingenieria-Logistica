package oracle.admin.model;

import java.time.Instant;
import java.util.UUID;

/** Traza técnica de una petición terminada: quién, qué API, con qué estado y cuánto tardó. */
public record TrazaPeticion(UUID solicitud, Long actor, String usuario, String metodo, String ruta, int estado,
                            long ms, String correlacion, Instant fecha) {}
