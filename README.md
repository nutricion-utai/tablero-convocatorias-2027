# Convocatorias de alimentos 2027 · PNCM

Tablero en línea del avance de los procesos de adquisición de alimentos 2027 de las UT/OCT del Programa Nacional Cuna Más. Muestra lo que registran las especialistas en nutrición en la herramienta web de convocatorias (Apps Script) y se actualiza solo, al instante, cada vez que alguien guarda un proceso.

Dirección: https://nutricion-utai.github.io/tablero-convocatorias-2027/

Los datos solo cargan con la clave de acceso que entrega la UTAI. El código de esta página es público; los datos no están en este repositorio, sino en Firestore, protegidos por las reglas de `firebase/firestore.rules`.

## Pestañas

- **Resumen**: cifras generales (incluidos el % de CG con proveedores adjudicados de perecibles y no perecibles y el % con adjudicación parcial), paso del registro en que está cada proceso, acto del cronograma que se realiza hoy, alertas de convocatoria pública sin invitación a la agricultura familiar culminada antes de su inicio y avance por UT/OCT con su sectorista.
- **Procesos**: lista con estado a la fecha, avance de los 12 pasos del numeral 7 de la Directiva, acto del cronograma, ámbito y resultado. Se descarga en CSV. Cada fila abre el detalle del proceso (pasos, cronograma, postores, resultados y precios).
- **Cronograma**: agenda de los próximos 7, 14 o 30 días y diagrama de los cronogramas (Anexo 3) con la fecha de hoy.
- **Resultados y precios**: paquetes adjudicados y desiertos, proporción de alimentos adjudicados por invitación directa AF por UT/OCT, precios adjudicados por alimento (mínimo, mediana y máximo) y resultados por paquete.
- **Proveedores adjudicados**: proveedores con al menos un alimento adjudicado, con su RUC (desde la herramienta 2.0.99, también el de las personas naturales), UT/OCT, procesos, paquetes, alimentos adjudicados y modalidad; cada fila se despliega con sus paquetes (estado del proceso y precio final ofertado en convocatoria pública). Búsqueda por nombre o RUC y descarga en CSV. Debajo, el listado de proveedores con corte a la fecha (una fila por UT/OCT y proveedor, con el N° de CG de alimentos no perecibles y perecibles), filtrable desde los encabezados y descargable en CSV. Se arma con los precios adjudicados que ya publica la herramienta.
- **Reporte Ley 31071**: situación del reporte semestral de la Ley N° 31071, Ley de Compras Estatales de Alimentos de Origen en la Agricultura Familiar, de cada UT/OCT en el semestre vigente: memorando que lo requiere y plazo, invitaciones AF del semestre y las que falta culminar (condición para emitir), último guardado de las respuestas y último Word generado; la tabla se filtra desde sus encabezados, como en una hoja de cálculo. No muestra las respuestas ni quién las registró (desde la herramienta 2.0.83).
- **Actividad**: últimos registros hechos en la herramienta (los 20 más recientes de cada UT/OCT), con los mismos filtros de las demás pestañas.

Los filtros (sectorista, UT/OCT, modalidad y búsqueda) se aplican a todas las pestañas y se recuerdan en el navegador.

## Archivos

- `index.html`: estructura y estilos.
- `logica.js`: reglas sin pantalla (estado a la fecha, acto vigente, alertas AF, agenda, precios). Son las mismas de la herramienta 2.0.58 (`Calc.estadoPorFechas` y `Calc.alertasAgriculturaFamiliar`).
- `app.js`: la pantalla.
- `boot.mjs`: ingreso con la clave (Firebase Authentication) y lectura en vivo de Firestore.
- `apps-script/TableroConvocatorias.gs`: archivo que se agrega a la herramienta de convocatorias para publicar en Firestore.
- `firebase/firestore.rules`: reglas de Firestore del proyecto `tablero-envios-pncm`.
- `INSTALACION.md`: pasos para ponerlo en marcha, compartirlo y cambiar la clave.

## Datos en Firestore (proyecto `tablero-envios-pncm`)

| Documento | Contenido |
|---|---|
| `conv2027/meta` | UT/OCT, sectorista de cada una, feriados y versión de la herramienta |
| `conv2027/vivo` | últimos 60 registros de todas las UT/OCT (aviso en vivo) |
| `conv2027/datos/vivo/{UT}` | últimos 20 registros de cada UT/OCT (pestaña Actividad; desde la herramienta 2.0.72) |
| `conv2027/estado` | hora de la última revisión completa |
| `conv2027/r31071` | situación del reporte semestral de la Ley N° 31071 de cada UT/OCT (desde la herramienta 2.0.83) |
| `conv2027/datos/procesos/{id}` | un documento por proceso real |
| `conv2027/datos/precios/{id}` | precios adjudicados del proceso |

No se publican los procesos de prueba, las claves, los correos de los usuarios. Desde la herramienta 2.0.99 sí se publican los RUC de personas naturales (los que empiezan con 10), a pedido de la UTAI, y la lista de CG de cada proceso (`cgs`, por CUI) para contar los CG con paquetes adjudicados.
