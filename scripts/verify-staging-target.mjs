import { pathToFileURL } from 'node:url';

/**
 * Validate that the SQL connection string belongs to the explicitly confirmed
 * Supabase staging project. Never print the connection string or credentials.
 */
export function validateStagingDatabaseUrl(databaseUrl, expectedProjectRef) {
  if (typeof expectedProjectRef !== 'string' || !/^[a-z0-9]{20}$/.test(expectedProjectRef)) {
    throw new Error('STAGING_PROJECT_REF must be the 20-character Supabase project ref.');
  }
  if (typeof databaseUrl !== 'string' || databaseUrl.length === 0 || databaseUrl.length > 4096) {
    throw new Error('STAGING_DATABASE_URL is missing or has an invalid length.');
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('STAGING_DATABASE_URL is not a valid PostgreSQL URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('STAGING_DATABASE_URL must use the postgres or postgresql protocol.');
  }
  if (!parsed.username || !parsed.password) {
    throw new Error('STAGING_DATABASE_URL must include a database username and password.');
  }
  if (parsed.pathname !== '/postgres') {
    throw new Error('STAGING_DATABASE_URL must target the Supabase postgres database.');
  }
  const queryKeys = [...parsed.searchParams.keys()];
  if (queryKeys.length > 0 && (queryKeys.length !== 1 || queryKeys[0] !== 'sslmode' || parsed.searchParams.getAll('sslmode').length !== 1)) {
    throw new Error('STAGING_DATABASE_URL may contain only one sslmode query parameter; connection overrides are not allowed.');
  }
  const sslMode = parsed.searchParams.get('sslmode');
  if (!['require', 'verify-ca', 'verify-full'].includes(sslMode)) {
    throw new Error('STAGING_DATABASE_URL must require TLS using sslmode=require, verify-ca or verify-full.');
  }
  if (parsed.hash) {
    throw new Error('STAGING_DATABASE_URL must not contain a URL fragment.');
  }

  const host = parsed.hostname.toLowerCase();
  let username;
  try { username = decodeURIComponent(parsed.username); }
  catch { throw new Error('STAGING_DATABASE_URL contains an invalid encoded username.'); }
  const directHost = `db.${expectedProjectRef}.supabase.co`;
  let connectionKind;

  if (host === directHost && username === 'postgres') {
    connectionKind = 'direct';
  } else if (host.endsWith('.pooler.supabase.com') && username === `postgres.${expectedProjectRef}`) {
    connectionKind = 'pooler';
  } else {
    throw new Error('STAGING_DATABASE_URL does not identify the confirmed STAGING_PROJECT_REF.');
  }

  if (parsed.port && !['5432'].includes(parsed.port)) {
    throw new Error('STAGING_DATABASE_URL must use PostgreSQL port 5432 for staging acceptance.');
  }

  return Object.freeze({
    connectionKind,
    host,
    port: parsed.port || '5432',
    database: 'postgres',
    projectRef: expectedProjectRef,
  });
}

async function main() {
  try {
    const result = validateStagingDatabaseUrl(
      process.env.STAGING_DATABASE_URL,
      process.env.STAGING_PROJECT_REF,
    );
    console.log(`Staging SQL target verified: ${result.connectionKind} connection, ${result.host}:${result.port}/${result.database}.`);
    console.log('Credentials and the full connection string were not printed.');
  } catch (error) {
    console.error(`Staging SQL target rejected: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
