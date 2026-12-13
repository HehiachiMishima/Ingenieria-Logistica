package oracle.admin.repository;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class HistogramaTest {

    @Test
    void elPercentilInterpolaDentroDelIntervalo() {
        long[] hasta = {10, 50, 80, 90, 100, 100, 100, 100, 100};
        assertThat(Histograma.percentil(100, hasta, 0.95)).isEqualTo(400);
        assertThat(Histograma.percentil(0, new long[9], 0.95)).isZero();
        assertThat(Histograma.percentil(5, new long[9], 0.95)).isEqualTo(5000);
    }
}
