package oracle.simulacion.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import oracle.simulacion.response.ArchivoSimulacionResponse;
import oracle.simulacion.response.ChuteParametroResponse;
import oracle.simulacion.response.ClusterParametroResponse;
import oracle.simulacion.response.ConfiguracionSimulacionResponse;
import oracle.simulacion.response.DistribucionResponse;
import oracle.simulacion.response.RutaSimulacionResponse;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

/** Exportación: la distribución de rutas por cluster y chute, y su Excel. */
class SimulacionReporteTest {

  private static final BigDecimal CIEN = new BigDecimal("100");

  @Test
  void lasTresFrecuenciasVanEnUnSoloBloquePorCluster() {
    DistribucionResponse d = distribucion();

    assertEquals(1, d.clusters().size(), "CL2 no tiene rutas: no se lista");
    DistribucionResponse.Cluster cl1 = d.clusters().getFirst();
    assertEquals("CL1", cl1.nombre());
    assertEquals(4, cl1.rutas());
    assertEquals(1, cl1.diarias());
    assertEquals(2, cl1.lxv());
    assertEquals(1, cl1.mjs());
    DistribucionResponse.Celda chute1 = cl1.celdas().getFirst();
    // Diarias primero, después L-X-V y M-J-S.
    assertEquals(
        List.of("2028 DIARIA", "3001 LXV", "4001 MJS"),
        chute1.rutas().stream().map((r) -> r.codigo() + " " + r.frecuencia()).toList());
    DistribucionResponse.Ruta diaria = chute1.rutas().getFirst();
    assertEquals("A", diaria.grupo());
    assertEquals("#7c3aed", diaria.color(), "primer grupo del cluster: primer color de la paleta");
    assertEquals(0, new BigDecimal("99.10").compareTo(diaria.bultos()));
    assertEquals("B2C", diaria.tipo());
    assertEquals("B2B", chute1.rutas().getLast().tipo(), "cada ruta lleva su tipo");
  }

  @Test
  void losBultosDeCadaDiaSumanLaDiariaYLasRutasDeEseDia() {
    DistribucionResponse.Cluster cl1 = distribucion().clusters().getFirst();
    DistribucionResponse.Celda chute1 = cl1.celdas().getFirst();

    assertEquals(119, chute1.bultosLxv(), "99,10 de la diaria + 20 de L-X-V");
    assertEquals(130, chute1.bultosMjs(), "99,10 de la diaria + 30,60 de M-J-S, redondeado");
    // Del cluster: se suma sin redondear y se redondea al final.
    assertEquals(169, cl1.bultosLxv());
    assertEquals(130, cl1.bultosMjs());
    DistribucionResponse.Totales t = distribucion().totales();
    assertEquals(1, t.clusters());
    assertEquals(4, t.rutas());
    assertEquals(2, t.chutesEnUso());
  }

  @Test
  void losChutesVanEnOrdenNaturalConLosBloqueadosEnSuLugar() {
    List<DistribucionResponse.Chute> chutes = distribucion().chutes();

    assertEquals(List.of("1", "2", "19", "20"), chutes.stream().map(DistribucionResponse.Chute::nombre).toList());
    assertNull(chutes.get(2).id(), "un bloqueado no tiene id");
    assertTrue(chutes.get(2).bloqueado());
    assertTrue(chutes.get(1).buff());
  }

  @Test
  void unChuteBloqueadoVaConSuMarcaYSusRutasTambienEnElExcel() throws Exception {
    List<RutaSimulacionResponse> rutas =
        List.of(ruta(1L, "3001", 1L, "20", "LXV"), ruta(3L, "3003", 1L, "10", "LXV"), ruta(2L, "3022", 19L, "40", "LXV"));
    DistribucionResponse d =
        SimulacionReporte.armar(
            configuracionConManual(2), configuracionConManual(3), rutas, Instant.parse("2026-11-14T15:00:00Z"));

    DistribucionResponse.Chute ch19 =
        d.chutes().stream().filter((c) -> "19".equals(c.nombre())).findFirst().orElseThrow();
    assertTrue(ch19.manual());
    assertFalse(ch19.bloqueado());
    assertEquals(19L, ch19.id());
    assertTrue(
        d.clusters().getFirst().celdas().stream()
            .anyMatch((x) -> Long.valueOf(19L).equals(x.chuteId()) && x.rutas().size() == 1),
        "la ruta que se puso a mano en el 19 se ve en su chute");
    try (XSSFWorkbook libro =
        new XSSFWorkbook(new ByteArrayInputStream(DistribucionExcel.escribir(d, DistribucionExcel.Marcas.NINGUNA)))) {
      Sheet hoja = libro.getSheet("Distribución");
      List<String> textos = textos(hoja);
      assertTrue(textos.contains("CHUTE 19 · BLOQUEADO"), textos.toString());
      assertTrue(textos.stream().anyMatch((t) -> t.contains("3022")), textos.toString());
      // La cinta de peligro del PDF: rayas negras en diagonal sobre ámbar.
      XSSFCell cabecera = buscar(hoja, "CHUTE 19 · BLOQUEADO");
      XSSFCellStyle cinta = cabecera.getCellStyle();
      assertEquals(FillPatternType.THIN_FORWARD_DIAG, cinta.getFillPattern());
      assertEquals("FF" + DistribucionExcel.CINTA_NEGRO, cinta.getFillForegroundXSSFColor().getARGBHex());
      assertEquals("FF" + DistribucionExcel.CINTA_AMBAR, cinta.getFillBackgroundXSSFColor().getARGBHex());
      // Y su columna en amarillo suave: donde no hay ficha, en los bultos y en los operarios. Las
      // fichas conservan sus colores.
      int col = cabecera.getColumnIndex();
      XSSFCell ficha = buscar(hoja, "3022");
      assertEquals("FFFFFFFF", fondo(ficha), "la ficha no cambia");
      String amarillo = "FF" + DistribucionExcel.COLUMNA_BLOQUEADA;
      assertEquals(amarillo, fondo(celda(hoja, ficha.getRowIndex() + 2, col)), "el hueco bajo la ficha");
      assertEquals(amarillo, fondo((XSSFCell) filaQueEmpieza(hoja, "BULTOS L-X-V").getCell(col)));
      assertEquals(40, (int) filaQueEmpieza(hoja, "BULTOS L-X-V").getCell(col).getNumericCellValue());
      assertEquals(amarillo, fondo((XSSFCell) filaQueEmpieza(hoja, "BULTOS M-J-S").getCell(col)));
      assertEquals(amarillo, fondo((XSSFCell) filaQueEmpieza(hoja, "OPERARIOS L-X-V").getCell(col)));
      // Los demás chutes, como siempre.
      assertEquals("FFFFFFFF", fondo((XSSFCell) filaQueEmpieza(hoja, "OPERARIOS L-X-V").getCell(1)));
    }
  }

  @Test
  void elExcelEsUnaSolaHojaConUnBloquePorCluster() throws Exception {
    try (XSSFWorkbook libro = abrir()) {
      assertEquals(1, libro.getNumberOfSheets());
      Sheet hoja = libro.getSheet("Distribución");
      assertNotNull(hoja);
      List<String> textos = textos(hoja);
      assertTrue(textos.contains("DISTRIBUCIÓN DE RUTAS POR CLUSTER Y CHUTE"), textos.toString());
      assertEquals(1, textos.stream().filter("CL1"::equals).count(), "un solo bloque para CL1");
      assertTrue(textos.contains("CHUTE 2"));
      assertTrue(textos.contains("FUERA"), "el fuera de servicio: " + textos);
    }
  }

  @Test
  void cadaRutaEsUnaFichaDeCeldasComoEnElPdf() throws Exception {
    try (XSSFWorkbook libro = abrir()) {
      Sheet hoja = libro.getSheet("Distribución");
      // Al medio: el número de ruta (unido sobre dos columnas) con el color de su frecuencia y, a su
      // izquierda, el grupo en su cuadro de color.
      XSSFCell diaria = buscar(hoja, "2028");
      assertNotNull(diaria, textos(hoja).toString());
      int fila = diaria.getRowIndex();
      int col = diaria.getColumnIndex();
      assertEquals(2, col, "el chute 1 ocupa las columnas 1 a 3: tipo, días y bultos");
      assertTrue(hoja.getMergedRegions().contains(new CellRangeAddress(fila, fila, col, col + 1)));
      assertEquals("FF" + DistribucionExcel.TINTA, letra(diaria));
      XSSFCell grupo = celda(hoja, fila, col - 1);
      assertEquals("A", grupo.getStringCellValue());
      assertEquals("FF7C3AED", fondo(grupo), "el grupo sobre su color");
      assertEquals("FFFFFFFF", letra(grupo));

      // Arriba: pastilla del tipo, pastilla de los días y bultos (99,10 hacia arriba) sobre el kraft.
      XSSFCell tipo = celda(hoja, fila - 1, col - 1);
      XSSFCell dias = celda(hoja, fila - 1, col);
      XSSFCell bultos = celda(hoja, fila - 1, col + 1);
      assertEquals("B2C", tipo.getStringCellValue());
      assertEquals("FF" + DistribucionExcel.VERDE, fondo(tipo));
      assertEquals("FFFFFFFF", letra(tipo));
      assertEquals("Diaria", dias.getStringCellValue());
      assertEquals("FF" + DistribucionExcel.TINTA, fondo(dias));
      assertEquals("■ 100", bultos.getStringCellValue());
      assertEquals("FF" + DistribucionExcel.CAFE, color(bultos.getRichStringCellValue(), " 100"));
      assertEquals("FF" + DistribucionExcel.CAFE_SUAVE, fondo(bultos));

      // Enmarcada: arriba y a los lados con el marco; sin nombres en el cluster, también abajo.
      assertEquals(BorderStyle.MEDIUM, tipo.getCellStyle().getBorderTop());
      assertEquals(BorderStyle.MEDIUM, tipo.getCellStyle().getBorderLeft());
      assertEquals("FF" + DistribucionExcel.MARCO, tipo.getCellStyle().getLeftBorderXSSFColor().getARGBHex());
      assertEquals(BorderStyle.MEDIUM, bultos.getCellStyle().getBorderRight());
      assertEquals(BorderStyle.MEDIUM, grupo.getCellStyle().getBorderBottom());
      assertEquals(BorderStyle.MEDIUM, diaria.getCellStyle().getBorderBottom());
      assertEquals(BorderStyle.MEDIUM, celda(hoja, fila, col + 1).getCellStyle().getBorderRight());
      assertEquals(HorizontalAlignment.CENTER, diaria.getCellStyle().getAlignment());

      // L-X-V en azul y M-J-S en ámbar; la B2B en dorado con letra azul marino.
      XSSFCell lxv = buscar(hoja, "3001");
      XSSFCell mjs = buscar(hoja, "4001");
      assertEquals("FF" + DistribucionExcel.AZUL, letra(lxv));
      assertEquals("FF" + DistribucionExcel.AZUL, fondo(celda(hoja, lxv.getRowIndex() - 1, col)));
      assertEquals("FF" + DistribucionExcel.AMBAR, letra(mjs));
      assertEquals("FF" + DistribucionExcel.AMBAR, fondo(celda(hoja, mjs.getRowIndex() - 1, col)));
      XSSFCell b2b = celda(hoja, mjs.getRowIndex() - 1, col - 1);
      assertEquals("B2B", b2b.getStringCellValue());
      assertEquals("FF" + DistribucionExcel.ORO, fondo(b2b));
      assertEquals("FF" + DistribucionExcel.NAVY, letra(b2b));

      // Las tres fichas del chute 1 van una debajo de otra (dos filas cada una), con una fila de
      // respiro entre ellas.
      assertEquals(col, mjs.getColumnIndex());
      assertEquals(fila + 3, lxv.getRowIndex());
      assertEquals(fila + 6, mjs.getRowIndex());
      assertEquals(DistribucionExcel.ALTO_DATOS, hoja.getRow(lxv.getRowIndex() - 1).getHeightInPoints());
      assertEquals(DistribucionExcel.ALTO_RUTA, hoja.getRow(lxv.getRowIndex()).getHeightInPoints());
      assertEquals(DistribucionExcel.ALTO_RESPIRO, hoja.getRow(lxv.getRowIndex() + 1).getHeightInPoints());
    }
  }

  @Test
  void losGruposTomanLaPaletaEnOrdenNatural() {
    List<RutaSimulacionResponse> rutas = new ArrayList<>();
    rutas.add(ruta(1L, "3001", 1L, "10", "LXV", "10"));
    rutas.add(ruta(2L, "3002", 1L, "10", "LXV", "2"));
    rutas.add(ruta(3L, "3003", 2L, "10", "LXV", null));
    DistribucionResponse d = SimulacionReporte.armar(configuracion(2), configuracion(3), rutas, Instant.now());

    Map<String, DistribucionResponse.Ruta> porCodigo = new HashMap<>();
    d.clusters().getFirst().celdas().forEach((c) -> c.rutas().forEach((r) -> porCodigo.put(r.codigo(), r)));
    assertEquals("#7c3aed", porCodigo.get("3002").color(), "el grupo 2 va antes que el 10");
    assertEquals("#0891b2", porCodigo.get("3001").color());
    assertNull(porCodigo.get("3003").grupo(), "sin grupo no lleva color");
    assertNull(porCodigo.get("3003").color());
    // Los bultos de la ficha, redondeados hacia arriba.
    assertEquals("10", DistribucionExcel.bultos(porCodigo.get("3003")));
    assertEquals("1,235", DistribucionExcel.bultos(new DistribucionResponse.Ruta("1", "LXV", null, null, new BigDecimal("1234.01"), null)));
    // Pastilla del tipo: B2C verde con letra blanca; B2B dorada con letra azul marino.
    assertEquals(DistribucionExcel.VERDE, DistribucionExcel.fondoTipo("B2C"));
    assertEquals(DistribucionExcel.ORO, DistribucionExcel.fondoTipo("B2B"));
    assertEquals(DistribucionExcel.NAVY, DistribucionExcel.letraTipo("B2B"));
  }

  @Test
  void conNombresLaFichaLlevaLaBandaDelNombreYSinNombreLaGrisConGuion() throws Exception {
    DistribucionResponse.Ruta conNombre = new DistribucionResponse.Ruta(
        "3003", "LXV", "1", "#7c3aed", BigDecimal.TEN, "B2C", "SAN JUAN DE LURIGANCHO – ZONA 3");
    DistribucionResponse.Ruta sinNombre = new DistribucionResponse.Ruta("3004", "MJS", "1", "#7c3aed", BigDecimal.TEN, "B2B");
    DistribucionResponse d = new DistribucionResponse(
        "Prueba", Instant.parse("2026-11-14T15:00:00Z"),
        List.of(new DistribucionResponse.Chute(1L, "1", false, false)),
        List.of(new DistribucionResponse.Cluster(1L, "CL1", 2, 0, 1, 1, 10, 10,
            List.of(new DistribucionResponse.Celda(1L, List.of(conNombre, sinNombre), 10, 10, null, null)))),
        new DistribucionResponse.Totales(1, 2, 1, 10, 10));
    String recortado = DistribucionExcel.nombreEnFicha(conNombre.nombre());
    assertEquals(DistribucionExcel.NOMBRE_EN_FICHA, recortado.length());
    assertTrue(recortado.endsWith("…"), recortado);
    assertEquals("LIMA NORTE", DistribucionExcel.nombreEnFicha(" LIMA NORTE "));

    try (XSSFWorkbook libro = new XSSFWorkbook(new ByteArrayInputStream(DistribucionExcel.escribir(d, DistribucionExcel.Marcas.NINGUNA)))) {
      Sheet hoja = libro.getSheet("Distribución");
      // La banda del nombre, debajo del número, sobre las tres columnas del chute.
      XSSFCell nombre = buscar(hoja, recortado);
      assertNotNull(nombre, textos(hoja).toString());
      XSSFCell codigo = buscar(hoja, "3003");
      assertEquals(codigo.getRowIndex() + 1, nombre.getRowIndex());
      assertEquals(1, nombre.getColumnIndex());
      assertTrue(hoja.getMergedRegions().contains(new CellRangeAddress(nombre.getRowIndex(), nombre.getRowIndex(), 1, 3)));
      assertEquals("FF" + DistribucionExcel.NOMBRE_RUTA, fondo(nombre));
      assertEquals("FFFFFFFF", letra(nombre));
      assertTrue(nombre.getCellStyle().getShrinkToFit(), "si aun así no cabe, Excel reduce la letra");
      assertEquals(BorderStyle.MEDIUM, nombre.getCellStyle().getBorderBottom());
      assertEquals(BorderStyle.THIN, codigo.getCellStyle().getBorderBottom(), "con banda, el marco cierra abajo de ella");
      assertEquals(DistribucionExcel.ALTO_NOMBRE, hoja.getRow(nombre.getRowIndex()).getHeightInPoints());
      // Sin nombre, en un cluster con nombres: la banda gris con «—» (todas las fichas miden igual).
      XSSFCell guion = celda(hoja, buscar(hoja, "3004").getRowIndex() + 1, 1);
      assertEquals("—", guion.getStringCellValue());
      assertEquals("FF" + DistribucionExcel.GRIS_CLARO, fondo(guion));
    }
  }

  @Test
  void lasFilasDeBultosMuestranCadaDiaYUnGuionDondeElChuteNoTrabaja() throws Exception {
    try (XSSFWorkbook libro = abrir()) {
      Sheet hoja = libro.getSheet("Distribución");
      int chute1 = buscar(hoja, "CHUTE 1").getColumnIndex();
      int chute2 = buscar(hoja, "CHUTE 2").getColumnIndex();
      assertEquals(1, chute1);
      assertEquals(4, chute2, "cada chute ocupa tres columnas");
      Row operariosLxv = filaQueEmpieza(hoja, "OPERARIOS L-X-V");
      assertEquals(2, operariosLxv.getCell(chute1).getNumericCellValue());
      assertEquals(3, filaQueEmpieza(hoja, "OPERARIOS M-J-S").getCell(chute1).getNumericCellValue());
      // Como el PDF: el rótulo en negrita a la izquierda, sobre blanco.
      XSSFCellStyle rotulo = (XSSFCellStyle) operariosLxv.getCell(0).getCellStyle();
      assertEquals(HorizontalAlignment.LEFT, rotulo.getAlignment());
      assertTrue(rotulo.getFont().getBold());
      Row lxv = filaQueEmpieza(hoja, "BULTOS L-X-V");
      Row mjs = filaQueEmpieza(hoja, "BULTOS M-J-S");
      assertEquals(119, (int) lxv.getCell(chute1).getNumericCellValue());
      assertEquals(50, (int) lxv.getCell(chute2).getNumericCellValue());
      assertEquals(130, (int) mjs.getCell(chute1).getNumericCellValue());
      assertTrue(hoja.getMergedRegions().contains(new CellRangeAddress(lxv.getRowNum(), lxv.getRowNum(), chute1, chute1 + 2)));
      // El chute 2 solo tiene una L-X-V: en M-J-S no trabaja.
      assertEquals("—", mjs.getCell(chute2).getStringCellValue());
    }
  }

  @Test
  void elEncabezadoLlevaElLogoYLaMarcaAtlas() throws Exception {
    var marcas = new DistribucionExcel.Marcas(recurso("reporte/fp-logo.jpg"), recurso("reporte/atlas-marca.png"));
    try (XSSFWorkbook libro =
        new XSSFWorkbook(new ByteArrayInputStream(DistribucionExcel.escribir(distribucion(), marcas)))) {
      assertEquals(2, libro.getAllPictures().size());
      // La fecha va en la banda ATLAS (si hay chutes suficientes) o tras el subtítulo.
      assertTrue(textos(libro.getSheet("Distribución")).stream().anyMatch((t) -> t.contains("Generado 14/11/2026 10:00")));
    }
  }

  private byte[] recurso(String ruta) throws Exception {
    try (var entrada = getClass().getClassLoader().getResourceAsStream(ruta)) {
      assertNotNull(entrada, ruta + " está en los recursos");
      return entrada.readAllBytes();
    }
  }

  @Test
  void laEtiquetaDelChuteSiempreDiceChute() {
    assertEquals("CHUTE 15", DistribucionExcel.etiquetaChute("15"));
    assertEquals("CHUTE 15", DistribucionExcel.etiquetaChute("Chute 15"));
  }

  @Test
  void unaFrecuenciaSinDatoCuentaComoDiaria() {
    assertEquals("DIARIA", SimulacionReporte.frecuencia(null));
    assertEquals("DIARIA", SimulacionReporte.frecuencia("L-M"));
    assertEquals("MJS", SimulacionReporte.frecuencia("MJS"));
  }

  // ---------------- Datos de ejemplo ----------------

  /** CL1: diaria + L-X-V + M-J-S en el chute 1 y una L-X-V en el 2. CL2 sin rutas. */
  private static DistribucionResponse distribucion() {
    List<RutaSimulacionResponse> rutas = new ArrayList<>();
    rutas.add(ruta(1L, "4001", 1L, "30.60", "MJS", "A", "B2B"));
    rutas.add(ruta(2L, "3001", 1L, "20", "LXV"));
    rutas.add(ruta(3L, "2028", 1L, "99.10", "DIARIA"));
    rutas.add(ruta(4L, "3002", 2L, "50", "LXV"));
    return SimulacionReporte.armar(configuracion(2), configuracion(3), rutas, Instant.parse("2026-11-14T15:00:00Z"));
  }

  private static XSSFWorkbook abrir() throws Exception {
    return new XSSFWorkbook(
        new ByteArrayInputStream(DistribucionExcel.escribir(distribucion(), DistribucionExcel.Marcas.NINGUNA)));
  }

  private static ConfiguracionSimulacionResponse configuracion(int operarios) {
    ArchivoSimulacionResponse archivo =
        new ArchivoSimulacionResponse(
            10L, "Proyección enero", "enero.xlsx", null, "#1d63ed", "FINALIZADO", 4, 2,
            new BigDecimal("199.70"), new BigDecimal("900"), new BigDecimal("60"), 12,
            Instant.now(), Instant.now(), 1L, 1L);
    return new ConfiguracionSimulacionResponse(
        archivo,
        CIEN,
        4,
        null,
        4,
        List.of(cluster(1L, "CL1"), cluster(2L, "CL2")),
        List.of(
            new ChuteParametroResponse(2L, "2", 1, List.of(1L), false, true),
            new ChuteParametroResponse(1L, "1", 1, List.of(1L), false, false)),
        List.of(new oracle.simulacion.response.CargaSimulacionResponse(1L, 1L, 1, CIEN, CIEN, CIEN, 1, operarios)),
        List.of("20", "19"));
  }

  /** Como {@link #configuracion}, con el 19 bloqueado (visible, con rutas) y sin fuera de servicio. */
  private static ConfiguracionSimulacionResponse configuracionConManual(int operarios) {
    ConfiguracionSimulacionResponse base = configuracion(operarios);
    return new ConfiguracionSimulacionResponse(
        base.archivo(),
        CIEN,
        4,
        null,
        4,
        base.clusters(),
        List.of(
            new ChuteParametroResponse(2L, "2", 1, List.of(1L), false, true),
            new ChuteParametroResponse(1L, "1", 1, List.of(1L), false, false),
            new ChuteParametroResponse(19L, "19", 1, List.of(1L), false, false, true)),
        base.carga(),
        List.of());
  }

  private static ClusterParametroResponse cluster(Long id, String nombre) {
    return new ClusterParametroResponse(
        id, nombre, new BigDecimal("2"), "CERRADO", 40, 1L, 2L, 4, List.of(), "LXV",
        new ClusterParametroResponse.AvanceClusterResponse("RUTAS", "RUTAS", "RUTAS", 1, 1, 1), false);
  }

  private static RutaSimulacionResponse ruta(Long id, String codigo, Long chute, String bultos, String frecuencia) {
    return ruta(id, codigo, chute, bultos, frecuencia, "A");
  }

  private static RutaSimulacionResponse ruta(
      Long id, String codigo, Long chute, String bultos, String frecuencia, String grupo) {
    return ruta(id, codigo, chute, bultos, frecuencia, grupo, "B2C");
  }

  private static RutaSimulacionResponse ruta(
      Long id, String codigo, Long chute, String bultos, String frecuencia, String grupo, String tipo) {
    return new RutaSimulacionResponse(id, chute, String.valueOf(chute), chute, String.valueOf(chute), 1L, "CL1", 1L,
        "CL1", false, codigo, tipo, new BigDecimal(bultos), CIEN, BigDecimal.TEN, 4, grupo, frecuencia, false);
  }

  private static List<String> textos(Sheet hoja) {
    List<String> textos = new ArrayList<>();
    for (Row fila : hoja) {
      for (Cell celda : fila) {
        if (celda.getCellType() == CellType.STRING && !celda.getStringCellValue().isBlank()) {
          textos.add(celda.getStringCellValue());
        }
      }
    }
    return textos;
  }

  private static XSSFCell buscar(Sheet hoja, String texto) {
    for (Row fila : hoja) {
      for (Cell celda : fila) {
        if (celda.getCellType() == CellType.STRING && texto.equals(celda.getStringCellValue())) {
          return (XSSFCell) celda;
        }
      }
    }
    return null;
  }

  private static Row filaQueEmpieza(Sheet hoja, String inicio) {
    for (Row fila : hoja) {
      Cell primera = fila.getCell(0);
      if (primera != null && primera.getCellType() == CellType.STRING && primera.getStringCellValue().startsWith(inicio)) {
        return fila;
      }
    }
    throw new AssertionError("No está la fila " + inicio);
  }

  /** Color (ARGB) del tramo de texto que empieza con {@code parte}. */
  private static String color(XSSFRichTextString texto, String parte) {
    int inicio = texto.getString().indexOf(parte);
    return texto.getFontAtIndex(inicio).getXSSFColor().getARGBHex();
  }

  private static XSSFCell celda(Sheet hoja, int fila, int col) {
    return (XSSFCell) hoja.getRow(fila).getCell(col);
  }

  /** Fondo (ARGB) de la celda. */
  private static String fondo(XSSFCell celda) {
    return celda.getCellStyle().getFillForegroundXSSFColor().getARGBHex();
  }

  /** Color (ARGB) de la letra de la celda. */
  private static String letra(XSSFCell celda) {
    return celda.getCellStyle().getFont().getXSSFColor().getARGBHex();
  }
}
