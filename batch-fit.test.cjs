const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({});
vm.runInContext(readFileSync(__dirname+'/batch-fit.jsx','utf8'),ctx);
const cases=[
 ['横長',[1800,900,960],[960,480]],
 ['縦長',[900,1800,960],[480,960]],
 ['正方形',[2400,2400,960],[960,960]],
 ['小画像を拡大しない',[320,240,960],[320,240]],
 ['短辺が1ピクセルを下回らない',[9999,1,960],[960,1]],
];
for (const [name, args, expected] of cases) test(name,()=>{
 const {width,height}=ctx.fitDimensions(...args);
 assert.deepEqual([width,height],expected);
});
test('不正な寸法を拒否',()=>assert.throws(()=>ctx.fitDimensions(0,1,960)));

function mockStage({exists=false, fail=false}={}) {
 const events=[];
 const staged={mode:'RGB', layers:[{isBackgroundLayer:true}], width:{as:()=>1800},height:{as:()=>900},
  resizeImage:(w,h)=>events.push(['resize',w,h]),
  resizeCanvas:(w,h)=>events.push(['canvas',w,h]),
  saveAs:(_file,_opts,copy)=>{events.push(['save',copy]); if(fail) throw new Error('write failed');},
  close:(mode)=>events.push(['close-copy',mode])};
 const original={duplicate:()=>staged,close:mode=>events.push(['close-original',mode])};
 Object.assign(ctx,{app:{open:()=>original},SaveOptions:{DONOTSAVECHANGES:'discard'},DocumentMode:{RGB:'RGB'},
  BitsPerChannelType:{EIGHT:8},UnitValue:n=>n,ResampleMethod:{BICUBICSHARPER:'sharp'},
  AnchorPosition:{MIDDLECENTER:'center'},PNGSaveOptions:function(){},Extension:{LOWERCASE:'lower'}});
 return {events,staged,run:()=>ctx.stageDocument({}, {exists},960)};
}
test('元画像を保存せず、複製を枠合わせして保存',()=>{
 const {events,staged,run}=mockStage();run();
 assert.deepEqual(events,[['close-original','discard'],['resize',960,480],['canvas',960,960],['save',true],['close-copy','discard']]);
 assert.equal(staged.layers[0].isBackgroundLayer,false);
});
test('既存出力を上書きせず、複製を閉じる',()=>{
 const {events,run}=mockStage({exists:true});assert.throws(run,/already exists/);
 assert.equal(events.some(e=>e[0]==='save'),false);
 assert.deepEqual(events.at(-1),['close-copy','discard']);
});
test('保存エラーでも複製を閉じる',()=>{
 const {events,run}=mockStage({fail:true});assert.throws(run,/write failed/);
 assert.deepEqual(events.at(-1),['close-copy','discard']);
});
test('実行時に入力した一辺で出力し、取消や不正値では出力を作らない',()=>{
 for (const [input,expected] of [['864',864],['640',640],['',null],[null,null],['2.5',null]]) {
   const calls=[];
   const c=vm.createContext({prompt:()=>input,alert:()=>{}});
   vm.runInContext(readFileSync(__dirname+'/batch-fit.jsx','utf8'),c);
   c.File=function(file){this.name=file;};
   c.Folder=function(){this.exists=false;this.fsName='/output/new';this.create=()=>{calls.push('create');return true;};};
   c.Folder.selectDialog=()=>({fsName:'/output',getFiles:()=>[new c.File('sample.png')]});
   c.app={documents:[],displayDialogs:'restore'};
   c.DialogModes={NO:'off'};
   c.stageDocument=(_f,_o,size)=>calls.push(size);
   c.runBatchFit();
   assert.deepEqual(calls,expected===null?[]:['create',expected]);
   assert.equal(c.app.displayDialogs,'restore');
 }
});
