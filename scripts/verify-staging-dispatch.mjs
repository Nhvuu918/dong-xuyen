import { pathToFileURL } from 'node:url';

const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/;

/** Validate a manual staging dispatch before any database operation. */
export function validateStagingDispatch({ confirmation, expectedProjectRef, configuredProjectRef }) {
  if (confirmation !== 'dong-xuyen-staging') {
    throw new Error('Staging confirmation phrase is incorrect.');
  }
  if (typeof expectedProjectRef !== 'string' || !PROJECT_REF_PATTERN.test(expectedProjectRef)) {
    throw new Error('Expected staging project ref must be a 20-character lowercase alphanumeric value.');
  }
  if (typeof configuredProjectRef !== 'string' || !PROJECT_REF_PATTERN.test(configuredProjectRef)) {
    throw new Error('Configured STAGING_PROJECT_REF is missing or malformed.');
  }
  if (configuredProjectRef !== expectedProjectRef) {
    throw new Error('Confirmed project ref does not match the configured staging project.');
  }
  return Object.freeze({ accepted: true, projectRef: expectedProjectRef });
}

async function main() {
  try {
    const result = validateStagingDispatch({
      confirmation: process.env.TARGET_CONFIRMATION,
      expectedProjectRef: process.env.EXPECTED_PROJECT_REF,
      configuredProjectRef: process.env.CONFIGURED_PROJECT_REF,
    });
    console.log(`Staging dispatch accepted for configured project ref ${result.projectRef}.`);
  } catch (error) {
    console.error(`Staging dispatch rejected: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
