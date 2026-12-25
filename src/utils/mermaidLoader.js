let mermaidPromise = null;

async function getMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid')
      .then((mod) => mod.default || mod)
      .catch((err) => {
        mermaidPromise = null;
        throw err;
      });
  }
  return mermaidPromise;
}

/**
 * Dynamically load Mermaid ONLY when actual .mermaid nodes exist in the DOM.
 * Keeps ~2MB+ of mermaid/elk/cytoscape completely out of the startup & tab bundles.
 */
export async function renderMermaidNodes(nodes, theme = 'neutral') {
  const list = Array.from(nodes || []);
  if (!list.length) return;
  try {
    const mermaid = await getMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'loose',
      theme,
    });
    list.forEach((n) => {
      const src = n.getAttribute('data-mermaid-src');
      if (src) {
        n.removeAttribute('data-processed');
        n.textContent = src;
      }
    });
    await mermaid.run({ nodes: list });
  } catch {
    // ignore mermaid load or syntax parse errors gracefully
  }
}

/**
 * Dynamically load Mermaid and render a single diagram string to SVG markup.
 */
export async function renderMermaidToSvg(code = '', theme = 'neutral') {
  const src = String(code || '').trim();
  if (!src) return '';
  try {
    const mermaid = await getMermaid();
    mermaid.initialize({ startOnLoad: false, theme, securityLevel: 'loose' });
    const id = `mm-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const { svg } = await mermaid.render(id, src);
    return svg || '';
  } catch {
    return '';
  }
}
