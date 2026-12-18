import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { inspectDependencyContract } from '../lib/dependency-contract.mjs';

const root = '/project';
const pkg = {
  version: '3.0.0-alpha.42',
  dependencies: { next: '15.5.31', react: '19.1.10' },
  devDependencies: { typescript: '5.8.3' },
};
const lock = {
  lockfileVersion: 3,
  packages: {
    '': {
      version: pkg.version,
      dependencies: { ...pkg.dependencies },
      devDependencies: { ...pkg.devDependencies },
    },
  },
};
const local = (name) => path.join(root, 'node_modules', name, 'index.js');

test('dependency contract passes only when every declared package resolves locally', () => {
  const result = inspectDependencyContract(pkg, lock, local, root);
  assert.equal(result.ok, true);
  assert.equal(result.checked, 3);
  assert.deepEqual(result.missing, []);
});

test('dependency contract detects missing and globally resolved packages', () => {
  const result = inspectDependencyContract(pkg, lock, (name) => name === 'next'
    ? '/opt/node_modules/next/index.js'
    : local(name), root);
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ['next (resolved outside project node_modules)']);
});

test('dependency contract detects package-lock drift independently of install state', () => {
  const changed = structuredClone(lock);
  changed.packages[''].dependencies.react = '19.0.0';
  const result = inspectDependencyContract(pkg, changed, local, root);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((message) => message.includes('dependencies.react')));
});

test('dependency contract rejects unsupported or missing lockfile versions', () => {
  const changed = structuredClone(lock);
  changed.lockfileVersion = 2;
  const result = inspectDependencyContract(pkg, changed, local, root);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((message) => message.includes('lockfileVersion')));
});
