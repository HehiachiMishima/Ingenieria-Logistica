package oracle.bitacora.model;

import oracle.common.model.Auditable;

import jakarta.persistence.AttributeOverride;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalTime;
import lombok.Getter;
import lombok.Setter;

/**
 * Registro de bitácora. Referencia los catálogos por id (FK RESTRICT) y
 * guarda las horas de negocio (sin conversión de zona) y el tiempo de
 * solución calculado en segundos.
 *
 * creado_en es la única fecha del registro: fecha indicada por el usuario +
 * hora de inicio, como instante UTC. Por eso se sobreescribe la columna de
 * Auditable para permitir su actualización.
 */
@Entity
@Table(schema = "bitacora", name = "incidencias")
@AttributeOverride(name = "creadoEn", column = @Column(name = "creado_en", nullable = false))
@Getter
@Setter
public class Incidencia extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "id_data_centro", nullable = false)
    private Long idDataCentro;

    @Column(name = "id_data_sistema", nullable = false)
    private Long idDataSistema;

    @Column(name = "id_data_incidencia", nullable = false)
    private Long idDataIncidencia;

    @Column(name = "ticket", nullable = false, unique = true, length = 59)
    private String ticket;

    @Column(name = "id_data_responsable", nullable = false)
    private Long idDataResponsable;

    @Column(name = "id_data_area", nullable = false)
    private Long idDataArea;

    @Column(name = "descripcion", nullable = false, length = 255)
    private String descripcion;

    @Column(name = "hora_inicio", nullable = false)
    private LocalTime horaInicio;

    /** Null mientras la incidencia está abierta. */
    @Column(name = "hora_fin")
    private LocalTime horaFin;
 
    @Column(name = "tiempo_solucion_seg")
    private Integer tiempoSolucionSeg;

    /** Fecha + hora de fin (instante UTC); null = abierta. */
    @Column(name = "cerrado_en")
    private Instant cerradoEn;

    /**
     * Cuándo se registró en el sistema (no cuándo ocurrió: eso es creado_en).
     * Lo pone el servidor al registrar y no cambia al editar. Null = registrada
     * antes de que existiera la auditoría.
     */
    @Column(name = "registrado_en", updatable = false)
    private Instant registradoEn;
}
