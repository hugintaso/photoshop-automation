const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {parse} = require('../scripts/catalog-helpers.jsxinc');
const {catalogPlanSelection} = require('../sheets/plan-catalog.gs');
const {catalogBuildExports} = require('../sheets/export-catalog.gs');

function fixture() {
  return ['products','pages','placements'].map(file =>
    parse(fs.readFileSync('examples/planning-'+file+'.csv','utf8')));
}
test('from product list to same Photoshop inputs, with unavailable item replaced in its original slot', () => {
  const inputs = fixture(), before = JSON.stringify(inputs);
  const result = catalogPlanSelection(...inputs,12,"10");
  assert.deepEqual(result.changes,[{page:'2',slot:2,removed:'old-tall',replacement:'tall'}]);
  assert.deepEqual(result.rows.slice(1).map(r=>[r[1],r[2]]),[['2','wide'],['2','tall'],['3','square']]);
  assert.equal(JSON.stringify(inputs),before);
  for (const name of ['image-search.csv','page-2.csv']) {
    assert.deepEqual(parse(catalogBuildExports(result.rows)[name]),parse(fs.readFileSync('examples/'+name,'utf8')));
  }
});
test('a shortage stops the whole result without changing input, even after an earlier planned replacement', () => {
  const [p,g,s] = fixture();
  p.find(row=>row[1]==='square')[3]='unavailable';
  p.push(['12','other-unavailable','Studio B','unavailable','P-007','Gone','','','']);
  s.push(['3','1','other-unavailable']);
  const before = JSON.stringify([p,g,s]);
  assert.throws(()=>catalogPlanSelection(p,g,s,12,"10"),/Page 3.*replacement/);
  assert.equal(JSON.stringify([p,g,s]),before);
});
test('blocks duplicate product in two slots and product from a future issue', () => {
  const [p,g,s] = fixture();
  assert.throws(()=>catalogPlanSelection(p,g,[...s,['3','1','wide']],12),/duplicate/);
  p.push(['13','future','Studio B','active','P-008','Future','','','']);
  assert.throws(()=>catalogPlanSelection(p,g,[...s,['3','1','future']],12),/invalid/);
});
test('mixed page cannot consume stock needed by a later group-constrained page', () => {
  const [p] = fixture();
  const g = [['page','capacity','group','variant'],['1','1','','-square'],['2','2','Studio A','-wide']];
  const result = catalogPlanSelection(p,g,null,12,"10");
  assert.deepEqual(result.rows.slice(1).map(r=>r[2]),['square','wide','tall']);
});
test('only explicitly listed earlier editions are eligible, in the configured order', () => {
  const [p,g,s] = fixture();
  assert.throws(()=>catalogPlanSelection(p,g,s,12),/page capacity/);
  for (const bad of ['10,10','12','13','garbage']) {
    assert.throws(()=>catalogPlanSelection(p,g,s,12,bad),/Settings B2/);
  }
  assert.equal(catalogPlanSelection(p,g,s,12,'6,10').rows.at(-1)[2],'archived');
  assert.equal(catalogPlanSelection(p,g,s,12,'10,6').rows.at(-1)[2],'square');
});
test('replacement uses the page group, not the former product group or current edition only', () => {
  const [p,g] = fixture();
  p.find(row=>row[1]==='old-tall')[3]='unavailable';
  p.find(row=>row[1]==='wide')[3]='unavailable';
  p.find(row=>row[1]==='tall')[3]='unavailable';
  const result=catalogPlanSelection(p,[g[0],g[2]],[['page','slot','source_id'],['3','1','old-tall']],12,'10');
  assert.equal(result.changes[0].replacement,'square');
});
test('mocked bound script registers both menu actions and supplies downloadable output from the new route', () => {
  const [p,g,s] = fixture();
  const sheets = {Products:p,Pages:g,Placements:s};
  const items = [];
  let dialog, registered = false;
  const menu = {addItem:(...item)=>{items.push(item);return menu;},addToUi:()=>{registered=true;}};
  const context = vm.createContext({
    SpreadsheetApp:{
      getActiveSpreadsheet:()=>({getSheetByName:n=>n==='Settings'?
        {getRange:cell=>({getDisplayValue:()=>cell==="B1"?"12":"10"})}:
        {getDataRange:()=>({getDisplayValues:()=>sheets[n]})}}),
      getUi:()=>({createMenu:()=>menu,showModalDialog:html=>{dialog=html;}})
    },
    HtmlService:{createHtmlOutput:html=>html},
    Utilities:{Charset:{UTF_8:'UTF-8'},base64Encode:csv=>Buffer.from(csv,'utf8').toString('base64')}
  });
  for (const name of ['export-catalog','plan-catalog']) vm.runInContext(fs.readFileSync('sheets/'+name+'.gs','utf8'),context);
  vm.runInContext('onOpen(); exportPlannedCatalog();',context);
  assert.equal(registered,true);
  assert.deepEqual(items.map(x=>x[1]),['exportCatalog','exportPlannedCatalog']);
  assert.match(dialog,/download="selected-products.csv"/);
  assert.match(dialog,/download="replacements.csv"/);
  const encoded = dialog.match(/download="page-2.csv" href="data:text\/csv;charset=utf-8;base64,([^"]+)"/)[1];
  assert.equal(parse(Buffer.from(encoded,'base64').toString('utf8'))[2][2],'Tall coral');
});
