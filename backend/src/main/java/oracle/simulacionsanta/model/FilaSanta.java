package oracle.simulacionsanta.model;

/**
 * Una fila válida del Excel de Santa Anita: una paleta, todavía sin guardar.
 *
 * @param orden número de fila en el Excel (1 = primera)
 */
public record FilaSanta(
    int orden, String ruta, String local, int cluster, int envio1, int envio2, int envio3) {}
