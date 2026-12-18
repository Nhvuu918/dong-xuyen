import test from 'node:test';
import assert from 'node:assert/strict';
import {isValidNewPassword,recoveryDestination,MIN_NEW_PASSWORD_LENGTH,MAX_NEW_PASSWORD_LENGTH} from '../lib/account-security.ts';
import {parseAppOrigin} from '../lib/app-origin.ts';
test('accepts passphrase at minimum length',()=>assert.equal(isValidNewPassword('correct horse battery'),true));
test('rejects short password',()=>assert.equal(isValidNewPassword('short-pass'),false));
test('rejects oversized password',()=>assert.equal(isValidNewPassword('x'.repeat(MAX_NEW_PASSWORD_LENGTH+1)),false));
test('rejects control characters',()=>assert.equal(isValidNewPassword('valid-passphrase-12\n'),false));
test('rejects non-string password',()=>assert.equal(isValidNewPassword(null),false));
test('allows only the fixed recovery destination',()=>assert.equal(recoveryDestination('/auth/update-password'),'/auth/update-password'));
test('rejects open redirect destinations',()=>assert.equal(recoveryDestination('https://evil.example'),'/account'));
test('accepts exactly twelve characters',()=>assert.equal(isValidNewPassword('hello-world!'),true));
test('password policy is explicit',()=>assert.equal(MIN_NEW_PASSWORD_LENGTH,12));

test('accepts localhost origin for development',()=>assert.equal(parseAppOrigin('http://localhost:3000')?.origin,'http://localhost:3000'));
test('accepts secure public origin',()=>assert.equal(parseAppOrigin('https://dongxuyen.example')?.origin,'https://dongxuyen.example'));
test('rejects insecure non-local origin',()=>assert.equal(parseAppOrigin('http://dongxuyen.example'),null));
test('rejects path in configured origin',()=>assert.equal(parseAppOrigin('https://dongxuyen.example/app'),null));
test('rejects credentials in configured origin',()=>assert.equal(parseAppOrigin('https://user:pass@dongxuyen.example'),null));
