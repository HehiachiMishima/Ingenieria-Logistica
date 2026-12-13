package oracle.admin.repository;

import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import oracle.admin.model.TrazaPeticion;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Trazas de peticiones (bitacora.peticiones) y eventos de auditoría (bitacora.auditoria_eventos):
 * escritura, consulta por páginas y purga. Los resúmenes por período están en
 * {@link ResumenObservabilidadRepository}.
 */
@Repository
public class ObservabilidadRepository {
    /**
     * El total se cuenta hasta este tope: contar millones de trazas en cada página sería caro y
     * nadie recorre más de 1 000 páginas. Con filtros (usuario, registro, período corto) el total es exacto.
     */
    public static final int TOPE_TOTAL = 10_000;

    /** Filas de una página y el total contado hasta {@link #TOPE_TOTAL}. */
    public record Pagina(List<Map<String, Object>> filas, long total) {}

    /** Peticiones de sesión que no son trabajo del usuario: no cuentan como actividad. */
    static final String RUTAS_TECNICAS = "'/api/auth/refresh','/api/auth/sesion','/api/health'";

    /** Panel al que pertenece cada prefijo de API (el segmento tras /api/). */
    private static final String PANEL = """
        CASE split_part(ruta, '/', 3)
            WHEN 'admin' THEN 'PANEL_ADMIN' WHEN 'usuarios' THEN 'PANEL_ADMIN' WHEN 'roles' THEN 'PANEL_ADMIN'
            WHEN 'permisos' THEN 'PANEL_ADMIN' WHEN 'resolucion' THEN 'PANEL_ADMIN'
            WHEN 'incidencias' THEN 'PANEL_BITACORA' WHEN 'areas' THEN 'PANEL_BITACORA'
            WHEN 'centros' THEN 'PANEL_BITACORA' WHEN 'sistemas' THEN 'PANEL_BITACORA'
            WHEN 'simulacion' THEN 'PANEL_SIMULACION' WHEN 'simulacion-santa' THEN 'PANEL_SIMULACION_SANTA'
            WHEN 'auth' THEN 'SESION' ELSE 'OTROS' END""";

    /**
     * Una sola sentencia por lote: inserta las trazas y suma a los resúmenes por hora
     * solo las que entraron de verdad (RETURNING), así un lote reintentado no cuenta doble.
     * Las filas de resumen se escriben en orden de clave para que dos instancias no se bloqueen.
     */
    static final String INSERTAR = """
        WITH lote AS (
            SELECT * FROM unnest(?::text[], ?::int8[], ?::text[], ?::text[], ?::text[], ?::int4[], ?::int8[], ?::text[], ?::text[])
                AS l(solicitud, actor_id, usuario, metodo, ruta, estado, duracion_ms, correlacion, ocurrido_en)
        ), nuevas AS (
            INSERT INTO bitacora.peticiones
              (solicitud, actor_id, usuario, metodo, ruta, estado, duracion_ms, correlacion, ocurrido_en)
            SELECT solicitud::uuid, actor_id, usuario, metodo, ruta, estado, duracion_ms, correlacion, ocurrido_en::timestamptz
            FROM lote
            ON CONFLICT (solicitud) DO NOTHING
            RETURNING ocurrido_en, actor_id, usuario, metodo, ruta, estado, duracion_ms
        ), por_api AS (
            INSERT INTO bitacora.peticiones_hora AS h
              (hora, metodo, ruta, peticiones, errores_cliente, errores_servidor, duracion_total_ms, duracion_max_ms, %s)
            SELECT date_trunc('hour', ocurrido_en, 'UTC'), metodo, ruta, count(*),
                   count(*) FILTER (WHERE estado BETWEEN 400 AND 499), count(*) FILTER (WHERE estado >= 500),
                   sum(duracion_ms), max(duracion_ms), %s
            FROM nuevas
            GROUP BY 1, 2, 3
            ORDER BY 1, 2, 3
            ON CONFLICT (hora, metodo, ruta) DO UPDATE SET
                peticiones = h.peticiones + EXCLUDED.peticiones,
                errores_cliente = h.errores_cliente + EXCLUDED.errores_cliente,
                errores_servidor = h.errores_servidor + EXCLUDED.errores_servidor,
                duracion_total_ms = h.duracion_total_ms + EXCLUDED.duracion_total_ms,
                duracion_max_ms = GREATEST(h.duracion_max_ms, EXCLUDED.duracion_max_ms),
                %s
        )
        INSERT INTO bitacora.actividad_hora AS a (hora, usuario, panel, peticiones)
        SELECT date_trunc('hour', ocurrido_en, 'UTC'), usuario, %s, count(*)
        FROM nuevas
        WHERE actor_id IS NOT NULL AND usuario IS NOT NULL AND ruta NOT IN (%s)
        GROUP BY 1, 2, 3
        ORDER BY 1, 2, 3
        ON CONFLICT (hora, usuario, panel) DO UPDATE SET peticiones = a.peticiones + EXCLUDED.peticiones
        """.formatted(Histograma.columnas(), Histograma.conteos("duracion_ms"), Histograma.acumular("h"),
            PANEL, RUTAS_TECNICAS);

    private final JdbcTemplate jdbc;

    public ObservabilidadRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // --- Escritura -------------------------------------------------------------------------

    /** Guarda el lote y actualiza los resúmenes por hora en una sola ida a la base. */
    public void guardarTrazas(List<TrazaPeticion> lote) {
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(INSERTAR);
            ps.setArray(1, con.createArrayOf("text", columna(lote, t -> t.solicitud().toString())));
            ps.setArray(2, con.createArrayOf("int8", columna(lote, TrazaPeticion::actor)));
            ps.setArray(3, con.createArrayOf("text", columna(lote, TrazaPeticion::usuario)));
            ps.setArray(4, con.createArrayOf("text", columna(lote, TrazaPeticion::metodo)));
            ps.setArray(5, con.createArrayOf("text", columna(lote, TrazaPeticion::ruta)));
            ps.setArray(6, con.createArrayOf("int4", columna(lote, TrazaPeticion::estado)));
            ps.setArray(7, con.createArrayOf("int8", columna(lote, TrazaPeticion::ms)));
            ps.setArray(8, con.createArrayOf("text", columna(lote, TrazaPeticion::correlacion)));
            // ISO-8601 con Z: PostgreSQL lo lee como UTC sin depender de la zona de la JVM.
            ps.setArray(9, con.createArrayOf("text", columna(lote, t -> t.fecha().toString())));
            return ps;
        });
    }

    private static Object[] columna(List<TrazaPeticion> lote, Function<TrazaPeticion, ?> valor) {
        return lote.stream().map(valor).toArray();
    }

    /** Un cambio aplicado, fallido o denegado. Dentro de la transacción del cambio, se confirma o revierte con él. */
    public void insertarEvento(UUID solicitud, Long actor, String usuario, String accion, String entidad,
                               String registro, String resultado, String correlacion) {
        jdbc.update("""
            INSERT INTO bitacora.auditoria_eventos
              (solicitud,actor_id,usuario,accion,entidad,registro,resultado,correlacion)
            VALUES (?,?,?,?,?,?,?,?)
            """, solicitud, actor, usuario, accion, entidad, registro, resultado, correlacion);
    }

    /** Borra un lote de trazas con más de {@code dias} días. */
    public void purgarTrazas(int dias) {
        jdbc.update("""
            DELETE FROM bitacora.peticiones WHERE id IN (
                SELECT id FROM bitacora.peticiones WHERE ocurrido_en < now() - (? * interval '1 day')
                ORDER BY ocurrido_en,id LIMIT 5000)
            """, dias);
    }

    /** Borra los resúmenes por hora con más de {@code dias} días. */
    public void purgarResumenes(int dias) {
        jdbc.update("DELETE FROM bitacora.peticiones_hora WHERE hora < now() - make_interval(days => ?)", dias);
        jdbc.update("DELETE FROM bitacora.actividad_hora WHERE hora < now() - make_interval(days => ?)", dias);
    }

    // --- Consulta --------------------------------------------------------------------------

    /** Cambios de los últimos {@code dias} días; los filtros nulos o vacíos no aplican. */
    public Pagina auditoria(int dias, String usuario, String registro, String resultado, long desde, int tamano) {
        var f = new Filtro("a", dias);
        f.usuario("a.usuario", usuario);
        f.igual("a.registro", registro);
        f.igual("a.resultado", resultado);
        return pagina("""
            SELECT a.id,a.ocurrido_en AS fecha,a.usuario,a.accion,a.entidad,a.registro,a.resultado,
                   a.correlacion,p.metodo,p.ruta,p.estado,p.duracion_ms
            FROM bitacora.auditoria_eventos a LEFT JOIN bitacora.peticiones p USING(solicitud)
            """, "bitacora.auditoria_eventos a", "a", f, desde, tamano);
    }

    /** Peticiones de usuarios (sin la sesión técnica); con {@code cambios}, solo las que dejaron auditoría. */
    public Pagina actividad(int dias, String usuario, boolean cambios, long desde, int tamano) {
        var f = new Filtro("p", dias);
        f.y("p.actor_id IS NOT NULL AND p.ruta NOT IN (" + RUTAS_TECNICAS + ")");
        f.usuario("p.usuario", usuario);
        if (cambios) {
            // Solo las peticiones con evento de auditoría. El evento se escribe durante la petición y la
            // traza al terminarla: la hora de margen evita perder los del borde del período.
            // Q: auditoria_fecha (ocurrido_en, id) arma el semi-join; luego peticiones_fecha.
            f.y("p.solicitud IN (SELECT a2.solicitud FROM bitacora.auditoria_eventos a2"
                + " WHERE a2.ocurrido_en >= now() - (? * interval '1 day') - interval '1 hour')", dias);
        }
        return pagina("""
            SELECT p.id,p.ocurrido_en AS fecha,p.usuario,p.metodo,p.ruta,p.estado,p.duracion_ms,
                   p.correlacion,a.accion,a.entidad,a.registro,a.resultado
            FROM bitacora.peticiones p LEFT JOIN bitacora.auditoria_eventos a USING(solicitud)
            """, "bitacora.peticiones p", "p", f, desde, tamano);
    }

    /** Peticiones de una API; {@code lentas} = solo las de más de esos ms (null = todas). */
    public Pagina peticiones(int dias, String metodo, String ruta, boolean errores, Long lentas, long desde, int tamano) {
        var f = new Filtro("p", dias);
        f.igual("p.metodo", metodo);
        f.igual("p.ruta", ruta);
        if (errores) f.y("p.estado >= 400");
        // «Lentas»: más de N ms (el frontend manda el p95 de la API). Mismo plan que «errores»: la página
        // recorre peticiones_pkey hacia atrás y el total se cuenta con el mismo tope (medido en el informe).
        if (lentas != null) f.y("p.duracion_ms > ?", lentas);
        return pagina("""
            SELECT p.id,p.ocurrido_en AS fecha,p.usuario,p.metodo,p.ruta,p.estado,p.duracion_ms,p.correlacion
            FROM bitacora.peticiones p
            """, "bitacora.peticiones p", "p", f, desde, tamano);
    }

    /** Condiciones sobre la tabla base (alias), por igualdad y con el período obligatorio. */
    private static class Filtro {
        final StringBuilder where = new StringBuilder();
        final List<Object> args = new ArrayList<>();
        Filtro(String alias, int dias) {
            where.append(alias).append(".ocurrido_en >= now() - (? * interval '1 day')");
            args.add(dias);
        }
        void igual(String columna, String valor) {
            if (valor != null && !valor.isBlank()) {
                where.append(" AND ").append(columna).append(" = ?");
                args.add(valor.strip());
            }
        }
        /**
         * Usuario sin distinguir mayúsculas ni tildes: se traduce al login guardado (seguridad.usuarios
         * usa la intercalación comun.ci) y se compara por igualdad, así sigue usando el índice
         * (usuario, id DESC). Un usuario ya eliminado se busca tal como se escribió.
         */
        void usuario(String columna, String valor) {
            if (valor != null && !valor.isBlank()) {
                // Q: uq_usuarios_usuario (usuario) una vez; luego <tabla>_usuario (usuario, id DESC).
                where.append(" AND ").append(columna).append(" = coalesce(")
                    .append("(SELECT u.usuario FROM seguridad.usuarios u WHERE u.usuario = ?), ?) COLLATE \"default\"");
                args.add(valor.strip());
                args.add(valor.strip());
            }
        }
        /** Condición fija escrita en esta clase (nunca con datos del usuario), con sus parámetros. */
        void y(String condicion, Object... valores) {
            where.append(" AND ").append(condicion);
            args.addAll(List.of(valores));
        }
    }

    /**
     * Página de {@code tamano} filas a partir de {@code desde}, de la más reciente a la más antigua, y el
     * total contado solo sobre la tabla base (las uniones son 1:1 por solicitud) hasta {@link #TOPE_TOTAL}.
     */
    private Pagina pagina(String consulta, String base, String alias, Filtro f, long desde, int tamano) {
        // Q: <tabla>_fecha (ocurrido_en, id); el LIMIT corta el conteo en el tope.
        Long total = jdbc.queryForObject("SELECT count(*) FROM (SELECT 1 FROM " + base + " WHERE " + f.where
            + " LIMIT " + TOPE_TOTAL + ") c", Long.class, f.args.toArray());
        List<Object> args = new ArrayList<>(f.args);
        args.add(tamano);
        args.add(desde);
        var filas = jdbc.queryForList(consulta + " WHERE " + f.where + " ORDER BY " + alias + ".id DESC LIMIT ? OFFSET ?",
            args.toArray());
        return new Pagina(filas, total == null ? 0 : total);
    }
}
