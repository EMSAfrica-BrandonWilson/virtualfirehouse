import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApplianceBayDoorPdf, parseSavedChecklistDetail } from './applianceBayDoorPdf';

const { getDocument } = createRequire(import.meta.url)('pdfjs-dist/legacy/build/pdf.js') as typeof import('pdfjs-dist');

test('validates saved checklist details before producing a PDF', () => {
  assert.throws(() => parseSavedChecklistDetail(null), /not found/);
  assert.throws(() => parseSavedChecklistDetail({ completed_at: 'invalid' }), /invalid information/);
  assert.throws(() => parseSavedChecklistDetail({
    completed_at: '2026-12-29T06:15:00Z', station_name: 'Station', completed_by_name: 'Operator',
    check_type: 'daily', results: [{ label: 'Door', checked: false, reason: 123 }]
  }), /invalid result/);
});

test('PDF contains all saved checklist fields and long reasons across pages', async () => {
  const reason = `STARTMARKER ${'maintenance required '.repeat(350)} ENDMARKER`;
  const detail = parseSavedChecklistDetail({
    completed_at: '2026-12-29T06:15:00Z', station_name: 'Station C', completed_by_name: 'Person C',
    check_type: 'monthly', results: [
      { label: 'Door works', checked: true, reason: null },
      { label: 'Safety sensors', checked: false, reason }
    ]
  });
  const doc = createApplianceBayDoorPdf(detail);
  const pdf = await getDocument({ data: new Uint8Array(doc.output('arraybuffer')), disableFontFace: true }).promise;
  assert.ok(pdf.numPages > 1, 'long reasons must continue onto additional pages');
  const pages = await Promise.all(Array.from({ length: pdf.numPages }, async (_, index) => {
    const page = await pdf.getPage(index + 1);
    const content = await page.getTextContent();
    return content.items.map(item => 'str' in item ? item.str : '').join(' ');
  }));
  const text = pages.join(' ');
  for (const expected of ['Station C', 'Person C', 'Monthly Maintenance', 'Door works', 'Safety sensors', 'Not passed', 'STARTMARKER', 'ENDMARKER']) {
    assert.ok(text.includes(expected), `PDF is missing ${expected}`);
  }
  await pdf.destroy();
});
