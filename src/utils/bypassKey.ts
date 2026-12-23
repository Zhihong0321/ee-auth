import { createHash, randomInt } from 'crypto';
import { query } from '../db';

// Backup login for when WhatsApp OTP cannot be delivered. A key works in place of
// the OTP for 24 hours. Only its hash is stored, and one key is live at a time.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const KEY_LENGTH = 12;

const normalizeKey = (value: unknown) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const hashKey = (value: string) => createHash('sha256').update(value).digest('hex');

export const ensureBypassKeySchema = async (): Promise<void> => {
  await query(`
    CREATE TABLE IF NOT EXISTS auth_hub_bypass_keys (
      key_hash VARCHAR(64) PRIMARY KEY,
      expires_at TIMESTAMPTZ NOT NULL,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
};

export const revokeBypassKeys = async (): Promise<void> => {
  await query('UPDATE auth_hub_bypass_keys SET expires_at = NOW() WHERE expires_at > NOW()');
};

export const createBypassKey = async (createdBy?: string) => {
  const raw = Array.from({ length: KEY_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

  await revokeBypassKeys();
  const result = await query(
    `INSERT INTO auth_hub_bypass_keys (key_hash, expires_at, created_by)
     VALUES ($1, NOW() + INTERVAL '24 hours', $2)
     RETURNING expires_at`,
    [hashKey(raw), createdBy || null]
  );

  return {
    key: raw.match(/.{4}/g)!.join('-'),
    expiresAt: result.rows[0]?.expires_at
  };
};

export const getActiveBypassKeyExpiry = async () => {
  const result = await query(
    'SELECT expires_at FROM auth_hub_bypass_keys WHERE expires_at > NOW() ORDER BY expires_at DESC LIMIT 1'
  );
  return result.rows[0]?.expires_at ?? null;
};

// A lookup failure must never take the normal OTP login down with it.
export const isValidBypassKey = async (code: unknown): Promise<boolean> => {
  const key = normalizeKey(code);
  if (key.length !== KEY_LENGTH) return false;

  try {
    const result = await query(
      'SELECT 1 FROM auth_hub_bypass_keys WHERE key_hash = $1 AND expires_at > NOW()',
      [hashKey(key)]
    );
    return result.rows.length > 0;
  } catch (error) {
    console.error('Bypass key lookup failed:', error);
    return false;
  }
};
