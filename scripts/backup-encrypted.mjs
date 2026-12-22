// Secret-safe encrypted logical backup & integrity check for Supabase Free ($0 tier).
// Uses Node crypto scrypt + AES-256-GCM (no plaintext written to disk during verify).
// Env: BACKUP_DATABASE_URL (for --backup), BACKUP_PASSPHRASE (min 16 chars).
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const MAGIC = Buffer.from('DXBK1\0'); // 6 bytes
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function deriveKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || passphrase.length < 16) {
    throw new Error('BACKUP_PASSPHRASE must be at least 16 characters.');
  }
  return scryptSync(passphrase, salt, 32, SCRYPT_OPTS);
}

export function encryptDump(plaintextBuffer, passphrase) {
  const salt = randomBytes(SALT_LEN);
  const iv = randomBytes(IV_LEN);
  const key = deriveKey(passphrase, salt);
  const compressed = gzipSync(plaintextBuffer);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, salt, iv, tag, ciphertext]);
}

export function decryptDump(archiveBuffer, passphrase) {
  if (archiveBuffer.length < MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN + 1) {
    throw new Error('Invalid backup archive size.');
  }
  if (!archiveBuffer.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Invalid backup archive header.');
  }
  let offset = MAGIC.length;
  const salt = archiveBuffer.subarray(offset, offset + SALT_LEN); offset += SALT_LEN;
  const iv = archiveBuffer.subarray(offset, offset + IV_LEN); offset += IV_LEN;
  const tag = archiveBuffer.subarray(offset, offset + TAG_LEN); offset += TAG_LEN;
  const ciphertext = archiveBuffer.subarray(offset);
  const key = deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return gunzipSync(compressed);
}

export function verifySqlDumpBytes(sqlBuffer) {
  const head = sqlBuffer.subarray(0, 4096).toString('utf8');
  return head.includes('PostgreSQL database dump') || /CREATE\s+(TABLE|SCHEMA|FUNCTION)/i.test(head);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  const filePath = process.argv[3];
  const passphrase = process.env.BACKUP_PASSPHRASE;
  try {
    if (!filePath || (mode !== '--backup' && mode !== '--verify')) {
      throw new Error('Usage: node scripts/backup-encrypted.mjs --backup|--verify <file.enc>');
    }
    if (mode === '--backup') {
      const dbUrl = process.env.BACKUP_DATABASE_URL;
      if (!dbUrl) throw new Error('Missing BACKUP_DATABASE_URL.');
      const parsed = new URL(dbUrl);
      if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
        throw new Error('BACKUP_DATABASE_URL must be postgres:// or postgresql://');
      }
      const env = {
        PATH: process.env.PATH,
        PGHOST: parsed.hostname,
        PGPORT: parsed.port || '5432',
        PGUSER: decodeURIComponent(parsed.username),
        PGPASSWORD: decodeURIComponent(parsed.password),
        PGDATABASE: parsed.pathname.slice(1) || 'postgres',
        PGSSLMODE: parsed.searchParams.get('sslmode') || 'require',
      };
      const dump = spawnSync('pg_dump', ['--no-owner', '--no-acl', '--schema=public', '--schema=dx_private'], {
        env,
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      if (dump.status !== 0) throw new Error('pg_dump failed (exit ' + dump.status + ').');
      if (!verifySqlDumpBytes(dump.stdout)) throw new Error('Unexpected pg_dump output.');
      const archive = encryptDump(dump.stdout, passphrase);
      writeFileSync(filePath, archive, { mode: 0o600 });
      console.log(`PASS encrypted backup created (${archive.byteLength} bytes, plaintext ${dump.stdout.byteLength} bytes).`);
    } else {
      const archive = readFileSync(filePath);
      const plaintext = decryptDump(archive, passphrase);
      if (!verifySqlDumpBytes(plaintext)) throw new Error('Decrypted content is not a valid PostgreSQL dump.');
      console.log(`PASS encrypted backup verified (${archive.byteLength} bytes -> ${plaintext.byteLength} bytes valid SQL).`);
    }
  } catch (error) {
    console.error('Backup error:', error.message);
    process.exitCode = 1;
  }
}
