// Writes the workbook of workbook.js as a real .xlsx file: a few XML parts in an uncompressed ZIP, no library.
import { columnName, STYLES, BORDERS } from './workbook.js';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
export const XLSX_MIME = `${TYPE}.sheet`;

const esc = v => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- ZIP, stored ---------- */
const encoder = new TextEncoder();
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const record = (size, fields) => {
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
  for (const [at, value, width = 2] of fields) width === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true);
  return bytes;
};
export function zip(files) {
  const body = [], directory = [];
  let offset = 0;
  for (const [name, text] of files) {
    const path = encoder.encode(name), data = encoder.encode(text), crc = crc32(data);
    // 0x800: names are UTF-8. 0x21: 1 January 1980, so the same workbook gives the same bytes.
    const facts = at => [[at, crc, 4], [at + 4, data.length, 4], [at + 8, data.length, 4], [at + 12, path.length]];
    body.push(record(30, [[0, 0x04034b50, 4], [4, 20], [6, 0x800], [12, 0x21], ...facts(14)]), path, data);
    directory.push(record(46, [[0, 0x02014b50, 4], [4, 20], [6, 20], [8, 0x800], [14, 0x21], ...facts(16), [42, offset, 4]]), path);
    offset += 30 + path.length + data.length;
  }
  const size = directory.reduce((n, part) => n + part.length, 0);
  const parts = [...body, ...directory, record(22, [[0, 0x06054b50, 4], [8, files.length], [10, files.length], [12, size, 4], [16, offset, 4]])];
  const out = new Uint8Array(offset + size + 22);
  parts.reduce((at, part) => (out.set(part, at), at + part.length), 0);
  return out;
}

/* ---------- styles: every look that is used, once ---------- */
function styleBook() {
  const font = (bold, size) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><name val="Arial"/><family val="2"/></font>`;
  const fonts = [font(false, 10)], formats = [], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const index = (list, item) => { const i = list.indexOf(item); return i >= 0 ? i : list.push(item) - 1; };
  return {
    of(name, border, format) {
      const s = STYLES[name] || {};
      const line = (side, on) => on ? `<${side} style="${border === 'rule' ? 'medium' : 'thin'}"><color rgb="FF${BORDERS[border]}"/></${side}>` : `<${side}/>`;
      const around = border !== 'rule';
      const edge = border ? index(borders, `<border>${line('left', around)}${line('right', around)}${line('top', around)}${line('bottom', true)}<diagonal/></border>`) : 0;
      const fill = s.fill ? index(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      const number = !format ? 0 : format === '@' ? 49 : 164 + index(formats, format);
      const align = `<alignment horizontal="${s.align || 'left'}" vertical="center"${s.wrap ? ' wrapText="1"' : ''}${s.stack ? ' textRotation="255"' : ''}/>`;
      return index(xfs, `<xf numFmtId="${number}" fontId="${index(fonts, font(s.bold, s.size || 10))}" fillId="${fill}" borderId="${edge}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`);
    },
    xml() {
      const list = (tag, items) => `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
      return `${XML}<styleSheet xmlns="${MAIN}">${formats.length ? list('numFmts', formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`)) : ''}${list('fonts', fonts)}${list('fills', fills)}${list('borders', borders)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs', xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    },
  };
}

/* ---------- one sheet ---------- */
const range = (r1, c1, r2, c2) => `${columnName(c1)}${r1}:${columnName(c2)}${r2}`;
function sheetXml(tab, styles, first) {
  const lines = new Map();
  for (const [r1, c1, r2, c2, kind] of tab.boxes) for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) lines.set(`${r}:${c}`, kind);
  const formatAt = (r, c) => tab.formats.find(([r1, c1, r2, c2]) => r >= r1 && r <= r2 && c >= c1 && c <= c2)?.[4];
  const last = Math.max(tab.rows.length, ...tab.boxes.map(b => b[2]));
  let rows = '';
  for (let r = 1; r <= last; r++) {
    let cells = '';
    for (let c = 1; c <= tab.cols.length; c++) {
      const x = tab.rows[r - 1]?.[c - 1], line = lines.get(`${r}:${c}`);
      if (!x && !line) continue;
      const v = x ? x.v : '', open = `<c r="${columnName(c)}${r}" s="${styles.of(x?.s, line, formatAt(r, c))}"`;
      // Text goes in as text, so nothing a person typed is ever read as a formula.
      if (x?.f) cells += `${open}${typeof v === 'number' ? '' : ' t="str"'}><f>${esc(x.f)}</f><v>${esc(v)}</v></c>`;
      else if (typeof v === 'number') cells += `${open}><v>${v}</v></c>`;
      else if (v === '') cells += `${open}/>`;
      else cells += `${open} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }
    const height = tab.heights[r];
    rows += `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells}</row>`;
  }
  const [down, across] = tab.freeze;
  const pane = down || across ? `<pane${across ? ` xSplit="${across}"` : ''}${down ? ` ySplit="${down}"` : ''} topLeftCell="${columnName(across + 1)}${down + 1}" activePane="${down && across ? 'bottomRight' : down ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
  const cols = tab.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const merges = tab.merges.length ? `<mergeCells count="${tab.merges.length}">${tab.merges.map(m => `<mergeCell ref="${range(...m)}"/>`).join('')}</mergeCells>` : '';
  // IDs are text on purpose; without this Excel puts a warning mark on every one.
  const texts = tab.formats.filter(f => f[4] === '@').map(f => range(...f.slice(0, 4))).join(' ');
  return `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"${first ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData>${merges}<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>${texts ? `<ignoredErrors><ignoredError sqref="${texts}" numberStoredAsText="1"/></ignoredErrors>` : ''}</worksheet>`;
}

export function xlsx(tabs) {
  const styles = styleBook();
  const sheets = tabs.map((tab, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(tab, styles, i === 0)]);
  const quoted = name => `'${name.replace(/'/g, "''")}'`;
  // Printing repeats the column headings and the names on every page.
  const titles = tabs.flatMap((tab, i) => tab.repeat ? [`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(`${quoted(tab.name)}!$${columnName(tab.repeat.cols[0])}:$${columnName(tab.repeat.cols[1])},${quoted(tab.name)}!$${tab.repeat.rows[0]}:$${tab.repeat.rows[1]}`)}</definedName>`] : []);
  const workbook = `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><bookViews><workbookView/></bookViews><sheets>${tabs.map((tab, i) => `<sheet name="${esc(tab.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${titles.length ? `<definedNames>${titles.join('')}</definedNames>` : ''}<calcPr fullCalcOnLoad="1"/></workbook>`;
  const link = (id, type, target) => `<Relationship Id="${id}" Type="${RELS}/${type}" Target="${target}"/>`;
  const relations = links => `${XML}<Relationships xmlns="${PACKAGE}/relationships">${links}</Relationships>`;
  const part = (name, type) => `<Override PartName="/${name}" ContentType="${TYPE}.${type}+xml"/>`;
  const types = `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('xl/workbook.xml', 'sheet.main')}${part('xl/styles.xml', 'styles')}${sheets.map(([name]) => part(name, 'worksheet')).join('')}</Types>`;
  return zip([
    ['[Content_Types].xml', types],
    ['_rels/.rels', relations(link('rId1', 'officeDocument', 'xl/workbook.xml'))],
    ['xl/workbook.xml', workbook],
    ['xl/_rels/workbook.xml.rels', relations(tabs.map((_, i) => link(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') + link(`rId${tabs.length + 1}`, 'styles', 'styles.xml'))],
    ...sheets,
    ['xl/styles.xml', styles.xml()],
  ]);
}
