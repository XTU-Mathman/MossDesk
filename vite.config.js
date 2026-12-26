import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * #3.2 Strip legacy .woff and .ttf KaTeX font fallbacks (modern Chromium/Electron uses .woff2 exclusively).
 * Saves ~798 KB in dist/assets and the Windows desktop installer.
 */
function stripLegacyKatexFonts() {
  return {
    name: 'strip-legacy-katex-fonts',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (asset.type === 'asset' && fileName.endsWith('.css') && typeof asset.source === 'string') {
          asset.source = asset.source.replace(
            /,?\s*url\([^)]*KaTeX_[^)]*\.(?:woff|ttf)\)\s*format\(["'](?:woff|truetype)["']\)/g,
            '',
          );
        }
      }
      for (const fileName of Object.keys(bundle)) {
        if (/KaTeX_.*\.(?:woff|ttf)$/i.test(fileName)) {
          delete bundle[fileName];
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stripLegacyKatexFonts()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3847',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\')) return 'react-vendor';
          if (id.includes('lucide-react')) return 'icons-vendor';
          if (id.includes('katex')) return 'katex-vendor';
          if (id.includes('highlight.js') || id.includes('marked')) return 'markdown-vendor';
          return undefined;
        },
      },
    },
  },
});
