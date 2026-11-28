const fs = require('node:fs');
const path = require('node:path');
const root = 'C:/Users/Daniel/Documents/PokeRogue 2P/pokerogue-beta';
const ts = require(root + '/node_modules/typescript');
const printer = ts.createPrinter({removeComments:true});
const read = p => ts.createSourceFile(p, fs.readFileSync(root+'/'+p,'utf8'), ts.ScriptTarget.Latest, true);
const sf = read('src/modifier/modifier.ts');
const classes = sf.statements.filter(ts.isClassDeclaration);
const names = new Set(['PokemonHeldItemModifier']);
for (let i=0;i<5;i++) for(const c of classes) if(c.heritageClauses?.some(h=>h.types.some(t=>names.has(t.expression.getText(sf))))) names.add(c.name.text);
const result = classes.filter(c=>names.has(c.name.text)).map(c=>({name:c.name.text,line:sf.getLineAndCharacterOfPosition(c.getStart()).line+1,base:c.heritageClauses?.[0]?.types[0]?.expression.getText(sf),methods:Object.fromEntries(c.members.filter(m=>m.name).map(m=>[m.name.getText(sf),printer.printNode(ts.EmitHint.Unspecified,m,sf)]))}));
fs.writeFileSync(__dirname+'/classes.json',JSON.stringify(result,null,2));
const types = read('src/modifier/modifier-type.ts');
fs.writeFileSync(__dirname+'/types-clean.txt', printer.printFile(types));
console.log(result.map(c=>`${c.name} (${c.base}) ${c.methods.getMaxHeldItemCount||''}`).join('\n'));
const forms={};
for(const file of fs.readdirSync(root+'/src/data/balance/species').filter(f=>f.endsWith('.ts'))){
 const f=read('src/data/balance/species/'+file);
 const visit=n=>{
  if(ts.isNewExpression(n)&&n.expression.getText(f)==='SpeciesFormChange'&&n.arguments?.[0]&&ts.isObjectLiteralExpression(n.arguments[0])){
   const p=Object.fromEntries(n.arguments[0].properties.filter(ts.isPropertyAssignment).map(p=>[p.name.getText(f),p.initializer]));
   if(p.trigger){
    const items=[];const triggers=t=>{if(ts.isNewExpression(t)&&t.expression.getText(f)==='SpeciesFormChangeItemTrigger'&&t.arguments?.[0]&&t.arguments?.[1]?.getText(f)!=='false') items.push(t.arguments[0].getText(f).replace('FormChangeItem.',''));ts.forEachChild(t,triggers)};triggers(p.trigger);
    for(const item of items)(forms[item]??=[]).push({species:p.speciesId?.getText(f).replace('SpeciesId.',''),form:p.evoFormKey?.getText(f),conditions:p.conditions?.getText(f),file,line:f.getLineAndCharacterOfPosition(n.getStart()).line+1});
   }
  }
  ts.forEachChild(n,visit);
 };visit(f);
}
fs.writeFileSync(__dirname+'/forms.json',JSON.stringify(forms,null,2));
console.log('Form item definitions: '+Object.keys(forms).length);
