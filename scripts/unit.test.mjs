import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  decryptSecret,
  encryptSecret,
  isSecretEncrypted,
  maskSecret,
  redactSettingsRows,
  registerSecretBackend,
  sanitizeSettingsForClient,
} from '../server/secrets.js';
import {
  buildEmbeddingsUrl,
  cosineSimilarity,
  hashChunkContent,
  reciprocalRankFusion,
} from '../server/ai/embeddings.js';
import {
  isAiConfigured,
  isLocalEndpoint,
  makeAiConfigError,
} from '../server/ai/client.js';
import {
  buildGroupTree,
  flattenGroupTree,
  getFileKind,
  getGroupDepth,
  getGroupShortName,
  isInGroupOrDescendant,
  parseTags,
} from '../src/components/vault/vaultUtils.js';
import { formatBytes } from '../src/constants.js';

test('secrets: safeStorage envelope round-trip, masking and redaction', () => {
  registerSecretBackend({
    label: 'unit-mock',
    isAvailable: () => true,
    encrypt: (plain) => Buffer.from(`ENC:${plain}`, 'utf8').toString('base64'),
    decrypt: (b64) => Buffer.from(b64, 'base64').toString('utf8').replace(/^ENC:/, ''),
  });
  try {
    const raw = 'sk-unit-1234567890abcd';
    const enc = encryptSecret(raw);
    assert.equal(isSecretEncrypted(enc), true);
    assert.ok(!enc.includes(raw));
    assert.equal(decryptSecret(enc), raw);
    // Double encryption is idempotent
    assert.equal(encryptSecret(enc), enc);
    assert.equal(maskSecret(raw), 'sk-u••••abcd');
    assert.equal(maskSecret('short'), '••••');

    const safe = sanitizeSettingsForClient({
      theme: 'matcha',
      ai_api_key: raw,
      ai_embedding_api_key: 'sk-emb-xyz',
      lan_token: 'tok-secret-123',
    });
    assert.equal(safe.ai_api_key, '');
    assert.equal(safe.ai_embedding_api_key, '');
    assert.equal(safe.lan_token, '');
    assert.equal(safe.ai_api_key_set, true);
    assert.equal(safe.ai_api_key_encrypted, true);

    const redacted = redactSettingsRows([
      { key: 'theme', value: 'matcha' },
      { key: 'ai_api_key', value: raw },
      { key: 'lan_token', value: 'tok-secret-123' },
    ]);
    assert.deepEqual(redacted, [
      { key: 'theme', value: 'matcha' },
      { key: 'ai_api_key', value: '' },
      { key: 'lan_token', value: '' },
    ]);
  } finally {
    registerSecretBackend(null);
  }
});

test('embeddings: URL normalization, hash stability, cosine similarity and RRF fusion', () => {
  assert.equal(buildEmbeddingsUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1/embeddings');
  assert.equal(buildEmbeddingsUrl('http://127.0.0.1:11434/v1/embeddings'), 'http://127.0.0.1:11434/v1/embeddings');
  assert.equal(hashChunkContent('hello'), hashChunkContent('hello'));
  assert.notEqual(hashChunkContent('hello'), hashChunkContent('world'));

  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [2, 4, 6]) - 1) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-6);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);

  const fused = reciprocalRankFusion(
    [{ key: 'docA', item: 'A', score: 4 }, { key: 'docB', item: 'B', score: 2 }],
    [{ key: 'docB', item: 'B', score: 0.95 }, { key: 'docC', item: 'C', score: 0.6 }],
  );
  assert.equal(fused[0].item, 'B');
  assert.equal(fused[0].matchSource, 'hybrid');
  assert.equal(fused.find((x) => x.item === 'C')?.matchSource, 'vector');
  assert.equal(fused.find((x) => x.item === 'A')?.matchSource, 'bm25');
});

test('ai client helpers: local endpoint detection & config validation', () => {
  assert.equal(isLocalEndpoint('http://127.0.0.1:11434/v1'), true);
  assert.equal(isLocalEndpoint('http://localhost:8000/v1'), true);
  assert.equal(isLocalEndpoint('https://api.deepseek.com/v1'), false);

  assert.equal(isAiConfigured({ ai_base_url: 'http://127.0.0.1:11434/v1', ai_api_key: '' }), true);
  assert.equal(isAiConfigured({ ai_base_url: 'https://api.deepseek.com/v1', ai_api_key: '' }), false);
  assert.equal(isAiConfigured({ ai_base_url: 'https://api.deepseek.com/v1', ai_api_key: 'sk-ok' }), true);

  const err = makeAiConfigError('missing key');
  assert.equal(err.needsConfig, true);
  assert.equal(err.message, 'missing key');
});

test('vaultUtils & constants: 3-level nested groups, file kinds, tag parsing and formatBytes', () => {
  const g1 = '数学';
  const g2 = '数学 / 偏微分方程';
  const g3 = '数学 / 偏微分方程 / 格林函数';
  assert.equal(getGroupDepth(g1), 1);
  assert.equal(getGroupDepth(g2), 2);
  assert.equal(getGroupDepth(g3), 3);
  assert.equal(getGroupShortName(g3), '格林函数');
  assert.equal(isInGroupOrDescendant(g3, g1), true);
  assert.equal(isInGroupOrDescendant(g3, g2), true);
  assert.equal(isInGroupOrDescendant(g1, g2), false);

  const tree = buildGroupTree([g1, g2, g3]);
  const flat = flattenGroupTree(tree);
  assert.equal(flat.length, 3);
  assert.equal(flat[2].depth, 3);

  assert.equal(getFileKind({ original_name: 'paper.pdf', mime_type: 'application/pdf' }), 'pdf');
  assert.equal(getFileKind({ original_name: 'main.py', mime_type: 'text/plain' }), 'code');
  assert.equal(getFileKind({ original_name: 'slides.xlsx', mime_type: 'application/octet-stream' }), 'office');
  assert.deepEqual(parseTags('["AI","数学"]'), ['AI', '数学']);
  assert.deepEqual(parseTags('invalid-json'), []);

  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1024 * 1024 * 5), '5.00 MB');
});

test('release & packaging guards: release.yml, no duplicate public/**/*, hyphenated artifactName & slimmed sounds', () => {
  const root = process.cwd();
  const relWorkflowPath = path.join(root, '.github', 'workflows', 'release.yml');
  assert.equal(fs.existsSync(relWorkflowPath), true, '.github/workflows/release.yml must exist');
  const relWorkflow = fs.readFileSync(relWorkflowPath, 'utf8');
  assert.ok(relWorkflow.includes('tags:'), 'release.yml must trigger on tags');
  assert.ok(relWorkflow.includes('latest.yml'), 'release.yml must publish latest.yml for electron-updater');
  assert.ok(relWorkflow.includes('electron-builder'), 'release.yml must run electron-builder');

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(!pkg.build.files.includes('public/**/*'), 'build.files must not duplicate public/**/* (already copied into dist/)');
  assert.equal(pkg.build.nsis.artifactName, 'MossDesk-Setup-${version}.${ext}');
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['electron-updater', 'jszip', 'qrcode']);

  const soundsDir = path.join(root, 'public', 'sounds');
  const mp3s = fs.readdirSync(soundsDir).filter((f) => f.endsWith('.mp3'));
  assert.equal(mp3s.length, 15, 'All 15 ambient MP3 files must remain present');
  let totalBytes = 0;
  for (const name of mp3s) {
    const size = fs.statSync(path.join(soundsDir, name)).size;
    assert.ok(size > 10 * 1024, `${name} must be non-empty (>10KB)`);
    totalBytes += size;
  }
  assert.ok(totalBytes < 15 * 1024 * 1024, `public/sounds must be < 15 MB, got ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
});
