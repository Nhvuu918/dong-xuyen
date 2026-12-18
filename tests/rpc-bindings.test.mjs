import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

test('literal RPC calls use deployed argument names and supply required fields', () => {
  const signatures = new Map();
  for (const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) {
    const sql = readFileSync('supabase/migrations/'+file,'utf8');
    for (const [,name,args] of sql.matchAll(/create\s+(?:or replace\s+)?function\s+public\.(dx_\w+)\s*\(([^)]*)\)/gi)) {
      const params = args.split(',').map(s=>s.trim()).filter(Boolean);
      signatures.set(name,params.map(arg=>({name:arg.split(/\s+/)[0], required:!(/\bdefault\b|=/i.test(arg))})));
    }
  }
  const errors = [];
  let checked = 0;
  for (const root of ['app','lib','components']) {
    for(const file of readdirSync(root,{recursive:true}).filter(f=>/\.tsx?$/.test(f))) {
      const path = root+'/'+file;
      const tree = ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true);
      function walk(node) {
        if(ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text==='rpc') {
          const [fn,args] = node.arguments;
          if(!fn || !ts.isStringLiteral(fn) || !fn.text.startsWith('dx_')) return;
          if(args && (!ts.isObjectLiteralExpression(args) || args.properties.some(p=>!p.name || ts.isComputedPropertyName(p.name)))) return;
          const names = args?.properties.map(p=>p.name.text) ?? [];
          const params = signatures.get(fn.text);
          if(!params || names.some(n=>!params.some(p=>p.name===n)) || params.some(p=>p.required&&!names.includes(p.name))) {
            errors.push({path,fn:fn.text,names,params});
          }
          checked++;
        }
        ts.forEachChild(node,walk);
      }
      walk(tree);
    }
  }
  assert.ok(checked>40);
  assert.deepEqual(errors,[]);
});
