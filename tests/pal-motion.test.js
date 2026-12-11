const test = require('node:test');
const a = require('node:assert/strict');
const PM = require('../src/pal-motion.js');
const S = require('../src/sprites.js');
test('Henry and Sparks keep the approved paintings; face thumbnails and other Pals are unmodified', () => {
  for (const [id, img] of [['guard','bear'], ['spark','bunny']]) {
    a.match(S.svg(id,'art palart'),new RegExp('data-pal-motion="'+id+'"'));
    a.match(S.svg(id,'art palart'),new RegExp('assets/art/'+img+'\\.webp'));
    a.doesNotMatch(S.svg(id,'art palart',true),/data-pal-motion/);
    a.doesNotMatch(S.svg(id),/data-pal-motion/);
  }
  for (const id of ['jakob','sizzle']) {
    a.equal(PM.of(id),null);
    a.match(S.svg(id,'art palart'),/class="pose /);
    a.doesNotMatch(S.svg(id,'art palart'),/data-pal-motion/);
  }
});
test('motion cues are scoped to the original real triggers', () => {
  const shield={type:'pal',target:'taunt'}, ward={type:'fx',fx:'ward-up',source:'rift'};
  a.equal(PM.cueFor('guard',shield),'guard');
  a.equal(PM.cueFor('spark',ward),'spark');
  for(const id of ['jakob','sizzle','none']) for(const ev of [shield,ward]) a.equal(PM.cueFor(id,ev),null);
  a.equal(PM.cueFor('spark',shield),null);
  a.equal(PM.cueFor('guard',ward),null);
  a.equal(PM.cueFor('guard',{...shield,bond:'bubble'}),null);
  a.equal(PM.cueFor('spark',{...ward,fx:'ward-break'}),null);
});
test('both reactions return to idle and only Sparks does a full hop',()=>{
  for(const id of ['guard','spark']){
    const m=PM.of(id);
    a(m.ms>450 && m.ms<1200);
    a.deepEqual([m.body[0].transform,m.body.at(-1).transform],['none','none']);
    a.deepEqual([m.fx[0].opacity,m.fx.at(-1).opacity],[0,0]);
    for(const track of [m.body,m.fx])a(track.every((k,i)=>!i||k.offset>=track[i-1].offset));
  }
  a(PM.of('spark').body.some(k=>k.transform.includes('-21%')));
  a(PM.of('guard').body.some(k=>k.transform.includes('scale(1.08,.86)')));
});
