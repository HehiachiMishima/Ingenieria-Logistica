package oracle.bitacora.model;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Causa de fondo de una incidencia, deducida de su descripcion, su tipo y su
 * sistema. No es el tipo del catalogo: «Base de Datos» puede ser un disco lleno
 * (servidor) o la corrida de la malla.
 *
 * El orden de las constantes es la prioridad cuando el texto apunta a varias.
 */
public enum Casuistica {

    SERVIDOR_RED_DISCO("\\bservidor|\\bmicroservicio|\\bdiscos?\\b"
            + "|\\b(sin|error de|falla de|perdida de|perdio la) conexion|comunicacion|\\bred\\b|\\bvpn\\b"
            + "|base de datos (se encontraba |estaba )?llena|\\bcaida en base de datos"),
    MALLA_PMM("\\bmallas?\\b"),
    AFRAME("\\ba-?frame\\b|\\bdispens|\\bwamas\\b|perdida de secuencia"),
    GTP_ADAPTO_AMR("\\bgtp\\b|\\badapto\\b|\\bamr\\b|\\bcubetas?\\b|\\border (pool|pull|start)\\b"),
    PEDIDOS_NO_MIGRAN("\\bmigr|\\binterfaz\\b|sin (campo )?ruta|sin orden cross|\\bno (llega|pasa|transmit)"
            + "|\\btransmision|caida de (los )?pedidos|\\btsc\\b|\\bod del dia\\b|error en liberacion|\\btpro\\b"),
    /** Nada del texto alcanza para saberlo. */
    OTROS("(?!)");

    private static final Pattern TILDES = Pattern.compile("\\p{M}");

    private final Pattern palabras;

    Casuistica(String palabras) {
        this.palabras = Pattern.compile(palabras);
    }

    /**
     * Manda la descripcion; si apunta a varias causas decide el tipo, y si no dice
     * nada se usan el tipo y luego el sistema. Una caida de servidor, red o disco
     * gana siempre: es la causa aunque el texto nombre al equipo que se detuvo.
     */
    public static Casuistica de(String descripcion, String tipo, String sistema) {
        List<Casuistica> porTexto = enTexto(descripcion);
        if (porTexto.size() == 1 || porTexto.contains(SERVIDOR_RED_DISCO)) {
            return porTexto.get(0);
        }
        List<Casuistica> porTipo = enTexto(tipo);
        if (!porTexto.isEmpty()) {
            return porTexto.stream().filter(porTipo::contains).findFirst().orElse(porTexto.get(0));
        }
        if (!porTipo.isEmpty()) {
            return porTipo.get(0);
        }
        return enTexto(sistema).stream().findFirst().orElse(OTROS);
    }

    /** Causas que menciona el texto, por prioridad; sin distinguir tildes ni mayusculas. */
    private static List<Casuistica> enTexto(String texto) {
        if (texto == null || texto.isBlank()) {
            return List.of();
        }
        String normal = TILDES.matcher(Normalizer.normalize(texto, Normalizer.Form.NFD)).replaceAll("")
                .toLowerCase(Locale.ROOT);
        return Arrays.stream(values()).filter(c -> c.palabras.matcher(normal).find()).toList();
    }
}
