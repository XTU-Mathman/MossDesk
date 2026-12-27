/**
 * Local secret encryption layer (#5.2).
 *
 * Inside Electron (Windows DPAPI / macOS Keychain / Linux secret service),
 * electron/main.mjs registers Electron's `safeStorage` backend before starting
 * the server so sensitive settings like `ai_api_key` are encrypted at rest in
 * SQLite using the `enc:safe:v1:<base64>` envelope.
 *
 * Outside Electron (standalone Node dev/CLI/tests) or when OS keyring storage
 * is unavailable, reads/writes degrade gracefully without breaking functionality,
 * and exports/API responses still redact raw secret values.
 */

export const SECRET_SETTING_KEYS = new Set(['ai_api_key', 'ai_embedding_api_key', 'lan_token']);
const ENC_PREFIX = 'enc:safe:v1:';

/**
 * @typedef {{
 *   label?: string,
 *   isAvailable: () => boolean,
 *   encrypt: (plain: string) => string,
 *   decrypt: (cipherBase64: string) => string,
 * }} SecretBackend
 */

/** @type {SecretBackend | null} */
let backend = null;

/** @param {SecretBackend | null} nextBackend */
export function registerSecretBackend(nextBackend) {
  backend = nextBackend;
}

export function getSecretBackendStatus() {
  try {
    if (backend && backend.isAvailable()) {
      return { encrypted: true, backend: backend.label || 'safeStorage' };
    }
  } catch { /* ignore */ }
  return { encrypted: false, backend: 'none' };
}

/** @param {unknown} value */
export function isSecretEncrypted(value) {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/** @param {unknown} plain */
export function encryptSecret(plain) {
  const str = String(plain ?? '');
  if (!str) return '';
  if (isSecretEncrypted(str)) return str;
  if (backend) {
    try {
      if (backend.isAvailable()) {
        const cipher = backend.encrypt(str);
        if (cipher) return `${ENC_PREFIX}${cipher}`;
      }
    } catch (err) {
      console.warn('[secrets] Failed to encrypt secret with OS safeStorage:', err?.message || err);
    }
  }
  return str;
}

/** @param {unknown} stored */
export function decryptSecret(stored) {
  const str = String(stored ?? '');
  if (!str) return '';
  if (!isSecretEncrypted(str)) return str;
  const payload = str.slice(ENC_PREFIX.length);
  if (!backend) {
    console.warn('[secrets] Encrypted secret present in SQLite, but no OS safeStorage backend is registered.');
    return '';
  }
  try {
    if (!backend.isAvailable()) {
      console.warn('[secrets] OS safeStorage is unavailable; unable to decrypt secret.');
      return '';
    }
    return String(backend.decrypt(payload) ?? '');
  } catch (err) {
    console.warn('[secrets] Failed to decrypt secret:', err?.message || err);
    return '';
  }
}

/** @param {unknown} key */
export function maskSecret(key) {
  const str = String(key ?? '').trim();
  if (!str) return '';
  if (str.length <= 8) return '••••';
  return `${str.slice(0, 4)}••••${str.slice(-4)}`;
}

/**
 * Migrate any legacy plaintext secret values in SQLite to encrypted form
 * when an OS safeStorage backend is available.
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {number} number of migrated rows
 */
export function migratePlaintextSecrets(db) {
  const status = getSecretBackendStatus();
  if (!status.encrypted) return 0;
  let migrated = 0;
  const sel = db.prepare('SELECT value FROM settings WHERE key = ?');
  const upd = db.prepare('UPDATE settings SET value = ? WHERE key = ?');
  for (const key of SECRET_SETTING_KEYS) {
    const row = sel.get(key);
    const val = row ? String(row.value || '') : '';
    if (val && !isSecretEncrypted(val)) {
      const enc = encryptSecret(val);
      if (isSecretEncrypted(enc)) {
        upd.run(enc, key);
        migrated += 1;
      }
    }
  }
  return migrated;
}

/**
 * Strip raw secret values before sending settings JSON to the renderer/HTTP client.
 * @param {Record<string, any>} settings
 */
export function sanitizeSettingsForClient(settings) {
  const safe = { ...(settings || {}) };
  const rawKey = String(safe.ai_api_key || '').trim();
  const status = getSecretBackendStatus();
  safe.ai_api_key = '';
  safe.ai_embedding_api_key = '';
  safe.lan_token = '';
  safe.ai_api_key_set = Boolean(rawKey);
  safe.ai_api_key_masked = maskSecret(rawKey);
  safe.ai_api_key_encrypted = status.encrypted;
  safe.ai_api_key_backend = status.backend;
  return safe;
}

/**
 * Redact sensitive keys from exported settings rows in JSON backups.
 * @param {Array<{ key: string, value: string }>} rows
 */
export function redactSettingsRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => (
    SECRET_SETTING_KEYS.has(row?.key)
      ? { key: row.key, value: '' }
      : row
  ));
}
