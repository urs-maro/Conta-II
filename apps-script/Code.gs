/**
 * Bon Scanner – primește rânduri de la aplicația Android și le adaugă în foaia "Registru".
 * După fiecare adăugare SORTEAZĂ toate înregistrările după dată (coloana B),
 * deci registrul rămâne mereu în ordine cronologică, oricând ai scana un document.
 * Formulele din A (Nr.) și J/K/L (solduri) depind doar de poziția rândului,
 * așa că se recalculează singure după sortare.
 */
const SHEET = 'Registru';
const FIRST_ROW = 11;   // primul rând cu înregistrări
const VERSION = 'v11-iphone';

/**
 * Formulele se scriu cu ',' intre argumente; in foile cu format romanesc (si altele cu virgula zecimala)
 * Sheets cere ';'. fx() adapteaza formula la formatul foii. (Formulele noastre nu contin virgule in texte.)
 */
function fx(formula) {
  const loc = SpreadsheetApp.getActive().getSpreadsheetLocale() || 'en_US';
  return /^(en|ja|zh|ko|th|he|iw|hi)/i.test(loc) ? formula : formula.replace(/,/g, ';');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let p = JSON.parse(e.postData.contents);
    if (p.mode === 'citeste') return out(citesteBon_(String(p.text || '')));
    if (p.mode === 'salveaza') {
      const conv = dinScurtatura_(p);
      if (conv.error) return out({ ok: false, error: conv.error });
      p = conv;
    }
    if (String(p.cif || '') !== '55557417') return out({ ok: false, error: 'CUI lipsă' });
    if (!/^[FGHI]$/.test(p.column)) return out({ ok: false, error: 'coloană invalidă' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return out({ ok: false, error: 'dată invalidă' });
    if (p.aport === true && p.column === 'I') {
      // plată din banii personali ai titularului: aport (încasare numerar) + plata (numerar), aceeași zi
      const aport = {
        date: p.date, document: 'Aport titular',
        partner: 'Titular – plată ' + (p.partner || p.document || '') + ' din bani personali',
        category: 'Aport / retragere titular', amount: p.amount, column: 'G',
      };
      const rows = adaugaRanduri([aport, p]);
      return out({ ok: true, row: rows[1], aportRow: rows[0], version: VERSION });
    }
    const rows = adaugaRanduri([p]);
    return out({ ok: true, row: rows[0], version: VERSION });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* =====================================================================
 * SCURTĂTURA iPHONE
 * 1) {mode:'citeste', text}  → câmpuri propuse (nu scrie nimic în tabel)
 * 2) {mode:'salveaza', cif, data:'zz.ll.aaaa', document, partener, categorie,
 *     suma:'123,45', tip:'Plată'|'Încasare', metoda:'Card firmă'|'Cash firmă'|'Banii mei personali'}
 * ===================================================================== */
const CATEGORII = ['Încasare servicii IT', 'Taxe și impozite', 'Contabilitate', 'Comisioane bancare',
  'Abonamente software', 'Echipamente', 'Utilități', 'Combustibil', 'Auto (întreținere, asigurări, taxe)',
  'Aport / retragere titular', 'Altele'];

function dinScurtatura_(p) {
  const m = String(p.data || '').trim().match(/^(\d{1,2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{4})$/);
  if (!m) return { error: 'dată invalidă (scrie zz.ll.aaaa)' };
  const iso = m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  const suma = Number(String(p.suma || '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!(suma > 0)) return { error: 'sumă invalidă' };
  const incasare = /^înc|^inc/i.test(String(p.tip || ''));
  const metoda = String(p.metoda || '');
  const personal = !incasare && /personal/i.test(metoda);
  const banca = /card|banc/i.test(metoda) && !personal;
  const column = incasare ? (banca ? 'F' : 'G') : (banca ? 'H' : 'I');
  const cat = CATEGORII.indexOf(p.categorie) >= 0 ? p.categorie : 'Altele';
  return { cif: String(p.cif || ''), date: iso, document: String(p.document || ''), partner: String(p.partener || ''),
           category: cat, amount: suma, column: column, aport: personal };
}

function contineCuiPropriu_(text) {
  const re = /(?<![0-9])[5S][\s.\-]?[5S][\s.\-]?[5S][\s.\-]?[5S][\s.\-]?7[\s.\-]?4[\s.\-]?[1IL|][\s.\-]?7(?![0-9])/;
  return re.test(String(text).toUpperCase());
}

function sumeInRand_(r) {
  const re = /(?<![\d.,%])(\d{1,3}(?:[ .]\d{3})+|\d+)\s?[.,]\s?(\d{2})(?![\d%])(?!\s*%)/g;
  const out = []; let m;
  while ((m = re.exec(r)) !== null) out.push(Number(m[1].replace(/[ .]/g, '') + '.' + m[2]));
  return out;
}

function esteRandTaxe_(up) {
  return /TVA|TAXE|%|SUBTOTAL|\bREST\b/.test(up);
}

function suma_(rows) {
  const chei = ['TOTAL DE PLATA', 'TOTAL DE PLATĂ', 'TOTAL PLATA', 'TOTAL GENERAL', 'TOTAL LEI', 'TOTAL'];
  for (const k of chei) {
    for (let i = 0; i < rows.length; i++) {
      const up = rows[i].toUpperCase();
      if (up.indexOf(k) < 0 || esteRandTaxe_(up)) continue;
      const vecini = [rows[i], rows[i + 1], rows[i - 1]].filter(x => x !== undefined && !esteRandTaxe_(String(x).toUpperCase()));
      for (const v of vecini) { const a = sumeInRand_(v); if (a.length) return Math.max.apply(null, a); }
    }
  }
  // rezervă: suma care se repetă cel mai des (apare la total, card, plată), apoi cea mai mare
  const toate = []; rows.forEach(r => { if (!esteRandTaxe_(r.toUpperCase())) toate.push.apply(toate, sumeInRand_(r)); });
  if (!toate.length) return null;
  const n = {}; toate.forEach(v => { n[v] = (n[v] || 0) + 1; });
  return Number(Object.keys(n).sort((a, b) => (n[b] - n[a]) || (b - a))[0]);
}

function data_(text) {
  const t = text.replace(/(\d)[Oo](?=\d)/g, '$10');
  const gasite = {};
  const add = (y, mo, d) => {
    if (y < 2015 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return;
    const k = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    gasite[k] = (gasite[k] || 0) + 1;
  };
  const S = '\\s*[./\\-]\\s*';
  let m;
  const r1 = new RegExp('(?<!\\d)(\\d{1,2})' + S + '(\\d{1,2})' + S + '(\\d{4})(?!\\d)', 'g');
  while ((m = r1.exec(t)) !== null) add(+m[3], +m[2], +m[1]);
  const r2 = new RegExp('(?<!\\d)(\\d{4})' + S + '(\\d{1,2})' + S + '(\\d{1,2})(?!\\d)', 'g');
  while ((m = r2.exec(t)) !== null) add(+m[1], +m[2], +m[3]);
  const chei = Object.keys(gasite);
  if (!chei.length) return null;
  return chei.sort((a, b) => gasite[b] - gasite[a])[0];
}

function document_(text, factura) {
  const rows = text.split(/\r?\n/).map(r => r.trim()).filter(Boolean);
  if (factura) {
    for (let i = 0; i < Math.min(rows.length, 8); i++) {
      let h = rows[i].match(/^Factura(?:\s+fiscal[aă])?\s*(?:seria\s*)?([A-Z]{0,6}\s?\d{3,})?$/i);
      if (!h) continue;
      if (h[1]) return 'Factura ' + h[1].replace(/\s+/g, '');
      const urm = (rows[i + 1] || '').match(/^([A-Z]{0,6}\s?\d{3,})$/i);
      if (urm) return 'Factura ' + urm[1].replace(/\s+/g, '');
    }
  }
  let m = text.match(/factur[aă](?:\s+fiscal[aă])?.{0,40}?(?:seria\s*([A-Z]{1,6})\s*)?(?:nr\.?|num[aă]r)\s*[:.]?\s*([A-Z]{0,6}\s?\d+)/i);
  if (factura && m) return 'Factura ' + [m[1], m[2]].filter(Boolean).join(' ');
  m = text.match(/^\s*Factura\s*\n?\s*([A-Z]{0,6}\s?\d{3,})/im) || text.match(/Factura\s+([A-Z]{0,6}\s?\d{5,})/i);
  if (factura && m) return 'Factura ' + m[1].trim();
  const bon = [/(?:nr\.?\s*bon|num[aă]r\s*bon|bon\s*(?:fiscal)?\s*nr\.?)\s*[:.]?\s*(\d+)/i, /\bBF\s*[:.]?\s*(\d+)/i,
    /num[aă]r\s*tranzac[tț]ie\s*[:.]?\s*([\d\/\-]+)/i, /Achitat cu bon fiscal nr\.?\/data:?\s*(\d+)/i];
  for (const re of bon) { m = text.match(re); if (m) return 'Bon fiscal ' + m[1]; }
  return factura ? 'Factura' : 'Bon fiscal';
}

function propriu_(s) { const u = s.toUpperCase(); return u.indexOf('CRETU') >= 0 || u.indexOf('CREȚU') >= 0 || u.indexOf('CREŢU') >= 0 || contineCuiPropriu_(u); }

function curataFirma_(s) {
  return s.trim().replace(/^S\.?\s?C\.?\s+/i, '').replace(/\bS\.?\s?R\.?\s?L\.?$/i, 'SRL').replace(/\bS\.\s?A\.?$/i, 'SA').replace(/\s+/g, ' ');
}

function partener_(rows, incasare) {
  const firma = /(?<![A-Z])(S\.?\s?R\.?\s?L\.?|S\.?\s?A\.?|PFA|I\.?\s?I\.?|SRL-D|SOFTWARE|MARKETING)(?![A-Z])/i;
  if (incasare) {
    const i = rows.findIndex(r => /cump[aă]r[aă]tor|client|beneficiar/i.test(r));
    if (i >= 0) { const c = rows.slice(i, i + 4).find(r => firma.test(r) && !propriu_(r)); if (c) return curataFirma_(c.replace(/^.*?:/, '')); }
  }
  // pe facturi: rândul de după „Furnizor”
  const f = rows.findIndex(r => /^\s*furnizor/i.test(r));
  if (f >= 0) {
    const dupa = rows[f].replace(/^\s*furnizor\s*:?/i, '').trim() || rows[f + 1] || '';
    const nume = dupa.split(/\s{2,}|Client:/)[0];
    if (nume && !propriu_(nume)) return curataFirma_(nume);
  }
  const c = rows.slice(0, 8).find(r => firma.test(r) && !propriu_(r)) || rows.find(r => (r.match(/[A-Za-zĂÂÎȘȚăâîșț]/g) || []).length >= 4 && !propriu_(r)) || '';
  return curataFirma_(c);
}

function produs_(rows) {
  const stop = /^\s*(TOTAL|SUBTOTAL|TVA|CARTE|CARD|NUMERAR|REST)/i;
  const marker = rows.findIndex(r => /BON FISCAL|NUMAR TRANZ|NR\.? BON|Denumire produs/i.test(r));
  for (const r of rows.slice(marker + 1)) {
    if (stop.test(r)) break;
    if (/\d{1,4}\s*[.\/-]\s*\d{1,2}\s*[.\/-]\s*\d{2,4}/.test(r)) continue;
    const nume = r.replace(/^[*#\s\d]+/, '').replace(/\b\d+([.,]\d+)?\s*(L|KG|BUC)?\s*X\s*/i, '')
      .replace(/(\d{1,3}(?:[ .]\d{3})+|\d+)\s?[.,]\s?\d{2,4}/g, '').replace(/\s+[A-E]$/, '').replace(/\b(l|buc|kg)\b/gi, '')
      .replace(/\s+/g, ' ').trim();
    if (/^(U\.?\s?M\.?|Cant\.?|Pret|Valoare|TVA|\(?RON|Nr\.?|Total|Subtotal)\b/i.test(nume)) continue;
    if ((nume.match(/[A-Za-z]/g) || []).length >= 4 && !/NUMAR|POS|CASA|CIF|COD|Pret|Valoare/i.test(nume)) {
      return nume.toLowerCase().replace(/^\w/, c => c.toUpperCase());
    }
  }
  return null;
}

function categorie_(text, incasare) {
  if (incasare) return 'Încasare servicii IT';
  const up = text.split(/\r?\n/)
    .filter(r => !/e-Factura generata|site-ul ANAF|Emis cu Oblio|www\.oblio\.eu|Index (incarcare|descarcare)|transmitere in SPV/i.test(r))
    .join('\n').toUpperCase();
  const any = (...k) => k.some(x => up.indexOf(x) >= 0);
  const word = (...k) => k.some(x => new RegExp('(?<![A-ZĂÂÎȘȚ])' + x + '(?![A-ZĂÂÎȘȚ])').test(up));
  if (any('MOTORINA', 'MOTORINĂ', 'BENZINA', 'BENZINĂ', 'CARBURANT', 'COMBUSTIBIL', 'ADBLUE') || word('DIESEL', 'GPL')) return 'Combustibil';
  if (any('SERVICE AUTO', 'AUTOSERVICE', 'VULCANIZARE', 'ANVELOP', 'PIESE AUTO', 'ULEI MOTOR', 'FILTRU ULEI', 'INSPECTIA TEHNICA',
    'CASCO', 'ROVINIET', 'CNAIR', 'TAXA DE POD', 'PARCARE', 'PARKING', 'SPALATORIE', 'SPĂLĂTORIE', 'CAR WASH') || word('RCA', 'ITP')) return CATEGORII[8];
  if (any('ANAF', 'IMPOZIT', 'TREZORERIE') || word('CAS', 'CASS', 'TAXA')) return 'Taxe și impozite';
  if (any('CONTABIL')) return 'Contabilitate';
  if (any('COMISION')) return 'Comisioane bancare';
  if (any('ABONAMENT', 'SUBSCRIPTION', 'LICENTA', 'LICENȚĂ', 'SOFTWARE', 'CLOUD', 'OBLIO', 'NELIMITAT')) return 'Abonamente software';
  if (any('ENEL', 'E.ON', 'ELECTRICA', 'ENGIE', 'TELEKOM', 'VODAFONE', 'APA NOVA') || word('DIGI', 'RCS', 'ORANGE', 'INTERNET')) return 'Utilități';
  if (any('LAPTOP', 'MONITOR', 'CALCULATOR', 'IMPRIMANT', 'TELEFON', 'TASTATUR', 'MOUSE', 'EMAG', 'ALTEX', 'FLANCO', 'DANTE INTERNATIONAL')) return 'Echipamente';
  return 'Altele';
}

/** Analiza textului unui bon/factură (port al ReceiptParser din aplicația Android, fără poziții). */
function citesteBon_(text) {
  if (!contineCuiPropriu_(text)) return { ok: false, error: 'CUI 55557417 nu apare pe document' };
  const rows = text.split(/\r?\n/).map(r => r.trim()).filter(Boolean);
  const up = text.toUpperCase();
  const factura = up.indexOf('FACTUR') >= 0;
  const cif = up.search(/(?<![0-9])[5S][\s.\-]?[5S][\s.\-]?[5S][\s.\-]?[5S][\s.\-]?7[\s.\-]?4[\s.\-]?[1IL|][\s.\-]?7(?![0-9])/);
  const cump = up.search(/CUMP[AĂ]R[AĂ]TOR|CLIENT|BENEFICIAR/);
  const incasare = cif >= 0 && cump >= 0 && cif < cump && /FURNIZOR|PRESTATOR|EMITENT/.test(up.substring(0, cif));
  const iso = data_(text);
  const sum = suma_(rows);
  const parten = partener_(rows, incasare);
  const prod = factura ? null : produs_(rows);
  const deFactura = factura ? produs_(rows) : null;
  const card = /\bCARD\b|CARTE CREDIT|CARTE DEBIT|VISA|MASTERCARD|MAESTRO|CONTACTLESS|APPLE PAY|ORDIN DE PLAT/.test(up) || (factura && up.indexOf('NUMERAR') < 0);
  const fmtRo = v => v == null ? '' : v.toFixed(2).replace('.', ',');
  return {
    ok: true,
    data: iso ? iso.split('-').reverse().join('.') : '',
    document: document_(text, factura),
    partener: [parten, prod || deFactura].filter(Boolean).join(' - '),
    categorie: categorie_(text, incasare),
    suma: fmtRo(sum),
    tip: incasare ? 'Încasare' : 'Plată',
    metoda: card ? 'Card firmă' : 'Cash firmă',
    categorii: CATEGORII,
    version: VERSION,
  };
}

/** Serial de zi Google Sheets pentru o dată aaaa-ll-zz (fără oră => fără fus orar). */
function serialZi(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

/**
 * Adaugă înregistrări în Registru, apoi sortează tot registrul după dată.
 * Fiecare element: {date:'aaaa-ll-zz', document, partner, category, amount, column:'F'|'G'|'H'|'I'}.
 * Întoarce rândurile pe care au ajuns după sortare.
 */
function adaugaRanduri(items) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
  const height = Math.max(sh.getLastRow() - FIRST_ROW + 1, 1);
  const colB = sh.getRange(FIRST_ROW, 2, height, 1).getValues();
  let last = FIRST_ROW - 1;
  colB.forEach((r, i) => { if (r[0] !== '' && r[0] !== null) last = FIRST_ROW + i; });

  const added = [];
  items.forEach((p, k) => {
    const row = last + 1 + k;
    const vals = [serialZi(p.date), p.document || '', p.partner || '', p.category || '', '', '', '', ''];
    vals[4 + 'FGHI'.indexOf(p.column)] = Math.round(Number(p.amount) * 100) / 100;
    sh.getRange(row, 2, 1, 8).setValues([vals]);
    sh.getRange(row, 2).setNumberFormat('dd.mm.yyyy');
    sh.getRange(row, 6, 1, 4).setNumberFormat('#,##0.00');
    sh.getRange(row, 1).setFormula(fx(`=IF(B${row}="","",ROW()-10)`));
    sh.getRange(row, 10, 1, 3).setFormulas([[
      fx(`=IF(COUNT(F${row}:I${row})=0,"",$J$7+SUM($F$${FIRST_ROW}:F${row})-SUM($H$${FIRST_ROW}:H${row}))`),
      fx(`=IF(COUNT(F${row}:I${row})=0,"",$K$7+SUM($G$${FIRST_ROW}:G${row})-SUM($I$${FIRST_ROW}:I${row}))`),
      fx(`=IF(J${row}="","",J${row}+K${row})`),
    ]]);
    added.push(vals);
  });
  const end = last + items.length;
  if (end < FIRST_ROW) return [];

  // sortare cronologică făcută în script (sortarea din Sheets pune celulele goale în ordine imprevizibilă):
  // după dată; la aceeași dată întâi încasările în numerar (G), apoi prin bancă (F), apoi plățile;
  // altfel păstrează ordinea existentă. Doar datele (B–I) se mută; formulele rămân pe loc.
  const block = sh.getRange(FIRST_ROW, 2, end - FIRST_ROW + 1, 8);
  const toSerial = v => v instanceof Date
    ? Math.round((Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()) - Date.UTC(1899, 11, 30)) / 86400000) : v;
  const filled = v => v !== '' && v !== null;
  const rank = r => filled(r[5]) ? 0 : filled(r[4]) ? 1 : 2;   // r[4]=F, r[5]=G
  const data = block.getValues()
    .map((r, i) => ({ r: [toSerial(r[0])].concat(r.slice(1)), i }))
    .sort((a, b) => (a.r[0] - b.r[0]) || (rank(a.r) - rank(b.r)) || (a.i - b.i))
    .map(x => x.r);
  block.setValues(data);

  const sorted = data.map(r => [r[0], r[1], r[2]]);
  return added.map(v => {
    const i = sorted.findIndex(r => r[0] === v[0] && r[1] === v[1] && r[2] === v[2]);
    return i >= 0 ? FIRST_ROW + i : null;
  });
}

/** Deschide linkul /exec în browser: dacă vezi "v11-iphone", rulează scriptul corect. */
function doGet() {
  return out({ ok: true, version: VERSION });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* =====================================================================
 * PDF LUNAR – Registrul de încasări și plăți
 * Pe 10 ale lunii (sau ziua din PDF_ZI) generează PDF-ul lunii trecute din tab-ul "Tipărire registru",
 * îl salvează în Drive (Contabil Primar / Registru <an>) și îl trimite pe email.
 * Instalare: rulează o singură dată funcția instaleazaPdfLunar().
 * ===================================================================== */
const PRINT_SHEET = 'Tipărire registru';
const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie',
  'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

/** Meniul "Contabil Primar" din sheet. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Contabil Primar')
    .addItem('Generează PDF pentru o lună…', 'genereazaPdfManual')
    .addItem('Generează PDF pentru luna trecută', 'genereazaPdfLunaTrecuta')
    .addItem('Generează PDF pentru toate lunile anului…', 'genereazaPdfAn')
    .addSeparator()
    .addItem('Activează PDF automat lunar', 'instaleazaPdfLunar')
    .addSeparator()
    .addItem('Sincronizează Oblio acum', 'sincronizeazaOblio')
    .addItem('Activează sincronizarea zilnică Oblio', 'instaleazaOblio')
    .addToUi();
}

/** Rulează o dată: creează declanșatorul lunar (ziua 1, ora 7). */
/**
 * Ziua din lună în care se generează automat PDF-ul lunii trecute.
 * Implicit 10 (după ce ai extrasul). Se poate schimba din Script Properties: PDF_ZI = 1…28.
 */
function ziPdf_() {
  const z = Number(PropertiesService.getScriptProperties().getProperty('PDF_ZI') || 10);
  return (z >= 1 && z <= 28) ? Math.floor(z) : 10;
}

function instaleazaPdfLunar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'genereazaPdfLunaTrecuta')
    .forEach(t => ScriptApp.deleteTrigger(t));
  const zi = ziPdf_();
  ScriptApp.newTrigger('genereazaPdfLunaTrecuta').timeBased().onMonthDay(zi).atHour(7).create();
  const msg = 'PDF-ul registrului pentru luna trecută se va genera automat pe ' + zi + ' ale fiecărei luni.';
  console.log('Gata: ' + msg);
  try {
    SpreadsheetApp.getActive().toast(msg, 'Contabil Primar', 8);
  } catch (e) { /* fără foaie deschisă */ }
}

function genereazaPdfLunaTrecuta() {
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  const azi = new Date();
  const an = Number(Utilities.formatDate(azi, tz, 'yyyy'));
  const luna = Number(Utilities.formatDate(azi, tz, 'M'));
  const l = luna === 1 ? 12 : luna - 1;
  genereazaPdf(l, luna === 1 ? an - 1 : an);
}

function genereazaPdfManual() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('PDF registru', 'Luna și anul (ex: 11.2026):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const m = r.getResponseText().trim().match(/^(\d{1,2})[./\-\s](\d{4})$/);
  if (!m || +m[1] < 1 || +m[1] > 12) { ui.alert('Format greșit. Scrie de exemplu 11.2026'); return; }
  const f = genereazaPdf(+m[1], +m[2]);
  ui.alert('PDF salvat în Drive și trimis pe email:\n' + f.getName());
}

/** Generează PDF-ul pentru luna/anul date; îl salvează și îl trimite. */
function genereazaPdf(luna, an, trimite) {
  if (trimite === undefined) trimite = true;
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(PRINT_SHEET);
  const vechi = [sh.getRange('B6').getValue(), sh.getRange('D6').getValue()];
  sh.getRange('B6').setValue(luna);
  sh.getRange('D6').setValue(an);
  SpreadsheetApp.flush();
  Utilities.sleep(3000); // lasă formulele să se recalculeze
  liniiTabelPrint_(sh);
  SpreadsheetApp.flush();

  const url = 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?' + [
    'format=pdf', 'gid=' + sh.getSheetId(), 'size=A4', 'portrait=true', 'fitw=true',
    'gridlines=false', 'printtitle=false', 'sheetnames=false', 'fzr=true',
    'pagenum=CENTER', 'top_margin=0.5', 'bottom_margin=0.5', 'left_margin=0.5', 'right_margin=0.5',
  ].join('&');
  const resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  const nume = 'Registru ' + an + '-' + String(luna).padStart(2, '0') + ' ' + LUNI[luna - 1] + '.pdf';
  const blob = resp.getBlob().setName(nume);

  // Drive: Contabil Primar / Registru <an>  (înlocuiește fișierul dacă există deja)
  const folder = subfolder(subfolder(DriveApp.getRootFolder(), 'Contabil Primar'), 'Registru ' + an);
  const exist = folder.getFilesByName(nume);
  while (exist.hasNext()) exist.next().setTrashed(true);
  const file = folder.createFile(blob);

  // Email către proprietarul scriptului
  const email = Session.getEffectiveUser().getEmail();
  if (trimite) MailApp.sendEmail({
    to: email,
    subject: 'Registru de încasări și plăți – ' + LUNI[luna - 1] + ' ' + an,
    body: 'Atașat este Registrul de încasări și plăți pentru ' + LUNI[luna - 1] + ' ' + an +
      '.\nO copie este salvată în Google Drive: ' + file.getUrl() + '\n\n' + rezumatTaxe_(luna, an) +
      '\n\n— Contabil Primar',
    attachments: [blob],
  });

  // revine la luna afișată înainte
  sh.getRange('B6').setValue(vechi[0]);
  sh.getRange('D6').setValue(vechi[1]);
  return file;
}

/** Text pentru email din tab-ul "Taxe": suma de pus deoparte și obligațiile lunii următoare. */
function rezumatTaxe_(luna, an) {
  const sh = SpreadsheetApp.getActive().getSheetByName('Taxe');
  if (!sh) return '';
  const vechi = [sh.getRange('B4').getFormula() || sh.getRange('B4').getValue(),
                 sh.getRange('B5').getFormula() || sh.getRange('B5').getValue()];
  sh.getRange('B4').setValue(an);
  sh.getRange('B5').setValue(luna);
  SpreadsheetApp.flush();
  const suma = sh.getRange('B30').getDisplayValue();
  const estimat = sh.getRange('B26').getDisplayValue();
  const titlu = sh.getRange('A33').getDisplayValue();
  const oblig = sh.getRange('A35:B49').getDisplayValues().filter(r => r[1])
    .map(r => '  • ' + (r[0] ? r[0] + ' – ' : '') + r[1]).join('\n');
  // revine la formulele implicite
  [['B4', vechi[0]], ['B5', vechi[1]]].forEach(([c, v]) =>
    String(v).charAt(0) === '=' ? sh.getRange(c).setFormula(v) : sh.getRange(c).setValue(v));
  return 'TAXE (estimare – verifică cu contabilul):\n' +
    '  De pus deoparte acum: ' + suma + '\n' +
    '  Total taxe estimate pe an: ' + estimat + '\n\n' +
    titlu + ':\n' + (oblig || '  • nimic special');
}

/**
 * Linii despărțitoare în tabelul tipărit: de la capul de tabel (rândul 7) până la
 * „TOTAL DE LA ÎNCEPUTUL ANULUI”. Restul foii rămâne fără linii (nu se tipăresc pagini goale).
 */
function liniiTabelPrint_(sh) {
  const PRIMUL = 9, ULTIMUL = 399;
  const gri = '#9e9e9e';
  sh.getRange(PRIMUL, 1, ULTIMUL - PRIMUL + 1, 8).setBorder(false, false, false, false, false, false);
  const colC = sh.getRange(PRIMUL, 3, ULTIMUL - PRIMUL + 1, 1).getDisplayValues();
  let total = -1;
  colC.forEach(([v], i) => { if (String(v).indexOf('TOTAL DE LA') === 0) total = PRIMUL + i; });
  if (total < 0) return;
  const tabel = sh.getRange(7, 1, total - 7 + 1, 8);
  tabel.setBorder(true, true, true, true, true, true, gri, SpreadsheetApp.BorderStyle.SOLID);
  // chenar mai gros în jur și sub capul de tabel
  tabel.setBorder(true, true, true, true, null, null, 'black', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(8, 1, 1, 8).setBorder(null, null, true, null, null, null, 'black', SpreadsheetApp.BorderStyle.SOLID);
  // linie neagră deasupra totalurilor
  colC.forEach(([v], i) => {
    if (v === 'TOTAL LUNĂ') {
      sh.getRange(PRIMUL + i, 1, 1, 8).setBorder(true, null, null, null, null, null, 'black', SpreadsheetApp.BorderStyle.SOLID);
    }
  });
}

/** Meniu: PDF pentru fiecare lună cu înregistrări din anul ales; un singur email cu toate. */
function genereazaPdfAn() {
  const ui = SpreadsheetApp.getUi();
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  const anCurent = Number(Utilities.formatDate(new Date(), tz, 'yyyy'));
  const r = ui.prompt('PDF pentru tot anul', 'Anul (ex: ' + anCurent + '):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const an = Number(r.getResponseText().trim() || anCurent);
  if (!(an > 2000 && an < 2100)) { ui.alert('An invalid.'); return; }

  // lunile cu înregistrări în Registru
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
  const n = Math.max(sh.getLastRow() - FIRST_ROW + 1, 1);
  const luni = new Set();
  sh.getRange(FIRST_ROW, 2, n, 1).getValues().forEach(([v]) => {
    if (v instanceof Date && Number(Utilities.formatDate(v, tz, 'yyyy')) === an) {
      luni.add(Number(Utilities.formatDate(v, tz, 'M')));
    }
  });
  const lista = Array.from(luni).sort((a, b) => a - b);
  if (!lista.length) { ui.alert('Nicio înregistrare în ' + an + '.'); return; }

  const fisiere = lista.map(l => genereazaPdf(l, an, false));
  const email = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({
    to: email,
    subject: 'Registru de încasări și plăți – ' + an + ' (' + lista.length + ' luni)',
    body: 'Atașate sunt registrele pentru: ' + lista.map(l => LUNI[l - 1]).join(', ') + ' ' + an +
      '.\nCopii salvate în Google Drive, în Contabil Primar / Registru ' + an + '.\n\n— Contabil Primar',
    attachments: fisiere.map(f => f.getBlob()),
  });
  ui.alert('Gata: ' + lista.length + ' PDF-uri (' + lista.map(l => LUNI[l - 1]).join(', ') +
    ') salvate în Drive și trimise într-un singur email.');
}

function subfolder(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

/* =====================================================================
 * OBLIO – încasările facturilor emise intră automat în Registru,
 *         iar facturile neîncasate apar în tab-ul "Facturi neîncasate".
 * Configurare (Project Settings → Script Properties):
 *   OBLIO_EMAIL  = emailul contului Oblio
 *   OBLIO_SECRET = API secret (Oblio → Setări → Date cont)
 *   OBLIO_START  = (opțional) de la ce dată se importă, ex. 2026-01-01
 * ===================================================================== */
const OBLIO_API = 'https://www.oblio.eu/api';
const OBLIO_CIF = '55557417';
const UNPAID_SHEET = 'Facturi neîncasate';
const NUMERAR = ['Chitanta', 'Bon fiscal', 'Alta incasare numerar'];

function instaleazaOblio() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sincronizeazaOblio')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizeazaOblio').timeBased().everyDays(1).atHour(6).create();
  const r = sincronizeazaOblio();
  console.log('Oblio: ' + r.importate + ' încasări importate, ' + r.neincasate + ' facturi neîncasate.');
}

function oblioToken_() {
  const cache = CacheService.getScriptCache();
  const t = cache.get('oblio_token');
  if (t) return t;
  const pr = PropertiesService.getScriptProperties();
  const email = pr.getProperty('OBLIO_EMAIL'), secret = pr.getProperty('OBLIO_SECRET');
  if (!email || !secret) throw new Error('Lipsesc OBLIO_EMAIL / OBLIO_SECRET în Script Properties.');
  const r = UrlFetchApp.fetch(OBLIO_API + '/authorize/token', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ client_id: email, client_secret: secret }),
  });
  if (r.getResponseCode() !== 200) throw new Error('Autentificare Oblio eșuată: ' + r.getContentText());
  const j = JSON.parse(r.getContentText());
  cache.put('oblio_token', j.access_token, Math.max(60, Number(j.expires_in || 3600) - 300));
  return j.access_token;
}

function oblioGet_(path, params) {
  const q = Object.keys(params).filter(k => params[k] !== undefined && params[k] !== '')
    .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = UrlFetchApp.fetch(OBLIO_API + path + '?' + q, {
      headers: { Authorization: 'Bearer ' + oblioToken_() }, muteHttpExceptions: true,
    });
    const code = r.getResponseCode();
    if (code === 200) return JSON.parse(r.getContentText()).data;
    if (code === 401) { CacheService.getScriptCache().remove('oblio_token'); continue; }
    if (code === 429) { Utilities.sleep(5000); continue; }
    throw new Error('Oblio ' + path + ' ' + code + ': ' + r.getContentText());
  }
  throw new Error('Oblio ' + path + ': prea multe încercări');
}

function nr_(v) { return Number(String(v == null ? 0 : v).replace(',', '.')) || 0; }

/** Toate facturile emise de la OBLIO_START (implicit 1 ianuarie anul curent). */
function oblioFacturi_() {
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  // implicit: de la 1 ianuarie a ANULUI TRECUT, ca să prindă și facturile din decembrie încasate în ianuarie
  const start = PropertiesService.getScriptProperties().getProperty('OBLIO_START') ||
    (Number(Utilities.formatDate(new Date(), tz, 'yyyy')) - 1) + '-01-01';
  const all = [];
  for (let offset = 0; ; offset += 100) {
    const page = oblioGet_('/docs/invoice/list', {
      cif: OBLIO_CIF, issuedAfter: start, limitPerPage: 100, offset: offset,
      orderBy: 'issueDate', orderDir: 'ASC',
    }) || [];
    all.push(...page);
    if (page.length < 100) break;
  }
  return all.filter(f => !truthy_(f.draft) && !truthy_(f.canceled));
}

function truthy_(v) { return v === true || v === 1 || v === '1' || v === 'true'; }

/** Sincronizarea: încasări → Registru; neîncasate → tab separat. */
function sincronizeazaOblio() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const done = new Set(JSON.parse(props.getProperty('OBLIO_IMPORTATE') || '[]'));
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
    const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();

    // ce există deja în registru (ex. factură scanată din aplicație): "SERIE NR|suma"
    const last = Math.max(sh.getLastRow(), FIRST_ROW);
    const existing = sh.getRange(FIRST_ROW, 3, last - FIRST_ROW + 1, 5).getValues()
      .map(r => String(r[0]).toUpperCase().replace(/[^A-Z0-9]/g, '') + '|' + Math.round((nr_(r[3]) + nr_(r[4])) * 100));

    const facturi = oblioFacturi_();
    console.log('Oblio: ' + facturi.length + ' facturi citite');
    const noi = [], neincasate = [];
    facturi.forEach(f => {
      const serieNr = (f.seriesName || '') + ' ' + (f.number || '');
      const cheieDoc = ('FACTURA' + serieNr).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const curs = (f.currency && f.currency !== 'RON') ? nr_(f.exchangeRate) || 1 : 1;
      const total = nr_(f.total) * curs;
      // detaliile (încasările) doar pentru facturile cu încasări posibile
      Utilities.sleep(400); // sub limita de ~100 cereri/minut
      const doc = oblioGet_('/docs/invoice', { cif: OBLIO_CIF, seriesName: f.seriesName, number: f.number }) || {};
      const collects = doc.collects || [];
      let incasat = 0;
      collects.forEach(c => {
        const val = nr_(c.value) * curs;
        incasat += val;
        const data = String(c.issueDate || '').slice(0, 10);
        const key = [f.seriesName, f.number, data, val.toFixed(2)].join('|');
        if (done.has(key) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return;
        done.add(key);
        if (existing.indexOf(cheieDoc + '|' + Math.round(val * 100)) >= 0) return; // deja în registru
        noi.push({
          date: data,
          document: 'Factura ' + serieNr.trim(),
          partner: (f.client && f.client.name || '') + (curs !== 1 ? ' (' + f.currency + ')' : ''),
          category: 'Încasare servicii IT',
          amount: val,
          column: NUMERAR.indexOf(c.type) >= 0 ? 'G' : 'F',
        });
      });
      const rest = Math.round((total - incasat) * 100) / 100;
      console.log(serieNr.trim() + ': total ' + total + ', încasat ' + incasat + ', rest ' + rest +
        ', collected=' + f.collected + ', încasări=' + collects.length);
      if (!truthy_(f.collected) && rest > 0.009) {
        const scad = f.dueDate ? serialZi(String(f.dueDate).slice(0, 10)) : '';
        neincasate.push([serieNr.trim(), f.client && f.client.name || '', serialZi(String(f.issueDate).slice(0, 10)),
          scad, total, incasat, rest]);
      }
    });

    if (noi.length) adaugaRanduri(noi);
    props.setProperty('OBLIO_IMPORTATE', JSON.stringify(Array.from(done)));
    scrieNeincasate_(neincasate);
    console.log('Registru: ' + noi.length + ' rânduri noi; neîncasate scrise: ' + neincasate.length);
    try {
      SpreadsheetApp.getActive().toast(noi.length + ' încasări noi importate; ' + neincasate.length +
        ' facturi neîncasate.', 'Oblio', 8);
    } catch (e) { /* rulat din declanșator */ }
    return { importate: noi.length, neincasate: neincasate.length };
  } finally {
    lock.releaseLock();
  }
}

function scrieNeincasate_(rows) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(UNPAID_SHEET);
  if (!sh) sh = ss.insertSheet(UNPAID_SHEET);
  sh.clear();
  const tz = ss.getSpreadsheetTimeZone();
  sh.getRange(1, 1).setValue('Facturi neîncasate (din Oblio)').setFontWeight('bold').setFontSize(14);
  sh.getRange(2, 1).setValue('Actualizat: ' + Utilities.formatDate(new Date(), tz, 'dd.MM.yyyy HH:mm'));
  const head = ['Factura', 'Client', 'Data emiterii', 'Scadența', 'Total', 'Încasat', 'Rest de încasat', 'Zile întârziere'];
  sh.getRange(4, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8e8e8');
  if (rows.length) {
    rows.sort((a, b) => (a[3] || a[2]) - (b[3] || b[2]));
    sh.getRange(5, 1, rows.length, 7).setValues(rows);
    const n = rows.length;
    sh.getRange(5, 8, n, 1).setFormulas(rows.map((r, i) =>
      [fx(`=IF(D${5 + i}="","",MAX(0,TODAY()-D${5 + i}))`)]));
    sh.getRange(5, 3, n, 2).setNumberFormat('dd.mm.yyyy');
    sh.getRange(5, 5, n, 3).setNumberFormat('#,##0.00');
    sh.getRange(5 + n, 1).setValue('TOTAL').setFontWeight('bold');
    sh.getRange(5 + n, 7).setFormula(`=SUM(G5:G${4 + n})`).setNumberFormat('#,##0.00').setFontWeight('bold');
  } else {
    sh.getRange(5, 1).setValue('Toate facturile sunt încasate. 🎉');
  }
  sh.autoResizeColumns(1, 8);
}
