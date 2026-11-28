const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const repo = path.resolve(__dirname, '../../pokerogue-beta');
const ts = createRequire(path.join(repo, 'package.json'))('typescript');
const before = require('./current-data.json');
const report = require('./report-data.json');
const normalize = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const abilities = new Map(before.abilities.map(a => [normalize(a.name), a]));
const byId = new Map(before.abilities.map(a => [a.id, a]));
const expected = new Map(before.species.map(s => [`${s.symbol}:${s.formIndex}`, [...s.passives]]));
const protectedKeys = new Set(before.species.filter(s => s.symbol === 'MINIOR' || s.symbol === 'GLALIE'
  || !report.rows.some(r => r['Matched species'] === s.symbol && r['Form index'] === s.formIndex))
  .map(s => `${s.symbol}:${s.formIndex}`));
for (const r of report.rows) {
  if (!r['Matched species']) continue;
  const key = `${r['Matched species']}:${r['Form index']}`;
  if (protectedKeys.has(key)) continue;
  const a = abilities.get(normalize(r['Proposed passive 1']));
  const b = abilities.get(normalize(r['Proposed passive 2']));
  if (!a || !b) { protectedKeys.add(key); continue; }
  expected.set(key, [a.id, b.id, ...expected.get(key).slice(2)]);
}
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const changed = before.species.filter(s => !equal(s.passives, expected.get(`${s.symbol}:${s.formIndex}`)));
const affected = new Set(changed.map(s=>s.symbol));
const array = values => `[${values.map(id=>`AbilityId.${byId.get(id).symbol}`).join(', ')}]`;
let patch = '*** Begin Patch\n';
const files = fs.readdirSync(path.join(repo,'src/data/balance/species')).filter(f=>/^generation-\d+\.ts$/.test(f));
let definitions = 0;
for (const file of files) {
  const relative = `src/data/balance/species/${file}`;
  const text = fs.readFileSync(path.join(repo,relative),'utf8');
  const sf = ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
  const hunks = [];
  function visit(node) {
    if (ts.isBinaryExpression(node) && ts.isElementAccessExpression(node.left) && ts.isPropertyAccessExpression(node.left.argumentExpression)
      && node.left.argumentExpression.expression.getText(sf)==='SpeciesId' && ts.isObjectLiteralExpression(node.right)) {
      const symbol = node.left.argumentExpression.name.text;
      if (affected.has(symbol)) {
        const prop = node.right.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText(sf)==='passives');
        if (!prop) throw Error('Missing passives '+symbol);
        const expr = prop.initializer;
        const forms = before.species.filter(s=>s.symbol===symbol);
        let next;
        if (ts.isObjectLiteralExpression(expr)) {
          const edits=[]; const existing=new Set();
          for (const p of expr.properties) {
            if (!ts.isPropertyAssignment(p)) continue;
            const i = Number(p.name.getText(sf));
            if (!Number.isInteger(i)) throw Error('Non-numeric passive key '+symbol);
            existing.add(i);
            const s=forms.find(f=>f.formIndex===i);
            if (!s) continue;
            const target=expected.get(`${symbol}:${i}`);
            if (!equal(s.passives,target)) edits.push({start:p.initializer.getStart(sf)-expr.getStart(sf),end:p.initializer.end-expr.getStart(sf),text:array(target)});
          }
          const baseTarget=expected.get(`${symbol}:0`);
          const missing=forms.filter(s=>!existing.has(s.formIndex) && !equal(expected.get(`${symbol}:${s.formIndex}`),baseTarget));
          if(missing.length) {
            const at=expr.getText(sf).lastIndexOf('}');
            edits.push({start:at-4,end:at,text:missing.map(s=>`      ${s.formIndex}: ${array(expected.get(`${symbol}:${s.formIndex}`))},\n`).join('')+'    '});
          }
          next=expr.getText(sf);
          for(const e of edits.sort((a,b)=>b.start-a.start))next=next.slice(0,e.start)+e.text+next.slice(e.end);
        } else {
          if (!ts.isArrayLiteralExpression(expr) && !ts.isPropertyAccessExpression(expr)) throw Error('Unexpected passives '+symbol);
          const targets=forms.map(s=>expected.get(`${symbol}:${s.formIndex}`));
          next=targets.every(t=>equal(t,targets[0])) ? array(targets[0]) : '{\n'+forms.map(s=>`      ${s.formIndex}: ${array(expected.get(`${symbol}:${s.formIndex}`))},`).join('\n')+'\n    }';
        }
        if (next!==expr.getText(sf)) {
          const old='    passives: '+expr.getText(sf)+',';
          const updated='    passives: '+next+',';
          const anchor=text.slice(text.lastIndexOf('\n',node.getStart(sf))+1,node.right.getStart(sf)+1).trimEnd();
          hunks.push(`@@ ${anchor}\n`+old.split(/\r?\n/).map(l=>'-'+l).join('\n')+'\n'+updated.split(/\r?\n/).map(l=>'+'+l).join('\n')+'\n');
          definitions++;
        }
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(sf);
  if(hunks.length)patch+=`*** Update File: ${path.join(repo,relative).replace(/\\/g,'/')}\n`+hunks.join('');
}
patch+='*** End Patch\n';
fs.writeFileSync(path.join(__dirname,'update.patch'),patch);
const rows=before.species.map(s=>({symbol:s.symbol,id:s.id,formIndex:s.formIndex,formKey:s.formKey,before:s.passives,expected:expected.get(`${s.symbol}:${s.formIndex}`)}));
fs.writeFileSync(path.join(__dirname,'approved-update.json'),JSON.stringify(rows,null,2));
const fixture=rows.filter(s=>!equal(s.before,s.expected)||protectedKeys.has(`${s.symbol}:${s.formIndex}`)).map(s=>[s.symbol,s.formKey,s.expected.map(id=>byId.get(id).symbol)]);
fs.writeFileSync(path.join(__dirname,'fixture.json'),'[\n'+fixture.map(r=>'  '+JSON.stringify(r)).join(',\n')+'\n]\n');
console.log(JSON.stringify({changedForms:changed.length,speciesDefinitions:definitions,protectedForms:protectedKeys.size,fixtureCases:fixture.length,patchBytes:patch.length}));
