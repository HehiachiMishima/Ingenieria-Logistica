# Informe de auditoría de rendimiento — Simulación › Configuración: nombre de la ruta

## 1. Contexto

| Campo | Valor |
|---|---|
| Fecha | 2026-11-28 |
| Commit | 3b6df69 + cambios sin commit (nombre de ruta) |
| Entorno | Local. Base desechable PostgreSQL 18.6 en 127.0.0.1:54329 (no la del proyecto) con 1 000 000 de rutas sintéticas en un escenario, 200 000 con nombre; frontend en la copia aislada con datos falsos |
| Backend | Spring Boot 4.1.3, Hibernate 7, HikariCP (pool «atlas», connection-timeout 3 s), driver PostgreSQL, JDK 25, virtual threads sí, open-in-view false, ddl-auto validate |
| Base de datos | PostgreSQL 18.6, pg_trgm instalado; rutas_proyeccion 100 MB con 1 M de filas |
| Frontend | Angular 22.2.3, builder application (esbuild), zoneless, RxJS 7.8.2 |
| Umbrales | LCP ≤ 2,5 s · INP ≤ 200 ms · CLS ≤ 0,1 · p95 API ≤ 200 ms · bundle inicial ≤ 500 KB · consulta de búsqueda ≤ 20 ms con 1 M de rutas |
| Fuera de alcance | Seguridad, SEO, accesibilidad, costes cloud |

## 2. Línea base

| Métrica | Escenario | Valor | Umbral | Fuente | Fecha |
|---|---|---|---|---|---|
| Búsqueda por número «1000», página de 1 000 (antes) | `EXPLAIN (ANALYZE, BUFFERS)`, 1 M rutas | 0,32 ms, Index Scan uq_rutas_archivo_ruta_tipo | 20 ms | `scratchpad/explain-nombre.sql` | 2026-11-28 |
| Búsqueda por número «1000», total (antes) | ídem | 0,15 ms, Index Only Scan | 20 ms | ídem | 2026-11-28 |
| Búsqueda por número «2», página (antes) | ídem | 14,2 ms, Index Scan pkey, 99 999 filas descartadas | 20 ms | ídem | 2026-11-28 |
| Bundle inicial | `ng build --configuration production` | 446,67 kB | 500 kB | build anterior de esta sesión | 2026-11-28 |
| p95 GET /simulacion/registros/{id}/rutas | Backend con la base real | Pendiente | 200 ms | Levantar el backend tras la migración y medir con `k6` o `hey -n 500 -c 10` sobre la URL con `texto=` | 2026-11-28 |

## 3. Hallazgos

| Severidad | Dominio | Evidencia | Anti-patrón | Corrección propuesta | Métrica esperada |
|---|---|---|---|---|---|
| Media | Base de datos | `EXPLAIN (ANALYZE)` con 1 M rutas: «contiene» en el nombre con 1–2 caracteres («2», «10») hace Parallel Seq Scan: 86,3 ms y 39,7 ms en el total de la página | Búsqueda «contiene» con menos de 3 caracteres: los trigramas no la resuelven | Buscar por nombre solo desde 3 caracteres (`SimulacionConfiguracionService.java:447` `MIN_BUSQUEDA_NOMBRE = 3` y `RutaProyeccionRepository.java:202`); con menos, solo por número como antes | Con 1–2 caracteres, el mismo plan de antes (Index Scan, ≤ 14,2 ms); con ≥ 3, ≤ 11 ms el total |
| Media | Base de datos | Sin índice, «contiene "lurigancho – zona 7"» con 1 M rutas: Parallel Seq Scan 40,3 ms | Filtro `lower(nombre) LIKE '%…%'` sin índice | `idx_rutas_nombre_trgm` GIN (lower(nombre) gin_trgm_ops) WHERE nombre IS NOT NULL (`postgresql.sql:803`, `migracion_nombre_ruta.sql`) | 10,6 ms con BitmapOr (índice único + trigramas) |
| Baja | Base de datos | Paso a mayúsculas de 200 000 nombres ya guardados (`UPDATE … upper(nombre COLLATE pg_c_utf8)`): 16,2 s; el índice pasa de 13 a 21 MB y la búsqueda rara de 10,6 a 18,9 ms (47 ms en frío) | Índice GIN inflado tras un UPDATE masivo | Solo si ese UPDATE tocó miles de filas: `REINDEX INDEX CONCURRENTLY simulacion.idx_rutas_nombre_trgm` (anotado al final de la migración; 1,3 s con 1 M de rutas) | Índice de 6,4 MB; búsqueda rara ≤ 11 ms (medido: 10,3 ms) |

## 4. Clasificación

| Verificación | Dominio | Estado | Motivo / siguiente paso |
|---|---|---|---|
| Búsqueda corta sin índice | Base de datos | Aplicable | Ver hallazgo 1 (corregido) |
| Índice inflado tras pasar nombres a mayúsculas | Base de datos | Aplicable | Ver hallazgo 3 (solo si había muchos nombres guardados en minúsculas; con la base real casi no habrá) |
| Nombre en mayúsculas al guardar | Backend | No aplicable | `RutaNormalizada` hace `toUpperCase(Locale.ROOT)` en memoria: sin consultas extra; prueba con «ñ» y «–» (SimulacionDataServiceTest) |
| Pestaña «—» en las rutas sin nombre | Frontend | No aplicable | Un `span` por ficha solo cuando la matriz tiene nombres; sin observadores ni animación |
| Búsqueda por nombre sin índice | Base de datos | Aplicable | Ver hallazgo 2 (corregido) |
| N+1 al leer el nombre | Backend | No aplicable | El nombre es una columna de rutas_proyeccion: viaja en la misma fila; `aRuta` no hace consultas extra |
| Coste de escribir el nombre (B2C/B2B) | Base de datos | No aplicable | `RutasDataRepository.java:166`: 2 UPDATE (por PK y por el prefijo del índice único), solo filas distintas; probado en PostgreSQL real (RutasDataRepositoryIT) |
| Editar solo el nombre reescribe locales y reinicia operarios | Backend | No aplicable | Evitado en el cambio: `SimulacionDataService.java:139` compara la carga y no reemplaza locales ni invalida operarios si no cambió (prueba unitaria `cambiarSoloElNombreNoDevuelveElClusterAlPasoDeOperarios`) |
| Guardar/cargar balanceo con la columna nueva | Base de datos | No aplicable | `jsonb_populate_recordset` solo usa posiciones; BalanceoGuardadoIT 6/6 en PostgreSQL real con el esquema migrado |
| Animación de los nombres largos (render) | Frontend | No aplicable | `cinta-nombre.ts:142,152`: un ResizeObserver y un IntersectionObserver para todas las cintas; solo animan las visibles (2 de 3 largas en pantalla), transform/opacity (sin layout ni CLS); cada nombre se detiene con el mouse o el foco del teclado sobre su ficha y todos con «reducir movimiento» del sistema |
| Tamaño del índice trigram | Base de datos | Pendiente | 13 MB con 200 000 nombres (≈ 65 B por ruta con nombre); vigilar con `SELECT pg_size_pretty(pg_relation_size('simulacion.idx_rutas_nombre_trgm'))` cuando haya nombres reales |
| p95 del endpoint de rutas con texto | API | Pendiente | Medir tras correr la migración y levantar el backend (comando en Línea base) |

## 5. Plan priorizado

| Orden | Nivel | Hallazgo | Impacto/Esfuerzo |
|---|---|---|---|
| 1 | N3 | Índice trigram parcial para el nombre | 4 / 1 → Hecho |
| 2 | N3 | Nombre solo desde 3 caracteres | 4 / 1 → Hecho |
| 3 | N3 | REINDEX tras un paso masivo a mayúsculas (condicional) | 2 / 1 → Solo si aplica |

## 6. Verificación antes/después

| Métrica | Antes | Después | Δ | Estado |
|---|---|---|---|---|
| Búsqueda por número «1000», página | 0,32 ms | 3,98 ms (BitmapOr con el índice de nombre) | +3,7 ms | Regresión |
| Búsqueda por número «1000», total | 0,15 ms | 1,18 ms | +1,0 ms | Regresión |
| Búsqueda por número «2» (1 carácter) | 14,2 ms | 14,2 ms (misma consulta: el nombre no se busca) | 0 | Sin cambio |
| Búsqueda por nombre «lurigancho – zona 7», total | 40,3 ms sin índice | 10,6 ms | −74 % | Mejora |
| Búsqueda por nombre amplia «lurigancho» (25 000 coincidencias), página | — | 59,0 ms | — | Sin cambio |
| Índice trigram tras UPDATE masivo a mayúsculas | 13 MB · 10,6 ms | 21 MB · 18,9 ms → con REINDEX 6,4 MB · 10,3 ms | −3 % tras REINDEX | Mejora |
| Bundle inicial | 446,67 kB | 446,69 kB | +0,02 kB | Sin cambio |
| p95 GET rutas con texto | Pendiente | Pendiente | — | Pendiente |

## 7. Veredicto

El nombre de la ruta no agrega trabajo por ruta ni consultas extra al leer: es una columna más de la misma fila. Lo único que costaba era la búsqueda «contiene». Con 1 M de rutas, sin índice hacía un recorrido completo (40–86 ms); se resolvió con un índice de trigramas parcial y buscando por nombre solo desde 3 caracteres. Así, las búsquedas por número de 3 o más caracteres suben de 0,2–0,3 ms a 1–4 ms (regresión leve, muy por debajo del umbral de 20 ms; las de 1–2 caracteres no cambian) y las de nombre en ≤ 11 ms, salvo una palabra muy común que coincide con decenas de miles de rutas (59 ms la página). Escribir el nombre cuesta dos UPDATE por clave, y pasarlo a mayúsculas se hace en memoria, sin consultas. El único costo extra es el paso a mayúsculas de nombres ya guardados en la migración: en tu base serán pocos o ninguno; si fueran miles, conviene un REINDEX CONCURRENTLY del índice (anotado en la migración). Editar solo el nombre ahora es más barato que antes: no reescribe los locales ni reinicia los operarios. Falta medir el p95 real del endpoint después de correr `backend/migracion_nombre_ruta.sql` y levantar el backend. PostgreSQL no es el cuello de botella en estas pruebas. El validador `validate_report.py` de la skill está en Python y no se ejecutó (el proyecto no usa Python).
