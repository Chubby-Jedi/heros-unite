// Supplied regression fixtures (implementation/auto-send.test.js from the Expedition Map pack), run against the
// installed module. Unchanged apart from the require path.
const { test }=require('node:test');
const a=require('node:assert/strict');
const { autoSend,payout,fractionBps }=require('../src/expeditions.js');
test('plans 10 simultaneously from a 70-hero roster and scales beyond 10 routes',()=>{
  const h=Array.from({length:70},(_,i)=>({id:'h'+i,power:6000}));
  for(const n of [10,19,73]){
    const m=Array.from({length:n},(_,i)=>({id:'m'+i,targetPower:4000}));
    const r=autoSend(h,m);
    a.equal(r.length,Math.min(n,70));
    a.equal(new Set(r.map(e=>e.heroId)).size,r.length);
    a.equal(new Set(r.map(e=>e.missionId)).size,r.length);
    a(r.every(e=>e.full&&e.payoutBps===10000));
  }
});
test('global plan saves the strong hero for the harder mission',()=>{
  const h=[{id:'strong',power:4100},{id:'regular',power:2000}];
  const m=[{id:'easy',targetPower:2000},{id:'hard',targetPower:4100}];
  a.deepEqual(autoSend(h,m).map(e=>[e.missionId,e.heroId]),[['easy','regular'],['hard','strong']]);
  a.deepEqual(autoSend(h.reverse(),m.reverse()).map(e=>[e.missionId,e.heroId]),[['easy','regular'],['hard','strong']]);
});
test('partial payout floors each reward; excess power cannot exceed full payout',()=>{
  a.deepEqual(payout(750,1000,{gold:100,heroMarks:5,palMarks:1}),{gold:75,heroMarks:3,palMarks:0});
  a.deepEqual(payout(9000,1000,{gold:100}),{gold:100});
  a.deepEqual(payout(0,1000,{gold:100}),{gold:0});
  a.equal(fractionBps(5000,5001),9998);
  a.throws(()=>payout(750,0,{gold:100}));
  a.throws(()=>autoSend([{id:'a',power:2},{id:'a',power:3}],[{id:'x',targetPower:2}]));
});
test('empty pool plans nothing; the exact best candidate remains usable past 50 heroes',()=>{
  a.deepEqual(autoSend([],[{id:'m',targetPower:10}]),[]);
  const h=Array.from({length:70},(_,i)=>({id:'h'+i,power:i===69?3000:200}));
  a.equal(autoSend(h,[{id:'m',targetPower:3000}])[0].heroId,'h69');
});
test('rectangular assignment matches an exhaustive oracle on small mixed inputs',()=>{
  const score=(h,m)=>[h.power>=m.targetPower?1:0,fractionBps(h.power,m.targetPower)];
  const better=(a,b)=>a[0]>b[0]||a[0]===b[0]&&a[1]>b[1];
  for(let t=0;t<20;t++){
    const H=Array.from({length:2+t%3},(_,i)=>({id:'h'+i,power:(17*t+13*i)%89+3}));
    const M=Array.from({length:2+(t+1)%3},(_,i)=>({id:'m'+i,targetPower:(13*t+17*i)%101+2}));
    const n=Math.min(H.length,M.length);let best=[-1,-1];
    function visit(hs,ms,count,cur){
      if(count===n){if(better(cur,best))best=cur;return;}
      for(const h of hs)for(const m of ms){const s=score(h,m);visit(hs.filter(x=>x!==h),ms.filter(x=>x!==m),count+1,[cur[0]+s[0],cur[1]+s[1]]);}
    }
    visit(H,M,0,[0,0]);
    const plan=autoSend(H,M);
    a.equal(plan.length,n);a.deepEqual(plan.reduce((v,e)=>[v[0]+(e.full?1:0),v[1]+e.payoutBps],[0,0]),best);
  }
});
