import { marked } from 'marked';
import katex from 'katex';

function renderKatexSafe(expr, displayMode) {
  const cleaned = String(expr || '').trim();
  if (!cleaned) return '';
  try {
    const rendered = katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      macros: {
        '\\R': '\\mathbb{R}',
        '\\N': '\\mathbb{N}',
        '\\Z': '\\mathbb{Z}',
        '\\E': '\\mathbb{E}',
      },
    });
    return displayMode ? `<div class="katex-block-wrap">${rendered}</div>` : rendered;
  } catch {
    return `<code class="katex-fallback">${cleaned.replace(/</g, '&lt;')}</code>`;
  }
}

export function looksLikeMarkdownOrLatex(filename = '', text = '') {
  if (/\.(md|markdown|mdx|tex)$/i.test(filename)) return true;
  const sample = String(text || '').slice(0, 6000);
  if (/\$\$[\s\S]+?\$\$/.test(sample)) return true;
  if (/\\\[[\s\S]+?\\\]/.test(sample)) return true;
  if (/\\\(.+?\\\)/.test(sample)) return true;
  if (/(?<!\\)\$(?!\s)[^\n$]{2,80}(?<!\s)\$/.test(sample)) return true;
  if (/^#{1,3}\s+\S/m.test(sample) || /^```/m.test(sample)) return true;
  return false;
}

/**
 * Renders Markdown (GFM) + LaTeX math ($...$, $$...$$, \(...\), \[...\]) into HTML,
 * while also extracting a structured heading table of contents (TOC).
 */
export function renderMarkdownWithLatex(rawInput = '') {
  let src = String(rawInput || '').replace(/\r\n?/g, '\n');
  if (!src.trim()) return { html: '', toc: [] };

  const codePlaceholders = [];
  const mathBlockPlaceholders = [];
  const mathInlinePlaceholders = [];

  // 1. Protect fenced code blocks first so $ inside code is untouched
  src = src.replace(/(^|\n)(```[\s\S]*?```|~~~[\s\S]*?~~~)/g, (match, prefix, block) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(block);
    return `${prefix}MOSSCODEBLOCK${idx}ENDCODE`;
  });

  // 2. Protect inline code spans
  src = src.replace(/(`+)([\s\S]*?)\1/g, (match) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(match);
    return `MOSSCODEINLINE${idx}ENDCODE`;
  });

  // 3. Extract display math: $$ ... $$
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => {
    const idx = mathBlockPlaceholders.length;
    mathBlockPlaceholders.push(renderKatexSafe(expr, true));
    return `\n\nMOSSMATHBLOCK${idx}ENDMATH\n\n`;
  });

  // 4. Extract display math: \[ ... \]
  src = src.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr) => {
    const idx = mathBlockPlaceholders.length;
    mathBlockPlaceholders.push(renderKatexSafe(expr, true));
    return `\n\nMOSSMATHBLOCK${idx}ENDMATH\n\n`;
  });

  // 5. Extract standalone LaTeX math environments (\begin{align|equation|gather|cases}...)
  src = src.replace(/\\begin\{(equation\*?|align\*?|aligned|gather\*?|multline\*?)\}([\s\S]+?)\\end\{\1\}/g, (full) => {
    const idx = mathBlockPlaceholders.length;
    mathBlockPlaceholders.push(renderKatexSafe(full, true));
    return `\n\nMOSSMATHBLOCK${idx}ENDMATH\n\n`;
  });

  // 6. Extract inline math: \( ... \)
  src = src.replace(/\\\(([\s\S]+?)\\\)/g, (_m, expr) => {
    const idx = mathInlinePlaceholders.length;
    mathInlinePlaceholders.push(renderKatexSafe(expr, false));
    return `MOSSMATHINLINE${idx}ENDMATH`;
  });

  // 7. Extract inline math: $ ... $ (single-line, ignores escaped \$ and spaces right inside $)
  src = src.replace(/(?<!\\)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$/g, (full, expr) => {
    // Skip plain prices like "$100" when followed/preceded oddly or pure digits without operators
    if (/^\d+(?:\.\d+)?$/.test(expr.trim())) return full;
    const idx = mathInlinePlaceholders.length;
    mathInlinePlaceholders.push(renderKatexSafe(expr, false));
    return `MOSSMATHINLINE${idx}ENDMATH`;
  });

  // 8. Unescape literal \$ outside math
  src = src.replace(/\\\$/g, '$');

  // 9. Restore code placeholders before marked parses Markdown
  src = src.replace(/MOSSCODE(?:BLOCK|INLINE)(\d+)ENDCODE/g, (_m, idx) => codePlaceholders[Number(idx)] ?? '');

  // 10. Parse Markdown with TOC heading collection
  const toc = [];
  let headingCounter = 0;
  const renderer = new marked.Renderer();

  renderer.heading = function headingRenderer({ tokens, depth }) {
    const innerHtml = this.parser.parseInline(tokens);
    const id = `md-heading-${headingCounter++}`;
    const plainText = innerHtml
      .replace(/MOSSMATHINLINE\d+ENDMATH/g, '[公式]')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (depth <= 3 && plainText) {
      toc.push({ id, level: depth, text: plainText });
    }
    return `<h${depth} id="${id}">${innerHtml}</h${depth}>\n`;
  };

  let html = marked.parse(src, {
    gfm: true,
    breaks: true,
    renderer,
  });

  // 11. Strip any accidental <script> tags
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '');

  // 12. Restore display math (unwrap <p> around block math) and inline math
  html = html.replace(/<p>\s*MOSSMATHBLOCK(\d+)ENDMATH\s*<\/p>/g, (_m, idx) => mathBlockPlaceholders[Number(idx)] ?? '');
  html = html.replace(/MOSSMATHBLOCK(\d+)ENDMATH/g, (_m, idx) => mathBlockPlaceholders[Number(idx)] ?? '');
  html = html.replace(/MOSSMATHINLINE(\d+)ENDMATH/g, (_m, idx) => mathInlinePlaceholders[Number(idx)] ?? '');

  return { html, toc };
}
