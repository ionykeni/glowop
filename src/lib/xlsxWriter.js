// Minimal, dependency-free .xlsx (Office Open XML) writer. Runs entirely in the browser:
// no data leaves the device. Uncompressed ZIP (STORE) container with inline strings.
const enc = new TextEncoder();
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export const crc32 = (bytes) => { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

export function zipStore(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    const local = new Uint8Array(30 + name.length), v = new DataView(local.buffer);
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [12, 0x21, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2]]
      .forEach(([at, val, size]) => (size === 4 ? v.setUint32(at, val, true) : v.setUint16(at, val, true)));
    local.set(name, 30);
    const c = new Uint8Array(46 + name.length), w = new DataView(c.buffer);
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [14, 0x21, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [42, offset, 4]]
      .forEach(([at, val, size]) => (size === 4 ? w.setUint32(at, val, true) : w.setUint16(at, val, true)));
    c.set(name, 46);
    parts.push(local, data);
    central.push(c);
    offset += local.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

export const XLSX_STYLE = { header: 1, duration: 2, date: 3, datetime: 4, totalDuration: 5, totalText: 6, totalNumber: 7, totalMoney: 8,
  clock: 9, headerYomit: 10, headerNight: 11, headerRest: 12, headerPaid: 13, headerOvertime: 14,
  decimal: 15, money: 16, totalIls: 17, section: 18, pending: 19, suggestedIls: 20, suggestedText: 21, count: 22, totalPending: 23 };
const namespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const formats = ['[h]:mm', 'dd/mm/yyyy', 'dd/mm/yyyy hh:mm', 'hh:mm', '#,##0.00', '0.00', '[$₪-40D] #,##0.00'];
// fill ids: 2.. = fills[i]; 9 = zebra, 10 = pending amber, 11 = suggested green
const fills = ['F3F4F6', 'E8EBEF', 'F2EFEB', 'EAE3F5', 'F8E5D7', 'DDECF8', 'E5EBF3', 'FAFAFB', 'FFF4E5', 'E7F4EA'];
const styles = [[0,0,0], [0,1,2], [164,0,0], [165,0,0], [166,0,0], [164,1,3], [0,1,3], [1,1,3], [168,1,3], [167,0,0],
  ...[4,5,6,7,8].map((fill) => [0,1,fill]),
  [169,0,0], [170,0,0], [170,1,3], [0,1,8], [0,2,10], [170,1,11], [0,1,11], [1,0,0], [0,2,3]];
export const XLSX_STYLE_COUNT = styles.length;
const ZEBRA_FILL = 9;
// Border sets (1-based ids). Grouped rows use them so every employee block reads as one unit:
// body = light grid; first = stronger top line on an employee's first row; total = separator under the Monthly Total.
const LIGHT = 'thin|E0E3E7', TOP = 'medium|8A929C', SEP = 'thin|8A929C';
const BORDERS = [[LIGHT, LIGHT, LIGHT, LIGHT], [LIGHT, LIGHT, TOP, LIGHT], [LIGHT, LIGHT, LIGHT, SEP], [LIGHT, LIGHT, TOP, SEP]];
const borderXml = (sides) => `<border>${['left','right','top','bottom'].map((side, i) => { const [style, color] = sides[i].split('|');
  return `<${side} style="${style}"><color rgb="FF${color}"/></${side}>`; }).join('')}<diagonal/></border>`;
// Row band → border set; the cell's own format/font/fill are kept.
export const XLSX_BAND = { body: 1, first: 2, total: 3, solo: 4 };
const STYLES = `${declaration}<styleSheet xmlns="${namespace}">
<numFmts count="${formats.length}">${formats.map((f,i) => `<numFmt numFmtId="${164+i}" formatCode="${f}"/>`).join('')}</numFmts>
<fonts count="3">${[['','222222'],['<b/>','222222'],['<b/>','B45309']].map(([b, c]) => `<font>${b}<sz val="10"/><color rgb="FF${c}"/><name val="Arial"/></font>`).join('')}</fonts>
<fills count="${fills.length+2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>
<borders count="${BORDERS.length + 1}"><border><left/><right/><top/><bottom/><diagonal/></border>${BORDERS.map(borderXml).join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${styles.length * (BORDERS.length + 1) * 2}">${[false, true].flatMap((zebra) => [0, ...BORDERS.map((_, i) => i + 1)].flatMap((band) => styles.map(([fmt,font,raw]) => { const fill = zebra && !raw ? ZEBRA_FILL : raw; return `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${band || (fill ? 1 : 0)}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="${fmt ? 'right' : 'left'}" readingOrder="0"/></xf>`; }))).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const esc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const colName = (i) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const textCell = (ref, text, s) => `<c r="${ref}"${s ? ` s="${s}"` : ""} t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
// Cell: string | number | { v: number, s } | { text: string, s } | { f: formula, v: cached number, s }
function cellXml(value, ref) {
  if (value == null || value === "") return "";
  if (typeof value === "object" && "f" in value) return `<c r="${ref}"${value.s ? ` s="${value.s}"` : ""}><f>${esc(value.f)}</f>${Number.isFinite(value.v) ? `<v>${value.v}</v>` : ""}</c>`;
  if (typeof value === "object" && "text" in value) return textCell(ref, String(value.text).slice(0, 32767).replace(/[\uD800-\uDBFF]$/, ''), value.s);
  if (typeof value === "object") return Number.isFinite(value.v) ? `<c r="${ref}"${value.s ? ` s="${value.s}"` : ""}><v>${value.v}</v></c>` : "";
  if (typeof value === "number") return Number.isFinite(value) ? `<c r="${ref}"><v>${value}</v></c>` : "";
  return textCell(ref, value);
}

function sheetXml({ columns, rows, filterRows = 0, draft = false, freezeCols = 0 }) {
  const body = rows.map(({ cells, band, zebra }, r) => {
    const n = r + 1;
    // Banded rows: every cell (blank ones too) carries the band's borders, so gridlines and separators are continuous.
    // Zebra rows use the same styles with a subtle fill on otherwise unfilled cells.
    const xml = band ? cells.map((v, i) => {
      const ref = `${colName(i)}${n}`, base = typeof v === 'object' && v ? v.s || 0 : 0;
      const s = (zebra ? styles.length * (BORDERS.length + 1) : 0) + XLSX_BAND[band] * styles.length + base;
      return cellXml(v, ref) ? cellXml(typeof v === 'object' ? { ...v, s } : typeof v === 'number' ? { v, s } : { text: v, s }, ref) : `<c r="${ref}" s="${s}"/>`;
    }) : cells.map((v, i) => cellXml(v, `${colName(i)}${n}`));
    return `<row r="${n}" ht="19" customHeight="1">${xml.join('')}</row>`;
  }).join('');
  return `${declaration}<worksheet xmlns="${namespace}"><sheetPr>${draft ? '<tabColor rgb="FFC9AF83"/>' : ''}<pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView showGridLines="1" rightToLeft="0" workbookViewId="0">${freezeCols
  ? `<pane xSplit="${freezeCols}" ySplit="1" topLeftCell="${colName(freezeCols)}2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${colName(freezeCols)}2" sqref="${colName(freezeCols)}2"/>`
  : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="19"/><cols>${columns.map((width,i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>
${filterRows > 1 ? `<autoFilter ref="A1:${colName(columns.length - 1)}${filterRows}"/>` : ''}<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>${draft ? '<headerFooter><oddHeader>&amp;CDRAFT</oddHeader></headerFooter>' : ''}</worksheet>`;
}

// Sheets have one header row, with filters limited to the underlying data (not subtotals).
export function buildXlsx(sheets) {
  const ns = "http://schemas.openxmlformats.org";
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${sheets.map((s,i) => (s.printArea ? `<definedName name="_xlnm.Print_Area" localSheetId="${i}">'${esc(s.name.replace(/'/g, "''"))}'!$A$1:$${colName(s.columns.length - 1)}$${s.rows.length}</definedName>` : '') + (s.printRows ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(s.name.replace(/'/g, "''"))}'!$1:$${s.printRows}</definedName>` : '')).join('')}</definedNames></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: STYLES },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ];
  return zipStore(files);
}

export function downloadXlsx(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}