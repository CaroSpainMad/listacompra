'use strict';
/* =====================================================================
   DATOS ESTÁTICOS: categorías, diccionario de productos, tiendas
   Para añadir palabras al clasificador: edita KEYWORDS (en singular,
   sin tildes, separadas por |). Las frases largas ganan a las cortas.
   ===================================================================== */

const CATS = [
  { id: 'fruta',      name: 'Frutas y verduras',            icon: '🥬' },
  { id: 'carne',      name: 'Carnes y charcutería',         icon: '🥩' },
  { id: 'pescado',    name: 'Pescado y marisco',            icon: '🐟' },
  { id: 'lacteos',    name: 'Lácteos y huevos',             icon: '🥛' },
  { id: 'pan',        name: 'Panadería y bollería',         icon: '🍞' },
  { id: 'despensa',   name: 'Despensa',                     icon: '🍝' },
  { id: 'aceites',    name: 'Aceites, vinagres y especias', icon: '🫒' },
  { id: 'conservas',  name: 'Conservas y salsas',           icon: '🥫' },
  { id: 'bebidas',    name: 'Bebidas',                      icon: '🥤' },
  { id: 'congelados', name: 'Congelados',                   icon: '🧊' },
  { id: 'limpieza',   name: 'Limpieza y hogar',             icon: '🧽' },
  { id: 'higiene',    name: 'Higiene y salud',              icon: '🧴' },
  { id: 'mascotas',   name: 'Mascotas',                     icon: '🐾' },
  { id: 'otros',      name: 'Otros',                        icon: '🛒' }
];
const CAT_BY_ID = Object.fromEntries(CATS.map(c => [c.id, c]));

const KEYWORDS = {
  fruta: 'manzana|manzana de asar|pera|platano|banana|naranja|mandarina|clementina|limon|lima|pomelo|uva|fresa|fresón|melon|sandia|melocoton|nectarina|paraguayo|albaricoque|ciruela|kiwi|pina|mango|papaya|aguacate|cereza|higo|granada|caqui|arandano|frambuesa|mora|datil|fruta|' +
         'tomate|tomate pera|tomate rama|tomate cherry|cebolla|cebolleta|cebolla roja|ajo|puerro|zanahoria|patata|boniato|batata|lechuga|escarola|rucula|canonigo|espinaca|acelga|col|coliflor|brocoli|repollo|lombarda|berenjena|calabacin|calabaza|pepino|pimiento|pimiento verde|pimiento rojo|judia verde|judia plana|guisante|haba|alcachofa|esparrago|apio|remolacha|rabano|champinon|seta|setas|portobello|perejil|cilantro|albahaca|menta|hierbabuena|cebollino|verdura|ensalada|brotes|endibia|nabo|chirivia|maiz fresco|mazorca|jengibre fresco|lechuga iceberg|cogollo|gazpacho fresco',
  carne: 'pollo|pechuga de pollo|muslo de pollo|pavo|pechuga de pavo|ternera|cerdo|cordero|conejo|pato|carne|carne picada|hamburguesa|salchicha|chorizo|jamon|jamon york|jamon serrano|lomo|bacon|panceta|chuleta|costilla|solomillo|pechuga|filete|albondiga|oreja|rabo|morcilla|longaniza|butifarra|fiambre|mortadela|salchichon|sobrasada|embutido|cabeza|higado|callos|codillo|secreto|presa|pluma|entrecot|vacuno|picada|lacon|chopped|foie|pate|cecina|chistorra|lomo embuchado|pincho moruno|pollo asado',
  pescado: 'pescado|merluza|salmon|bacalao|lubina|dorada|gamba|langostino|mejillon|almeja|calamar|pulpo|sepia|sardina|boqueron|rape|lenguado|trucha|marisco|cigala|rodaballo|pescadilla|bonito|caballa|chipiron|surimi|palitos de cangrejo|gula|ostra|vieira|centollo|nécora|nocora|bogavante|anguila|emperador|pez espada|atun fresco|rodaballo|salmonete|jurel|chirla|navaja|percebe|angulas',
  lacteos: 'leche|leche de avena|leche de soja|leche de almendra|bebida de avena|bebida de soja|bebida de almendra|yogur|yogurt|queso|queso de untar|queso rallado|queso fresco|mantequilla|nata|huevo|kefir|cuajada|requeson|flan|natilla|margarina|actimel|danone|mozzarella|parmesano|crema de leche|leche condensada|batido|petit suisse|skyr|nata para cocinar|queso en lonchas|lonchas de queso|philadelphia|camembert|brie|feta|burrata|mascarpone',
  pan: 'pan|pan de molde|pan bimbo|baguette|bollo|bolleria|croissant|magdalena|donut|bizcocho|tostada|tortilla de trigo|wrap|pan de hamburguesa|pan de perrito|pico|colines|panecillo|napolitana|ensaimada|rosquilla|pan integral|pan rustico|barra de pan|hogaza|chapata|tarta|palmera|sobao|torta|pan de pita|pan tostado|biscote',
  despensa: 'pasta|espagueti|macarron|tallarin|fideo|arroz|harina|azucar|cafe|nescafe|cacao|colacao|nesquik|cereal|cereales|galleta|legumbre|garbanzo|lenteja|judia|alubia|fabada|levadura|maicena|pan rallado|avena|muesli|frutos secos|almendra|nuez|cacahuete|pipas|pistacho|miel|chocolate|turron|mazapan|polvoron|te|infusion|manzanilla|tapioca|cuscus|quinoa|sopa|caldo|pure|gelatina|snack|patatas fritas|patatas chips|chips|palomitas|regaliz|caramelo|chicle|edulcorante|sacarina|bicarbonato|crema de cacao|nutella|mermelada|membrillo|lasana|canelones|pasta fresca|arroz bomba|noodles|ramen|tortita|torta de maiz|nachos|pasas|ciruela pasa|dátil|cola cao|azucar moreno|azucar glas|colorante alimentario|sirope|sucedaneo de cafe|cafe molido|capsula|capsulas de cafe|cafe soluble',
  aceites: 'aceite|aceite de oliva|aceite de girasol|aceite de oliva virgen extra|vinagre|vinagre de vino|vinagre balsamico|vinagre de manzana|vinagre salsa|sal|sal gorda|sal fina|sal de cocina|pimenton|pimenton dulce|pimenton picante|pimenton de la vera|pimienta|oregano|tomillo|romero|laurel|comino|curcuma|canela|nuez moscada|clavo|azafran|curry|hierba|hierbas provenzales|especia|ajo en polvo|jengibre|pimiento chorizero|pimiento choricero|choricero|pimiento seco|guindilla|cayena|sazonador|sal marina|flor de sal|ñora|nora|perejil seco|eneldo|mostaza en grano',
  conservas: 'anchoa|atun|atun en lata|mejillon en escabeche|mejillon natural|mejillon|escabeche|sardinilla|berberecho|conserva|lata|tomate frito|tomate triturado|tomate natural|salsa|salsa de tomate|mayonesa|ketchup|mostaza|alioli|pisto|aceituna|pepinillo|encurtido|alcaparra|piquillo|pimiento del piquillo|maiz dulce|maiz en lata|esparrago en lata|garbanzos cocidos|lentejas cocidas|alubias cocidas|bote|tomate en conserva|pimiento asado|bonito en aceite|caballa en aceite|sardinas en aceite|melva|navajas en conserva|pulpo en conserva|salsa barbacoa|salsa soja|salsa brava|sofrito|bechamel|pure de patata|gazpacho|salmorejo|crema de verduras|crema de calabacin|alcachofas en conserva|champinones en conserva|setas en conserva|palmitos|ensaladilla|cebolla frita|tomate seco|pasta de tomate|concentrado de tomate|pesto|guacamole|hummus|tahini|salsa carbonara|fumet',
  bebidas: 'agua|agua con gas|cerveza|vino|vino blanco|vino tinto|vino rosado|cava|champan|sidra|refresco|coca cola|cocacola|fanta|sprite|seven up|7up|pepsi|kas|bitter kas|tonica|aquarius|nestea|zumo|gaseosa|licor|ron|whisky|ginebra|vodka|sangria|tinto de verano|cola|isotonica|bebida energetica|red bull|monster|horchata|mosto|sin alcohol|malta|limonada|cafe frio|brandy|anis|pacharan|vermut|vermouth|cerveza sin alcohol|clara|radler|mahou|estrella|cruzcampo|heineken|san miguel|agua mineral|bebida isotonica|te frio|kombucha|batido de cacao|tomate zumo|lambrusco|rioja|ribera|rueda|albarino|verdejo|garrafa de agua|pack de agua|botella de agua',
  congelados: 'congelado|pizza|helado|croqueta|empanadilla|nugget|varita|patata congelada|guisante congelado|verdura congelada|tarta helada|hielo|san jacobo|pescado congelado|gamba congelada|menestra congelada|sorbete|cono|polo|lasana congelada|calamares congelados|rebozado|patatas fritas congeladas|bolsa de hielo|pizzas|empanada congelada|croquetas|pescado empanado|palitos de merluza|aros de cebolla|alitas|hamburguesa congelada|espinacas congeladas|brocoli congelado|fruta congelada|frutos rojos congelados|masa de hojaldre|masa de pizza|masa quebrada|hojaldre|pasta brick|obleas',
  limpieza: 'detergente|suavizante|lejia|lavavajillas|fregasuelos|limpiador|limpiacristales|estropajo|bayeta|fregona|escoba|recogedor|bolsa de basura|bolsa basura|basura|papel de cocina|papel cocina|servilleta|papel aluminio|aluminio|film|papel de horno|pila|bombilla|ambientador|insecticida|quitagrasas|desatascador|guante|esponja|cubo|pastilla lavavajillas|sal lavavajillas|abrillantador|vela|cerilla|mechero|carbon|antical|quitamanchas|limpiahogar|multiusos|desinfectante|friegasuelos|friegaplatos|gel lavavajillas|bolsa congelacion|bolsa de congelar|tapper|rollo de cocina|pañuelo de tela|trapo|plumero|pinza|colgador|percha|cinta adhesiva|celo|pegamento|pilas|ambientador',
  higiene: 'kleenex|panuelo|panuelos de papel|papel higienico|champu|gel|gel de ducha|jabon|jabon de manos|desodorante|pasta de dientes|dentifrico|cepillo de dientes|cepillo|colonia|crema hidratante|crema corporal|crema solar|crema de manos|crema facial|compresa|tampon|panal|toallita|toallitas|algodon|bastoncillo|maquinilla|espuma de afeitar|acondicionador|mascarilla|hilo dental|enjuague|colutorio|paracetamol|ibuprofeno|tirita|gasa|alcohol|agua oxigenada|condon|protector solar|after sun|laca|tinte|esmalte|quitaesmalte|compresas|protegeslip|copa menstrual|termometro|mascarillas|gel hidroalcoholico|vitamina|vitaminas|colirio|suero|jarabe|pastillas|medicamento|talco|colonia infantil|cuchilla|depilatoria|cera depilatoria|aftershave|perfume|lentillas|liquido de lentillas|tiritas|venda|antiseptico|betadine|vaselina|balsamo labial|cacao labial|pañuelo',
  mascotas: 'perro|gato|pienso|arena|arena de gato|comida de gato|comida de perro|snack perro|mascota|collar|correa|hueso|pienso de gato|pienso de perro|latas de gato|latas de perro|antipulgas|pienso para perro|pienso para gato|sobres gato|sobres de gato|golosinas perro|golosinas gato|pajaro|alpiste|pez|comida de peces|conejo enano|hamster'
};

/* Nombres habituales para las sugerencias al escribir */
const COMMON = [
  'Leche','Leche de avena','Huevos','Pan','Pan de molde','Mantequilla','Yogures','Queso','Queso de untar','Queso rallado','Nata','Jamón York','Jamón serrano','Chorizo','Salchichas','Lomo','Costillas','Pollo','Pechuga de pollo','Pavo','Ternera','Carne picada','Cordero','Salmón','Merluza','Bacalao','Gambas','Calamares','Pulpo','Mejillones','Atún en lata','Anchoas','Arroz','Pasta','Macarrones','Espaguetis','Harina','Azúcar','Sal','Aceite de oliva','Aceite de girasol','Vinagre','Tomate frito','Mayonesa','Ketchup','Mostaza','Aceitunas','Pimentón','Hierbas provenzales','Pimienta','Tomates','Cebollas','Cebolletas','Ajos','Puerros','Patatas','Zanahorias','Lechuga','Pimientos','Pepino','Calabacín','Berenjenas','Champiñones','Espinacas','Acelgas','Judías verdes','Coliflor','Brócoli','Alcachofas','Espárragos','Plátanos','Manzanas','Peras','Naranjas','Limones','Fresas','Uvas','Aguacates','Kiwis','Melón','Sandía','Agua','Cerveza','Vino tinto','Vino blanco','Refresco de cola','Zumo de naranja','Café','Cacao','Galletas','Cereales','Lentejas','Garbanzos','Judías','Alubias','Papel higiénico','Papel de cocina','Kleenex','Servilletas','Detergente','Suavizante','Lavavajillas','Lejía','Estropajo','Bolsas de basura','Gel de ducha','Champú','Pasta de dientes','Desodorante','Pizza','Helado','Croquetas','Verdura congelada','Guisantes','Pienso','Arena de gato'
];

/* Búsqueda de precio: cada tienda tiene su enlace. Edita aquí si cambia alguna web. */
const STORES = [
  { id: 'google',    name: 'Google Shopping', url: q => `https://www.google.com/search?tbm=shop&q=${q}` },
  { id: 'mercadona', name: 'Mercadona',       url: q => `https://tienda.mercadona.es/search-results?query=${q}` },
  { id: 'carrefour', name: 'Carrefour',       url: q => `https://www.google.com/search?q=${q}+site%3Acarrefour.es` },
  { id: 'dia',       name: 'Dia',             url: q => `https://www.google.com/search?q=${q}+site%3Adia.es` },
  { id: 'alcampo',   name: 'Alcampo',         url: q => `https://www.google.com/search?q=${q}+site%3Aalcampo.es` },
  { id: 'ahorramas', name: 'Ahorramás',       url: q => `https://www.google.com/search?q=${q}+site%3Aahorramas.com` },
  { id: 'eroski',    name: 'Eroski',          url: q => `https://www.google.com/search?q=${q}+site%3Aeroski.es` },
  { id: 'lidl',      name: 'Lidl',            url: q => `https://www.google.com/search?q=${q}+site%3Alidl.es` }
];

const UNITS = ['', 'kg', 'l', 'pack'];
const UNIT_LABEL = { '': 'ud', kg: 'kg', l: 'l', pack: 'pack' };

/* ------------------------- Normalización y clasificación ------------------------- */
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function variants(tok) {
  const v = new Set([tok]);
  if (tok.length > 3 && tok.endsWith('es')) v.add(tok.slice(0, -2));
  if (tok.length > 2 && tok.endsWith('s')) v.add(tok.slice(0, -1));
  if (tok.length > 4 && tok.endsWith('ces')) v.add(tok.slice(0, -3) + 'z');
  return v;
}
/* clave estable para comparar nombres (duplicados, historial) */
function normKey(name) {
  return norm(name).split(' ').filter(Boolean).map(w => {
    if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
    return w;
  }).join(' ');
}

const RULES = [];
for (const [cat, list] of Object.entries(KEYWORDS)) {
  for (const phrase of list.split('|')) {
    const words = norm(phrase).split(' ').filter(Boolean);
    if (!words.length) continue;
    RULES.push({ cat, words, score: words.join('').length + words.length * 0.5 });
  }
}

function classify(name) {
  const toks = norm(name).split(' ').filter(Boolean);
  const sets = toks.map(variants);
  let best = null;
  for (const r of RULES) {
    const n = r.words.length;
    if (n > toks.length) continue;
    for (let j = 0; j + n <= toks.length; j++) {
      let ok = true;
      for (let k = 0; k < n; k++) { if (!sets[j + k].has(r.words[k])) { ok = false; break; } }
      if (ok) { if (!best || r.score > best.score) best = r; break; }
    }
  }
  return best ? best.cat : 'otros';
}

/* Lista inicial: se carga la primera vez que se abre la app (y desde Ajustes → Lista inicial).
   Un producto repetido se queda una sola vez. */
const SEED_LIST = [
  'Puerros', 'Anchoas', 'Cebolletas', 'Kleenex', 'Vinagre', 'Garbanzos', 'Lentejas', 'Pasta', 'Pimentón dulce',
  'Hierbas provenzales', 'Lechuga', 'Sal de cocina', 'Harina', 'Vino blanco', 'Limones', 'Seven Up', 'Bitter Kas',
  'Judías', 'Alcachofas', 'Berenjenas', 'Acelgas', 'Espinacas', 'Mayonesa', 'Queso de untar', 'Pavo', 'Carne picada',
  'Aceite grande', 'Aceite pequeño', 'Vinagre salsa', 'Nescafe', 'Pimiento chorizero', 'Mejillones naturales', 'Pizzas',
  'Oreja', 'Leche de avena', 'Pan de molde', 'Manzana de asar', 'Espárragos', 'Peras', 'Coliflor', 'Mejillones en escabeche',
  'Azúcar', 'Pepinillos en vinagre', 'Calabacín', 'Sardinillas en escabeche'
];
