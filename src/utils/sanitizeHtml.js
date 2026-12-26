import DOMPurify from 'dompurify';

const ALLOWED_URI_RE = /^(?:(?:https?|mailto|tel|mossdesk):|#|\/|\.\/|\.\.\/|data:image\/(?:png|jpeg|jpg|gif|webp|svg\+xml);base64,)/i;

const HTML_CONFIG = {
  USE_PROFILES: { html: true, svg: true, mathMl: true },
  ADD_TAGS: ['math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'msubsup', 'mfrac', 'msqrt', 'mroot', 'mover', 'munder', 'munderover', 'mtable', 'mtr', 'mtd', 'mtext', 'mspace', 'annotation', 'section', 'article', 'aside', 'figure', 'figcaption', 'details', 'summary', 'mark', 'kbd', 'sup', 'sub', 'input'],
  ADD_ATTR: [
    'id', 'class', 'style', 'title', 'role', 'tabindex', 'aria-hidden', 'aria-label', 'viewbox', 'viewBox',
    'preserveaspectratio', 'xmlns', 'encoding', 'display', 'mathvariant', 'stretchy', 'fence', 'separator',
    'lspace', 'rspace', 'columnalign', 'rowalign', 'columnspacing', 'rowspacing', 'columnlines', 'rowlines',
    'href', 'target', 'rel', 'src', 'alt', 'width', 'height', 'loading', 'type', 'checked', 'disabled',
    'colspan', 'rowspan', 'open', 'd', 'fill', 'stroke', 'stroke-width', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
    'cx', 'cy', 'r', 'rx', 'ry', 'transform', 'points', 'clip-path', 'marker-end', 'marker-start',
    'data-latex-src', 'data-latex-display',
    'data-xref-target', 'data-xref-label', 'data-xref-preview', 'data-xref-latex',
    'data-fn-id', 'data-fn-num', 'data-fn-text',
    'data-copy-code', 'data-mermaid-src', 'data-book-id', 'data-course-id',
  ],
  FORBID_TAGS: ['script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form', 'base', 'meta', 'link', 'style'],
  FORBID_ATTR: ['formaction', 'xlink:href', 'action', 'srcdoc'],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: ALLOWED_URI_RE,
  KEEP_CONTENT: true,
};

const SVG_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_TAGS: ['foreignObject'],
  ADD_ATTR: ['xmlns', 'xmlns:xlink', 'dominant-baseline', 'text-anchor', 'alignment-baseline', 'marker-end', 'marker-start', 'transform-origin'],
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'foreignobject-script'],
  ALLOWED_URI_REGEXP: ALLOWED_URI_RE,
};

/**
 * Sanitize rendered HTML (Markdown, KaTeX, EPUB, highlighted code) via DOMPurify (#5.3).
 * Safe no-op guard if executed outside a browser DOM context.
 * @param {string} html
 * @returns {string}
 */
export function sanitizeHtml(html) {
  const raw = String(html ?? '');
  if (!raw) return '';
  if (typeof window === 'undefined' || typeof DOMPurify?.sanitize !== 'function') {
    return raw;
  }
  return DOMPurify.sanitize(raw, HTML_CONFIG);
}

/**
 * Sanitize dynamically rendered SVG (Mermaid diagrams) via DOMPurify (#5.3).
 * @param {string} svg
 * @returns {string}
 */
export function sanitizeSvg(svg) {
  const raw = String(svg ?? '');
  if (!raw) return '';
  if (typeof window === 'undefined' || typeof DOMPurify?.sanitize !== 'function') {
    return raw;
  }
  return DOMPurify.sanitize(raw, SVG_CONFIG);
}
