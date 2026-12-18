/**
 * Validate that the committed lockfile matches package.json and that every
 * declared runtime/development dependency resolves from this project's own
 * node_modules tree (not a globally installed package or a partial install).
 */
import path from 'node:path';

export function inspectDependencyContract(packageJson, lock, resolvePackage, projectRoot) {
  const errors = [];
  const missing = [];
  const packages = lock?.packages ?? {};
  const rootLock = packages[''] ?? {};
  const nodeModulesRoot = path.resolve(projectRoot, 'node_modules') + path.sep;

  if (lock?.lockfileVersion !== 3) errors.push(`Expected lockfileVersion 3, found ${lock?.lockfileVersion ?? 'missing'}.`);
  if (rootLock.version !== packageJson.version) errors.push('Lockfile root version does not match package.json.');

  for (const section of ['dependencies', 'devDependencies']) {
    const declared = packageJson[section] ?? {};
    const locked = rootLock[section] ?? {};
    for (const [name, version] of Object.entries(declared)) {
      if (locked[name] !== version) errors.push(`Lockfile ${section}.${name} does not match package.json.`);
      try {
        const resolved = path.resolve(resolvePackage(name));
        if (!resolved.startsWith(nodeModulesRoot)) missing.push(`${name} (resolved outside project node_modules)`);
      } catch {
        missing.push(name);
      }
    }
  }

  return {
    ok: errors.length === 0 && missing.length === 0,
    errors,
    missing: [...new Set(missing)].sort(),
    checked: Object.keys(packageJson.dependencies ?? {}).length + Object.keys(packageJson.devDependencies ?? {}).length,
  };
}
