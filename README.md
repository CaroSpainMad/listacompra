# Lista de la compra (PWA)

App web instalable para la lista de la compra. Funciona sin conexión y guarda los datos en el propio dispositivo.

## Qué hace

- Alta manual con cantidades y unidades ("2 kg manzanas", "1,5 l leche", "leche x2", "pan 1,20 €").
- Varias listas con nombre (compra semanal, Navidad…): crear, abrir, renombrar (también la inicial) y borrar. Toca el título de la pantalla principal. Los habituales y los precios son comunes a todas.
- Lista inicial de 45 productos que se carga la primera vez que se abre la app (se puede volver a añadir desde Ajustes; editable en `SEED_LIST`, en `data.js`).
- Clasificación automática por secciones del supermercado (editable; la app recuerda tus correcciones).
- Alta por foto con OCR (listas impresas), por código de barras, por voz y pegando texto. Todo pasa por una pantalla de revisión antes de entrar en la lista.
- Foto de ticket (OCR) para tres cosas, a elegir: actualizar precios, guardar artículos nuevos en habituales y comprobar que has comprado todo (marca lo comprado, señala lo que falta y los extras fuera de lista). Se puede comparar con la lista abierta, con otra lista guardada o con una compra ya terminada (atajo «🧾 Ticket» en Compras anteriores).
  El ticket se puede subir en foto, **pegando su texto** (botón «📋 Pegar texto», lee el portapapeles) o con un **archivo .txt** (tickets digitales). Formato de cada línea: *unidades descripción precio* (`2 yogur natural 1,10`, `0,512 kg manzanas 1,53`); la app calcula el precio por unidad, kg o l dividiendo el importe entre las unidades. Los packs (huevos, «1 docena», bandejas…) no se dividen: «12 huevos 3,60» es el precio del pack de 12. Siempre puedes corregir las unidades de una línea a mano y la app lo recuerda para ese producto. El proceso tiene 2 pasos: **1) Revisar** cada línea con semáforo (🟢 seguro, 🟠 dudoso, 🔴 no reconocido), corrigiendo precio o producto y decidiendo qué actualiza tus habituales; **2) ¿Falta algo?**, con el resumen de lo actualizado y lo que no aparece en el ticket. Los habituales se pueden editar (nombre, precio, unidad, sección) tocándolos en la pestaña Habituales.
- Precios por producto con historial, total estimado y total del carro.
- Atajos para buscar el precio en la web (Google Shopping, Mercadona, Carrefour, Dia, Alcampo, Ahorramás, Eroski, Lidl).
- Habituales, compras anteriores (con "Repetir"), compartir lista como texto, copia de seguridad en JSON.
- Orden de secciones configurable, tema claro/oscuro, modo "pantalla encendida".
- Acepta "Compartir" desde otras apps (por ejemplo, una lista pegada desde WhatsApp) cuando está instalada en Android.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | Estructura de la app |
| `styles.css` | Estilos |
| `data.js` | Categorías, diccionario de productos, tiendas |
| `app.js` | Lógica principal (lista, edición, historial, ajustes) |
| `tools.js` | OCR, código de barras y voz |
| `sw.js` | Service worker (modo sin conexión) |
| `manifest.webmanifest` | Datos de instalación |
| `icons/` | Iconos |

## Publicar en GitHub Pages

Settings → Pages → Source: "Deploy from a branch" → Branch: `main`, carpeta `/ (root)`.
La app queda en `https://carospainmad.github.io/listacompra/`.

## Notas técnicas

- Los datos están en `localStorage` (`listacompra:v1`). No hay sincronización entre dispositivos: usa Exportar/Importar en Ajustes.
- OCR: Tesseract.js (se descarga de jsdelivr al primer uso y queda en caché).
- Código de barras: `BarcodeDetector` (Chrome/Android). Nombre desde Open Food Facts; precios desde Open Prices (colaborativos, cobertura limitada).
- Para actualizar la app instalada tras un cambio, sube la constante `VERSION` de `sw.js`.
- Para añadir palabras al clasificador, edita `KEYWORDS` en `data.js`.


## Comparar precios en tiendas

Cada producto de la lista tiene un botón 🔎: abre enlaces a las tiendas que elijas en Ajustes (la búsqueda se abre en otra pestaña) y un campo para guardar el precio que encuentres. En la revisión del ticket, las líneas 🟠 y 🔴 tienen un desplegable «🔎 Buscar precio en tiendas». La app no lee los precios de las webs (el navegador no lo permite): el precio lo apuntas tú.

## Orden

La lista se puede ordenar **por secciones** o **A-Z** (en A-Z cada producto lleva el icono de su sección). Los habituales, por **más usados**, **A-Z** o **secciones**. La elección se guarda en el dispositivo.

## Búsqueda de precios de habituales

En Habituales cada producto tiene un 🔎 (enlaces a tus tiendas y campo de precio). Para varios a la vez: marca casillas una a una, «Todos», «Sin precio» o una sección entera (en orden Secciones) y pulsa «🔎 Buscar precios (N)». Se abre una cola: producto 1 de N con sus enlaces de tienda, escribes el precio y «Guardar y siguiente» (o «Saltar»). Al terminar se resume cuántos se guardaron. El precio se guarda también en la lista abierta si el producto está en ella.

## Supermercados
Cada ticket y cada precio se guardan con su **supermercado**. En el paso 1 del ticket hay un selector «🏪 Supermercado del ticket»: la app intenta reconocerlo en el texto (Ahorramás, Mercadona, Carrefour, Alcampo, Lidl, Aldi, Dia, Eroski, El Corte Inglés, etc.) y, si no puede, propone el principal; también puedes elegir «➕ Otro supermercado…» y escribir su nombre. Al comparar con lo anterior solo se usa el precio de **ese** supermercado.

«Comparar con» tiene la opción **➖ Ninguna**: el ticket se guarda y actualiza precios sin compararlo con ninguna lista ni compra (se salta el paso 2).

- Los datos anteriores (habituales con precio, historial y compras) pasan a **Ahorramás** al actualizar.
- El supermercado **principal** (Ajustes → 🏪 Mis supermercados, por defecto Ahorramás) es el que fija el precio con el que la lista estima el total; si un producto no tiene precio ahí, se usa el último apuntado.
- Habituales: filtro por supermercado (también para la búsqueda masiva de precios), ficha con la tabla «Precios por supermercado» (✅ el más barato) y los tickets subidos quedan en «📄 Tickets subidos», con su detalle.
- Datos: `state.stores` (nombres), `settings.defStore` (principal), `history[...].sp[supermercado] = {price, unit, last}` y `state.tickets`. No confundir con `settings.stores`, que son los atajos 🔎 de búsqueda web.

## Equivalencias, copia de seguridad y accesibilidad
- **Equivalencias por supermercado:** si en un ticket enlazas una línea con uno de tus productos (también con «🔍 Otro producto mío…»), la app recuerda que en ese supermercado esa línea es ese producto, y la próxima vez la reconoce sola (🟢 «Recordado…»). Se ven y se olvidan desde la ficha del habitual; corregirla en un ticket también la olvida. Datos: `state.alias[supermercado][línea] = {k, t}`.
- **Copia de seguridad:** Ajustes muestra cuándo exportaste la última copia y, al abrir la app, avisa (como máximo una vez cada 7 días) si tienes precios o tickets y llevas más de 14 días sin exportar. Si el navegador no deja guardar, la app lo dice en vez de fallar en silencio.
- **Habituales → ✕** ahora se puede deshacer.
- Foco de teclado visible en todos los controles, áreas táctiles de 44 px, colores de estado como tokens y barras de progreso con `transform`.

## Pantalla principal (rediseño v1.10.0)

Pensada para usarla de pie y con una mano:

- Abajo, en la zona del pulgar: campo para añadir (con micrófono), botón «Añadir con…» (foto, código de barras, pegar) y «+».
- Casillas a la derecha, filas de 64 px y tipografía Atkinson Hyperlegible (incluida en `fonts/`, funciona sin conexión).
- El precio se ve como una etiqueta amarilla; tocarla abre la comparación de precios en tiendas. Tocar el total de arriba abre el resumen de la lista.
- El orden de la lista (por secciones o A-Z) está en el menú ⋮.
- No cambia ninguna función ni los datos guardados.

## Habituales compacto y actualización (v1.10.1)

- Cada habitual ocupa una fila: casilla, nombre (máximo 2 líneas), precio y veces comprado, y un botón + para añadirlo a la lista. «Buscar precio en tiendas» y «Olvidar este producto» están dentro de la hoja que se abre al tocar el producto (el olvidar se puede deshacer).
- El service worker revalida siempre con el servidor, para no mezclar archivos nuevos con copias viejas del navegador.
