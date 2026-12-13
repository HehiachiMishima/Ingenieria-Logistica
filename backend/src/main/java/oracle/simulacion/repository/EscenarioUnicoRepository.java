package oracle.simulacion.repository;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** La fila de {@code archivos_excel} marcada {@code es_unico}: el escenario con el que trabaja Titan. */
@Repository
public class EscenarioUnicoRepository {

  private final JdbcTemplate jdbc;

  public EscenarioUnicoRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** Id del escenario, o null si aún no se creó. */
  public Long buscar() {
    // Q: uq_archivos_es_unico.
    List<Long> ids = jdbc.queryForList("SELECT id FROM simulacion.archivos_excel WHERE es_unico", Long.class);
    return ids.isEmpty() ? null : ids.getFirst();
  }

  /** Espera su turno para crear el escenario; se libera al terminar la transacción. */
  public void bloquearCreacion() {
    jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtext('simulacion.escenario_unico'))::text", String.class);
  }

  /** Crea la fila del escenario, vacía, y devuelve su id. */
  public long crear(Long actor) {
    Long nuevo =
        jdbc.queryForObject(
            """
            INSERT INTO simulacion.archivos_excel
                (nombre_registro, nombre_archivo, estado, es_unico, creado_por, actualizado_por)
            VALUES ('Simulación Titan', 'Escenario', 'PROYECCION', TRUE, ?, ?)
            RETURNING id
            """,
            Long.class,
            actor,
            actor);
    return nuevo == null ? 0 : nuevo;
  }
}
