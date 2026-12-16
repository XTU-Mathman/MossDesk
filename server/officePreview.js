import fs from 'node:fs';
import JSZip from 'jszip';

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function parseCsvRows(text, maxRows = 300) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      if (rows.length >= maxRows) break;
    } else {
      cell += ch;
    }
  }
  if (rows.length < maxRows && (cell !== '' || row.length > 0)) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function colLettersToIndex(letters) {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export async function parseOfficeFilePreview(absPath, originalName = '') {
  const lower = String(originalName || absPath).toLowerCase();

  // CSV / TSV
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const raw = fs.readFileSync(absPath, 'utf8');
    const rows = parseCsvRows(raw, 5000);
    return {
      kind: 'spreadsheet',
      sheets: [{ name: originalName || 'Sheet1', rows }],
    };
  }

  // DOCX (Word)
  if (lower.endsWith('.docx')) {
    const buf = fs.readFileSync(absPath);
    const zip = await JSZip.loadAsync(buf);
    const docEntry = zip.file('word/document.xml');
    if (!docEntry) throw new Error('无效的 Word (.docx) 文件结构');
    const xml = await docEntry.async('string');
    const paragraphs = [];
    const pMatches = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
    for (const pXml of pMatches) {
      const texts = [];
      const tRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
      let m;
      while ((m = tRe.exec(pXml)) !== null) {
        texts.push(decodeXmlEntities(m[1]));
      }
      const line = texts.join('').trim();
      if (!line) continue;
      const isHeading = /<w:pStyle\s+w:val="(?:Heading|标题|Title)/i.test(pXml);
      paragraphs.push({ text: line, isHeading });
      if (paragraphs.length >= 10000) break;
    }
    return {
      kind: 'docx',
      paragraphs,
    };
  }

  // XLSX (Excel)
  if (lower.endsWith('.xlsx')) {
    const buf = fs.readFileSync(absPath);
    const zip = await JSZip.loadAsync(buf);

    // Parse shared strings
    const sharedStrings = [];
    const ssEntry = zip.file('xl/sharedStrings.xml');
    if (ssEntry) {
      const ssXml = await ssEntry.async('string');
      const siMatches = ssXml.match(/<si[\s>][\s\S]*?<\/si>/g) || [];
      for (const si of siMatches) {
        const parts = [];
        const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let m;
        while ((m = tRe.exec(si)) !== null) parts.push(decodeXmlEntities(m[1]));
        sharedStrings.push(parts.join(''));
      }
    }

    // Parse sheet names from workbook.xml
    const sheetNames = [];
    const wbEntry = zip.file('xl/workbook.xml');
    if (wbEntry) {
      const wbXml = await wbEntry.async('string');
      const sRe = /<sheet\s+[^>]*name="([^"]+)"/g;
      let m;
      while ((m = sRe.exec(wbXml)) !== null) sheetNames.push(decodeXmlEntities(m[1]));
    }

    // Collect worksheet XML files sorted by index
    const sheetFiles = Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
      .slice(0, 20);

    const sheets = [];
    for (let idx = 0; idx < sheetFiles.length; idx++) {
      const sheetXml = await zip.file(sheetFiles[idx]).async('string');
      const rows = [];
      const rowMatches = sheetXml.match(/<row[\s>][\s\S]*?<\/row>/g) || [];
      for (const rXml of rowMatches.slice(0, 3000)) {
        const cells = [];
        const cRe = /<c\s+([^>]*)>([\s\S]*?)<\/c>/g;
        let cm;
        while ((cm = cRe.exec(rXml)) !== null) {
          const attrs = cm[1];
          const inner = cm[2];
          const refMatch = attrs.match(/r="([A-Z]+)\d+"/);
          const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : cells.length;
          const typeMatch = attrs.match(/t="([^"]+)"/);
          const cellType = typeMatch ? typeMatch[1] : '';
          let val = '';
          if (cellType === 'inlineStr') {
            const tM = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/);
            val = tM ? decodeXmlEntities(tM[1]) : '';
          } else {
            const vM = inner.match(/<v>([\s\S]*?)<\/v>/);
            if (vM) {
              val = cellType === 's' ? (sharedStrings[Number(vM[1])] ?? '') : decodeXmlEntities(vM[1]);
            }
          }
          if (colIdx >= 0 && colIdx < 80) {
            while (cells.length <= colIdx) cells.push('');
            cells[colIdx] = val;
          }
        }
        if (cells.some((c) => c !== '')) rows.push(cells);
      }
      sheets.push({
        name: sheetNames[idx] || `Sheet${idx + 1}`,
        rows,
      });
    }

    return {
      kind: 'spreadsheet',
      sheets,
    };
  }

  throw new Error('暂不支持此办公文档格式的离线解析');
}
