import type {
  SpeakingQuestion,
  SpeakingQuestionGradingResult,
  SpeakingTest,
} from './speaking.types';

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
  const pPr = `<w:pPr><w:spacing w:after="${options?.spacingAfter ?? 120}"/></w:pPr>`;
  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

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
    return { nameBytes, dataBytes, crc: crc32(dataBytes) };
  });

  let offset = 0;
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];

  for (const entry of entries) {
    const localHeader = new Uint8Array(30 + entry.nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, entry.crc, true);
    lv.setUint32(18, entry.dataBytes.length, true);
    lv.setUint32(22, entry.dataBytes.length, true);
    lv.setUint16(26, entry.nameBytes.length, true);
    localHeader.set(entry.nameBytes, 30);

    const centralHeader = new Uint8Array(46 + entry.nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, entry.crc, true);
    cv.setUint32(20, entry.dataBytes.length, true);
    cv.setUint32(24, entry.dataBytes.length, true);
    cv.setUint16(28, entry.nameBytes.length, true);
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
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const output = new Uint8Array(offset + centralSize + eocd.length);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

export function exportSpeakingResultDocx(
  test: SpeakingTest,
  question: SpeakingQuestion,
  result: SpeakingQuestionGradingResult
): void {
  const actualTranscript = result.pronunciation.actualTranscriptWords
    .map((w) => w.word)
    .join(' ');

  const lines: string[] = [
    paragraphXml(test.title, { bold: true, sizeHalfPt: 32, colorHex: '059669', spacingAfter: 100 }),
    paragraphXml(
      `Part ${question.partNumber} · Question ${question.questionNumber}  |  Overall Band: ${result.overallBand.toFixed(1)} (+/- 0.5)  |  Accuracy: ${result.pronunciation.accuracyPercent}%`,
      { bold: true, sizeHalfPt: 22, colorHex: '0F172A', spacingAfter: 200 }
    ),
    paragraphXml('Câu hỏi (Prompt):', { bold: true, sizeHalfPt: 22, spacingAfter: 60 }),
    ...question.promptParagraphs.map((p) => paragraphXml(p, { sizeHalfPt: 20 })),
    paragraphXml(
      `Actual Audio Transcript (${result.wordCount} từ · ${result.speakingTimeSeconds}s):`,
      { bold: true, sizeHalfPt: 22, spacingAfter: 60 }
    ),
    paragraphXml(actualTranscript, { sizeHalfPt: 20 }),
    paragraphXml('Polished Transcript:', { bold: true, sizeHalfPt: 22, spacingAfter: 60 }),
    paragraphXml(result.pronunciation.polishedTranscript, { sizeHalfPt: 20 }),
    paragraphXml(
      `Chỉ số nhanh: Vocabulary Complexity: ${result.summaryMetrics.vocabularyComplexity} | Vocabulary Repetition: ${result.summaryMetrics.vocabularyRepetition}`,
      { bold: true, sizeHalfPt: 20, colorHex: '334155', spacingAfter: 140 }
    ),
    paragraphXml('Chấm điểm 5 tiêu chí Speaking:', { bold: true, sizeHalfPt: 22, spacingAfter: 80 }),
    paragraphXml(
      `1. Pronunciation (${result.criteria.pronunciation.score.toFixed(1)}): ${result.criteria.pronunciation.comment}`,
      { sizeHalfPt: 20 }
    ),
    paragraphXml(
      `2. Task Response (${result.criteria.taskResponse.score.toFixed(1)}): ${result.criteria.taskResponse.comment}`,
      { sizeHalfPt: 20 }
    ),
    paragraphXml(
      `3. Fluency & Coherence (${result.criteria.fluencyCoherence.score.toFixed(1)}): ${result.criteria.fluencyCoherence.comment}`,
      { sizeHalfPt: 20 }
    ),
    paragraphXml(
      `4. Lexical Resource (${result.criteria.lexicalResource.score.toFixed(1)}): ${result.criteria.lexicalResource.comment}`,
      { sizeHalfPt: 20 }
    ),
    paragraphXml(
      `5. Grammatical Range & Accuracy (${result.criteria.grammaticalRangeAccuracy.score.toFixed(1)}): ${result.criteria.grammaticalRangeAccuracy.comment}`,
      { sizeHalfPt: 20 }
    ),
  ];

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${lines.join('\n    ')}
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
  link.download = `${test.slug}-q${question.questionNumber}-speaking-result.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
