const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const base = path.join(__dirname,'..');
const files = ['flows-semana11.json', ...fs.readdirSync(path.join(base,'flows-integrantes')).map(f=>'flows-integrantes/'+f)];
for (const file of files) {
 const nodes = JSON.parse(fs.readFileSync(path.join(base,file)));
 const run = (name,msg,store={}) => {
   const n = nodes.find(n=>n.type==='function' && n.name===name);
   return new Function('msg','flow','node',n.func)(msg,{get:k=>store[k],set:(k,v)=>store[k]=v},{status(){}});
 };
 test(file+': órdenes no se presentan como confirmaciones',()=>{
  const store={};
  run('Guardar estado',{topic:'casa/led',payload:'ON'},store);
  assert.equal(store.estado,undefined);
  run('Guardar estado',{topic:'casa/led/estado',payload:'ON'},store);
  assert.equal(store.estado.led1,'ON');
  assert.equal(store.estado.led2,null);
  run('Guardar estado',{topic:'casa/led/estado',payload:'incorrecto'},store);
  assert.equal(store.estado.led1,'ON');
  for (const payload of ['NaN','',-1,101]) run('Guardar estado',{topic:'casa/potenciometro',payload},store);
  assert.equal(store.estado.potenciometro,null);
  run('Guardar estado',{topic:'casa/potenciometro',payload:'48'},store);
  assert.equal(store.estado.potenciometro,48);
 });
 test(file+': validación y respuesta HTTP',()=>{
  for (const led of ['1','2','3','4']) {
   const [mqtt,http] = run('Validar orden',{req:{query:{led,estado:'ON'}}});
   assert.equal(mqtt.topic,led==='1'?'casa/led':'casa/led'+led);
   assert.equal(http.payload.ok,true);
  }
  for(const led of ['0','5','toString','__proto__']) {
   const [mqtt,http]=run('Validar orden',{req:{query:{led,estado:'ON'}}});
   assert.equal(mqtt,null); assert.equal(http.statusCode,400);
  }
  const initial=run('Leer estado',{});
  assert.equal(initial.payload.led1,null);
  assert.equal(initial.headers['Cache-Control'],'no-store');
 });
 test(file+': enlaces de nodos y JavaScript válidos',()=>{
  const ids=new Set(nodes.map(n=>n.id));
  assert.equal(ids.size,nodes.length);
  for(const n of nodes) {
   for(const target of (n.wires||[]).flat()) assert.ok(ids.has(target),target);
   if(n.type==='function') new Function('msg','flow','node',n.func);
   if(n.type==='template') for(const m of n.template.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(m[1]);
  }
 });
}
