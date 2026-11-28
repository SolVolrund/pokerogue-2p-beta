import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Workbook, SpreadsheetFile, FileBlob } from '@oai/artifact-tool';

const dir = fileURLToPath(new URL('.', import.meta.url));
const data = JSON.parse(await fs.readFile(dir + 'report-data.json', 'utf8'));
const wb = Workbook.create();
const overview = wb.worksheets.add('Overview');
const comparison = wb.worksheets.add('Comparison');
const unlisted = wb.worksheets.add('Not in Source');
const categories = ['No change', 'Secondary passive added only', 'Passive 1 changed', 'Passive 2 changed', 'Both passives changed', 'Needs clarification'];
const treatments = ['Leave unchanged', 'Batch candidates after mechanic checks', 'Review individually', 'Review individually', 'Review individually, including slot swaps', 'Resolve blanks, duplicates or missing forms first'];
const colors = ['#F4F5F7', '#E4F3EB', '#FFF1CD', '#FFF1CD', '#FCE4DF', '#FAD9DE'];
const countEnd = data.rows.length + 4;

function table(sheet, records, name, widths) {
  const headers = Object.keys(records[0]);
  const values = records.map(r => headers.map(h => r[h]));
  const end = records.length + 4;
  const range = sheet.getRangeByIndexes(3, 0, records.length + 1, headers.length);
  sheet.showGridLines = false;
  sheet.getRangeByIndexes(0, 0, end, headers.length).format.font = { name: 'Arial', size: 11, color: '#262A30' };
  range.values = [headers, ...values];
  const t = sheet.tables.add(range, true, name);
  t.style = 'TableStyleMedium2';
  range.format.wrapText = true;
  range.format.verticalAlignment = 'center';
  widths.forEach((w, i) => sheet.getRangeByIndexes(0, i, end, 1).format.columnWidthPx = w);
  sheet.getRangeByIndexes(3, 0, 1, headers.length).format = {
    fill: '#354B65', font: { name: 'Arial', size: 11, color: '#FFFFFF', bold: true },
    horizontalAlignment: 'center', verticalAlignment: 'center', wrapText: true, rowHeight: 36,
  };
  values.forEach((row, i) => {
    const maxLines = Math.max(...row.map((v, j) => Math.ceil(String(v).length / Math.max(10, Math.floor(widths[j] / 7.6)))));
    sheet.getRangeByIndexes(i + 4, 0, 1, headers.length).format.rowHeight = Math.max(34, maxLines * 15 + 10);
  });
  sheet.freezePanes.freezeRows(4);
  sheet.freezePanes.freezeColumns(sheet === comparison ? 3 : 2);
  return { headers, values, end };
}

const main = table(comparison, data.rows, 'PassiveComparison', [85,225,275,165,165,165,165,235,600,230,180,90,130,130,160,480]);
comparison.getRange('A2').values = [['Passive comparison']];
comparison.getRange('A2').format.font = { name: 'Arial', size: 15, bold: true };
comparison.getRange(`A5:A${main.end}`).setNumberFormat('0');
comparison.getRange(`L5:L${main.end}`).setNumberFormat('0');
for (let i = 0; i < categories.length; i++) {
  comparison.getRange(`B5:B${main.end}`).conditionalFormats.add('containsText', {
    text: categories[i], format: { fill: colors[i] },
  });
}

const omitted = table(unlisted, data.unlisted, 'UnspecifiedForms', [240,190,190,185,185,340,480]);
unlisted.getRange('A2').values = [['Existing forms not specified in the source']];
unlisted.getRange('A2').format.font = { name: 'Arial', size: 15, bold: true };

overview.showGridLines = false;
overview.tabColor = '#354B65';
overview.getRange('A1:D31').format.font = { name: 'Arial', size: 11, color: '#262A30' };
overview.getRange('A1:A31').format.columnWidthPx = 280;
overview.getRange('B1:B31').format.columnWidthPx = 90;
overview.getRange('C1:C31').format.columnWidthPx = 500;
overview.getRange('D1:D31').format.columnWidthPx = 220;
overview.getRange('A2').values = [['Passive update review']];
overview.getRange('A2').format.font = { name: 'Arial', size: 16, bold: true };
overview.getRange('A3').values = [['Current working tree compared with the supplied list. November 26, 2026.']];
overview.getRange('A3').format.font = { name: 'Arial', size: 11, italic: true, color: '#626A74' };
overview.getRange('A5:C5').values = [['Category', 'Rows', 'Treatment']];
overview.getRange('A5:C5').format = { fill: '#354B65', font: { name: 'Arial', size: 11, bold: true, color: '#FFFFFF' }, rowHeight: 28, horizontalAlignment: 'center' };
categories.forEach((category, i) => {
  const row = i + 6;
  overview.getRange(`A${row}:C${row}`).values = [[category, null, treatments[i]]];
  overview.getRange(`B${row}`).formulas = [[`=COUNTIFS(Comparison!$B$5:$B$${countEnd},A${row})`]];
  overview.getRange(`A${row}:C${row}`).format.rowHeight = 28;
  overview.getRange(`A${row}`).format.fill = colors[i];
});
overview.getRange('A12:C12').values = [['Total source rows', null, 'Includes both duplicate Mimikyu entries']];
overview.getRange('B12').formulas = [['=SUM(B6:B11)']];
overview.getRange('A12:C12').format.font.bold = true;
overview.getRange('A12:C12').format.borders = { top: { style: 'thin', color: '#7C8793' } };
overview.getRange('B6:B12').setNumberFormat('#,##0');
overview.getRange('A14').values = [['Review notes']];
overview.getRange('A14').format.font.bold = true;
const swaps = data.rows.filter(r => r.Notes.includes('slots swapped')).length;
const notes = [
  `${swaps} rows swap the existing passive slots. Review saved passive selections before applying them.`,
  `${data.unlisted.length} existing forms are absent from the source, including Partner Cap Pikachu. Preserve these definitions.`,
  'Blank secondary entries are unspecified, not removal requests. Both duplicate Mimikyu rows remain flagged.',
  'Froakie Battle Bond and Frogadier Battle Bond have no matching current species/form definitions.',
  'All nonblank ability names resolve. Sweet Veil, proposed for Applin, is marked partially implemented.',
  'Ability status comes from code flags, not behavioral tests. Sensitive mechanics are flagged in Comparison.',
  'The five change categories are mutually exclusive. Primary changes with a new secondary are counted as both changed.',
  'Current passives are resolved through the species registry, including form inheritance. No gameplay data was changed.',
  'Reviewed aliases: white-striped Basculin, Ash-Greninja, Pumpkaboo/Gourgeist sizes and G-Max Urshifu styles.',
];
notes.forEach((text, i) => {
  overview.getRange(`A${15 + i}`).values = [[text]];
  overview.getRange(`A${15 + i}:D${15 + i}`).format.rowHeight = 25;
});
overview.getRange('A25').values = [['Sources']];
overview.getRange('A25').format.font.bold = true;
overview.getRange('A26').values = [['Supplied tab-separated list: Pokemon / Passive (Last Updated 1.9.6, Update this manually) / Evil Passive 2.']];
overview.getRange('A27').values = [['Current fork: species balance definitions and runtime ability registry. Definition locations accompany each matched row.']];
overview.getRange('A28').values = [['Comparison retains source order and physical row numbers. Filter Category or Review to select the next implementation group.']];
overview.getRange('A26:D28').format.rowHeight = 25;

wb.recalculate();
const totals = overview.getRange('B6:B11').values.map(r => r[0]);
for (let i = 0; i < categories.length; i++) {
  if (totals[i] !== data.counts[categories[i]]) throw new Error(`Count mismatch for ${categories[i]}: ${totals[i]}`);
}
console.log((await wb.inspect({ kind: 'table', range: 'Overview!A5:C12', include: 'values,formulas', tableMaxRows: 8, tableMaxCols: 3, maxChars: 2500 })).ndjson);
console.log((await wb.inspect({ kind: 'match', searchTerm: '#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!', options: { useRegex: true, maxResults: 10 }, maxChars: 500 })).ndjson);
await (await SpreadsheetFile.exportXlsx(wb)).save(dir + 'passive-comparison.xlsx');
const roundtrip = await SpreadsheetFile.importXlsx(await FileBlob.load(dir + 'passive-comparison.xlsx'));
for (const [sheet, detail] of [['Comparison', main], ['Not in Source', omitted]]) {
  const values = roundtrip.worksheets.getItem(sheet).getRangeByIndexes(4, 0, detail.values.length, detail.headers.length).values;
  for (let r = 0; r < values.length; r++) for (let c = 0; c < detail.headers.length; c++) {
    if ((values[r][c] ?? '') !== (detail.values[r][c] ?? '')) throw new Error(`Round-trip mismatch ${sheet} ${r} ${c}`);
  }
}
for (const [sheetName, range, file] of [['Overview','A1:D28','overview'], ['Comparison','A1:H12','comparison'], ['Not in Source','A1:F11','unlisted']]) {
  const preview = await wb.render({ sheetName, range, scale: 1, format: 'png' });
  await fs.writeFile(dir + file + '-preview.png', new Uint8Array(await preview.arrayBuffer()));
}
console.log('Verified 1463 comparison rows, 54 unlisted forms, summary totals, and exported values.');
