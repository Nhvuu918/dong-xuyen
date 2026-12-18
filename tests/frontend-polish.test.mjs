import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('appearance panel preserves existing preference contract and modal controls',()=>{const s=read('app/appearance-panel.tsx');for(const x of ['dong-xuyen.appearance.v1','config.palettes','config.fonts','showModal','aria-pressed','dataset.theme','Khôi phục mặc định'])assert.ok(s.includes(x));assert.ok(read('app/frontend-shell.tsx').includes('<AppearancePanel'));});
test('route states expose retry, accessible status and reduced motion',()=>{assert.ok(read('app/error.tsx').includes('onClick={reset}'));assert.ok(read('app/loading.tsx').includes('role="status"'));assert.ok(read('app/not-found.tsx').includes('href="/"'));assert.ok(read('app/frontend-polish.css').includes('prefers-reduced-motion:reduce'));});
