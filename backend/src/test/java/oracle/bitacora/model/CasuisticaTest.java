package oracle.bitacora.model;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class CasuisticaTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            Puertas en rojo en todas las puertas de AMR debido a que la base de datos se encontraba llena | Base de Datos | AMR | SERVIDOR_RED_DISCO
            Se detuvo el movimiento de los robots de AMR debido a que el disco var estaba lleno | Base de Datos | AMR | SERVIDOR_RED_DISCO
            Sin conexión a servidor 172.18.206.29 | Falla de Servidor | KISOFT | SERVIDOR_RED_DISCO
            No tenemos comunicación de SGT, las cubetas no se mueven afectando decanting | Caída de comunicación ADAPTO | IP6 | SERVIDOR_RED_DISCO
            La corrida de malla no liberó por completo los pedidos en PMM. Como consecuencia, no fue posible programar | Base de Datos | PMM | MALLA_PMM
            Pedidos Migraron sin campo ruta en WMS | Error en Liberación | IR-TRACK | PEDIDOS_NO_MIGRAN
            Órdenes no migran WMS | Interfaz WMS | PMM | PEDIDOS_NO_MIGRAN
            Retraso en la caida de pedidos desde MDW a IP6 (wave pick en estado -400 ) | Falla en interfaz | IP6 | PEDIDOS_NO_MIGRAN
            Se presento perdida de secuencia, pasando bultos vacios por el fillyng point. | Pérdida de secuencia AFRAME | IP6 | AFRAME
            La pantalla se quedó sin dirección, tal como se mostraba en el HMI. | Bultos no dispensaban | AFRAME | AFRAME
            Pocas ordenes en GTP para un picking fluido | Caída del order pull GTP | IP6 | GTP_ADAPTO_AMR
            """)
    void reconoceLaCausaDeFondo(String descripcion, String tipo, String sistema, Casuistica esperada) {
        assertThat(Casuistica.de(descripcion, tipo, sistema)).isEqualTo(esperada);
    }

    @Test
    void siLaDescripcionApuntaAVariasDecideElTipo() {
        assertThat(Casuistica.de("Lentitud en la migracion de bultos de Aframe", "Lentitud en la migración a IP6",
                "AFRAME")).isEqualTo(Casuistica.PEDIDOS_NO_MIGRAN);
        assertThat(Casuistica.de("Desvíos a errores en Aframe desde el Order Start", "Falla", "SGT"))
                .isEqualTo(Casuistica.AFRAME);
    }

    @Test
    void sinPistasEnElTextoUsaElSistemaYLuegoOtros() {
        assertThat(Casuistica.de("No enciende", "Falla", "AMR")).isEqualTo(Casuistica.GTP_ADAPTO_AMR);
        assertThat(Casuistica.de("Como consecuencia no hubo reparto", "x", "x")).isEqualTo(Casuistica.OTROS);
        assertThat(Casuistica.de(null, null, null)).isEqualTo(Casuistica.OTROS);
    }
}
