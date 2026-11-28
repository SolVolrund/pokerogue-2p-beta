const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const repo = path.resolve(__dirname, '../../pokerogue-beta');
const ts = createRequire(path.join(repo,'package.json'))('typescript');
const before = require('./current-data.json');
const approved = require('./approved-update.json');
const abilities = new Map(before.abilities.map(a=>[a.id,a.symbol]));
const file = path.join(repo,'test/tests/data/secondary-passive-balance.test.ts');
const original = fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const source = ts.createSourceFile(file,original,ts.ScriptTarget.Latest,true);
const edits = [];
function visit(node) {
  if(ts.isArrayLiteralExpression(node)&&node.elements.length===3) {
    const [id,form,values] = node.elements;
    if(ts.isPropertyAccessExpression(id)&&id.expression.getText(source)==='SpeciesId'&&ts.isNumericLiteral(form)&&ts.isArrayLiteralExpression(values)) {
      const expected = approved.find(r=>r.symbol===id.name.text&&r.formIndex===Number(form.text));
      if(!expected)throw Error(id.getText(source));
      const text = `[${expected.expected.map(a=>'AbilityId.'+abilities.get(a)).join(', ')}]`;
      if(text!==values.getText(source))edits.push({start:values.getStart(source),end:values.end,text});
    }
  }
  ts.forEachChild(node,visit);
}
visit(source);
let updated=original;
for(const e of edits.sort((a,b)=>b.start-a.start))updated=updated.slice(0,e.start)+e.text+updated.slice(e.end);
updated=updated.replace('// Primary slots remain on the upstream balance; secondaries include the duplicate-resolution revisions.', '// Includes the approved primary and secondary balance revisions.');
updated=updated.replace('applies the secondary for species %i form %i without changing its primary','applies the approved passive pair for species %i form %i');
updated=updated.replace('keeps the existing pair for blank sheet entry %i/%i','applies the updated pair for previously blank sheet entry %i/%i');
const patch='*** Begin Patch\n*** Update File: '+file.replace(/\\/g,'/')+'\n@@\n'+original.trimEnd().split('\n').map(l=>'-'+l).join('\n')+'\n'+updated.trimEnd().split('\n').map(l=>'+'+l).join('\n')+'\n*** End Patch\n';
fs.writeFileSync(path.join(__dirname,'tests-update.patch'),patch);
console.log(`Updated ${edits.length} legacy expected pairs`);
