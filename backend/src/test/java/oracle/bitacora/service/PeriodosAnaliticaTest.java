package oracle.bitacora.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Map;
import oracle.bitacora.model.Casuistica;
import oracle.bitacora.model.FiltroIncidencia;
import oracle.bitacora.response.AnaliticaBitacoraResponse.Causa;
import oracle.bitacora.response.AnaliticaBitacoraResponse.Causas;
import oracle.bitacora.response.AnaliticaBitacoraResponse.MesTotal;
import org.junit.jupiter.api.Test;

class PeriodosAnaliticaTest {

    private static final LocalDate HOY = LocalDate.of(2026, 12, 21);

    private static PeriodosAnalitica periodos(String desde, String hasta) {
        return new PeriodosAnalitica(new FiltroIncidencia(7L, null, null, null, null,
                desde == null ? null : LocalDate.parse(desde), hasta == null ? null : LocalDate.parse(hasta),
                null, null), HOY);
    }

    @Test
    void conUnMesElegidoMuestraSeisMesesYMarcaElSuyo() {
        PeriodosAnalitica p = periodos("2026-12-01", "2026-12-31");

        // No se cuenta mas alla de hoy y el centro del filtro se conserva.
        assertThat(p.deLosMeses()).isEqualTo(new FiltroIncidencia(7L, null, null, null, null,
                LocalDate.of(2026, 7, 1), HOY, null, null));
        assertThat(p.tendencia(Map.of(YearMonth.of(2026, 10), 21L, YearMonth.of(2026, 12), 8L)).meses())
                .containsExactly(new MesTotal("2026-07", 0, false), new MesTotal("2026-08", 0, false),
                        new MesTotal("2026-09", 0, false), new MesTotal("2026-10", 21, false),
                        new MesTotal("2026-11", 0, false), new MesTotal("2026-12", 8, true));
    }

    @Test
    void comparaConLosCincoMesesAnterioresAlInicio() {
        FiltroIncidencia anterior = periodos("2026-02-10", "2026-03-05").anterior();

        assertThat(anterior.desde()).isEqualTo(LocalDate.of(2025, 9, 1));
        assertThat(anterior.hasta()).isEqualTo(LocalDate.of(2026, 1, 31));
        assertThat(anterior.centro()).isEqualTo(7L);
    }

    @Test
    void sinFechasSonLosUltimosSeisMesesYNoCompara() {
        PeriodosAnalitica p = periodos(null, null);

        assertThat(p.deLosMeses().desde()).isEqualTo(LocalDate.of(2026, 7, 1));
        assertThat(p.anterior()).isNull();
        assertThat(p.tendencia(Map.of()).meses()).hasSize(6).allMatch(MesTotal::elegido);
        assertThat(p.causas(Map.of(Casuistica.AFRAME, 3L), Map.of()).anteriorDesde()).isNull();
    }

    @Test
    void unRangoLargoMuestraTodosSusMesesHastaDoce() {
        assertThat(periodos("2026-03-15", "2026-11-30").tendencia(Map.of()).meses()).hasSize(9)
                .first().isEqualTo(new MesTotal("2026-03", 0, true));
        assertThat(periodos("2024-01-01", "2026-11-30").tendencia(Map.of()).meses()).hasSize(12);
    }

    @Test
    void ordenaLasCausasYDejaOtrosAlFinal() {
        Causas causas = periodos("2026-12-01", null).causas(
                Map.of(Casuistica.OTROS, 9L, Casuistica.PEDIDOS_NO_MIGRAN, 2L, Casuistica.SERVIDOR_RED_DISCO, 5L),
                Map.of(Casuistica.AFRAME, 3L));

        assertThat(causas.total()).isEqualTo(16);
        assertThat(causas.totalAnterior()).isEqualTo(3);
        assertThat(causas.anteriorDesde()).isEqualTo("2026-07");
        assertThat(causas.anteriorHasta()).isEqualTo("2026-11");
        assertThat(causas.detalle()).containsExactly(
                new Causa(Casuistica.SERVIDOR_RED_DISCO, 5, 0), new Causa(Casuistica.PEDIDOS_NO_MIGRAN, 2, 0),
                new Causa(Casuistica.AFRAME, 0, 3), new Causa(Casuistica.OTROS, 9, 0));
    }
}
