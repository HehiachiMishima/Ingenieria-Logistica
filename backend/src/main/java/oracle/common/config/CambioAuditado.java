package oracle.common.config;

import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

/**
 * Puerto con el que una transacción avisa que aplicó un cambio, sin depender del módulo admin (que
 * lo implementa para Auditoría). Quien reconoce la petición deja aquí su evento como atributo; las
 * peticiones sin evento (lecturas, tareas programadas, pruebas) no registran nada.
 */
public interface CambioAuditado {

    /** Atributo de la petición que lleva el evento. */
    String CLAVE = CambioAuditado.class.getName();

    /** Registra el cambio dentro de la transacción en curso. */
    void registrar(Object resultado);

    /** Registra el cambio de la petición en curso, si es una de las que se auditan. */
    static void deLaPeticion(Object resultado) {
        var atributos = RequestContextHolder.getRequestAttributes();
        if (atributos != null
                && atributos.getAttribute(CLAVE, RequestAttributes.SCOPE_REQUEST) instanceof CambioAuditado cambio) {
            cambio.registrar(resultado);
        }
    }
}
