package oracle.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class EnlacesControllerTest {

    @Test
    void aceptaHttpYHttpsConHost() {
        assertThat(EnlacesController.normalizar("X", "http://10.95.1.16:9010/"))
                .isEqualTo("http://10.95.1.16:9010/");
        assertThat(EnlacesController.normalizar("X", "  https://ejemplo.pe/tablero  "))
                .isEqualTo("https://ejemplo.pe/tablero");
    }

    @Test
    void vaciaONulaQuedaSinEnlace() {
        assertThat(EnlacesController.normalizar("X", null)).isNull();
        assertThat(EnlacesController.normalizar("X", "   ")).isNull();
    }

    @Test
    void descartaEsquemasPeligrososYUrlsMalFormadas() {
        assertThat(EnlacesController.normalizar("X", "javascript:alert(1)")).isNull();
        assertThat(EnlacesController.normalizar("X", "data:text/html,hola")).isNull();
        assertThat(EnlacesController.normalizar("X", "file:///etc/passwd")).isNull();
        assertThat(EnlacesController.normalizar("X", "10.95.1.16:9010")).isNull();
        assertThat(EnlacesController.normalizar("X", "http://")).isNull();
        assertThat(EnlacesController.normalizar("X", "http://exa mple.pe")).isNull();
    }
}
