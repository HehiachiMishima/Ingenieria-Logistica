package oracle.common.config;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Puerto con el que el filtro de entrada entrega el resultado de cada petición sin depender del
 * módulo admin (que lo implementa para Monitoreo, Actividad y Auditoría).
 */
public interface TrazaPeticiones {

    /** La petición terminó con {@code estado} tras {@code ms} milisegundos. */
    void completar(HttpServletRequest peticion, int estado, long ms, String correlacion);
}
