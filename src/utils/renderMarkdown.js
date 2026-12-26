import { marked } from 'marked';
import katex from 'katex';
import 'katex/contrib/mhchem';
import { sanitizeHtml } from './sanitizeHtml.js';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import sql from 'highlight.js/lib/languages/sql';
import cpp from 'highlight.js/lib/languages/cpp';
import c from 'highlight.js/lib/languages/c';
import java from 'highlight.js/lib/languages/java';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import markdown from 'highlight.js/lib/languages/markdown';
import yaml from 'highlight.js/lib/languages/yaml';
import latex from 'highlight.js/lib/languages/latex';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('css', css);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('c', c);
hljs.registerLanguage('java', java);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('yml', yaml);
hljs.registerLanguage('latex', latex);
hljs.registerLanguage('tex', latex);

const BASE_MACROS = {
  '\\R': '\\mathbb{R}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
  '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}',
  '\\E': '\\mathbb{E}',
  '\\P': '\\mathbb{P}',
  '\\Var': '\\operatorname{Var}',
  '\\Cov': '\\operatorname{Cov}',
  '\\argmin': '\\operatorname*{arg\\,min}',
  '\\argmax': '\\operatorname*{arg\\,max}',
  '\\softmax': '\\operatorname{softmax}',
  '\\Tr': '\\operatorname{Tr}',
  '\\diag': '\\operatorname{diag}',
  '\\grad': '\\nabla',
  '\\dd': '\\mathrm{d}',
  '\\norm': '\\left\\|#1\\right\\|',
  '\\abs': '\\left|#1\\right|',
  '\\inner': '\\left\\langle #1, #2 \\right\\rangle',
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Parse document-level \newcommand, \renewcommand and \DeclareMathOperator definitions
 * so authors' custom LaTeX macros render cleanly in KaTeX (Feature #15).
 */
function extractCustomMacros(src = '') {
  const macros = { ...BASE_MACROS };
  let cleaned = src;

  // \DeclareMathOperator{\foo}{bar} or \DeclareMathOperator*{\foo}{bar}
  cleaned = cleaned.replace(
    /\\DeclareMathOperator(\*?)\s*\{\s*(\\[a-zA-Z]+)\s*\}\s*\{([^{}]+)\}/g,
    (_m, star, name, body) => {
      macros[name] = star ? `\\operatorname*{${body}}` : `\\operatorname{${body}}`;
      return '';
    },
  );

  // \newcommand{\foo}[n]{body} or \renewcommand{\foo}{body} (supports 1 level of nested braces)
  cleaned = cleaned.replace(
    /\\(?:re)?newcommand\s*\{\s*(\\[a-zA-Z]+)\s*\}(?:\s*\[\s*\d+\s*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g,
    (_m, name, body) => {
      macros[name] = body;
      return '';
    },
  );

  return { cleaned, macros };
}

export function renderSingleFormula(expr = '', displayMode = true, extraMacros = {}) {
  const cleaned = String(expr || '').trim();
  if (!cleaned) return '';
  try {
    return sanitizeHtml(katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      macros: { ...BASE_MACROS, ...extraMacros },
    }));
  } catch {
    return `<code class="katex-fallback">${escapeHtml(cleaned)}</code>`;
  }
}

function renderKatexSafe(expr, displayMode, macros = BASE_MACROS, anchorId = '') {
  const cleaned = String(expr || '').trim();
  if (!cleaned) return '';
  const safeSrc = escapeHtml(cleaned);
  const idAttr = anchorId ? ` id="${escapeHtml(anchorId)}"` : '';
  try {
    const rendered = katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      macros,
    });
    if (displayMode) {
      return `<div${idAttr} class="katex-block-wrap katex-clickable" data-latex-src="${safeSrc}" data-latex-display="1" title="点击放大查看或复制 LaTeX 源码">${rendered}</div>`;
    }
    return `<span${idAttr} class="katex-inline-wrap katex-clickable" data-latex-src="${safeSrc}" data-latex-display="0" title="点击放大查看或复制 LaTeX 源码">${rendered}</span>`;
  } catch {
    return `<code class="katex-fallback">${escapeHtml(cleaned)}</code>`;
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
 * Renders Markdown (GFM) + LaTeX math (with custom macros & mhchem) +
 * Clickable formula metadata (#11) + Theorem/Equation cross-references (#12) +
 * Syntax-highlighted code blocks + Mermaid diagrams + Footnotes (#10).
 */
export function renderMarkdownWithLatex(rawInput = '') {
  let src = String(rawInput || '').replace(/\r\n?/g, '\n');
  if (!src.trim()) return { html: '', toc: [], footnotes: {}, xrefs: {} };

  const codePlaceholders = [];
  const mathBlockPlaceholders = [];
  const mathInlinePlaceholders = [];
  const xrefIndex = new Map(); // normalized key -> { id, label, preview, latex }
  let eqAutoNum = 0;

  // 1. Protect fenced code blocks first so $, [^1], \newcommand inside code are untouched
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

  // 2.2 Extract document-level custom LaTeX macros (Feature #15)
  const macroResult = extractCustomMacros(src);
  src = macroResult.cleaned;
  const macros = macroResult.macros;

  // 2.5 Extract Markdown footnote definitions: [^id]: definition text
  const footnoteDefs = {};
  const fnOrder = [];
  src = src.replace(/^\[\^([^\]]+)\]:\s*(.+(?:\n(?: {2,4}|\t).+)*)/gm, (_m, id, body) => {
    const cleanId = String(id).trim();
    const cleanBody = String(body).replace(/\n(?: {2,4}|\t)/g, ' ').trim();
    if (cleanId && cleanBody) {
      footnoteDefs[cleanId] = cleanBody;
    }
    return '';
  });

  // Helper to index labeled/tagged equations for Feature #12 cross-reference preview
  function registerEquationExpr(expr) {
    const labelMatch = expr.match(/\\label\{([^}]+)\}/);
    const tagMatch = expr.match(/\\tag\{([^}]+)\}/);
    let anchorId = '';
    if (labelMatch || tagMatch) {
      eqAutoNum += 1;
      const tagVal = tagMatch ? tagMatch[1].trim() : String(eqAutoNum);
      const labelKey = labelMatch ? labelMatch[1].trim() : `eq:${tagVal}`;
      anchorId = `md-xref-eq-${eqAutoNum}`;
      const cleanLatex = expr.replace(/\\label\{[^}]+\}/g, '').trim();
      const entry = {
        id: anchorId,
        label: `Eq. (${tagVal})`,
        preview: `公式 (${tagVal})`,
        latex: cleanLatex,
      };
      xrefIndex.set(labelKey, entry);
      xrefIndex.set(`eq:${tagVal}`, entry);
      xrefIndex.set(`(${tagVal})`, entry);
      if (!tagMatch && labelMatch) {
        // Append visible tag if \label was present without explicit \tag
        return { expr: `${cleanLatex} \\tag{${tagVal}}`, anchorId };
      }
      return { expr: cleanLatex, anchorId };
    }
    return { expr, anchorId: '' };
  }

  // 3. Extract display math: $$ ... $$
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => {
    const { expr: finalExpr, anchorId } = registerEquationExpr(expr);
    const idx = mathBlockPlaceholders.length;
    mathBlockPlaceholders.push(renderKatexSafe(finalExpr, true, macros, anchorId));
    return `\n\nMOSSMATHBLOCK${idx}ENDMATH\n\n`;
  });

  // 4. Extract display math: \[ ... \]
  src = src.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr) => {
    const { expr: finalExpr, anchorId } = registerEquationExpr(expr);
    const idx = mathBlockPlaceholders.length;
    mathBlockPlaceholders.push(renderKatexSafe(finalExpr, true, macros, anchorId));
    return `\n\nMOSSMATHBLOCK${idx}ENDMATH\n\n`;
  });

  // 5. Extract standalone LaTeX math environments
  src = src.replace(/\\begin\{(equation\*?|align\*?|aligned|gather\*?|multline\*?)\}([\s\S]+?)\\end\{\1\}/g, (full) => {
    const { expr: finalExpr, anchorId } = registerEquationExpr(full);
    const idx = mathBlockPlaceholders.length;
    mathBlockPlaceholders.push(renderKatexSafe(finalExpr, true, macros, anchorId));
    return `\n\nMOSSMATHBLOCK${idx}ENDMATH\n\n`;
  });

  // 6. Extract inline math: \( ... \)
  src = src.replace(/\\\(([\s\S]+?)\\\)/g, (_m, expr) => {
    const idx = mathInlinePlaceholders.length;
    mathInlinePlaceholders.push(renderKatexSafe(expr, false, macros));
    return `MOSSMATHINLINE${idx}ENDMATH`;
  });

  // 7. Extract inline math: $ ... $
  src = src.replace(/(?<!\\)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$/g, (full, expr) => {
    if (/^\d+(?:\.\d+)?$/.test(expr.trim())) return full;
    const idx = mathInlinePlaceholders.length;
    mathInlinePlaceholders.push(renderKatexSafe(expr, false, macros));
    return `MOSSMATHINLINE${idx}ENDMATH`;
  });

  // 7.2 Index Theorem / Lemma / Definition / Proposition / Corollary blocks for Feature #12
  let thmCounter = 0;
  const thmDefRe = /^(?:#{1,4}\s+|\*\*|>\s*\*\*)((?:Theorem|Lemma|Definition|Proposition|Corollary|定理|引理|定义|命题|推论)\s*[0-9]+(?:\.[0-9]+)*)(?:\*\*|\s*[:：.—\-]|\s|$)([^\n]*)/gm;
  src = src.replace(thmDefRe, (line, label, rest) => {
    const normLabel = label.replace(/\s+/g, ' ').trim();
    if (xrefIndex.has(normLabel)) return line;
    thmCounter += 1;
    const anchorId = `md-xref-thm-${thmCounter}`;
    const previewText = `${normLabel} ${String(rest || '').replace(/\*\*/g, '').replace(/MOSSMATHINLINE\d+ENDMATH/g, '[公式]').trim()}`.slice(0, 180);
    xrefIndex.set(normLabel, {
      id: anchorId,
      label: normLabel,
      preview: previewText || normLabel,
      latex: '',
    });
    return `<span id="${anchorId}" class="md-xref-anchor"></span>${line}`;
  });

  // 7.4 Replace \eqref{key}, \ref{key} with interactive hoverable cross-references
  src = src.replace(/\\(eq)?ref\{([^}]+)\}/g, (full, isEq, key) => {
    const cleanKey = String(key).trim();
    const hit = xrefIndex.get(cleanKey);
    if (!hit) return full;
    const display = isEq ? hit.label : hit.label;
    return `<span class="md-xref" data-xref-target="${escapeHtml(hit.id)}" data-xref-label="${escapeHtml(hit.label)}" data-xref-preview="${escapeHtml(hit.preview)}" data-xref-latex="${escapeHtml(hit.latex)}">${escapeHtml(display)}</span>`;
  });

  // Replace inline mentions like "Eq. (2.1)", "式 (2.1)", "Theorem 2.1", "定理 2.1" when defined in document
  if (xrefIndex.size > 0) {
    src = src.replace(
      /(?<!<span id="[^"]*" class="md-xref-anchor"><\/span>(?:#{1,4}\s+|\*\*|>\s*\*\*)?)(?:\b(?:Eq\.|Equation)\s*\((\d+(?:\.\d+)*)\)|式\s*[（(](\d+(?:\.\d+)*)[)）]|\b((?:Theorem|Lemma|Definition|Proposition|Corollary)\s+\d+(?:\.\d+)*)|((?:定理|引理|定义|命题|推论)\s*\d+(?:\.\d+)*))/g,
      (full, eqNum1, eqNum2, enThm, zhThm, offset, fullStr) => {
        // Avoid self-wrapping the exact definition line right after our anchor span
        const beforeChunk = fullStr.slice(Math.max(0, offset - 52), offset);
        if (beforeChunk.includes('md-xref-anchor')) return full;

        const key = eqNum1
          ? `eq:${eqNum1}`
          : eqNum2
            ? `eq:${eqNum2}`
            : (enThm || zhThm || '').replace(/\s+/g, ' ').trim();
        const hit = xrefIndex.get(key) || (zhThm ? xrefIndex.get(zhThm.replace(/\s+/g, '')) : null);
        if (!hit) return full;
        return `<span class="md-xref" data-xref-target="${escapeHtml(hit.id)}" data-xref-label="${escapeHtml(hit.label)}" data-xref-preview="${escapeHtml(hit.preview)}" data-xref-latex="${escapeHtml(hit.latex)}">${escapeHtml(full)}</span>`;
      },
    );
  }

  // 7.5 Replace inline footnote references [^id]
  if (Object.keys(footnoteDefs).length > 0) {
    src = src.replace(/\[\^([^\]]+)\]/g, (full, id) => {
      const cleanId = String(id).trim();
      if (!footnoteDefs[cleanId]) return full;
      let num = fnOrder.indexOf(cleanId) + 1;
      if (num === 0) {
        fnOrder.push(cleanId);
        num = fnOrder.length;
      }
      const safeText = escapeHtml(footnoteDefs[cleanId]);
      const safeId = escapeHtml(cleanId);
      return `<sup class="md-fn-ref" data-fn-id="${safeId}" data-fn-num="${num}" data-fn-text="${safeText}"><a href="#md-fn-${safeId}">[${num}]</a></sup>`;
    });
  }

  // 8. Unescape literal \$ outside math
  src = src.replace(/\\\$/g, '$');

  // 9. Restore code placeholders before marked parses Markdown
  src = src.replace(/MOSSCODE(?:BLOCK|INLINE)(\d+)ENDCODE/g, (_m, idx) => codePlaceholders[Number(idx)] ?? '');

  // 10. Parse Markdown with TOC heading collection + syntax highlighting + Mermaid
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

  renderer.code = function codeRenderer({ text, lang }) {
    const cleanLang = String(lang || '').trim().split(/\s+/)[0].toLowerCase();
    if (cleanLang === 'mermaid') {
      const escaped = escapeHtml(text);
      return `<div class="mermaid-block-wrap"><div class="mermaid" data-mermaid-src="${escaped}">${escaped}</div></div>\n`;
    }

    let highlighted = '';
    let displayLang = cleanLang || 'text';
    try {
      if (cleanLang && hljs.getLanguage(cleanLang)) {
        highlighted = hljs.highlight(text, { language: cleanLang, ignoreIllegals: true }).value;
      } else {
        const auto = hljs.highlightAuto(text);
        highlighted = auto.value;
        if (!cleanLang && auto.language) displayLang = auto.language;
      }
    } catch {
      highlighted = escapeHtml(text);
    }

    return `<div class="md-code-shell"><div class="md-code-bar"><span class="md-code-lang">${escapeHtml(displayLang)}</span><button type="button" class="md-code-copy" data-copy-code="1">复制代码</button></div><pre><code class="hljs language-${escapeHtml(displayLang)}">${highlighted}</code></pre></div>\n`;
  };

  let html = marked.parse(src, {
    gfm: true,
    breaks: true,
    renderer,
  });

  // 10.5 Append rendered footnote section if any footnotes were referenced
  if (fnOrder.length > 0) {
    const itemsHtml = fnOrder
      .map((id, i) => {
        const safeId = escapeHtml(id);
        return `<li id="md-fn-${safeId}"><span class="md-fn-idx">[${i + 1}]</span> ${escapeHtml(footnoteDefs[id])}</li>`;
      })
      .join('');
    html += `\n<section class="md-footnotes"><div class="md-footnotes-title">注释与脚注</div><ol>${itemsHtml}</ol></section>`;
  }

  // 11. Strip any accidental <script> tags
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '');

  // 12. Restore display math (unwrap <p> around block math) and inline math
  html = html.replace(/<p>\s*MOSSMATHBLOCK(\d+)ENDMATH\s*<\/p>/g, (_m, idx) => mathBlockPlaceholders[Number(idx)] ?? '');
  html = html.replace(/MOSSMATHBLOCK(\d+)ENDMATH/g, (_m, idx) => mathBlockPlaceholders[Number(idx)] ?? '');
  html = html.replace(/MOSSMATHINLINE(\d+)ENDMATH/g, (_m, idx) => mathInlinePlaceholders[Number(idx)] ?? '');

  // 13. Final DOMPurify HTML/SVG/MathML sanitization (#5.3)
  html = sanitizeHtml(html);

  return { html, toc, footnotes: footnoteDefs, xrefs: Object.fromEntries(xrefIndex.entries()) };
}
