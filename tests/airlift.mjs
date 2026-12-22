import assert from 'node:assert/strict';
import {airlift} from '../js/airlift.js';
import {FX} from '../js/fx.js';

for(const ditched of [true,false]){
  const a={evacStart:8,ditched,rescue:{order:[1,2,3],staging:7}};
  const at=t=>airlift({...a,t:t+a.evacStart});
  const h=at(10);
  assert.equal(h.lower,1);
  assert.ok(Math.abs(h.x-h.site)<.2);
  assert.ok(Math.abs(at(h.arrival+3).lift-.5)<1e-9);
  assert.ok(at(h.arrival+6).lift>1-1e-9);
  assert.equal(at(h.arrival+16).away,1);
  assert.deepEqual(at(10),h);
}
const points=[[1,0],[3,0],[3,1],[1,1]];
const fx=new FX({});
for(const x of [1,2]){
  fx.panel([[x,0],[x+1,0],[x+1,1],[x,1]],0,0,'white',true,{points,paint:[],creases:[]});
  const d=fx.debris.at(-1);
  const [u,, ,v,ox,oy]=d.mapping.matrix;
  assert.equal(u,2);
  assert.equal(v,1);
  assert.equal(ox+d.x,1);
  assert.equal(oy+d.y,0);
}
console.log('Airlift timing and shared panel paint coordinates passed');
