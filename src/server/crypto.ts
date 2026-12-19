import crypto from 'node:crypto';

let fallbackSecret: Buffer | null = null;

function getEncryptionKey(): Buffer {
  const envSecret = process.env['ENCRYPTION_SECRET'] || process.env['SESSION_SECRET'];
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('ENCRYPTION_SECRET (min 16 characters) must be set in production.');
  }
  if (!fallbackSecret) {
    console.warn(
      '[crypto] ENCRYPTION_SECRET is not set; using an ephemeral key. Saved provider keys will be unreadable after restart.',
    );
    fallbackSecret = crypto.randomBytes(32);
  }
  return fallbackSecret;
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(':');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted payload');
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function maskApiKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}
