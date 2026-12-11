package oracle.bitacora.response;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import oracle.bitacora.model.Incidencia;
import org.junit.jupiter.api.Test;

class IncidenciaResponseTest {

    private static final Instant INICIO = Instant.parse("2026-11-10T14:00:00Z");
    private static final Instant REGISTRO = Instant.parse("2026-11-13T20:20:00Z");

    private static Incidencia incidencia(Instant registrado, Instant actualizado) {
        Incidencia i = new Incidencia();
        i.setCreadoEn(INICIO);
        i.setRegistradoEn(registrado);
        i.setActualizadoEn(actualizado);
        i.setCreadoPor(1L);
        i.setActualizadoPor(2L);
        return i;
    }

    @Test
    void recienRegistradaNoEstaModificadaAunqueOcurrieraDiasAntes() {
        Incidencia i = incidencia(REGISTRO, REGISTRO);
        assertThat(IncidenciaResponse.modificada(i)).isFalse();
        IncidenciaResponse r = IncidenciaResponse.of(i, null, null, null, null, null);
        assertThat(r.registradoEn()).isEqualTo(REGISTRO);
        assertThat(r.modificadoPor()).isNull();
        assertThat(r.modificadoEn()).isNull();
    }

    @Test
    void editadaDespuesDelRegistroMuestraQuienYCuando() {
        Instant edicion = REGISTRO.plusSeconds(3600);
        IncidenciaResponse r = IncidenciaResponse.of(incidencia(REGISTRO, edicion), null, null, null, null, null);
        assertThat(r.modificadoPor()).isEqualTo(2L);
        assertThat(r.modificadoEn()).isEqualTo(edicion);
        assertThat(r.version()).isEqualTo(edicion);
    }

    @Test
    void sinRegistroConocidoSeComparaConElInicio() {
        assertThat(IncidenciaResponse.modificada(incidencia(null, INICIO))).isFalse();
        assertThat(IncidenciaResponse.modificada(incidencia(null, INICIO.plusSeconds(60)))).isTrue();
    }
}
