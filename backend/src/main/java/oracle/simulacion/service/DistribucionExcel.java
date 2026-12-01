package oracle.simulacion.service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.RoundingMode;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import oracle.simulacion.response.DistribucionResponse;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ClientAnchor;
import org.apache.poi.ss.usermodel.Color;
import org.apache.poi.ss.usermodel.ConditionalFormattingThreshold;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.PageMargin;
import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.util.Units;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFColorScaleFormatting;
import org.apache.poi.xssf.usermodel.XSSFConditionalFormattingRule;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFSheetConditionalFormatting;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Hoja «Distribución» igual al PDF (la página de reporte): encabezado de Farmacias Peruanas, banda
 * de la marca ATLAS (línea roja, isotipo y wordmark como en el login, línea dorada), indicadores,
 * leyenda y un bloque por cluster con todos los chutes en columnas (buff en rojo, bloqueados con la
 * cinta amarilla y negra y su columna en amarillo suave, fuera de servicio angostos en gris).
 * Cada chute ocupa tres columnas (tipo · días · bultos) para que la ficha de cada ruta se arme con
 * celdas, cada pieza con su fondo como en el PDF: arriba las pastillas del tipo y de los días y los
 * bultos sobre su tono kraft; al medio el grupo en su cuadro de color y el número de ruta; abajo, si
 * el cluster tiene nombres, la banda azul marino del nombre. Entre ficha y ficha, una fila angosta de
 * respiro. Debajo, los bultos de cada día con una escala de color y los operarios. Lista para
 * imprimir: A3 horizontal, al ancho de una página.
 */
final class DistribucionExcel {

  private static final ZoneId ZONA = ZoneId.of("America/Lima");
  private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
  /** Alto del logo de Farmacias Peruanas y de la marca ATLAS (px a 96 ppp). */
  private static final int ALTO_FP = 66;
  private static final int ALTO_MARCA = 54;

  // Paleta Atlas / Farmacias Peruanas (la misma del PDF).
  static final String NAVY = "0B1F3A";
  static final String NAVY_2 = "13294B";
  static final String ROJO = "E11D2E";
  static final String ORO = "F7C400";
  static final String AZUL = "1D63ED";
  static final String AMBAR = "B45309";
  static final String TINTA = "0F172A";
  /** Tipo B2C: pastilla verde con letra blanca. La B2B va en ORO con letra NAVY. */
  static final String VERDE = "15803D";
  /** Banda del nombre de la ruta: el azul marino de su pestaña en la planilla. */
  static final String NOMBRE_RUTA = NAVY_2;
  /** Bultos: texto café sobre el tono kraft de la caja, como en el PDF. */
  static final String CAFE = "7A4A1C";
  static final String CAFE_SUAVE = "F6ECDF";
  private static final String KRAFT = "C8894A";
  private static final String ROJO_SUAVE = "FFF4F5";
  private static final String GRIS = "64748B";
  /** Cuadro del grupo sin color y banda de la ruta sin nombre (con «—»). */
  static final String GRIS_CLARO = "94A3B8";
  private static final String SUPERFICIE = "F5F7FB";
  private static final String BORDE = "D5DDE8";
  /** Marco de cada ficha, en sus cuatro lados: el azul pizarra de la planilla. */
  static final String MARCO = "5B6F8F";
  /** Línea fina entre las piezas de una ficha. */
  private static final String BORDE_FICHA = "E2E8F0";
  private static final String BLANCO = "FFFFFF";
  /** Alto (pt) de las filas de una ficha: pastillas, grupo y número, y banda del nombre. */
  static final float ALTO_DATOS = 14;
  static final float ALTO_RUTA = 17;
  static final float ALTO_NOMBRE = 12;
  /** Alto (pt) de la fila de respiro entre fichas. */
  static final float ALTO_RESPIRO = 4;
  /** Ancho (caracteres) de las tres columnas de un chute: tipo, días y bultos (18 en total). */
  private static final double ANCHO_TIPO = 4.4;
  private static final double ANCHO_DIAS = 5.8;
  private static final double ANCHO_BULTOS = 7.8;
  /**
   * Caracteres del nombre que caben en su banda (Arial 8 negrita, en mayúsculas); más, con «…» como
   * el PDF. Si aun así no cabe (Excel de Windows dibuja las columnas más angostas), Excel reduce la
   * letra.
   */
  static final int NOMBRE_EN_FICHA = 20;
  private static final String BLOQ = "E2E8F0";
  /** Cinta de peligro de un chute bloqueado (solo a mano): rayas negras sobre ámbar. */
  static final String CINTA_AMBAR = "FACC15";
  static final String CINTA_NEGRO = "111827";
  /** Columna de un chute bloqueado (fichas, bultos y operarios): amarillo suave, se distingue de un vistazo. */
  static final String COLUMNA_BLOQUEADA = "FEF9C3";
  private static final String NAVY_SUAVE = "E8EDF4";
  private static final String GUION = "CBD5E1";

  /** Imágenes del encabezado; cualquiera puede faltar (null). */
  record Marcas(byte[] fp, byte[] atlas) {
    static final Marcas NINGUNA = new Marcas(null, null);
  }

  /** Bordes de una celda: null = sin borde. */
  private record Bordes(Linea arriba, Linea abajo, Linea izquierda, Linea derecha) {
    static final Bordes NINGUNO = new Bordes(null, null, null, null);

    static Bordes todos(Linea l) {
      return new Bordes(l, l, l, l);
    }
  }

  private record Linea(BorderStyle estilo, String color) {}

  private static final Linea MARCO_FICHA = new Linea(BorderStyle.MEDIUM, MARCO);
  private static final Linea INTERIOR = new Linea(BorderStyle.THIN, BORDE_FICHA);
  private static final Linea FINA = new Linea(BorderStyle.THIN, BORDE);

  private final DistribucionResponse d;
  private final XSSFWorkbook libro;
  private final XSSFSheet hoja;
  /** Última columna lógica: 0 es la de rótulos y la i + 1, el chute i. */
  private final int ultima;
  /** Primera y última columna de la hoja de cada columna lógica (un chute ocupa tres, salvo fuera de servicio). */
  private final int[] desdeCol;
  private final int[] hastaCol;
  /** Última columna de la hoja. */
  private final int ultimaCol;
  private final Map<String, XSSFCellStyle> estilos = new HashMap<>();
  private final Map<String, XSSFFont> fuentes = new HashMap<>();

  private DistribucionExcel(DistribucionResponse d, XSSFWorkbook libro) {
    this.d = d;
    this.libro = libro;
    this.hoja = libro.createSheet("Distribución");
    int n = d.chutes().size();
    this.ultima = Math.max(1, n);
    this.desdeCol = new int[n + 1];
    this.hastaCol = new int[n + 1];
    int col = 1;
    for (int i = 0; i < n; i++) {
      int ancho = d.chutes().get(i).bloqueado() ? 1 : 3;
      desdeCol[i + 1] = col;
      hastaCol[i + 1] = col + ancho - 1;
      col += ancho;
    }
    this.ultimaCol = Math.max(1, col - 1);
  }

  /** El libro con la hoja «Distribución» y las marcas que haya. */
  static byte[] escribir(DistribucionResponse d, Marcas marcas) {
    try (XSSFWorkbook libro = new XSSFWorkbook();
        ByteArrayOutputStream salida = new ByteArrayOutputStream()) {
      new DistribucionExcel(d, libro).hoja(marcas == null ? Marcas.NINGUNA : marcas);
      libro.write(salida);
      return salida.toByteArray();
    } catch (IOException error) {
      throw new UncheckedIOException("No se pudo generar el Excel de la simulación.", error);
    }
  }

  /** «CHUTE 15» aunque el catálogo lo guarde como «15». */
  static String etiquetaChute(String nombre) {
    String limpio = nombre == null ? "" : nombre.trim();
    return limpio.toUpperCase(Locale.ROOT).startsWith("CHUTE") ? limpio.toUpperCase(Locale.ROOT) : "CHUTE " + limpio;
  }

  /** Color de la frecuencia: diaria en tinta, L-X-V en azul, M-J-S en ámbar (pastilla y número de ruta). */
  static String colorFrecuencia(String frecuencia) {
    return switch (frecuencia) {
      case SimulacionReporte.LXV -> AZUL;
      case SimulacionReporte.MJS -> AMBAR;
      default -> TINTA;
    };
  }

  /** Días de la ficha, como en la planilla: Diaria, L-X-V o M-J-S. */
  static String diasFrecuencia(String frecuencia) {
    return switch (frecuencia) {
      case SimulacionReporte.LXV -> "L-X-V";
      case SimulacionReporte.MJS -> "M-J-S";
      default -> "Diaria";
    };
  }

  /** Fondo de la pastilla del tipo: verde la B2C, dorado la B2B. */
  static String fondoTipo(String tipo) {
    return "B2B".equals(tipo) ? ORO : VERDE;
  }

  /** Letra de la pastilla del tipo: blanca sobre el verde; azul marino sobre el dorado. */
  static String letraTipo(String tipo) {
    return "B2B".equals(tipo) ? NAVY : BLANCO;
  }

  /** Bultos de la ficha: redondeados hacia arriba, con separador de miles. */
  static String bultos(DistribucionResponse.Ruta r) {
    return String.format(Locale.US, "%,d", r.bultos().setScale(0, RoundingMode.CEILING).longValue());
  }

  /** El nombre como cabe en su banda: hasta {@link #NOMBRE_EN_FICHA} caracteres o recortado con «…». */
  static String nombreEnFicha(String nombre) {
    String n = nombre.strip();
    return n.length() <= NOMBRE_EN_FICHA ? n : n.substring(0, NOMBRE_EN_FICHA - 1).stripTrailing() + "…";
  }

  private static boolean tieneNombre(DistribucionResponse.Ruta r) {
    return r.nombre() != null && !r.nombre().isBlank();
  }

  private static boolean tieneTipo(DistribucionResponse.Ruta r) {
    return r.tipo() != null && !r.tipo().isBlank();
  }

  /** Primera columna de la hoja de una columna lógica (más allá de los chutes, columnas sueltas). */
  private int desde(int logica) {
    return logica < desdeCol.length ? desdeCol[logica] : ultimaCol + logica - (desdeCol.length - 1);
  }

  /** Última columna de la hoja de una columna lógica. */
  private int hasta(int logica) {
    return logica < hastaCol.length ? hastaCol[logica] : ultimaCol + logica - (hastaCol.length - 1);
  }

  private void hoja(Marcas marcas) {
    hoja.setDisplayGridlines(false);
    hoja.setZoom(90);
    hoja.setColumnWidth(0, 19 * 256);
    for (int i = 0; i < d.chutes().size(); i++) {
      int col = desdeCol[i + 1];
      if (d.chutes().get(i).bloqueado()) {
        hoja.setColumnWidth(col, 5 * 256);
      } else {
        // 18 caracteres por chute, como antes: «Diaria» y «12,345» caben con holgura también en Excel
        // de Windows, que dibuja la columna más angosta.
        hoja.setColumnWidth(col, (int) Math.round(ANCHO_TIPO * 256));
        hoja.setColumnWidth(col + 1, (int) Math.round(ANCHO_DIAS * 256));
        hoja.setColumnWidth(col + 2, (int) Math.round(ANCHO_BULTOS * 256));
      }
    }
    int r = encabezado(marcas);
    r = indicadores(r);
    r = leyenda(r);
    if (d.clusters().isEmpty()) {
      celda(fila(r, 20), 0, "El registro no tiene rutas para mostrar.",
          estilo(null, fuente(10, false, GRIS), HorizontalAlignment.LEFT, Bordes.NINGUNO, false, false));
      r += 2;
    }
    for (DistribucionResponse.Cluster c : d.clusters()) {
      r = bloque(r, c) + 1;
    }
    nota(r);
    impresion();
  }

  // ---------------- Encabezado: logo, título y banda ATLAS ----------------

  private int encabezado(Marcas marcas) {
    fila(0, 22);
    fila(1, 26);
    fila(2, 18);
    if (marcas.fp() != null) {
      imagen(marcas.fp(), Workbook.PICTURE_TYPE_JPEG, 0, 4, 12, ALTO_FP);
    }
    XSSFCellStyle titulo = estilo(null, fuente(20, true, NAVY), HorizontalAlignment.LEFT, Bordes.NINGUNO, false, false);
    XSSFCellStyle sub = estilo(null, fuente(10, false, GRIS), HorizontalAlignment.LEFT, Bordes.NINGUNO, false, false);
    celda(fila(0, 22), desde(2), "DISTRIBUCIÓN DE RUTAS POR CLUSTER Y CHUTE", titulo);
    unir(0, 1, desde(2), hasta(Math.max(2, ultima)));
    String generado = d.generado() == null ? "" : "Generado " + FECHA.format(d.generado().atZone(ZONA));
    // La fecha va a la derecha de la banda; si hay muy pocos chutes no cabe y sigue al subtítulo.
    boolean fechaEnBanda = ultima >= 6;
    celda(fila(2, 18), desde(2),
        d.registro() + "  ·  " + d.clusters().size() + " cluster(s)  ·  " + d.chutes().size()
            + " chutes  ·  Diarias, L-X-V y M-J-S en un solo bloque por cluster"
            + (fechaEnBanda || generado.isEmpty() ? "" : "  ·  " + generado),
        sub);
    unir(2, 2, desde(2), hasta(Math.max(2, ultima)));

    // Banda ATLAS de borde a borde: línea roja arriba, marca (isotipo + wordmark + subtítulo) y
    // fecha, línea dorada abajo.
    fila(3, 8);
    Row banda = fila(4, 52);
    XSSFCellStyle franja = estilo(null, fuente(9, false, GRIS), HorizontalAlignment.RIGHT,
        new Bordes(new Linea(BorderStyle.THICK, ROJO), new Linea(BorderStyle.THICK, ORO), null, null), false, false);
    for (int c = 0; c <= ultimaCol; c++) {
      celda(banda, c, null, franja);
    }
    if (marcas.atlas() != null) {
      imagen(marcas.atlas(), Workbook.PICTURE_TYPE_PNG, 4, 6, 10, ALTO_MARCA);
    }
    if (fechaEnBanda) {
      int desdeFecha = desde(Math.max(4, ultima - 6));
      celda(banda, desdeFecha, generado, franja);
      unir(4, 4, desdeFecha, ultimaCol);
    }
    return 6;
  }

  /**
   * Imagen desde la columna 0 de {@code fila} (desplazada dx, dy px) con el alto pedido y su
   * proporción. El ancla se calcula aquí: en POI 5, {@code Picture.resize(escala)} escala el ancla
   * actual, no la imagen. Una imagen ilegible no se dibuja.
   */
  private void imagen(byte[] datos, int tipo, int fila, int dx, int dy, int alto) {
    int[] tamano = tamano(datos);
    if (tamano == null) {
      return;
    }
    int ancho = Math.round((float) alto * tamano[0] / tamano[1]);
    int col = 0;
    float x = dx + ancho;
    while (x > hoja.getColumnWidthInPixels(col)) {
      x -= hoja.getColumnWidthInPixels(col++);
    }
    int r = fila;
    float y = dy + alto;
    while (y > altoEnPixeles(r)) {
      y -= altoEnPixeles(r++);
    }
    XSSFClientAnchor ancla =
        new XSSFClientAnchor(
            Units.pixelToEMU(dx), Units.pixelToEMU(dy), Units.pixelToEMU(Math.round(x)), Units.pixelToEMU(Math.round(y)),
            0, fila, col, r);
    ancla.setAnchorType(ClientAnchor.AnchorType.MOVE_DONT_RESIZE);
    var imagen = hoja.createDrawingPatriarch().createPicture(ancla, libro.addPicture(datos, tipo));
    // Excel ubica la imagen por el ancla; Numbers y Vista Rápida, por la posición absoluta del
    // xfrm, que POI deja relativa a la celda: se corrige para que se vea igual en todos.
    double arriba = 0;
    for (int k = 0; k < fila; k++) {
      arriba += altoEnPixeles(k);
    }
    imagen.getCTPicture().getSpPr().getXfrm().getOff().setY(Units.pixelToEMU((int) Math.round(arriba) + dy));
  }

  private float altoEnPixeles(int r) {
    Row f = hoja.getRow(r);
    return (f == null ? hoja.getDefaultRowHeightInPoints() : f.getHeightInPoints()) * 96 / 72;
  }

  /** Ancho y alto en píxeles de un PNG o JPEG, leídos de su cabecera (sin decodificar); null si no se reconoce. */
  static int[] tamano(byte[] b) {
    if (b.length > 24 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
      return new int[] {entero(b, 16), entero(b, 20)};
    }
    if (b.length > 4 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8) {
      int i = 2;
      while (i + 9 < b.length) {
        if ((b[i] & 0xFF) != 0xFF) {
          i++;
          continue;
        }
        int marca = b[i + 1] & 0xFF;
        if (marca == 0xFF) {
          i++;
          continue;
        }
        int largo = ((b[i + 2] & 0xFF) << 8) | (b[i + 3] & 0xFF);
        // SOF0..SOF15 (salvo DHT, JPG y DAC) traen alto y ancho.
        if (marca >= 0xC0 && marca <= 0xCF && marca != 0xC4 && marca != 0xC8 && marca != 0xCC) {
          int alto = ((b[i + 5] & 0xFF) << 8) | (b[i + 6] & 0xFF);
          int ancho = ((b[i + 7] & 0xFF) << 8) | (b[i + 8] & 0xFF);
          return ancho > 0 && alto > 0 ? new int[] {ancho, alto} : null;
        }
        i += 2 + largo;
      }
    }
    return null;
  }

  private static int entero(byte[] b, int i) {
    return ((b[i] & 0xFF) << 24) | ((b[i + 1] & 0xFF) << 16) | ((b[i + 2] & 0xFF) << 8) | (b[i + 3] & 0xFF);
  }

  // ---------------- Indicadores ----------------

  private int indicadores(int r) {
    DistribucionResponse.Totales t = d.totales();
    Object[][] kpis = {
      {"CLUSTERS", t.clusters(), NAVY},
      {"RUTAS", t.rutas(), NAVY},
      {"CHUTES EN USO", t.chutesEnUso(), NAVY},
      {"BULTOS L-X-V", t.bultosLxv(), AZUL},
      {"BULTOS M-J-S", t.bultosMjs(), AMBAR},
    };
    Row etiquetas = fila(r, 16);
    Row cifras = fila(r + 1, 30);
    int col = 0;
    for (Object[] k : kpis) {
      // El primero ocupa la columna de rótulos y un chute; los demás, dos chutes.
      int hastaLogica = col == 0 ? 1 : col + 1;
      int desdeHoja = col == 0 ? 0 : desde(col);
      int hastaHoja = hasta(hastaLogica);
      String hex = (String) k[2];
      XSSFCellStyle e = estilo(SUPERFICIE, fuente(8, true, GRIS), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
      XSSFCellStyle n = estilo(SUPERFICIE, fuente(18, true, hex), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
      n.setDataFormat(libro.createDataFormat().getFormat("#,##0"));
      for (int c = desdeHoja; c <= hastaHoja; c++) {
        celda(etiquetas, c, null, e);
        celda(cifras, c, null, n);
      }
      celda(etiquetas, desdeHoja, k[0], e);
      celda(cifras, desdeHoja, k[1], n);
      unir(r, r, desdeHoja, hastaHoja);
      unir(r + 1, r + 1, desdeHoja, hastaHoja);
      col = hastaLogica + 2;
    }
    return r + 3;
  }

  // ---------------- Leyenda ----------------

  private int leyenda(int r) {
    XSSFRichTextString t = new XSSFRichTextString();
    t.append("Ficha de cada ruta (enmarcada):   arriba  tipo ", fuente(9, true, GRIS));
    t.append("B2C", fuente(9, true, VERDE));
    t.append(" ", fuente(9, false, GRIS));
    t.append("B2B", fuente(9, true, NAVY));
    t.append("  ·  días ", fuente(9, false, GRIS));
    t.append("Diaria", fuente(9, true, TINTA));
    t.append(" (sale los dos días) ", fuente(9, false, GRIS));
    t.append("L-X-V", fuente(9, true, AZUL));
    t.append(" ", fuente(9, false, GRIS));
    t.append("M-J-S", fuente(9, true, AMBAR));
    t.append("  ·  ", fuente(9, false, GRIS));
    t.append("■", fuente(9, true, KRAFT));
    t.append(" bultos", fuente(9, true, CAFE));
    t.append("   al medio  ", fuente(9, true, GRIS));
    t.append("grupo (sobre su color) y número de ruta con el color de su frecuencia", fuente(9, false, GRIS));
    t.append("   abajo  ", fuente(9, true, GRIS));
    t.append("nombre de la ruta", fuente(9, false, GRIS));
    t.append(
        "      Cabecera roja = chute con buff   ·   Cinta amarilla y negra y columna amarilla = chute bloqueado: el balanceo"
            + " automático no lo usa (rutas puestas a mano)   ·   Columna gris = fuera de servicio",
        fuente(9, false, GRIS));
    celda(fila(r, 18), 0, t, estilo(null, fuente(9, false, GRIS), HorizontalAlignment.LEFT, Bordes.NINGUNO, false, false));
    unir(r, r, 0, ultimaCol);
    return r + 2;
  }

  // ---------------- Bloque de un cluster ----------------

  private int bloque(int r, DistribucionResponse.Cluster c) {
    Map<Long, DistribucionResponse.Celda> celdas = new HashMap<>();
    c.celdas().forEach((x) -> celdas.put(x.chuteId(), x));

    // Cabecera: nombre del cluster y los chutes (cada uno unido sobre sus tres columnas).
    Row cab = fila(r, 20);
    celda(cab, 0, c.nombre(),
        estilo(NAVY, fuente(14, true, BLANCO), HorizontalAlignment.CENTER, Bordes.todos(new Linea(BorderStyle.THIN, NAVY_2)), false, false));
    for (int i = 0; i < d.chutes().size(); i++) {
      DistribucionResponse.Chute ch = d.chutes().get(i);
      String texto = ch.bloqueado() ? "FUERA" : etiquetaChute(ch.nombre()) + (ch.manual() ? " · BLOQUEADO" : "");
      XSSFCellStyle s = ch.bloqueado()
          ? estilo(GUION, fuente(7, true, GRIS), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false)
          : ch.manual()
              ? cinta()
              : ch.buff()
                  ? estilo(ROJO, fuente(8, true, BLANCO), HorizontalAlignment.CENTER, Bordes.todos(new Linea(BorderStyle.THIN, "B4121F")), false, false)
                  : estilo(NAVY, fuente(8, true, BLANCO), HorizontalAlignment.CENTER, Bordes.todos(new Linea(BorderStyle.THIN, NAVY_2)), false, false);
      for (int col = desdeCol[i + 1]; col <= hastaCol[i + 1]; col++) {
        celda(cab, col, col == desdeCol[i + 1] ? texto : null, s);
      }
      unir(r, r, desdeCol[i + 1], hastaCol[i + 1]);
    }

    // Filas de las fichas: dos por ficha (tres con nombres en el cluster: todas las fichas miden lo
    // mismo) y, entre ficha y ficha, una angosta de respiro: cada marco se ve aparte.
    boolean conNombres = c.celdas().stream().flatMap((x) -> x.rutas().stream()).anyMatch(DistribucionExcel::tieneNombre);
    int lineas = conNombres ? 3 : 2;
    int alto = Math.max(1, c.celdas().stream().mapToInt((x) -> x.rutas().size()).max().orElse(1));
    int primera = r + 1;
    int paso = lineas + 1;
    int fin = primera + alto * paso - 2;
    for (int k = 0; k < alto; k++) {
      int f0 = primera + k * paso;
      fila(f0, ALTO_DATOS);
      // Con una sola ficha de dos filas, un poco más de alto: el resumen del cluster tiene tres líneas.
      fila(f0 + 1, alto == 1 && !conNombres ? ALTO_RUTA + 6 : ALTO_RUTA);
      if (conNombres) {
        fila(f0 + 2, ALTO_NOMBRE);
      }
      if (k < alto - 1) {
        fila(f0 + lineas, ALTO_RESPIRO);
      }
    }

    // Resumen del cluster: rutas, diarias y rutas de cada día, juntos y centrados como en el PDF.
    XSSFRichTextString resumen = new XSSFRichTextString();
    resumen.append(c.rutas() + (c.rutas() == 1 ? " ruta" : " rutas"), fuente(10, true, NAVY));
    resumen.append(
        "\n" + c.diarias() + (c.diarias() == 1 ? " diaria" : " diarias") + "\n" + c.lxv() + " L-X-V · " + c.mjs() + " M-J-S",
        fuente(8, false, GRIS));
    Bordes izquierda = new Bordes(null, null, FINA, null);
    for (int f = primera; f <= fin; f++) {
      celda(hoja.getRow(f), 0, f == primera ? resumen : null,
          estilo(NAVY_SUAVE, fuente(f == primera ? 9 : 4, false, NAVY), HorizontalAlignment.CENTER, izquierda, true, false));
    }
    unir(primera, fin, 0, 0);

    for (int i = 0; i < d.chutes().size(); i++) {
      DistribucionResponse.Chute ch = d.chutes().get(i);
      int c0 = desdeCol[i + 1];
      int c1 = hastaCol[i + 1];
      DistribucionResponse.Celda x = ch.bloqueado() || ch.id() == null ? null : celdas.get(ch.id());
      boolean vacio = !ch.bloqueado() && (x == null || x.rutas().isEmpty());
      boolean[][] ficha = new boolean[fin - primera + 1][c1 - c0 + 1];
      if (!vacio && x != null) {
        for (int k = 0; k < x.rutas().size(); k++) {
          int f0 = primera + k * paso;
          ficha(x.rutas().get(k), f0, c0, conNombres);
          for (int l = 0; l < lineas; l++) {
            java.util.Arrays.fill(ficha[f0 + l - primera], true);
          }
        }
      }
      // Lo que no es ficha: el fondo de la columna (amarillo suave si el chute está bloqueado, blanco,
      // rosado con buff, gris si no tiene rutas o está fuera de servicio), sin bordes arriba ni abajo
      // y con el derecho solo en la última.
      String fondo = ch.bloqueado() ? BLOQ : ch.manual() ? COLUMNA_BLOQUEADA : vacio ? SUPERFICIE : ch.buff() ? ROJO_SUAVE : BLANCO;
      int medio = primera + (fin - primera) / 2;
      for (int f = primera; f <= fin; f++) {
        for (int col = c0; col <= c1; col++) {
          if (ficha[f - primera][col - c0]) {
            continue;
          }
          String texto = vacio && f == medio && col == c0 + (c1 - c0) / 2 ? "—" : null;
          Bordes b = new Bordes(null, null, col == c0 ? FINA : null, col == ultimaCol ? FINA : null);
          celda(hoja.getRow(f), col, texto,
              estilo(fondo, fuente(texto == null ? 4 : 10, false, GUION), HorizontalAlignment.CENTER, b, false, false));
        }
      }
    }

    // Bultos de cada día por chute (diarias + rutas del día) y operarios.
    int f = totales(fin + 1, "BULTOS L-X-V", c.bultosLxv(), celdas, true, AZUL, "DCE7FD");
    f = totales(f, "BULTOS M-J-S", c.bultosMjs(), celdas, false, AMBAR, "FCE3BF");
    for (boolean lxv : new boolean[] {true, false}) {
      Row fila = fila(f, 17);
      celda(fila, 0, lxv ? "OPERARIOS L-X-V" : "OPERARIOS M-J-S",
          estilo(BLANCO, fuente(8, true, TINTA), HorizontalAlignment.LEFT, Bordes.todos(FINA), false, false));
      for (int i = 0; i < d.chutes().size(); i++) {
        var chute = d.chutes().get(i);
        var x = celdas.get(chute.id());
        Integer cantidad = x == null ? null : (lxv ? x.operariosLxv() : x.operariosMjs());
        XSSFCellStyle s = chute.bloqueado()
            ? estilo(BLOQ, fuente(9, false, GUION), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false)
            : estilo(chute.manual() ? COLUMNA_BLOQUEADA : BLANCO, fuente(9, true, TINTA), HorizontalAlignment.CENTER,
                Bordes.todos(FINA), false, false);
        for (int col = desdeCol[i + 1]; col <= hastaCol[i + 1]; col++) {
          celda(fila, col, col == desdeCol[i + 1] && !chute.bloqueado() ? (cantidad == null ? "—" : cantidad) : null, s);
        }
        unir(f, f, desdeCol[i + 1], hastaCol[i + 1]);
      }
      f++;
    }
    return f;
  }

  /**
   * La ficha de una ruta en sus tres columnas, enmarcada como en el PDF: arriba la pastilla del tipo,
   * la de los días con el color de su frecuencia y los bultos sobre el tono kraft; al medio el grupo
   * en su cuadro de color y el número de ruta (unido sobre dos columnas); abajo, con nombres en el
   * cluster, la banda azul marino del nombre o la gris con «—».
   */
  private void ficha(DistribucionResponse.Ruta r, int f0, int c0, boolean conNombres) {
    Row datos = hoja.getRow(f0);
    Row ruta = hoja.getRow(f0 + 1);
    String frecuencia = colorFrecuencia(r.frecuencia());

    // Arriba: tipo · días · bultos.
    boolean tipo = tieneTipo(r);
    celda(datos, c0, tipo ? r.tipo() : null,
        estilo(tipo ? fondoTipo(r.tipo()) : BLANCO, fuente(8, true, tipo ? letraTipo(r.tipo()) : BLANCO), HorizontalAlignment.CENTER,
            new Bordes(MARCO_FICHA, INTERIOR, MARCO_FICHA, INTERIOR), false, false));
    celda(datos, c0 + 1, diasFrecuencia(r.frecuencia()),
        estilo(frecuencia, fuente(8, true, BLANCO), HorizontalAlignment.CENTER,
            new Bordes(MARCO_FICHA, INTERIOR, INTERIOR, INTERIOR), false, false));
    String bultos = bultos(r);
    XSSFRichTextString caja = new XSSFRichTextString("■ " + bultos);
    caja.applyFont(0, 1, fuente(8, false, KRAFT));
    caja.applyFont(1, caja.length(), fuente(9, true, CAFE));
    celda(datos, c0 + 2, caja,
        estilo(CAFE_SUAVE, fuente(9, true, CAFE), HorizontalAlignment.CENTER,
            new Bordes(MARCO_FICHA, INTERIOR, INTERIOR, MARCO_FICHA), false, true));

    // Al medio: grupo y número de ruta.
    Linea abajo = conNombres ? INTERIOR : MARCO_FICHA;
    String grupo = r.grupo() == null ? BLANCO : r.color() == null ? GRIS_CLARO : r.color().substring(1).toUpperCase(Locale.ROOT);
    celda(ruta, c0, r.grupo(),
        estilo(grupo, fuente(9, true, BLANCO), HorizontalAlignment.CENTER, new Bordes(INTERIOR, abajo, MARCO_FICHA, INTERIOR), false, true));
    celda(ruta, c0 + 1, r.codigo(),
        estilo(BLANCO, fuente(11, true, frecuencia), HorizontalAlignment.CENTER, new Bordes(INTERIOR, abajo, INTERIOR, null), false, false));
    celda(ruta, c0 + 2, null,
        estilo(BLANCO, fuente(11, true, frecuencia), HorizontalAlignment.CENTER, new Bordes(INTERIOR, abajo, null, MARCO_FICHA), false, false));
    unir(f0 + 1, f0 + 1, c0 + 1, c0 + 2);

    // Abajo: el nombre en su banda azul marino; sin nombre, la banda gris con «—».
    if (conNombres) {
      Row nombre = hoja.getRow(f0 + 2);
      boolean tiene = tieneNombre(r);
      String fondo = tiene ? NOMBRE_RUTA : GRIS_CLARO;
      XSSFFont letra = fuente(8, true, BLANCO);
      celda(nombre, c0, tiene ? nombreEnFicha(r.nombre()) : "—",
          estilo(fondo, letra, HorizontalAlignment.CENTER, new Bordes(INTERIOR, MARCO_FICHA, MARCO_FICHA, null), false, true));
      celda(nombre, c0 + 1, null, estilo(fondo, letra, HorizontalAlignment.CENTER, new Bordes(INTERIOR, MARCO_FICHA, null, null), false, true));
      celda(nombre, c0 + 2, null, estilo(fondo, letra, HorizontalAlignment.CENTER, new Bordes(INTERIOR, MARCO_FICHA, null, MARCO_FICHA), false, true));
      unir(f0 + 2, f0 + 2, c0, c0 + 2);
    }
  }

  private int totales(
      int r, String etiqueta, long total, Map<Long, DistribucionResponse.Celda> celdas, boolean lxv, String hex, String escala) {
    XSSFCellStyle num = estilo(BLANCO, fuente(9, true, TINTA), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
    num.setDataFormat(libro.createDataFormat().getFormat("#,##0"));
    XSSFCellStyle cero = estilo(BLANCO, fuente(9, false, GUION), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
    XSSFCellStyle bloq = estilo(BLOQ, fuente(9, false, GUION), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
    // Chute bloqueado: su columna sigue en amarillo suave también en los bultos.
    XSSFCellStyle numBloqueado =
        estilo(COLUMNA_BLOQUEADA, fuente(9, true, TINTA), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
    numBloqueado.setDataFormat(libro.createDataFormat().getFormat("#,##0"));
    XSSFCellStyle ceroBloqueado =
        estilo(COLUMNA_BLOQUEADA, fuente(9, false, GUION), HorizontalAlignment.CENTER, Bordes.todos(FINA), false, false);
    Row f = fila(r, 17);
    XSSFRichTextString t = new XSSFRichTextString();
    t.append(etiqueta, fuente(8, true, hex));
    t.append("  " + String.format(Locale.US, "%,d", total), fuente(8, false, GRIS));
    celda(f, 0, t, estilo(BLANCO, fuente(8, true, hex), HorizontalAlignment.LEFT, Bordes.todos(FINA), false, false));
    String fuera = lxv ? SimulacionReporte.MJS : SimulacionReporte.LXV;
    for (int i = 0; i < d.chutes().size(); i++) {
      DistribucionResponse.Chute ch = d.chutes().get(i);
      DistribucionResponse.Celda x = ch.id() == null ? null : celdas.get(ch.id());
      // El chute trabaja ese día si tiene alguna diaria o ruta de ese día.
      boolean trabaja = x != null && x.rutas().stream().anyMatch((ru) -> !fuera.equals(ru.frecuencia()));
      Object valor = ch.bloqueado() ? null : !trabaja ? "—" : (Object) (lxv ? x.bultosLxv() : x.bultosMjs());
      XSSFCellStyle s = ch.bloqueado() ? bloq : ch.manual() ? (trabaja ? numBloqueado : ceroBloqueado) : !trabaja ? cero : num;
      for (int col = desdeCol[i + 1]; col <= hastaCol[i + 1]; col++) {
        celda(f, col, col == desdeCol[i + 1] ? valor : null, s);
      }
      unir(r, r, desdeCol[i + 1], hastaCol[i + 1]);
    }
    // Escala de color: el chute más cargado del día se ve más intenso.
    XSSFSheetConditionalFormatting formatos = hoja.getSheetConditionalFormatting();
    XSSFConditionalFormattingRule regla = formatos.createConditionalFormattingColorScaleRule();
    XSSFColorScaleFormatting escalaColor = regla.getColorScaleFormatting();
    escalaColor.setNumControlPoints(2);
    escalaColor.getThresholds()[0].setRangeType(ConditionalFormattingThreshold.RangeType.MIN);
    escalaColor.getThresholds()[1].setRangeType(ConditionalFormattingThreshold.RangeType.MAX);
    escalaColor.setColors(new Color[] {color(BLANCO), color(escala)});
    formatos.addConditionalFormatting(new CellRangeAddress[] {new CellRangeAddress(r, r, 1, ultimaCol)}, regla);
    return r + 1;
  }

  // ---------------- Nota e impresión ----------------

  private void nota(int r) {
    XSSFCellStyle s = estilo(null, fuente(8, false, GRIS), HorizontalAlignment.LEFT, Bordes.NINGUNO, true, false);
    celda(fila(r, 30), 0,
        "Cada ficha va enmarcada: arriba su tipo (B2C en verde, B2B en dorado), sus días (Diaria, L-X-V o M-J-S, con el"
            + " color de su frecuencia) y sus bultos redondeados hacia arriba; al medio, el grupo (número sobre su color) y"
            + " el número de ruta con el color de su frecuencia; abajo, el nombre de la ruta. Una diaria sale una sola vez y"
            + " trabaja los dos días. Las filas de bultos suman por chute la carga de cada día (diarias + rutas de ese día),"
            + " redondeada al entero.",
        s);
    unir(r, r, 0, ultimaCol);
  }

  private void impresion() {
    hoja.createFreezePane(1, 0);
    PrintSetup p = hoja.getPrintSetup();
    p.setLandscape(true);
    p.setPaperSize(PrintSetup.A3_PAPERSIZE);
    p.setFitWidth((short) 1);
    p.setFitHeight((short) 0);
    hoja.setFitToPage(true);
    hoja.setHorizontallyCenter(true);
    hoja.setMargin(PageMargin.LEFT, 0.3);
    hoja.setMargin(PageMargin.RIGHT, 0.3);
    hoja.setMargin(PageMargin.TOP, 0.4);
    hoja.setMargin(PageMargin.BOTTOM, 0.5);
    hoja.getFooter().setLeft("Atlas · Distribución de rutas por cluster y chute");
    hoja.getFooter().setRight("Página &P de &N");
  }

  // ---------------- Utilidades ----------------

  /**
   * Cabecera de un chute bloqueado: la cinta de peligro del PDF hecha con el relleno a rayas de Excel
   * (líneas negras en diagonal sobre ámbar) y la letra casi negra.
   */
  private XSSFCellStyle cinta() {
    return estilos.computeIfAbsent(
        "cinta",
        (k) -> {
          XSSFCellStyle s = libro.createCellStyle();
          s.setFillForegroundColor(color(CINTA_NEGRO));
          s.setFillBackgroundColor(color(CINTA_AMBAR));
          s.setFillPattern(FillPatternType.THIN_FORWARD_DIAG);
          s.setFont(fuente(8, true, CINTA_NEGRO));
          s.setAlignment(HorizontalAlignment.CENTER);
          s.setVerticalAlignment(VerticalAlignment.CENTER);
          bordes(s, Bordes.todos(new Linea(BorderStyle.THIN, CINTA_NEGRO)));
          return s;
        });
  }

  private XSSFColor color(String hex) {
    return new XSSFColor(HexFormat.of().parseHex(hex), null);
  }

  private XSSFFont fuente(int puntos, boolean negrita, String hex) {
    return fuentes.computeIfAbsent(
        puntos + "-" + negrita + "-" + hex,
        (clave) -> {
          XSSFFont f = libro.createFont();
          f.setFontName("Arial");
          f.setFontHeightInPoints((short) puntos);
          f.setBold(negrita);
          f.setColor(color(hex));
          return f;
        });
  }

  /**
   * Un estilo por combinación (se reutiliza): fondo (null = sin relleno), letra, alineación, bordes,
   * ajustar texto y reducir hasta ajustar.
   */
  private XSSFCellStyle estilo(
      String fondo, XSSFFont fuente, HorizontalAlignment h, Bordes bordes, boolean ajustar, boolean reducir) {
    return estilos.computeIfAbsent(
        fondo + "|" + fuente.getIndex() + "|" + h + "|" + bordes + "|" + ajustar + "|" + reducir,
        (k) -> {
          XSSFCellStyle s = libro.createCellStyle();
          if (fondo != null) {
            s.setFillForegroundColor(color(fondo));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
          }
          s.setFont(fuente);
          s.setAlignment(h);
          s.setVerticalAlignment(VerticalAlignment.CENTER);
          s.setWrapText(ajustar);
          s.setShrinkToFit(reducir);
          bordes(s, bordes);
          return s;
        });
  }

  private void bordes(XSSFCellStyle s, Bordes b) {
    if (b.arriba() != null) {
      s.setBorderTop(b.arriba().estilo());
      s.setTopBorderColor(color(b.arriba().color()));
    }
    if (b.abajo() != null) {
      s.setBorderBottom(b.abajo().estilo());
      s.setBottomBorderColor(color(b.abajo().color()));
    }
    if (b.izquierda() != null) {
      s.setBorderLeft(b.izquierda().estilo());
      s.setLeftBorderColor(color(b.izquierda().color()));
    }
    if (b.derecha() != null) {
      s.setBorderRight(b.derecha().estilo());
      s.setRightBorderColor(color(b.derecha().color()));
    }
  }

  private Row fila(int r, float alto) {
    Row f = hoja.getRow(r) == null ? hoja.createRow(r) : hoja.getRow(r);
    f.setHeightInPoints(alto);
    return f;
  }

  private void celda(Row fila, int col, Object valor, XSSFCellStyle estilo) {
    Cell c = fila.createCell(col);
    if (valor instanceof Number n) {
      c.setCellValue(n.doubleValue());
    } else if (valor instanceof XSSFRichTextString rt) {
      c.setCellValue(rt);
    } else if (valor != null) {
      c.setCellValue(valor.toString());
    }
    if (estilo != null) {
      c.setCellStyle(estilo);
    }
  }

  /** Une celdas solo si el rango tiene más de una. */
  private void unir(int f1, int f2, int c1, int c2) {
    if (c2 > c1 || f2 > f1) {
      hoja.addMergedRegion(new CellRangeAddress(f1, f2, c1, Math.max(c1, c2)));
    }
  }
}
