import type { GradingResult, WritingTest } from './writing.types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function paragraphXml(
  text: string,
  options?: { bold?: boolean; sizeHalfPt?: number; colorHex?: string; spacingAfter?: number }
): string {
  const rPrParts: string[] = [];
  if (options?.bold) rPrParts.push('<w:b/>');
  if (options?.sizeHalfPt) {
    rPrParts.push(`<w:sz w:val="${options.sizeHalfPt}"/><w:szCs w:val="${options.sizeHalfPt}"/>`);
  }
  if (options?.colorHex) {
    rPrParts.push(`<w:color w:val="${options.colorHex}"/>`);
  }
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  const pPr =
    options?.spacingAfter !== undefined
      ? `<w:pPr><w:spacing w:after="${options.spacingAfter}"/></w:pPr>`
      : '<w:pPr><w:spacing w:after="120"/></w:pPr>';

  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

// CRC32 table for valid uncompressed ZIP (.docx) creation in the browser
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipStore(files: { name: string; content: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const entries = files.map((file) => {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    return {
      nameBytes,
      dataBytes,
      crc: crc32(dataBytes),
    };
  });

  let offset = 0;
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];

  for (const entry of entries) {
    const localHeader = new Uint8Array(30 + entry.nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Store (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, entry.crc, true);
    lv.setUint32(18, entry.dataBytes.length, true);
    lv.setUint32(22, entry.dataBytes.length, true);
    lv.setUint16(26, entry.nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(entry.nameBytes, 30);

    const centralHeader = new Uint8Array(46 + entry.nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, entry.crc, true);
    cv.setUint32(20, entry.dataBytes.length, true);
    cv.setUint32(24, entry.dataBytes.length, true);
    cv.setUint16(28, entry.nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(entry.nameBytes, 46);

    localParts.push(localHeader, entry.dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + entry.dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

/**
 * Generates and downloads a valid .docx report containing test prompts,
 * user essays, 4-criterion band scores, and detailed examiner feedback.
 */
export function exportGradingResultDocx(
  test: WritingTest,
  essays: Record<1 | 2, string>,
  grading: GradingResult
): void {
  const bodyLines: string[] = [];

  bodyLines.push(
    paragraphXml(test.title, { bold: true, sizeHalfPt: 32, colorHex: '059669', spacingAfter: 100 }),
    paragraphXml(
      `Overall Writing Band Score: ${grading.overallBand.toFixed(1)} (+/- 0.5)  |  Module: ${test.module.toUpperCase()}  |  Source: ${test.source}`,
      { bold: true, sizeHalfPt: 22, colorHex: '0F172A', spacingAfter: 240 }
    )
  );

  ([1, 2] as const).forEach((partNum) => {
    const task = test.tasks[partNum - 1];
    const result = grading.tasks[partNum];
    const essay = essays[partNum]?.trim() || '(Chưa nhập bài làm)';

    bodyLines.push(
      paragraphXml(`PART ${partNum} — BAND ${result.overallBand.toFixed(1)}`, {
        bold: true,
        sizeHalfPt: 26,
        colorHex: '047857',
        spacingAfter: 120,
      }),
      paragraphXml('Đề bài:', { bold: true, sizeHalfPt: 22, spacingAfter: 60 }),
      ...task.promptParagraphs.map((p) => paragraphXml(p, { sizeHalfPt: 20 })),
      paragraphXml('Bài làm của bạn:', { bold: true, sizeHalfPt: 22, spacingAfter: 60 }),
      ...essay.split(/\n+/).map((p) => paragraphXml(p, { sizeHalfPt: 20 })),
      paragraphXml(
        `Chỉ số nhanh: Vocabulary Complexity: ${result.summaryMetrics.vocabularyComplexity} | Language Issues (Grammar/Lexical/Spelling): ${Array.isArray(result.inlineIssues) ? result.inlineIssues.length : result.summaryMetrics.grammarMistakes} | Vocabulary Repetition: ${result.summaryMetrics.vocabularyRepetition}`,
        { bold: true, sizeHalfPt: 20, colorHex: '334155', spacingAfter: 140 }
      ),
      paragraphXml('Chấm điểm 4 tiêu chí IELTS:', { bold: true, sizeHalfPt: 22, spacingAfter: 80 }),
      paragraphXml(
        `${partNum === 1 ? 'Task Achievement' : 'Task Response'}: ${result.criteria.taskResponse.score.toFixed(1)} — ${result.criteria.taskResponse.comment}`,
        { sizeHalfPt: 20 }
      ),
      paragraphXml(
        `Coherence & Cohesion: ${result.criteria.coherenceCohesion.score.toFixed(1)} — ${result.criteria.coherenceCohesion.comment}`,
        { sizeHalfPt: 20 }
      ),
      paragraphXml(
        `Lexical Resource: ${result.criteria.lexicalResource.score.toFixed(1)} — ${result.criteria.lexicalResource.comment}`,
        { sizeHalfPt: 20 }
      ),
      paragraphXml(
        `Grammatical Range & Accuracy: ${result.criteria.grammaticalRangeAccuracy.score.toFixed(1)} — ${result.criteria.grammaticalRangeAccuracy.comment}`,
        { sizeHalfPt: 20, spacingAfter: 260 }
      )
    );
  });

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyLines.join('\n    ')}
    <w:sectPr/>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zipBytes = buildZipStore([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: 'word/document.xml', content: documentXml },
  ]);

  const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${test.slug}-ielts-writing-result.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
