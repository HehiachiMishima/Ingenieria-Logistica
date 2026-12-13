package oracle.admin.repository;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import oracle.admin.response.EndpointMonitoreoResponse;
import oracle.admin.response.ResumenActividadResponse;
import oracle.admin.response.ResumenAuditoriaResponse;
import oracle.admin.response.ResumenMonitoreoResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Agregados de Monitoreo, Actividad y Auditoría. Monitoreo y Actividad leen los
 * resúmenes por hora (bitacora.peticiones_hora, bitacora.actividad_hora), nunca las
 * trazas: el costo depende de horas × APIs, no del volumen de peticiones.
 * Los totales comparan ventanas móviles (últimos N días vs los N anteriores); las series
 * van por hora (24 h) o por día en la zona del negocio.
 */
@Repository
public class ResumenObservabilidadRepository {
    private static final double PERCENTIL = 0.95;
    /** Horas por franja en los mapas de calor día × franja. */
    static final int HORAS_POR_FRANJA = 4;
    static final int SEMANAS_ADOPCION = 12;

    /** Peticiones de una ventana: {@code hasta} es el histograma acumulado del que sale el p95. */
    public record TotalesMonitoreo(long peticiones, long cliente, long servidor, long[] hasta) {
        public static final TotalesMonitoreo VACIO = new TotalesMonitoreo(0, 0, 0, new long[Histograma.BORDES.length]);
        public long errores() { return cliente + servidor; }
        public long p95() { return Histograma.percentil(peticiones, hasta, PERCENTIL); }
    }

    /** Usuarios distintos y acciones de una ventana. */
    public record TotalesActividad(long usuarios, long acciones) {
        public static final TotalesActividad VACIO = new TotalesActividad(0, 0);
    }

    /** Filtros opcionales por igualdad; los nombres de columna son constantes de este archivo. */
    private static final class Condiciones {
        final StringBuilder sql = new StringBuilder();
        final List<Object> args = new ArrayList<>();
        Condiciones igual(String columna, String valor) {
            if (valor != null && !valor.isBlank()) {
                sql.append(" AND ").append(columna).append(" = ?");
                args.add(valor.strip());
            }
            return this;
        }
        Object[] con(Object... antes) {
            List<Object> todos = new ArrayList<>(List.of(antes));
            todos.addAll(args);
            return todos.toArray();
        }
    }

    private static Condiciones porUsuario(String usuario) {
        return new Condiciones().igual("usuario", usuario);
    }

    private static Condiciones porUsuarioYRegistro(String usuario, String registro) {
        return porUsuario(usuario).igual("registro", registro);
    }

    private final JdbcTemplate jdbc;
    private final String zona;

    public ResumenObservabilidadRepository(JdbcTemplate jdbc,
                                           @Value("${app.zona-horaria:America/Lima}") String zona) {
        this.jdbc = jdbc;
        this.zona = zona;
    }

    // --- Monitoreo -------------------------------------------------------------------------

    /** Totales de los últimos {@code dias} (true) y de los anteriores (false); sin peticiones no hay entrada. */
    public Map<Boolean, TotalesMonitoreo> totalesMonitoreo(int dias) {
        Map<Boolean, TotalesMonitoreo> t = new HashMap<>();
        // Q: peticiones_hora_pkey (hora, …) por rango de hora.
        jdbc.query("""
            SELECT hora >= now() - make_interval(days => ?) AS actual, coalesce(sum(peticiones), 0) AS peticiones,
                   coalesce(sum(errores_cliente), 0) AS cliente, coalesce(sum(errores_servidor), 0) AS servidor, %s
            FROM bitacora.peticiones_hora
            WHERE hora >= now() - make_interval(days => ?)
            GROUP BY 1
            """.formatted(Histograma.sumas()),
            rs -> { t.put(rs.getBoolean("actual"), new TotalesMonitoreo(rs.getLong("peticiones"), rs.getLong("cliente"),
                    rs.getLong("servidor"), Histograma.leer(rs))); },
            dias, dias * 2);
        return t;
    }

    public List<ResumenMonitoreoResponse.Punto> serieMonitoreo(int dias) {
        return jdbc.query(serie(dias, "bitacora.peticiones_hora", "hora", """
                sum(peticiones) AS peticiones, sum(errores_cliente + errores_servidor) AS errores, %s
                """.formatted(Histograma.sumas()), ""),
            (rs, i) -> {
                long peticiones = rs.getLong("peticiones");
                return new ResumenMonitoreoResponse.Punto(rs.getString("etiqueta"), peticiones, rs.getLong("errores"),
                        Histograma.percentil(peticiones, Histograma.leer(rs), PERCENTIL));
            },
            parametrosSerie(dias));
    }

    public List<ResumenMonitoreoResponse.Celda> calorMonitoreo(int dias) {
        return jdbc.query("""
            SELECT extract(isodow FROM hora AT TIME ZONE ?)::int AS dia,
                   (extract(hour FROM hora AT TIME ZONE ?)::int / %1$d) * %1$d AS desde,
                   sum(peticiones) AS peticiones, %2$s
            FROM bitacora.peticiones_hora
            WHERE hora >= now() - make_interval(days => ?)
            GROUP BY 1, 2
            ORDER BY 1, 2
            """.formatted(HORAS_POR_FRANJA, Histograma.sumas()),
            (rs, i) -> {
                long peticiones = rs.getLong("peticiones");
                return new ResumenMonitoreoResponse.Celda(rs.getInt("dia"), rs.getInt("desde"), peticiones,
                        Histograma.percentil(peticiones, Histograma.leer(rs), PERCENTIL));
            },
            zona, zona, dias);
    }

    /** Una fila por API, sin orden. */
    public List<EndpointMonitoreoResponse> endpoints(int dias) {
        return jdbc.query("""
                SELECT metodo, ruta, sum(peticiones) AS peticiones,
                       sum(errores_cliente + errores_servidor) AS errores, max(duracion_max_ms) AS maxima, %s
                FROM bitacora.peticiones_hora
                WHERE hora >= now() - make_interval(days => ?)
                GROUP BY metodo, ruta
                """.formatted(Histograma.sumas()),
                (rs, i) -> {
                    long peticiones = rs.getLong("peticiones");
                    long errores = rs.getLong("errores");
                    double porcentaje = peticiones == 0 ? 0 : Math.round(1000.0 * errores / peticiones) / 10.0;
                    return new EndpointMonitoreoResponse(rs.getString("metodo"), rs.getString("ruta"), peticiones, errores,
                            porcentaje, Histograma.percentil(peticiones, Histograma.leer(rs), PERCENTIL),
                            rs.getLong("maxima"));
                }, dias);
    }

    // --- Actividad -------------------------------------------------------------------------

    /** Totales de los últimos {@code dias} (true) y de los anteriores (false); sin actividad no hay entrada. */
    public Map<Boolean, TotalesActividad> totalesActividad(int dias, String usuario) {
        var filtro = porUsuario(usuario);
        Map<Boolean, TotalesActividad> t = new HashMap<>();
        // Q: actividad_hora_pkey (hora, usuario, panel) por rango de hora.
        // Usuarios distintos en dos niveles (agrupar por usuario y contar filas): count(DISTINCT)
        // ordena y derramaba a disco con 30 días de un panel muy usado.
        jdbc.query("""
            SELECT actual, count(*) AS usuarios, coalesce(sum(acciones), 0) AS acciones
            FROM (
                SELECT hora >= now() - make_interval(days => ?) AS actual, usuario, sum(peticiones) AS acciones
                FROM bitacora.actividad_hora
                WHERE hora >= now() - make_interval(days => ?)%s
                GROUP BY 1, 2
            ) u
            GROUP BY actual
            """.formatted(filtro.sql), rs -> {
                t.put(rs.getBoolean("actual"), new TotalesActividad(rs.getLong("usuarios"), rs.getLong("acciones")));
            }, filtro.con(dias, dias * 2));
        return t;
    }

    public List<ResumenActividadResponse.Celda> calorActividad(int dias, String usuario) {
        var filtro = porUsuario(usuario);
        return jdbc.query("""
            SELECT extract(isodow FROM hora AT TIME ZONE ?)::int AS dia,
                   extract(hour FROM hora AT TIME ZONE ?)::int AS hora, sum(peticiones) AS acciones
            FROM bitacora.actividad_hora
            WHERE hora >= now() - make_interval(days => ?)%s
            GROUP BY 1, 2
            ORDER BY 1, 2
            """.formatted(filtro.sql),
            (rs, i) -> new ResumenActividadResponse.Celda(rs.getInt("dia"), rs.getInt("hora"), rs.getLong("acciones")),
            filtro.con(zona, zona, dias));
    }

    public List<ResumenActividadResponse.Panel> panelesActividad(int dias, String usuario) {
        var filtro = porUsuario(usuario);
        return jdbc.query("""
            SELECT panel, count(*) AS usuarios, sum(acciones) AS acciones
            FROM (
                SELECT panel, usuario, sum(peticiones) AS acciones
                FROM bitacora.actividad_hora
                WHERE hora >= now() - make_interval(days => ?)%s
                GROUP BY 1, 2
            ) u
            GROUP BY panel
            ORDER BY usuarios DESC, acciones DESC, panel
            """.formatted(filtro.sql),
            (rs, i) -> new ResumenActividadResponse.Panel(rs.getString("panel"), rs.getLong("usuarios"), rs.getLong("acciones")),
            filtro.con(dias));
    }

    public List<ResumenActividadResponse.Punto> serieActividad(int dias, String usuario) {
        var filtro = porUsuario(usuario);
        return dias == 1
            ? usuariosPorPeriodo("hour", "23 hours", "YYYY-MM-DD\"T\"HH24:00", filtro)
            : usuariosPorPeriodo("day", (dias - 1) + " days", "YYYY-MM-DD", filtro);
    }

    /** Adopción: usuarios distintos por semana (lunes a domingo), siempre las últimas 12. */
    public List<ResumenActividadResponse.Punto> semanasActividad(String usuario) {
        return usuariosPorPeriodo("week", (SEMANAS_ADOPCION - 1) + " weeks", "YYYY-MM-DD", porUsuario(usuario));
    }

    // --- Auditoría -------------------------------------------------------------------------

    /** Por resultado («Éxito», «Fallo», «Denegado»): eventos de los últimos {@code dias} y de los anteriores. */
    public Map<String, long[]> auditoriaPorResultado(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        Map<String, long[]> porResultado = new HashMap<>();
        // Q: auditoria_fecha (ocurrido_en, id) por rango.
        jdbc.query("""
            SELECT ocurrido_en >= now() - make_interval(days => ?) AS actual, resultado, count(*) AS total
            FROM bitacora.auditoria_eventos
            WHERE ocurrido_en >= now() - make_interval(days => ?)%s
            GROUP BY 1, 2
            """.formatted(filtro.sql), rs -> {
                long[] par = porResultado.computeIfAbsent(rs.getString("resultado"), k -> new long[2]);
                par[rs.getBoolean("actual") ? 0 : 1] = rs.getLong("total");
            }, filtro.con(dias, dias * 2));
        return porResultado;
    }

    /** Usuarios distintos con cambios aplicados. */
    public long personasAuditoria(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        Long personas = jdbc.queryForObject("""
            SELECT count(DISTINCT usuario) FROM bitacora.auditoria_eventos
            WHERE ocurrido_en >= now() - make_interval(days => ?) AND resultado = 'Éxito'%s
            """.formatted(filtro.sql), Long.class, filtro.con(dias));
        return personas == null ? 0 : personas;
    }

    public List<ResumenAuditoriaResponse.Punto> serieAuditoria(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        return jdbc.query(serie(dias, "bitacora.auditoria_eventos", "ocurrido_en", """
                count(*) FILTER (WHERE resultado = 'Éxito') AS exito,
                count(*) FILTER (WHERE resultado = 'Fallo') AS fallo,
                count(*) FILTER (WHERE resultado = 'Denegado') AS denegado
                """, filtro.sql.toString()),
            (rs, i) -> new ResumenAuditoriaResponse.Punto(rs.getString("etiqueta"), rs.getLong("exito"), rs.getLong("fallo"),
                    rs.getLong("denegado")),
            filtro.con(parametrosSerie(dias)));
    }

    public List<ResumenAuditoriaResponse.Conteo> entidadesAuditoria(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        return jdbc.query("""
            SELECT entidad AS nombre, count(*) AS total FROM bitacora.auditoria_eventos
            WHERE ocurrido_en >= now() - make_interval(days => ?) AND resultado = 'Éxito'%s
            GROUP BY entidad ORDER BY total DESC, entidad LIMIT 8
            """.formatted(filtro.sql), (rs, i) -> new ResumenAuditoriaResponse.Conteo(rs.getString("nombre"), rs.getLong("total")),
            filtro.con(dias));
    }

    public List<ResumenAuditoriaResponse.Conteo> denegadosPorUsuario(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        return jdbc.query("""
            SELECT coalesce(usuario, 'Anónimo') AS nombre, count(*) AS total FROM bitacora.auditoria_eventos
            WHERE ocurrido_en >= now() - make_interval(days => ?) AND resultado = 'Denegado'%s
            GROUP BY 1 ORDER BY total DESC, nombre LIMIT 3
            """.formatted(filtro.sql), (rs, i) -> new ResumenAuditoriaResponse.Conteo(rs.getString("nombre"), rs.getLong("total")),
            filtro.con(dias));
    }

    /** Todos los intentos (aplicados, fallidos y denegados) por día y hora: lo de fuera de horario es la alerta. */
    public List<ResumenAuditoriaResponse.Celda> calorAuditoria(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        return jdbc.query("""
            SELECT extract(isodow FROM ocurrido_en AT TIME ZONE ?)::int AS dia,
                   extract(hour FROM ocurrido_en AT TIME ZONE ?)::int AS hora, count(*) AS total
            FROM bitacora.auditoria_eventos
            WHERE ocurrido_en >= now() - make_interval(days => ?)%s
            GROUP BY 1, 2
            ORDER BY 1, 2
            """.formatted(filtro.sql),
            (rs, i) -> new ResumenAuditoriaResponse.Celda(rs.getInt("dia"), rs.getInt("hora"), rs.getLong("total")),
            filtro.con(zona, zona, dias));
    }

    /** Quién cambia qué: los 8 usuarios con más cambios aplicados × tipo de registro. */
    public List<ResumenAuditoriaResponse.CeldaMatriz> matrizAuditoria(int dias, String usuario, String registro) {
        var filtro = porUsuarioYRegistro(usuario, registro);
        return jdbc.query("""
            WITH top AS (
                SELECT usuario FROM bitacora.auditoria_eventos
                WHERE ocurrido_en >= now() - make_interval(days => ?) AND resultado = 'Éxito'
                  AND usuario IS NOT NULL%1$s
                GROUP BY usuario ORDER BY count(*) DESC, usuario LIMIT 8
            )
            SELECT usuario, entidad, count(*) AS total
            FROM bitacora.auditoria_eventos JOIN top USING (usuario)
            WHERE ocurrido_en >= now() - make_interval(days => ?) AND resultado = 'Éxito'%1$s
            GROUP BY 1, 2
            ORDER BY 1, 2
            """.formatted(filtro.sql),
            (rs, i) -> new ResumenAuditoriaResponse.CeldaMatriz(rs.getString("usuario"), rs.getString("entidad"), rs.getLong("total")),
            matrizParametros(filtro, dias));
    }

    // --- Series ----------------------------------------------------------------------------

    /**
     * Serie sin huecos: 24 horas (período de 1 día) o un punto por día en la zona del negocio,
     * con hoy incluido. Los nombres de tabla, columna y agregados son constantes de esta clase.
     */
    private static String serie(int dias, String tabla, String columna, String agregados, String filtro) {
        String unidad = dias == 1 ? "hour" : "day";
        String formato = dias == 1 ? "YYYY-MM-DD\"T\"HH24:00" : "YYYY-MM-DD";
        return """
            WITH p AS (
                SELECT generate_series(date_trunc('%1$s', now() AT TIME ZONE ?) - ?::interval,
                                       date_trunc('%1$s', now() AT TIME ZONE ?), interval '1 %1$s') AS periodo
            ), r AS (
                SELECT date_trunc('%1$s', %3$s AT TIME ZONE ?) AS periodo, %4$s
                FROM %2$s
                WHERE %3$s >= (SELECT min(periodo) FROM p) AT TIME ZONE ?%5$s
                GROUP BY 1
            )
            SELECT to_char(p.periodo, '%6$s') AS etiqueta, r.*
            FROM p LEFT JOIN r ON r.periodo = p.periodo
            ORDER BY p.periodo
            """.formatted(unidad, tabla, columna, agregados, filtro, formato);
    }

    /**
     * Usuarios distintos y acciones por hora, día o semana (zona del negocio), sin huecos.
     * Dos niveles (usuario por período y luego conteo) en lugar de count(DISTINCT).
     * La unidad y el formato son constantes de esta clase.
     */
    private List<ResumenActividadResponse.Punto> usuariosPorPeriodo(String unidad, String atras, String formato, Condiciones filtro) {
        return jdbc.query("""
            WITH p AS (
                SELECT generate_series(date_trunc('%1$s', now() AT TIME ZONE ?) - ?::interval,
                                       date_trunc('%1$s', now() AT TIME ZONE ?), interval '1 %1$s') AS periodo
            ), u AS (
                SELECT date_trunc('%1$s', hora AT TIME ZONE ?) AS periodo, usuario, sum(peticiones) AS acciones
                FROM bitacora.actividad_hora
                WHERE hora >= (SELECT min(periodo) FROM p) AT TIME ZONE ?%3$s
                GROUP BY 1, 2
            ), r AS (
                SELECT periodo, count(*) AS usuarios, sum(acciones) AS acciones FROM u GROUP BY periodo
            )
            SELECT to_char(p.periodo, '%2$s') AS etiqueta, coalesce(r.usuarios, 0) AS usuarios,
                   coalesce(r.acciones, 0) AS acciones
            FROM p LEFT JOIN r ON r.periodo = p.periodo
            ORDER BY p.periodo
            """.formatted(unidad, formato, filtro.sql),
            (rs, i) -> new ResumenActividadResponse.Punto(rs.getString("etiqueta"), rs.getLong("usuarios"), rs.getLong("acciones")),
            filtro.con(zona, atras, zona, zona, zona));
    }

    /** Los filtros aparecen dos veces (en el top y en el detalle). */
    private static Object[] matrizParametros(Condiciones filtro, int dias) {
        List<Object> args = new ArrayList<>();
        args.add(dias);
        args.addAll(filtro.args);
        args.add(dias);
        args.addAll(filtro.args);
        return args.toArray();
    }

    private Object[] parametrosSerie(int dias) {
        String atras = dias == 1 ? "23 hours" : (dias - 1) + " days";
        return new Object[] {zona, atras, zona, zona, zona};
    }
}
