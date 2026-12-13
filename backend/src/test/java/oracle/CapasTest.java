package oracle;

import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.core.domain.properties.CanBeAnnotated.Predicates.annotatedWith;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcOperations;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Repository;
import org.springframework.web.bind.annotation.RestController;

/**
 * Las capas de cada panel: controller → service → repository → model. request y response son los
 * datos que entran y salen; un repositorio puede devolver una response (proyección: evita copiar
 * filas), pero nada más sube de capa.
 */
class CapasTest {

  private static final JavaClasses CLASES =
      new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests()).importPackages("oracle");

  private static final String[] PANELES = {"admin", "bitacora", "simulacion", "simulacionsanta"};

  @Test
  void nadieDependeDeLosControladores() {
    noClasses().that().resideOutsideOfPackage("..controller..")
        .should().dependOnClassesThat().resideInAPackage("..controller..").check(CLASES);
  }

  @Test
  void losControladoresPasanPorElServicio() {
    noClasses().that().resideInAPackage("..controller..")
        .should().dependOnClassesThat().resideInAPackage("..repository..")
        .orShould().dependOnClassesThat(annotatedWith(Entity.class)).check(CLASES);
  }

  @Test
  void losRepositoriosNoConocenServiciosNiPeticiones() {
    noClasses().that().resideInAPackage("..repository..")
        .should().dependOnClassesThat().resideInAnyPackage("..service..", "..request..").check(CLASES);
  }

  @Test
  void elModeloNoDependeDeLasDemasCapas() {
    noClasses().that().resideInAPackage("..model..")
        .should().dependOnClassesThat()
        .resideInAnyPackage("..service..", "..repository..", "..request..", "..response..").check(CLASES);
  }

  @Test
  void losDatosDeEntradaYSalidaNoTienenLogicaDeOtrasCapas() {
    noClasses().that().resideInAPackage("..request..")
        .should().dependOnClassesThat().resideInAnyPackage("..service..", "..repository..", "..response..")
        .check(CLASES);
    noClasses().that().resideInAPackage("..response..")
        .should().dependOnClassesThat().resideInAnyPackage("..service..", "..repository..", "..request..")
        .check(CLASES);
  }

  @Test
  void soloLosRepositoriosHablanConLaBase() {
    noClasses().that().resideOutsideOfPackage("..repository..").and().areNotAnnotatedWith(Repository.class)
        .should().dependOnClassesThat().areAssignableTo(JdbcOperations.class)
        .orShould().dependOnClassesThat().areAssignableTo(EntityManager.class).check(CLASES);
  }

  @Test
  void loComunNoDependeDeNingunPanel() {
    for (String panel : PANELES) {
      noClasses().that().resideInAPackage("oracle.common..")
          .should().dependOnClassesThat().resideInAPackage("oracle." + panel + "..").check(CLASES);
    }
  }

  @Test
  void losPanelesNoDependenEntreSi() {
    for (String panel : PANELES) {
      noClasses().that().resideInAPackage("oracle." + panel + "..")
          .should().dependOnClassesThat(
              resideInAnyPackage("oracle.admin..", "oracle.bitacora..", "oracle.simulacion..", "oracle.simulacionsanta..")
                  .and(not(resideInAPackage("oracle." + panel + ".."))))
          .check(CLASES);
    }
  }

  @Test
  void losEndpointsYLasTareasEstanEnSuCapa() {
    classes().that().areAnnotatedWith(RestController.class)
        .should().resideInAnyPackage("..controller..", "oracle.auth", "oracle.common.web").check(CLASES);
    methods().that().areAnnotatedWith(Scheduled.class)
        .should().beDeclaredInClassesThat().resideOutsideOfPackages("..controller..", "..repository..").check(CLASES);
  }
}
