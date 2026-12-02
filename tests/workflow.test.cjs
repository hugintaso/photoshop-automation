const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const vm = require('node:vm');
const {catalogBuildExports} = require('../sheets/export-catalog.gs');
const {parse,layout,plan,portableStem} = require('../scripts/catalog-helpers.jsxinc');

function findPython(spawn = spawnSync, platform = process.platform) {
  const candidates = platform === 'win32'
    ? [['py', '-3'], ['python3'], ['python']]
    : [['python3'], ['python']];
  const probe = 'import sys; sys.exit(0 if sys.version_info[:2] >= (3, 9) else 1)';
  for (const [command, ...prefix] of candidates) {
    const result = spawn(command, [...prefix, '-c', probe], {encoding:'utf8', timeout:5000});
    if (result.status === 0) return [command, ...prefix];
  }
  throw new Error('Python 3.9+ is required (python3, python, or Windows py -3).');
}
let python;
function runImageCli(...args) {
  const [command, ...prefix] = python ??= findPython();
  return spawnSync(command, [...prefix, 'scripts/collect-images.py', ...args], {encoding:'utf8'});
}

test('locates Python 3.9+ via the Windows launcher or a compatible fallback', () => {
  const tried = [];
  const spawn = (cmd, args) => {
    tried.push([cmd, ...args.slice(0,-2)]);
    return {status: cmd === 'python' ? 0 : null};
  };
  assert.deepEqual(findPython(spawn, 'win32'), ['python']);
  assert.deepEqual(tried, [['py','-3'],['python3'],['python']]);
  assert.deepEqual(findPython(() => ({status:0}), 'win32'), ['py','-3']);
  assert.throws(() => findPython(() => ({status:1}), 'linux'), /Python 3.9\+/);
});


test('selected sheet rows become image and page CSVs with correct slot reset', () => {
  const files = catalogBuildExports(parse(fs.readFileSync('examples/selected-products.csv','utf8')));
  assert.deepEqual(Object.keys(files), ['page-2.csv','page-3.csv','image-search.csv']);
  for (const f of ['page-2.csv','image-search.csv']) assert.deepEqual(parse(files[f]),parse(fs.readFileSync('examples/'+f,'utf8')));
  assert.equal(layout(parse(files['page-2.csv']))[0].title,'Sky, wide');
  assert.equal(layout(parse(files['page-3.csv']))[0].slot,1);
});
test('filename suffix is explicit and does not depend on page size', () => {
  const rows = parse(fs.readFileSync('examples/selected-products.csv','utf8'));
  for (const count of [1, 7, 29]) {
    for (const suffix of ['', '-preview']) {
      const input = [rows[0],...Array.from({length:count},(_,i)=>['TRUE','2','x'+i,'N','T','','','',suffix])];
      assert.equal(parse(catalogBuildExports(input)['image-search.csv']).at(-1)[2],'x'+(count-1)+suffix);
    }
  }
  assert.throws(()=>catalogBuildExports([rows[0],rows[1],[...rows[2].slice(0,8),'-preview']]),/consistent/);
});
test('CSV quoting, BOM, CRLF and invalid layout paths', () => {
  assert.deepEqual(parse('\uFEFFa,b\r\n"x,""y""",z\r\n'),[['a','b'],['x,"y"','z']]);
  assert.throws(()=>parse('x,"unfinished'),/Unclosed/);
  const input = parse(fs.readFileSync('examples/page-2.csv','utf8'));
  assert.throws(()=>layout([input[0],[...input[1].slice(0,6),'../private.png']]),/Invalid/);
  assert.throws(()=>layout([...input,input[1]]),/duplicate/);
});
test('image processing uses the supplied width and crop percentage', () => {
  assert.deepEqual(plan(1000,800,'crop-right',360,35),[{tag:'',width:360,left:650,right:1000,bottom:800}]);
  assert.deepEqual(plan(1000,800,'crop-right',640,25),[{tag:'',width:640,left:750,right:1000,bottom:800}]);
  assert.equal(plan(1000,800,'resize',360)[0].left,0);
  assert.deepEqual(plan(1000,800,'both',360,35).map(x=>x.width),[360,126]);
  assert.equal(plan(450,800,'jpeg')[0].width,450);
  assert.throws(()=>plan(0,1,'resize',360),/dimensions/);
  assert.throws(()=>plan(1,1,'resize',1.1),/output width/);
  assert.throws(()=>plan(1000,800,'crop-right',360,100),/percentage/);
});
test('actual Python CLI takes GAS export, previews and copies to page folders', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'catalog-example-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const files=catalogBuildExports(parse(fs.readFileSync('examples/selected-products.csv','utf8')));
  const input=path.join(root,'jobs.csv'), out=path.join(root,'new');
  fs.writeFileSync(input,files['image-search.csv']);
  const run = (...args)=>runImageCli('collect',input,'examples/image-library',out,...args);
  assert.equal(run().status,0);
  assert.equal(fs.existsSync(out),false);
  const applied=run('--apply'); assert.equal(applied.status,0,applied.stderr);
  assert.deepEqual(fs.readdirSync(path.join(out,'P2')),['product1.png','product2.png']);
  assert.deepEqual(fs.readdirSync(path.join(out,'P3')),['product1.png']);
  assert.deepEqual(fs.readFileSync(path.join(out,'P2','product1.png')),fs.readFileSync('samples/wide.png'));
  assert.notEqual(run('--apply').status,0);
  fs.writeFileSync(input,'page,slot,search_key\n2,1,missing\n');
  assert.match(run().stderr,/0 matches/);
  fs.writeFileSync(input,'page,slot,search_key\n2,1,wide-wide\n2,1,tall-wide\n');
  assert.match(run().stderr,/duplicate destination/);
});
test('standalone search and JPEG naming copy without overwriting or removing source', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'catalog-aux-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const original=path.join(root,'source');
  fs.mkdirSync(original); fs.writeFileSync(path.join(original,'wide.JPG'),'synthetic bytes');
  const run=(mode,csv,out)=>runImageCli(mode,csv,original,out,'--apply');
  const found=path.join(root,'found'), renamed=path.join(root,'renamed');
  const s=run('search','examples/search.csv',found); assert.equal(s.status,0,s.stderr);
  const r=run('rename','examples/rename.csv',renamed); assert.equal(r.status,0,r.stderr);
  assert.equal(fs.readFileSync(path.join(renamed,'product1.jpg'),'utf8'),'synthetic bytes');
  assert.equal(fs.readFileSync(path.join(original,'wide.JPG'),'utf8'),'synthetic bytes');
  assert.notEqual(run('rename','examples/rename.csv',path.join(original,'unsafe')).status,0);
});
test('Photoshop entrypoints parse once ExtendScript directives are removed', () => {
  for (const entry of ['batch-image-variants','create-demo-template','fill-catalog-psd']) {
    const source = fs.readFileSync('scripts/'+entry+'.jsx','utf8').replace(/^#.*$/gm,'');
    assert.doesNotThrow(()=>new vm.Script(source));
  }
});
test('PSD entrypoint validates all slots before editing and saves a separate copy', () => {
  const helpers=fs.readFileSync('scripts/catalog-helpers.jsxinc','utf8');
  const script=fs.readFileSync('scripts/fill-catalog-psd.jsx','utf8').replace(/^#.*$/gm,'');
  const run = (missing, mode = 'all') => {
    const calls=[], labels={};
    const unit=n=>({as:()=>n});
    const bounds=[unit(1),unit(2),unit(11),unit(22)];
    const duplicate={
      artLayers:{getByName(name){
        if(name.startsWith('image')) return {kind:'smart',bounds,resize(...args){calls.push(['resize',...args]);},translate(...args){calls.push(['translate',...args]);}};
        return labels[name]={name,kind:'text',textItem:{contents:''}};
      }},
      saveAs(...args){calls.push(['save',...args]);},
      close(...args){calls.push(['close',...args]);}
    };
    function File(uri){this.name=uri;this.exists=!missing || !uri.endsWith('product2.png');}
    File.saveDialog=()=>({name:'generated.psd',exists:false});
    File.openDialog=()=>({open:()=>true,read:()=>fs.readFileSync('examples/page-2.csv','utf8'),close(){}});
    const state={File, Folder:{selectDialog:()=>({absoluteURI:'/fixture'})}, app:{documents:[{}],activeDocument:{duplicate:()=>duplicate}},
      ActionDescriptor:function(){this.putPath=()=>{};}, PhotoshopSaveOptions:function(){},
      charIDToTypeID:x=>x,stringIDToTypeID:x=>x,executeAction:op=>calls.push(['action',op]),
      UnitValue:x=>x, AnchorPosition:{MIDDLECENTER:'center'},LayerKind:{TEXT:'text',SMARTOBJECT:'smart'},
      SaveOptions:{DONOTSAVECHANGES:'discard'},Extension:{LOWERCASE:'lower'},DialogModes:{NO:0},
      alert:x=>calls.push(['alert',x]),prompt:label=>label.startsWith('Which') ? mode : '300'};
    vm.runInNewContext(helpers+'\n'+script,state);
    return {calls,labels};
  };
  const bad=run(true);
  assert(!bad.calls.some(c=>c[0]==='save'||c[0]==='action'));
  assert.equal(bad.labels.title_01.textItem.contents,'');
  const good=run(false);
  assert.equal(good.labels.title_01.textItem.contents,'Sky, wide');
  assert.equal(good.labels.price_02.textItem.contents,'800');
  assert.equal(good.calls.filter(c=>c[0]==='action').length,2);
  assert.equal(good.calls.filter(c=>c[0]==='save')[0][1].name,'generated.psd');
  assert.deepEqual(good.calls.at(-1),['close','discard']);
  const textOnly=run(true,'text');
  assert.equal(textOnly.labels.price_02.textItem.contents,'800');
  assert(!textOnly.calls.some(c=>c[0]==='action'));
  assert(textOnly.calls.some(c=>c[0]==='save'));
  const imageOnly=run(false,'images');
  assert.deepEqual(imageOnly.labels,{});
  assert.equal(imageOnly.calls.filter(c=>c[0]==='action').length,2);
});

test('normalizes full-width alphanumerics in output names and rejects reserved stems', () => {
  assert.equal(portableStem('ＡＢＣ－１２３＿ｘ'),'ABC-123_x');
  assert.throws(()=>portableStem('ＣＯＮ'),/portable/);
  assert.throws(()=>portableStem('../not-a-stem'),/portable/);
  assert.throws(()=>plan(50,50,'constructor'),/processing mode/);
});
