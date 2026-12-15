import fs from 'node:fs';
import JSZip from 'jszip';

export async function parseZipPreview(absPath) {
  const buf = fs.readFileSync(absPath);
  const zip = await JSZip.loadAsync(buf);
  const entries = [];
  let totalUncompressed = 0;
  zip.forEach((relativePath, file) => {
    const size = file._data?.uncompressedSize || 0;
    totalUncompressed += size;
    entries.push({
      name: relativePath,
      isDir: Boolean(file.dir),
      size,
      date: file.date ? file.date.toISOString().slice(0, 16).replace('T', ' ') : '',
    });
  });
  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return {
    totalFiles: entries.filter((e) => !e.isDir).length,
    totalDirs: entries.filter((e) => e.isDir).length,
    totalUncompressed,
    entries: entries.slice(0, 300),
  };
}
