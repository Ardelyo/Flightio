import {Motion} from './motion.js';
let motion;
import { airlift, spacing } from './airlift.js';
import { stepRigs } from './occupants.js';
import { isCrew } from './aisle.js';
import { Recorder } from './recorder.js';
import { seatCabin, updateRescue, evacuated } from './cabin.js';
import { Sim } from './physics.js';
import { World } from './world.js';
import { Aircraft, SPECS } from './aircraft.js';
import { FX } from './fx.js';
import { Renderer } from './render.js';
import { decorate } from './acdraw.js';
import { Sound } from './audio.js';
import { clamp, KT, FT, FPM } from './util.js';
import { load as loadSave, store as storeSave } from './save.js';
import { BlackBox, drawCharts, health } from './blackbox.js';
import { Mode, MODES, AIM } from './modes.js';
import { Job, JOBS, unlocked, stars, nextJob, cleanProgress } from './career.js';
import { Aftermath, runOver } from './aftermath.js';
import { FirstFlight } from './first.js';
import { Rewind, restoreFlight, restoreWorld } from './rewind.js';
import { verdict } from './verdict.js';
import { tr, setLang, deviceLang, LANGS, missing } from './i18n.js';
import { Haptics, canVibrate } from './haptics.js';

const $ = id => document.getElementById(id);
const H = 1 / 600;

const saved = loadSave();
// someone with no save at all is new: their first flight starts in the air, with help
const newcomer = !Object.keys(saved.cfg).length;
const cfg = Object.assign({}, saved.cfg);
const best = saved.best, career = cleanProgress(saved.career);
const save = () => {
  if (cfg.start !== 'custom') lastStart = cfg.start;
  // a scripted spawn is never stored as the start: it cannot be rebuilt on the next visit
  storeSave({ cfg: { ...cfg, start: lastStart }, best, career });
};

const world = new World(), fx = new FX(world), sound = new Sound();
fx.audio = sound;
const R = new Renderer($('c'), world, fx);
let sim, ac, acc = 0, last = 0, slow = false, cineT = 0, timeScale = 1, paused = false, userZoom = 1, resultShown = false, lastBreaks = 0, landedT = 0, hudT = 0;
let panX = 0, panY = 0, bounds = null;
const cam = { x: 0, y: 0, z: 6, cy: 300 };
const input = { stick: 0, keyStick: 0, thrKey: 0 };
const pfd = $('pfd'), pctx = pfd.getContext('2d'), pfd2 = $('pfd2'), pctx2 = pfd2.getContext('2d'), map = $('map'), mctx = map.getContext('2d');

let custom = null;
const STARTS = {
  custom: () => custom,
  runway: () => ({ x: 260 }),
  air: S => ({ x: -3000, alt: 900, speed: S.vapp * 1.7, throttle: 0.55 }),
  final: S => ({ x: -5200, alt: 285, speed: S.vapp * 1.03, throttle: S.id === 'finch' ? 0.4 : 0.32, gamma: -0.052, gearDown: true, flaps: S.id === 'meridian' ? 3 : 2 }),
  water: S => ({ x: -5100, alt: S.R+3, speed: S.vapp*1.06, gamma: -.045, throttle: 0, flaps: 1 }),
  plunge: S => ({ x: -5100, alt: 26, speed: S.vapp*1.06, gamma: -.55, throttle: 0, flaps: 1 }),
  impact: S => ({ x: 310, alt: 28, speed: S.vapp * 1.48, gamma: -.48, gearDown: true, throttle: .2 }),
  hangar: S => ({x:20648,alt:12,speed:S.vapp*1.1,gamma:-.04,throttle:0}),
  hillside: S => ({x:9460,alt:34,speed:S.vapp*1.20,gamma:-.19,throttle:.08}),
  slide: S => ({x:360,alt:34,speed:S.vapp*1.56,gamma:-.28,throttle:.12}),
  high: S => ({ x: 4000, alt: 3800, speed: S.vapp * 2.2, throttle: 0.7 }),
  sandbox: S => {
    const b = cfg.sb, rw = world.runways[b.airport === 'BRAVO' ? 1 : 0], load = { fuel: b.fuel / 100, payload: b.payload / 100 };
    if (b.alt <= 0) return { x: rw.x0 + 260, ...load };
    const speed = Math.max(b.speed / KT, S.vapp * .9);
    return { x: rw.x0 - b.dist * 1000, alt: b.alt / FT, speed, throttle: .55, gearDown: b.alt < 2000, flaps: b.alt < 2000 ? 2 : 0, ...load };
  },
};
const SB = { airport: 'ALFA', dist: 6, alt: 1500, speed: 160, fuel: 60, payload: 100, g: 9.81 };
// Stored settings come from older versions too: keep only values this build understands.
const DEFAULTS = { people: true, digital: false, vfx: true, plane: 'meridian', start: 'runway', tod: 0, wind: 3, gust: 0.3, assist: true, cine: true, shake: true, invert: false, fuel: false, sound: true, quality:matchMedia('(pointer:coarse)').matches?0:1, weather:'clear', flash:true,fps:false,quiet:false,lang:deviceLang(),vibrate:true,calm:matchMedia('(prefers-reduced-motion: reduce)').matches,engine:90,ambient:85,impacts:85,warnings:90,blood: false, seenMotion: false, mode: 'free', lesson: 'takeoff', job: 'hop', keep: true, landed: false, sb: { ...SB }, camLead: 1, camSmooth: .5, autoZoom: true, shakeAmt: 1, pathLine: false };
for (const k of Object.keys(cfg)) {
  const d = DEFAULTS[k], v = cfg[k];
  if (d === undefined) delete cfg[k];
  else if (typeof v !== typeof d || (typeof v === 'number' && !Number.isFinite(v))) cfg[k] = d;
}
for (const k of Object.keys(DEFAULTS)) if (!(k in cfg)) cfg[k] = DEFAULTS[k];
cfg.sb = { ...SB, ...(cfg.sb && !Array.isArray(cfg.sb) ? cfg.sb : {}) };
for (const k of Object.keys(cfg.sb)) if (!(k in SB) || typeof cfg.sb[k] !== typeof SB[k] || (typeof SB[k] === 'number' && !Number.isFinite(cfg.sb[k]))) cfg.sb[k] = SB[k];
if (!['ALFA', 'BRAVO'].includes(cfg.sb.airport)) cfg.sb.airport = 'ALFA';
Object.assign(cfg.sb, { dist: clamp(cfg.sb.dist, 0, 20), alt: clamp(cfg.sb.alt, 0, 15000), speed: clamp(cfg.sb.speed, 0, 450), fuel: clamp(cfg.sb.fuel, 5, 100), payload: clamp(cfg.sb.payload, 0, 150), g: clamp(cfg.sb.g, 1.6, 25) });
if (!MODES.some(m => m[0] === cfg.mode)) cfg.mode = 'free';
if (!JOBS.some((j, i) => j.id === cfg.job && unlocked(career, i))) cfg.job = JOBS[nextJob(career)].id;
if (!['first', 'takeoff', 'landing'].includes(cfg.lesson)) cfg.lesson = 'takeoff';
if (newcomer) { cfg.mode = 'school'; cfg.lesson = 'first'; }
else if (cfg.lesson === 'first' && cfg.landed) { cfg.mode = 'free'; cfg.lesson = 'takeoff'; }
cfg.camLead = clamp(cfg.camLead, 0, 2); cfg.camSmooth = clamp(cfg.camSmooth, 0, 1); cfg.shakeAmt = clamp(cfg.shakeAmt, 0, 1);
if (!LANGS.some(l => l[0] === cfg.lang)) cfg.lang = 'en';
setLang(cfg.lang); // before anything writes to the page
const haptics = new Haptics();
if (!SPECS[cfg.plane]) cfg.plane = DEFAULTS.plane;
if (!STARTS[cfg.start] || cfg.start === 'custom') cfg.start = DEFAULTS.start;
if(![0,1,2].includes(cfg.quality)) cfg.quality=1;
if(!['clear','rain','fog','overcast'].includes(cfg.weather)) cfg.weather='clear';
for(const key of ['engine','ambient','impacts','warnings']) cfg[key]=clamp(cfg[key],0,100);
cfg.tod = [0, 1, 2, 3].includes(cfg.tod) ? cfg.tod : 0;
cfg.wind = clamp(cfg.wind, -15, 15); cfg.gust = clamp(cfg.gust, 0, 1);
let lastStart = cfg.start;

// Nothing is written over the world. Messages go to the cockpit message display,
// one at a time, for a few seconds; real warnings always take priority there.
let flash = null, tally = '';
function toast(text, kind = 'info', ms = 3200) {
  flash = { text, kind, until: performance.now() + Math.min(ms, 4000) };
  if (ac) syncButtons();
}

let recorder, replay=null, fixed=null, xray=false, sample=0, box=null, mode=null, startKey='runway';
const camera=$('camera'), menu=$('menu');
let noticeTimer;
function warnPassengers(){
  if(!cfg.people || cfg.seenMotion) return;
  $('noticeText').textContent=tr('Passengers can be hurt or killed in a crash. '+(cfg.blood?'Blood is on.':'Blood is off.')+' Change it in the Menu, under Settings.');
  $('notice').hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(dismissWarning,6500);
}
function dismissWarning(){
  $('notice').hidden=true;
  clearTimeout(noticeTimer);
  cfg.seenMotion=true;save();
}
$('dismiss').onclick=dismissWarning;
$('hidePeople').onclick=()=>{cfg.people=false;dismissWarning();};
function focusMode(on){
  document.body.classList.toggle('focus',on);
  input.stick=input.keyStick=0;
  layout();
}
$('focus').onclick=()=>focusMode(false);
$('bHide').onclick=()=>focusMode(true);
// The view tools open from the deck and close as soon as one is used or the world is touched.
function showTools(on){
  document.body.classList.toggle('tools',on);
  $('bView').setAttribute('aria-expanded',on);
}
$('bView').onclick=()=>showTools(!document.body.classList.contains('tools'));
$('views').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(b && b.id!=='bZin' && b.id!=='bZout') showTools(false);
});

function selectCamera(id) {
  camera.value=id;
  if(id==='cabin') warnPassengers();
  $('xray').setAttribute('aria-pressed',xray || id==='cabin');
  fixed={x:cam.x,y:cam.y};
  panX=panY=0;
}
camera.onchange=()=>{selectCamera(camera.value);showTools(false);};
$('xray').onclick=()=>{
  if(camera.value==='cabin'){
    xray=false; selectCamera('follow');
  } else xray=!xray;
  if(xray) warnPassengers();
  $('xray').setAttribute('aria-pressed',xray);
  if(!xray && !ac.dead) panX=panY=0;
};
function leaveReplay(){
  if(!replay) return;
  sound.clear(); replay=null;
  document.body.classList.remove('replaying');
  $('transport').hidden=true;
  input.stick=input.keyStick=0;
  sound.mute(!cfg.sound);
  hudT=0;
  selectCamera('follow');
  cam.x=ac.cx;cam.y=ac.cy;
}
$('replay').onclick=()=>{
  if(recorder.duration<=0) return;
  const impact=recorder.event==null?null:clamp(recorder.event-recorder.frames[0].state.t,0,recorder.duration);
  replay={position:impact==null?0:Math.max(0,impact-2),impact,playing:true,rate:.5};
  $('seek').max=recorder.duration;
  $('seek').style.setProperty('--cue',impact===null?'-20%':(100*impact/recorder.duration)+'%');
  $('speed').textContent='½×';
  $('jump').disabled=impact==null;
  $('jump').textContent=tr(impact==null?'NO IMPACT':'IMPACT');
  $('transport').hidden=false;
  document.body.classList.add('replaying');
  sound.start(); sound.clear();sound.mute(!cfg.sound);
  const cues=$('cues'); cues.replaceChildren();
  const seen=new Set();
  for(const f of recorder.frames) for(const e of f.events){
    if(seen.has(e.type)) continue;
    seen.add(e.type);
    const o=document.createElement('option');
    o.value=Math.max(0,e.tick/100-recorder.frames[0].state.t);
    o.label=e.type; cues.append(o);
  }
  keys.clear(); input.stick=input.keyStick=0;
  selectCamera('follow');
};
$('live').onclick=leaveReplay;
// One recorded frame at a time (20 a second); hold the button to keep stepping.
function stepFrame(dir){
  replay.playing=false;
  const at=replay.position*20;
  replay.position=clamp((dir>0?Math.floor(at+.001)+1:Math.ceil(at-.001)-1)/20,0,recorder.duration);
}
for(const [id,dir] of [['prev',-1],['next',1]]){
  let timer;
  const stop=()=>clearTimeout(timer);
  $(id).addEventListener('pointerdown',()=>{
    stop();stepFrame(dir);
    const again=()=>{if(!replay) return;stepFrame(dir);timer=setTimeout(again,90);};
    timer=setTimeout(again,420);
  });
  for(const ev of ['pointerup','pointercancel','pointerleave']) $(id).addEventListener(ev,stop);
  // a keyboard press has no pointer
  $(id).addEventListener('click',e=>{if(e.detail===0) stepFrame(dir);});
}
$('seek').oninput=e=>{replay.position=+e.target.value;replay.playing=false};
$('jump').onclick=()=>{replay.position=replay.impact;replay.playing=false};
$('playback').onclick=()=>{
  if(replay.position>=recorder.duration) replay.position=0;
  replay.playing=!replay.playing;
};
$('speed').onclick=()=>{
  replay.rate=replay.rate===2 ? .25 : replay.rate*2;
  $('speed').textContent=({'0.25':'¼×','0.5':'½×',1:'1×',2:'2×'})[replay.rate];
};
// Ease towards a goal and stop there: without the last step the camera creeps for ever by
// amounts nobody sees, yet enough to redraw edges differently while the game is paused.
function settle(v,goal,k,px) {
  const next=v+(goal-v)*k;
  return Math.abs(goal-next)*px<.01 ? goal : next;
}
function drawView(a,dt) {
  const mode=camera.value;
  const middle=a.seats[Math.floor(a.seats.length/2)];
  const row=middle?.dead ? (a.seats.find(s=>!s.dead && s.n[0].comp===a.mainComp) || middle) : middle;
  const target=({cabin:row?.n[0],nose:a.cockpit,wing:a.wings[0].nodes[2],tail:a.tailN})[mode];
  const rescue=mode==='rescue' && a.rescue;
  const lock=mode==='fixed'||mode==='free'||mode==='runway';
  cam.stationary=lock;
  const zoom=mode==='cinema'?(a.dead?Math.max(.36,.86-a.deadT*.14):.8):mode==='runway'?.52:target?2.6:mode==='wide' ? .49 : a.dead ? .82 : 1;
  const beside=peek && peekSide(), predictive=mode==='follow' && !a.dead && !replay && !beside;
  cam.auto??=1;
  cam.auto+=((predictive && cfg.autoZoom && !cfg.calm ? autoZoom(a) : 1)-cam.auto)*(replay?1:-Math.expm1(-dt*1.2));
  const z=rescue ? Math.min(clearW()/Math.max(26,rescue.staging+rescue.order.length*spacing(a)+12),R.viewHeight/21)*userZoom : mode==='cabin' ? Math.min(clearW() / (a.spec.id==='meridian'?5.6:3.2),R.viewHeight/3.4)*userZoom : cam.z0*userZoom*zoom*(xray && mode==='follow' ? 1.46 : 1)*(mode==='follow'?cam.auto:1)*(beside?.5:1);
  cam.z=settle(cam.z,z,replay?1:-Math.expm1(-dt*7),R.W/cam.z);
  const viewH=cam.cy/cam.z, agl=a.cy-Math.max(0,world.height(a.cx));
  let x=a.cx+(beside?0:1)*clamp(a.cvx*.23,-R.W*.11/cam.z,R.W*.11/cam.z);
  let y=(a.ditched?Math.max(-viewH*.3,a.cy):a.cy)+viewH*((clearW()<R.viewHeight?.52:.3)*(1-clamp(agl/(viewH*1.5),0,1))-.12); // on a tall screen the ground sits lower: more sky, less bare tarmac
  if(predictive){
    // Look ahead: the faster the aircraft, the further back on screen it sits.
    const S=a.spec, dir=Math.sign(a.cvx)||1, rw=nextRunway(a);
    let f=clamp(Math.abs(a.cvx)/(S.vapp*1.6),0,1)*.27*cfg.camLead;
    // on approach, frame more of the runway ahead
    if(a.airborne && a.vs<0 && agl<300 && rw && rw.d<4000) f*=1.15;
    // never push any of the aircraft off the screen edge
    const half=(S.Ln+S.Lt)*.55*cam.z0*userZoom*(xray?1.46:1), W=clearW(), room=Math.max(0,(W/2-half-14)/W);
    x=a.cx+dir*Math.min(.36,room,f)*W/cam.z;
    y+=clamp(a.cvy*.6,-viewH*.1,viewH*.1)*Math.min(1,cfg.camLead);
  }
  if(target){x=target.x;y=target.y}
  if(mode==='cabin' && row){
    const right=row.n[1];
    if(!row.dead){x=(x+right.x)/2;y=(y+right.y)/2+.65;}
  }
  if(rescue){
    const drift=a.ditched?a.cx-rescue.origin:0;
    x=rescue.exit+drift+rescue.dir*((a.ditched?5:rescue.staging)+rescue.order.length*spacing(a)+7)/2;
    y=rescue.base+4.7;
  }
  if(mode==='cinema' && a.dead){
    const spread=R.W/cam.z;
    x=a.cx-Math.sign(a.cvx)*Math.min(spread*.23,Math.abs(a.cvx)*.56);
    y=a.cy+viewH*.21;
  }
  if(mode==='runway' && fixed){
    fixed.y=Math.max(0,a.world.height(fixed.x))+viewH*.38;
  }
  if(lock && fixed){x=fixed.x;y=fixed.y}
  // Track displacement between rendered poses, including fractional ticks.
  // Only the framing offset needs damping. Re-anchor on a structural split.
  const follow=!replay && !target && !lock && !rescue;
  if(follow && cam.anchor===a && cam.component===a.mainComp && cam.breaks===a.stats.breaks){
    cam.x+=a.cx-cam.lastX;
    if(!a.ditched) cam.y+=a.cy-cam.lastY;
  }
  cam.anchor=follow?a:null;
  cam.lastX=a.cx; cam.lastY=a.cy;
  cam.component=a.mainComp; cam.breaks=a.stats.breaks;
  const ease=replay||target||lock?1:-Math.expm1(-(predictive?1.5+(1-cfg.camSmooth)*9:5)*dt);
  cam.x=settle(cam.x,x+panX,ease,cam.z);
  cam.y=settle(cam.y,y+panY,ease,cam.z);
  a.xray=xray || mode==='cabin';
  a.people=cfg.people; a.blood=cfg.blood;
  R.world=a.world; R.fx=a.fx;
  // put the live world back even if drawing a replay frame throws
  try { R.draw(a,cam,{tod:a.world.tod??cfg.tod,quality:cfg.quality,flash:cfg.flash&&!cfg.calm,vx:cam.stationary?0:a.cvx,time:a.world.time+skyTime,shake:!replay&&cfg.shake&&!cfg.calm&&cfg.vfx?cfg.shakeAmt:0}); overlay(a,dt); }
  finally { R.world=world; R.fx=fx; }
  if(a.dead){
    const count=evacuated(a);
    const mission=rescue && airlift(a);
    const phase=mission && mission.away<1 && a.people && rescue.order.length &&
      (mission.lift===1?'AIRLIFT OUTBOUND':mission.lift>0?'HOISTING':mission.lower>0?'WINCH DOWN':'HELICOPTER INBOUND');
    // a head count: out safe (by the exit or walked clear), hurt and lying, killed, and not yet found
    const D=a.dolls||[], seatDead=(a.rigs||[]).filter(r=>r.fatal&&!r.out).length+(a.aisle||[]).filter(w=>isCrew(w.id)&&w.fatal).length;
    const safe=count+D.filter(d=>!d.dead&&(d.state==='walk'||d.state==='idle'||d.state==='float'||d.state==='up')).length;
    const hurt=D.filter(d=>!d.dead&&(d.state==='rest'||d.state==='crawl')).length, dead=seatDead+D.filter(d=>d.dead).length;
    const heads=safe+' SAFE'+(hurt?' · '+hurt+' HURT':'')+(dead?' · '+dead+' DEAD':'');
    const queued=a.rescue?a.rescue.order.length-count:0;
    const message=a.rescue?.waiting?'ROUTE BLOCKED · '+heads:phase ? phase+' · '+heads : a.evacStart==null?(safe+hurt+dead?'SOS · '+heads:''):
      queued>0 ? (a.ditched?'LIFE RAFT':'EVACUATING')+' · '+heads :
      safe+hurt+dead<a.seats.length+(a.crewN||0) ? 'SEARCH · '+heads : 'ALL ACCOUNTED · '+heads;
    tally=message;
  }
}
// Paint each structural member by how close it is to failing: green, amber, red.
function damageTint(a,ctx,X,Y,V){
  ctx.lineCap='round';
  const w=clamp(V.z*.09,1,3.5);
  for(const bm of a.sim.beams){
    if(bm.broken) continue;
    const d=Math.min(1,Math.max(bm.damage,Math.abs(bm.def||0)*3));
    ctx.strokeStyle=d<.25?'rgba(110,220,140,.75)':d<.6?'rgba(245,195,70,.9)':'rgba(255,85,70,.95)';
    ctx.lineWidth=d<.25?w*.6:w;
    ctx.beginPath();ctx.moveTo(X(bm.a.x),Y(bm.a.y));ctx.lineTo(X(bm.b.x),Y(bm.b.y));ctx.stroke();
  }
  for(const e of a.engines){
    if(e.alive && !e.fire) continue;
    const n=e.nodes[0];
    ctx.strokeStyle=e.fire?'#ff7a3d':'#ff4a3d';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(X(n.x),Y(n.y),Math.max(8,a.spec.R*V.z*.6),0,6.284);ctx.stroke();
  }
}
function nextRunway(a){
  let best=null;
  for(const r of a.world.runways){
    const d=a.cvx>=0?r.x0-a.cx:a.cx-r.x1;
    if(d>-(r.x1-r.x0) && (!best||d<best.d)) best={r,d:Math.max(0,d)};
  }
  return best;
}
// Zoom out with speed, for high ground ahead and when the engines are gone.
function autoZoom(a){
  const S=a.spec, V=Math.hypot(a.cvx,a.cvy), viewH=cam.cy/Math.max(.01,cam.z0*userZoom);
  let k=1/(1+clamp((V-S.vapp)/(S.vapp*2.5),0,.5));
  if(a.airborne){
    const ahead=Math.abs(a.cvx)*12, dir=Math.sign(a.cvx)||1;
    if(ahead>50){
      let top=-1e9;
      for(let i=0;i<=24;i++) top=Math.max(top,a.world.height(a.cx+dir*ahead*i/24));
      const need=top-(a.cy-viewH*.35);
      if(need>0) k*=viewH/(viewH+need*1.2);
    }
    if(!a.ctl.engine || a.fuel<=0 || a.engines.every(e=>!e.alive)) k*=.75;
  }
  return clamp(k,.45,1);
}
// World-space extras drawn over the scene: projected flight path and the precision-landing marker.
function overlay(a,dt){
  const ctx=R.ctx, V=R.V;
  const X=x=>(x-V.x)*V.z+V.cw, Y=y=>(V.y-y)*V.z+V.ch;
  ctx.save(); ctx.setTransform(V.dpr,0,0,V.dpr,0,0);
  if(mode?.kind==='precision'){
    const rw=a.world.runways[0], x=rw.x0+AIM, y=rw.y;
    ctx.fillStyle='#ffd23f'; ctx.fillRect(X(x-15),Y(y)-2,Math.max(3,30*V.z),4);
    ctx.font='14px Panel,sans-serif'; ctx.textAlign='center'; ctx.fillText(tr('AIM'),X(x),Y(y)-8);
  }
  if(showParts && !replay) damageTint(a,ctx,X,Y,V);
  if(cfg.pathLine && a.airborne && !a.dead && !replay){
    // constant acceleration taken from the recent change in velocity
    const p=cam.pv||{x:a.cvx,y:a.cvy};
    const k=dt>0?Math.min(1,dt*3):0;
    cam.acc??={x:0,y:0};
    if(dt>0){cam.acc.x+=((a.cvx-p.x)/dt-cam.acc.x)*k; cam.acc.y+=((a.cvy-p.y)/dt-cam.acc.y)*k;}
    cam.pv={x:a.cvx,y:a.cvy};
    const ax=clamp(cam.acc.x,-8,8), ay=clamp(cam.acc.y,-8,8);
    ctx.strokeStyle='rgba(120,230,255,.85)'; ctx.lineWidth=2; ctx.setLineDash([7,6]); ctx.beginPath();
    let hit=null;
    for(let t=0;t<=10;t+=.25){
      const x=a.cx+a.cvx*t+.5*ax*t*t, y=a.cy+a.cvy*t+.5*ay*t*t;
      t?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y));
      if(t>0 && y<Math.max(0,a.world.height(x))){hit={x,y:Math.max(0,a.world.height(x)),t};break;}
    }
    ctx.stroke(); ctx.setLineDash([]);
    if(hit){
      ctx.strokeStyle=hit.t<4?'#ff5a4f':'#ffd23f'; ctx.lineWidth=2.5;
      const hx=X(hit.x),hy=Y(hit.y); ctx.beginPath(); ctx.moveTo(hx-6,hy-6); ctx.lineTo(hx+6,hy+6); ctx.moveTo(hx+6,hy-6); ctx.lineTo(hx-6,hy+6); ctx.stroke();
    }
  }
  ctx.restore();
}
function drawPlayback(dt){
  const previous=replay.position;
  if(paused && dt && !R.blank) return;
  if(replay.playing) replay.position=Math.min(recorder.duration,replay.position+dt*replay.rate);
  if(replay.position>=recorder.duration) replay.playing=false;
  const a=recorder.at(replay.position,cfg.vfx);
  $('playback').textContent=tr(replay.playing?'PAUSE':'PLAY');
  $('seek').value=replay.position;
  $('stamp').textContent=replay.position.toFixed(2)+' / '+recorder.duration.toFixed(2)+' s';
  $('recordInfo').textContent=tr(a.stats.breaks+(a.stats.breaks===1?' BREAK':' BREAKS'));
  $('info').textContent=Math.round(Math.hypot(a.cvx,a.cvy)* KT)+' KT';
  drawView(a,dt);
  if(paused || !dt) return;
  sound.mute(!cfg.sound||!replay.playing);
  if(replay.playing){
    sound.frame(a,a.fires.length+a.fx.gfires.length*3,a.t,cam,a.xray,a.stall&&!a.dead?'stall':'');
    sound.setScrape(a.fx.scrapeLvl);
    recorder.playEvents(previous,replay.position,e=>sound.event(e,replay.rate));
  } else sound.clear();
}

// Damage stays between free flights. Lessons, challenges and jobs always get a fresh world,
// and the damaged one comes back afterwards.
const aftermath = new Aftermath();
let keeping = false, damagedWorld = null, felt = 0;
function clearWorld() { aftermath.clear(); damagedWorld = null; keeping = false; }
// a job brings its own weather and time of day
const env = () => mode?.env ?? cfg;
// what the running flight was started from, so a rewind can rebuild it
let built = null, rewinder = new Rewind(), crashAt = 0, untouched = false;
const lessonMode = () => cfg.mode === 'school' && cfg.lesson === 'first' ? new FirstFlight() : new Mode(cfg.mode, cfg.lesson);
function backInTime() {
  const s = rewinder.pick(ac.t - ac.deadT);
  if (s) reset(s);
}
function reset(from = null) {
  leaveReplay();
  selectCamera('follow');
  $('replay').disabled=true;
  sample=0;
  panX = panY = 0; bounds = null;
  document.body.classList.remove('wreck','report'); showTools(false);
  showParts=false; $('dmg').setAttribute('aria-pressed','false');
  phase=''; flown=false; urgentHold=null; flash=null;
  sound.clear(); motion=new Motion();
  crashAt = 0; report = null; onward = ''; haptics.stop();
  $('again').textContent=tr('Fly again'); $('retry').hidden=true; $('backDeck').hidden=false;
  // a mode chooses its own start; a scripted spawn (custom) always wins
  const free = cfg.start === 'custom' || cfg.mode === 'free';
  if (from) restoreWorld(world, from); // same flight, same mode, same world: only the crash is undone
  else {
    if (keeping) { aftermath.collect(ac, fx); damagedWorld = world.take(); }
    mode = free ? null : cfg.mode === 'career' ? new Job(cfg.job) : lessonMode();
    keeping = free && cfg.keep && (cfg.start !== 'custom' || !!custom.keep);
    world.reset();
    if (keeping && damagedWorld) world.give(damagedWorld);
    world.tod=free&&cfg.start==='slide'?1:env().tod; world.time=0;
  }
  fx.clear();

  applyCfg();
  if (keeping) aftermath.place(world, fx);
  R.aftermath = keeping ? aftermath : null;
  sim = new Sim(world); fx.sim = sim;
  if (!from) {
    const plane = mode?.plane ?? cfg.plane, ms = mode?.start(SPECS[plane]);
    startKey = typeof ms === 'string' ? ms : ms ? 'mode' : cfg.start;
    world.g = startKey === 'sandbox' ? cfg.sb.g : 9.81;
    built = { plane, start: ms && typeof ms === 'object' ? ms : STARTS[startKey](SPECS[plane]) };
  }
  const S = SPECS[built.plane];
  ac = new Aircraft(sim, world, fx, built.plane, built.start);
  if (!from) { box = new BlackBox(ac); rewinder = new Rewind(); }
  coach();
  ac.assist = cfg.assist; ac.unlimitedFuel = cfg.fuel;
  decorate(ac); seatCabin(ac);
  if (from) {
    restoreFlight(ac, from, mode, box);
    rewinder.shots = rewinder.shots.filter(s => s.t <= from.t); rewinder.next = from.t + 1;
    flown = ac.airborne || from.t > 5;
  }
  else if (startKey === 'runway' || mode?.onRunway || (startKey === 'sandbox' && cfg.sb.alt <= 0)) { ac.ctl.brake = 1; ac.ctl.throttle = 0; }
  if (!from) rewinder.sample(ac, mode, box);
  recorder=new Recorder(ac,cfg.quality===0);
  if(['hillside','slide','hangar'].includes(startKey)) selectCamera('cinema');
  cam.x = ac.cx; cam.y = ac.cy; acc = 0; cineT = 0; resultShown = false; lastBreaks = felt = 0; landedT = 0; slow = false;
  $('result').className=''; $('trail').hidden=true; $('bSlow').classList.remove('on');
  $('gear').disabled = !!S.gear.fixed;
  document.body.classList.toggle('fixedgear', !!S.gear.fixed);
  syncButtons(); layout(); cam.auto = cfg.autoZoom ? autoZoom(ac) : 1; cam.z = cam.z0 * userZoom * cam.auto; setThrottleUI();
  if(xray || ['impact','plunge','water','hillside','slide','hangar'].includes(startKey)) warnPassengers();
  document.body.classList.toggle('first', mode?.kind === 'first');
  if (from) { timeScale = 0; toast('SAME MOMENT · TRY AGAIN', 'info', 2200); return; } // time eases back in
  if (mode?.kind === 'first') toast('LAND THIS PLANE', 'info', 2600);
  if (startKey === 'sandbox' && world.g !== 9.81) toast('Experimental gravity: ' + world.g.toFixed(2) + ' m/s²', 'warn', 4000);
  if (keeping && ['runway', 'final'].includes(startKey) && aftermath.onRunway(world)) toast('DEBRIS ON RUNWAY', 'warn', 4000);
  else if (startKey === 'final' && !mode) toast('LAND ON ALFA', 'info', 4000);
}

// ---------- modes: save the score and show the result
function coach() {
  if (!mode) return;
  if (mode.kind === 'school' && mode.done && !mode.result && !mode.chimed) { mode.chimed = true; toast('LESSON COMPLETE', 'good', 4000); sound.ui('chime', 3); }
  if ((mode.done || mode.failed) && mode.result && !mode.saved) {
    mode.saved = true;
    if (mode.kind === 'career') {
      if (mode.rewound && mode.result.stars > 2) { mode.result.stars = 2; mode.result.summary += ' · two stars at most after going back'; }
      const id = mode.job.id, before = career[id] || 0;
      if (mode.result.stars > before) { career[id] = mode.result.stars; save(); }
      modeResult(false);
      return;
    }
    if (mode.kind === 'first') { if (mode.done) { cfg.landed = true; save(); modeResult(false); } return; }
    if (mode.rewound && mode.result.score != null) { mode.result.summary += ' · not counted as a best after going back'; modeResult(false); return; }
    const key = mode.kind + ':' + cfg.plane, had = key in best;
    const before = best[key];
    if (mode.result.score != null && mode.result.score > (before ?? -1)) { best[key] = mode.result.score; save(); }
    modeResult(had && mode.result.score > before);
  }
}
// A mode's result uses the result card in the cockpit area, never the view.
const starRow = n => '★'.repeat(n) + '☆'.repeat(3 - n);
let report = null, onward = ''; // redraws the open report (after a language change); what its main button does
function modeResult(record) {
  if (ac.dead) return; // the crash report carries it; see showResult
  report = () => modeResult(record);
  resultShown = true;
  document.body.classList.add('report');
  $('trail').hidden = true;
  $('resTitle').textContent = tr(mode.title);
  const b = best[mode.kind + ':' + cfg.plane];
  $('resBody').innerHTML = `<span class="say">${tr(mode.result?.summary ?? '')}</span>` + (b != null && mode.kind !== 'school' ? `<span>${tr(b + ' best' + (record ? ' · new record' : ''))}</span>` : '');
  if (mode.kind === 'career') {
    const total = stars(career), all = JOBS.length * 3;
    $('resTitle').innerHTML = `${tr(mode.job.name)}  <span class="stars">${[...starRow(mode.result.stars)].map((s, i) => `<i style="--i:${i}">${s}</i>`).join('')}</span>`;
    $('resBody').innerHTML = `<span class="say">${tr(mode.result.summary)}</span><span class="say">${tr(`${total} of ${all} stars${total === all ? ' · career complete' : ''}`)}</span>`;
  }
  if (mode.kind === 'first') $('resTitle').textContent = tr('You landed it');
  const next = onward = mode.kind === 'first' ? 'Learn takeoff' : mode.kind === 'school' && mode.done && mode.lesson === 'takeoff' ? 'Next lesson'
    : mode.kind === 'career' && mode.done && JOBS.some(j => !career[j.id]) ? 'Next job' : '';
  $('again').textContent = tr(next || 'Fly again');
  $('retry').hidden = !next; $('backDeck').hidden = !!next;
  $('result').className = 'show ' + (mode.done ? 'good' : 'bad');
  if (mode.done && !mode.chimed) { mode.chimed = true; sound.ui('chime', mode.result?.stars ?? 3); }
}
// The world is only ever covered by the deck and, in landscape, the side rails. The camera
// frames the aircraft in what is left.
let rail = 0;
const clearW = () => R.W - 2 * rail;
function freeView(deckTop = $('deck').getBoundingClientRect().top) { return deckTop * .5; }
function layout(soft = false) {
  const deck = document.body.classList.contains('focus') ? {top:window.innerHeight} : $('deck').getBoundingClientRect();
  R.viewHeight=deck.top;
  R.resize();
  const lever = $('stick').getBoundingClientRect();
  rail = lever.width && lever.top < 60 ? lever.width + 8 : 0; // side rails exist only in landscape
  const W = clearW();

  cam.cyT = peek && !peekSide() ? menu.getBoundingClientRect().top * .5 : document.body.classList.contains('focus') ? R.viewHeight * .49 : freeView(deck.top);
  if (!soft) cam.cy = cam.cyT;

  const L = ac ? ac.spec.Ln + ac.spec.Lt : 30;
  cam.z0 = clamp(Math.min(W * .61, deck.top * 1.12, 740) / L, 2.2, 74);
  for (const [cv, cx] of [[pfd, pctx],[pfd2, pctx2],[map,mctx]]) {
    const r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.max(10, Math.round(r.width * d)); cv.height = Math.max(10, Math.round(r.height * d));
    cx.setTransform(d, 0, 0, d, 0, 0); cv._w = r.width; cv._h = r.height;
  }
}
window.addEventListener('resize', () => layout());
// The deck changes height with the phase, a report or a replay: refit the scene, glide the camera.
let deckKey = '';
new MutationObserver(() => {
  const b = document.body, key = b.dataset.phase + ['report', 'replaying', 'focus'].map(c => +b.classList.contains(c)).join('');
  if (key === deckKey || !ac) return;
  deckKey = key; layout(true);
  // resizing wipes every canvas, and this can run after the frame was drawn: paint it again
  if (replay) drawPlayback(0); else paint(0);
  gauges();
}).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-phase'] });
window.addEventListener('orientationchange', () => setTimeout(layout, 250));

// ---------- controls
function pad(el, onMove, onEnd) {
  let id = null;
  const mv = e => { const r = el.getBoundingClientRect(); onMove(clamp((e.clientY - r.top) / r.height, 0, 1), e); };
  el.addEventListener('pointerdown', e => { sound.start(); id = e.pointerId; el.setPointerCapture(id); el.classList.add('act'); mv(e); e.preventDefault(); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; el.classList.remove('act'); onEnd && onEnd(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
const stickKnob = $('stick').querySelector('.knob');
let stickAt = 0; // where the lever is drawn: it springs back to the middle instead of jumping
const setStickUI = v => { stickAt = v; stickKnob.style.top = (50 + v * 38) + '%'; $('stick').setAttribute('aria-valuenow', Math.round(-v * 100)); };
pad($('stick'), f => { let v = clamp((f - 0.5) * 2.3, -1, 1); if (Math.abs(v) < 0.06) v = 0; input.stick = cfg.invert ? -v : v; setStickUI(v); }, () => { input.stick = 0; });
const thrKnob = $('thr').querySelector('.knob');
function setThrottleUI() { const t = ac.ctl.throttle; thrKnob.style.top = (92 - t * 84) + '%'; $('thrVal').textContent = Math.round(t * 100); $('thr').setAttribute('aria-valuenow', Math.round(t * 100)); }
pad($('thr').querySelector('.track'), f => { ac.ctl.throttle = clamp((0.92 - f) / 0.84, 0, 1); setThrottleUI(); });

// Which controls exist right now. Lift-off is confirmed for a moment, so a bounce does not
// swap BRAKE for GEAR under a thumb; touchdown swaps at once because the brake is needed.
let phase = '', phaseAt = 0, flown = false, urgentHold = null, place = '', alarm = '';
function setPhase() {
  const now = performance.now();
  if (ac.airborne && ac.airT > .5) flown = true; // it is set down a centimetre above the runway, which is not a flight
  const want = ac.dead ? (Math.hypot(ac.cvx, ac.cvy) < 8 || ac.deadT > 6 ? 'crash' : phase || 'ground') : ac.airborne ? 'air' : 'ground';
  if (want === phase) { phaseAt = now; return; }
  if (phase === 'ground' && want === 'air' && now - phaseAt < 900) return;
  phase = document.body.dataset.phase = want; phaseAt = now;
}
// What to do next in free flight, one short command at a time.
function guide(a) {
  const vr = Math.round(a.spec.vr * KT), idle = a.ctl.throttle < .15;
  if (a.airborne) return '';
  if (flown) return idle && !a.ctl.brake && Math.abs(a.cvx) > 3 ? 'TAP BRAKE TO STOP' : '';
  if (a.ctl.brake > .5) return 'TAP BRAKE TO RELEASE';
  if (!a.ctl.engine) return '';
  if (a.ctl.throttle < .6) return 'THROTTLE FULL ▲';
  return a.ias < a.spec.vr ? `WAIT FOR ${vr} KT` : 'ROTATE · GRIP DOWN ▼';
}
// The most urgent thing first: what kills soonest wins. Each says what to do about it:
// [text, tone, control that glows, sound (see alarms.js)]
// Stall comes before pull-up, because pulling while stalled makes it worse.
function warning(a) {
  const fuel = 100 * a.fuel / a.spec.mass.fuelMax, out = a.engines.filter(e => !e.alive).length;
  if (a.stall) return ['STALL · NOSE DOWN', 'red', 'stick', 'stall'];
  if (a.airborne && a.vs < -8 && a.agl < -a.vs * 7) return ['PULL UP', 'red', 'stick', 'pull'];
  if (a.ias > a.spec.vne) return ['OVERSPEED · SLOW DOWN', 'red', 'thr', 'over'];
  if (a.fires.length) return ['FIRE · LAND NOW', 'red', '', 'fire'];
  if (out && out === a.engines.length || a.fuel <= 0) return a.airborne ? ['NO POWER · GLIDE', 'alert', '', 'chime'] : ['NO POWER', 'alert'];
  if (a.airborne && a.agl < 150 && a.gearPos < .5 && a.vs < -1 && !a.spec.gear.fixed) return a.gearJam ? ['GEAR JAMMED · LAND SOFTLY', 'alert', '', 'chime'] : ['GEAR IS UP', 'alert', 'gear', 'gear'];
  if (out) return ['ENGINE OUT · LAND SOON', 'alert', '', 'chime'];
  if (a.spills.length) return ['FUEL LEAK · LAND SOON', 'alert', '', 'chime'];
  if (!a.ctl.engine) return ['ENGINES OFF', 'alert', '', a.airborne ? 'chime' : ''];
  if (fuel < 10) return ['LOW FUEL', 'alert', '', 'chime'];
  return null;
}
// The control a command is about, so it can glow. First match wins.
const ASKS = [[/WAIT/, ''], [/BRAKE/, 'brk'], [/THROTTLE|IDLE|HOLD \d/, 'thr'], [/GRIP|CLIMB|DESCEND|FLARE|HOLD IT/, 'stick'], [/GEAR/, 'gear']];
function syncButtons() {
  const c = ac.ctl;
  if (ac.dead) setThrottleUI();
  document.body.classList.toggle('wreck',ac.dead);
  setPhase();
  $('gear').classList.toggle('on', c.gear && !ac.gears.some(g=>g.broken));
  $('gear').classList.toggle('bad', ac.gearJam || ac.gears.some(g=>g.broken));
  $('gearSt').textContent = tr(ac.gears.some(g=>g.broken) ? 'FAIL' : ac.spec.gear.fixed ? 'FIXED' : ac.gearJam ? 'JAM' : ac.gearPos > 0.98 ? 'DOWN' : ac.gearPos < 0.02 ? 'UP' : '· · ·');
  $('flapSt').textContent = c.flaps;
  $('flapSt').classList.toggle('moving', !ac.dead && ac.linked && Math.abs(ac.flap - c.flaps) > .03);
  $('flapUp').setAttribute('aria-disabled', c.flaps <= 0); $('flapDn').setAttribute('aria-disabled', c.flaps >= 3);
  for (const [id, on] of [['eng',c.engine],['brk',c.brake]]) {
    $(id).classList.toggle('on', !!on);
    $(id).setAttribute('aria-pressed', !!on);
    $(id).querySelector('b').textContent = tr(on ? 'ON' : 'OFF');
  }
  if ((ac.dead && !ac.canPower) || ac.engines.every(e=>!e.alive)) {
    $('eng').classList.remove('on');
    $('eng').querySelector('b').textContent=tr(ac.engines.every(e=>!e.alive)?'FAIL':'CUT');
    $('eng').setAttribute('aria-pressed','false');
  }
  $('pwr').textContent = (ac.spec.id==='finch'?'RPM ':'N1 ') + Math.round(100*ac.engines.reduce((s,e)=>s+e.n,0)/ac.engines.length);
  // one display, one message: danger, then the latest event, then the lesson, challenge or
  // take-off command, then cautions, then simply where you are
  const now = performance.now();
  let alert = ac.dead ? null : warning(ac);
  if (alert?.[1] === 'red') urgentHold = { alert, until: now + 900 }; // stay readable while it flickers
  else if (urgentHold && !ac.dead && now < urgentHold.until) alert = urgentHold.alert;
  alarm = alert?.[3] ? alert[3] + '|' + alert[0] : '';
  const msg = flash && now < flash.until ? flash : null;
  const cmd = ac.dead ? '' : mode && !mode.done && !mode.failed ? mode.cmd(ac) || (mode.kind === 'career' ? guide(ac) : '') : mode ? '' : guide(ac);
  let text, tone = '', ask = '';
  if (ac.dead) {
    const what = ac.ditched ? (ac.waterEntry?.hard ? 'WATER IMPACT' : 'DITCHED') : ac.linked ? 'IMPACT' : 'LINK LOST';
    text = (tally && cfg.people ? tally : what) + ' · REPORT';
    // everyone fine after a gentle landing on water is not an emergency
    tone = ac.ditched && !ac.waterEntry?.hard && !/HURT|DEAD/.test(tally || '') && ac.stats.breaks < 12 ? 'alert' : 'red';
  }
  else if (alert?.[1] === 'red') [text, tone, ask = ''] = alert;
  else if (msg) { text = msg.text; tone = msg.kind === 'bad' || msg.kind === 'warn' ? 'alert' : ''; }
  else if (cmd && !(alert && mode && mode.kind !== 'school' && !(mode.kind === 'first' && ac.agl < 8))) { text = cmd; tone = 'cmd'; ask = ASKS.find(([re]) => re.test(cmd))?.[1] ?? ''; }
  else if (alert) [text, tone, ask = ''] = alert;
  else text = place || 'IN FLIGHT'; // the brake has its own light
  text = tr(text); // everything above works in English
  for (const id of ['stick', 'thr', 'gear', 'brk']) $(id).classList.toggle('ask', id === ask);
  const w = $('warn');
  w.disabled=!ac.dead;
  w.classList.toggle('alert', tone === 'alert');
  w.classList.toggle('red', tone === 'red');
  w.classList.toggle('cmd', tone === 'cmd');
  w.classList.toggle('long', text.length > (window.innerWidth < 380 ? 18 : 22));
  if (w.textContent !== text) {
    // a new message fades in; a number counting inside the same message does not
    const same = w.textContent.replace(/[\d.,−-]+/g, '#') === text.replace(/[\d.,−-]+/g, '#');
    w.textContent = text;
    if (!same && !cfg.calm) w.animate?.([{ opacity: .25 }, { opacity: 1 }], 180);
  }
}
const act = {
  eng() { ac.ctl.engine = !ac.ctl.engine && ac.canPower; },
  brk() { ac.ctl.brake = ac.ctl.brake > 0.5 ? 0 : 1; },
  gear() {
    if (ac.spec.gear.fixed) return;
    // like a real squat switch: the gear cannot be raised with weight on the wheels
    if (!ac.airborne && !ac.dead && ac.ctl.gear) { toast('WHEELS ON THE GROUND', 'info', 1800); return false; }
    ac.ctl.gear = !ac.ctl.gear;
  },
  // false: nothing moved, so no tick
  flapUp() { if (ac.ctl.flaps <= 0) return false; ac.ctl.flaps = Math.max(0, ac.ctl.flaps - 1); },
  flapDn() { if (ac.ctl.flaps >= 3) return false; ac.ctl.flaps = Math.min(3, ac.ctl.flaps + 1); },
};
for (const k in act) $(k).addEventListener('click', () => { sound.start(); if (act[k]() !== false) haptics.detent(performance.now()); syncButtons(); });
// every button answers with a small click
document.addEventListener('click', e => { if (e.target.closest?.('button,summary')) sound.ui('click'); }, true);
$('bReset').addEventListener('click', () => { sound.start(); reset(); });
$('bZin').addEventListener('click', () => { userZoom = clamp(userZoom * 1.35, 0.12, 4); });
$('bZout').addEventListener('click', () => { userZoom = clamp(userZoom / 1.35, 0.12, 4); });
$('bSlow').addEventListener('click', () => { slow = !slow; $('bSlow').classList.toggle('on', slow); });
$('center').addEventListener('click', () => { selectCamera('follow'); userZoom = 1; });
function seekWreck(e) {
  if (!bounds) return;
  if(camera.value!=='follow') selectCamera('follow');
  const rect = $('trail').getBoundingClientRect();
  const x = bounds.left + clamp((e.clientX-rect.left)/rect.width,0,1)*(bounds.right-bounds.left);
  panX=x-ac.cx;
  panY=Math.max(0,world.height(x))-Math.max(0,world.height(ac.cx));
}
$('trail').onpointerdown = e => { $('trail').setPointerCapture(e.pointerId); seekWreck(e); };
$('trail').onpointermove = e => { if ($('trail').hasPointerCapture(e.pointerId)) seekWreck(e); };
$('again').addEventListener('click', () => {
  if (onward === 'Learn takeoff') { cfg.mode = 'school'; cfg.lesson = 'takeoff'; save(); }
  if (onward === 'Next lesson') { cfg.lesson = 'landing'; save(); }
  if (onward === 'Next job') { cfg.job = JOBS[nextJob(career)].id; save(); }
  reset();
});
$('retry').addEventListener('click', () => reset());
$('rewind').addEventListener('click', backInTime);
$('watch').addEventListener('click', () => $('replay').click());
$('bSkip').addEventListener('click', () => { cfg.mode = 'free'; cfg.lesson = 'takeoff'; save(); reset(); });
$('resMenu').addEventListener('click', () => openMenu(true));

// pinch / wheel zoom on the view
const touches = new Map(); let pinch0 = 0, zoom0 = 1;
$('c').addEventListener('pointerdown', e => { sound.start(); showTools(false); $('c').setPointerCapture(e.pointerId); touches.set(e.pointerId, e); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); zoom0 = userZoom; } });
$('c').addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return;
  if ((ac.dead || replay || camera.value==='free' || camera.value==='cabin' || xray) && touches.size===1) {
    const prev = touches.get(e.pointerId);
    panX = clamp(panX+(prev.clientX-e.clientX)/cam.z,-1200,1200);
    panY = clamp(panY+(e.clientY-prev.clientY)/cam.z,-100,100);
  }
  touches.set(e.pointerId, e); if (touches.size === 2 && pinch0 > 10) { const [a, b] = [...touches.values()]; userZoom = clamp(zoom0 * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch0, 0.12, 4); } });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('c').addEventListener(ev, e => touches.delete(e.pointerId));
$('c').addEventListener('wheel', e => { userZoom = clamp(userZoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.12, 4); e.preventDefault(); }, { passive: false });

const keys = new Set();
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { untouched = false; }, true);
window.addEventListener('keydown', e => {
  if(e.key==='Escape' && document.body.classList.contains('focus')) {focusMode(false);return}
  if(e.key==='Escape' && document.body.classList.contains('tools')) {showTools(false);return}
  if (replay) {
    if(e.key==='Escape') leaveReplay();
    else if(e.code==='Space'){e.preventDefault();$('playback').click()}
    else if((e.key===','||e.key==='.')) stepFrame(e.key==='.'?1:-1);
    return;
  }
  if (e.target===camera && e.key.startsWith('Arrow')) return;
  if (e.repeat) return;
  if (paused) {
    if(e.key.toLowerCase()==='m') openMenu(false);
    return;
  }
  if(e.key==='Escape'||e.key.toLowerCase()==='m'){openMenu(true);return}
  sound.start();
  const k = e.key.toLowerCase(); keys.add(k);
  if (k === 'g') act.gear(); else if (k === 'f') act.flapDn(); else if (k === 'v') act.flapUp(); else if (k === 'b' || k === ' ') act.brk();
  else if (k === 'e') act.eng(); else if (k === 'r') reset();
  else if (k === 'z') userZoom = clamp(userZoom * 1.35, 0.12, 4); else if (k === 'x') userZoom = clamp(userZoom / 1.35, 0.12, 4);
  else if (k === 't') { slow = !slow; $('bSlow').classList.toggle('on', slow); }
  if ([' ', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
  syncButtons();
});
window.addEventListener('blur', () => { keys.clear(); input.stick=0; input.keyStick=0; });
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

// ---------- menu
// Chips that set the same value (starts and crash tests) are one group.
function chips(id, items, get, set, group = [id]) {
  const el = $(id); el.innerHTML = '';
  for (const [val, label, sub] of items) {
    const b = document.createElement('button'); b.value = val;
    b.className = 'chip' + (get() === val ? ' sel' : ''); b.innerHTML = `<b>${tr(label)}</b>${sub ? `<i>${tr(sub)}</i>` : ''}`;
    b.setAttribute('aria-pressed',get()===val);
    b.addEventListener('click', () => {
      set(val); save();
      for(const chip of group.flatMap(g=>[...$(g).children])){
        chip.classList.toggle('sel',chip.value===b.value);
        chip.setAttribute('aria-pressed',chip.value===b.value);
      }
    });
    el.appendChild(b);
  }
}
function buildMenu() {
  chips('mPlane', Object.values(SPECS).map(s => [s.id, s.name, s.sub]), () => cfg.plane, v => cfg.plane = v);
  const starts = ['mStart', 'mCrash'], pickStart = v => { cfg.start = v; menuVis(); };
  chips('mStart', [['runway', 'Runway', 'take off from ALFA'], ['final', 'Final approach', '5.2 km out, gear down'], ['air', 'Airborne', '3,000 ft cruise'], ['high', 'High altitude', '12,500 ft over the hills'], ['sandbox', 'Custom', 'set altitude, speed, load']], () => cfg.start, pickStart, starts);
  chips('mCrash', [['impact', 'Impact test', 'Steep descent onto ALFA'], ['water', 'Ditching', 'Shallow water entry'], ['plunge', 'Water impact', 'Steep water entry'], ['hillside', 'Hillside', 'Grass slope · gear up'], ['slide', 'Dusk slide', 'Belly landing at ALFA'], ['hangar', 'Hangar', 'BRAVO · structural test']], () => cfg.start, pickStart, starts);
  if ([...$('mCrash').children].some(b => b.classList.contains('sel'))) $('mCrashBox').open = true;
  chips('mMode', MODES, () => cfg.mode, v => { cfg.mode = v; menuVis(); });
  buildJobs();
  const keep = $('mKeep');
  const showKeep = () => { keep.classList.toggle('on', cfg.keep); keep.setAttribute('aria-pressed', cfg.keep); };
  keep.onclick = () => { cfg.keep = !cfg.keep; if (!cfg.keep) clearWorld(); showKeep(); save(); };
  showKeep();
  chips('mLesson', [['first', 'First flight', 'Land with help'], ['takeoff', 'Lesson 1', 'Takeoff'], ['landing', 'Lesson 2', 'Landing']], () => cfg.lesson, v => { cfg.lesson = v; menuVis(); });
  chips('mAirport', [['ALFA', 'ALFA', '2,800 m'], ['BRAVO', 'BRAVO', '2,400 m · 18 km on']], () => cfg.sb.airport, v => cfg.sb.airport = v);
  const sliders = (box, list, obj) => {
    const el = $(box); el.replaceChildren();
    for (const [key, label, min, max, step, fmt] of list) {
      const l = document.createElement('label'); l.className = 'sl';
      l.innerHTML = `<span>${tr(label)}</span><input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
      const input = l.querySelector('input'), out = l.querySelector('output');
      input.value = obj[key]; out.value = tr(fmt(obj[key]));
      input.oninput = () => { obj[key] = +input.value; out.value = tr(fmt(obj[key])); save(); };
      el.append(l);
    }
  };
  const gName = g => Math.abs(g - 9.81) < .05 ? 'Earth' : Math.abs(g - 1.62) < .05 ? 'Moon' : Math.abs(g - 3.71) < .05 ? 'Mars' : g.toFixed(1) + ' m/s²';
  sliders('mSb', [
    ['dist', 'Distance out', 0, 20, .5, v => v ? v.toFixed(1) + ' km' : 'overhead'],
    ['alt', 'Altitude', 0, 15000, 100, v => v ? v.toLocaleString('en') + ' ft' : 'on runway'],
    ['speed', 'Speed', 0, 450, 5, v => v + ' kt'],
    ['fuel', 'Fuel', 5, 100, 5, v => v + '%'],
    ['payload', 'Payload', 0, 150, 5, v => v + '%'],
    ['g', 'Gravity', 1.62, 20, .01, gName],
  ], cfg.sb);
  // snap the gravity slider to the named bodies
  const gIn = $('mSb').lastElementChild.querySelector('input');
  gIn.addEventListener('change', () => { for (const v of [1.62, 3.71, 9.81]) if (Math.abs(+gIn.value - v) < .35) { gIn.value = cfg.sb.g = v; gIn.nextElementSibling.value = tr(gName(v)); save(); } });
  sliders('mCam', [
    ['camLead', 'Look-ahead', 0, 2, .05, v => v ? Math.round(v * 100) + '%' : 'off'],
    ['camSmooth', 'Smoothing', 0, 1, .05, v => Math.round(v * 100) + '%'],
    ['shakeAmt', 'Shake', 0, 1, .05, v => v ? Math.round(v * 100) + '%' : 'off'],
  ], cfg);
  menuVis();
  chips('mTime', [[0, 'Day'], [3,'Golden hour'],[1, 'Dusk'], [2, 'Night']], () => cfg.tod, v => {cfg.tod=v;if(!mode?.env)world.tod=v});
  chips('mWeather',[['clear','Clear'],['overcast','Overcast'],['rain','Rain'],['fog','Fog']],()=>cfg.weather,v=>{cfg.weather=v;applyCfg()});
  chips('mQuality',[[0,'Mobile'],[1,'High'],[2,'Ultra']],()=>cfg.quality,v=>{cfg.quality=v;applyCfg()});
  const mix=$('mMix');mix.replaceChildren();
  for(const key of ['engine','ambient','impacts','warnings']){
    const l=document.createElement('label');l.className='sl';
    l.innerHTML=`<span>${tr(key[0].toUpperCase()+key.slice(1))}</span>`+'<input type="range" min="0" max="100"><output></output>';
    const input=l.querySelector('input'),out=l.querySelector('output');
    input.value=cfg[key];out.value=cfg[key]+'%';
    input.oninput=()=>{cfg[key]=+input.value;out.value=input.value+'%';sound.configure(cfg);save()};
    mix.append(l);
  }
  chips('mLang', LANGS, () => cfg.lang, v => {
    cfg.lang = v; setLang(v); buildMenu(); syncButtons();
    if ($('result').classList.contains('show')) report?.();
  });
  toggles('mMain', [['assist', 'Flight assist', 'steadies the nose and prevents stalls'], ['sound', 'Sound'],
    ['vibrate', 'Vibration', canVibrate() ? 'touchdown, stall and impact' : 'not available in this browser', !canVibrate()],
    ['calm', 'Reduce motion', 'no shake, flashes or automatic zoom'], ['people', 'Show people', 'passengers and rescue crew'], ['blood', 'Injuries and blood', 'wounds and blood on people']]);
  toggles('mSoundT', [['quiet', 'Softer loud sounds']]);
  toggles('mCamT', [['autoZoom', 'Automatic zoom', 'wider at speed and near high ground', cfg.calm], ['shake', 'Camera shake', '', cfg.calm], ['flash', 'Impact flashes', '', cfg.calm], ['cine', 'Slow motion on impact'], ['pathLine', 'Projected flight path', 'where you will be in the next 10 s']]);
  toggles('mMore', [['invert', 'Invert stick'], ['fuel', 'Unlimited fuel'], ['vfx', 'Visual effects', 'smoke, fire, sparks, debris'], ['digital', 'Digital instruments and map', 'instruments in portrait only'], ['fps', 'Frame rate']]);
  const w = $('mWind'), g = $('mGust');
  w.value = cfg.wind; g.value = cfg.gust;
  const lab = () => { $('mWindV').textContent = tr(cfg.wind === 0 ? 'calm' : `${Math.abs(Math.round(cfg.wind * KT))} kt ${cfg.wind > 0 ? 'tailwind →' : '← headwind'}`); $('mGustV').textContent = tr(['none', 'light', 'moderate', 'severe'][Math.min(3, Math.round(cfg.gust * 3))]); };
  w.oninput = () => { cfg.wind = +w.value; lab(); save(); applyCfg(); };
  g.oninput = () => { cfg.gust = +g.value; lab(); save(); applyCfg(); };
  lab();
  const f = $('mFail'); f.innerHTML = '';
  for (const [k, label] of [['engfire', 'Engine fire'], ['engout', 'Engine out'], ['wing', 'Wing failure'], ['tail', 'Tail break-up'], ['gear', 'Gear jam'], ['bomb', 'Cargo blast'], ['breach', 'Hull breach'], ['fuel', 'Empty tanks']]) {
    const b = document.createElement('button'); b.className = 'chip fail'; b.innerHTML = `<b>${tr(label)}</b>`;
    b.addEventListener('click', () => { openMenu(false); box.mark(ac, 'fail', label); ac.fail(k); syncButtons(); });
    f.appendChild(b);
  }
}
// Switches: [setting, label, note, has no effect right now]
function toggles(id, list) {
  const el = $(id); el.replaceChildren();
  for (const [k, label, sub, off] of list) {
    const b = document.createElement('button'), show = () => { b.classList.toggle('on', cfg[k] && !off); b.setAttribute('aria-pressed', !!cfg[k] && !off); };
    b.className = 'tog'; b.disabled = !!off; b.dataset.k = k;
    b.innerHTML = `<span><b>${tr(label)}</b>${sub ? `<i>${tr(sub)}</i>` : ''}</span><em></em>`;
    b.onclick = () => {
      cfg[k] = !cfg[k]; show();
      if (k === 'people') { clearTimeout(noticeTimer); $('notice').hidden = true; cfg.seenMotion = false; }
      save(); applyCfg();
      if (k === 'vibrate') haptics.touchdown(400, performance.now()); // feel what was just switched on
      if (k === 'calm') { const f = document.activeElement?.dataset?.k; buildMenu(); document.querySelector(`#mMain [data-k=${f}]`)?.focus(); }
    };
    show(); el.append(b);
  }
}
// ---------- career: the job list
function buildJobs() {
  const el = $('mJobs'); el.replaceChildren();
  JOBS.forEach((j, i) => {
    const b = document.createElement('button'), open = unlocked(career, i), n = career[j.id] || 0;
    b.className = 'chip' + (cfg.job === j.id ? ' sel' : ''); b.disabled = !open;
    b.setAttribute('aria-pressed', cfg.job === j.id);
    b.innerHTML = `<b>${i + 1}. ${tr(j.name)}</b><i>${SPECS[j.plane].name}</i><em aria-label="${tr(open ? n + ' of 3 stars' : 'locked')}">${open ? starRow(n) : tr('Finish a job first')}</em>`;
    b.onclick = () => { cfg.job = j.id; save(); buildJobs(); };
    el.append(b);
  });
  const j = JOBS.find(j => j.id === cfg.job), w = j.env, kt = Math.abs(Math.round(w.wind * KT));
  const sky = { clear: 'clear', overcast: 'overcast', rain: 'rain', fog: 'fog' }[w.weather], time = ['day', 'dusk', 'night', 'golden hour'][w.tod];
  $('mBrief').innerHTML = `${tr(j.brief)}<br><b>${SPECS[j.plane].name}</b> · ${tr(time)}, ${tr(sky)} · ${tr(kt ? kt + ' kt ' + (w.wind < 0 ? 'headwind' : 'tailwind') : 'no wind')}`;
  $('mStars').textContent = tr(`${stars(career)} of ${JOBS.length * 3} stars`);
}
function menuVis() {
  const job = cfg.mode === 'career';
  $('mCareerBox').hidden = !job; $('mPlaneBox').hidden = job; $('mEnvNote').hidden = !job && !(cfg.mode === 'school' && cfg.lesson === 'first');
  $('mLessonBox').hidden = cfg.mode !== 'school';
  $('mStartBox').hidden = cfg.mode !== 'free';
  $('mSandbox').hidden = cfg.start !== 'sandbox';
}
// ---------- damage inspector and black box
let showParts = false;
$('dmg').onclick = () => { showParts = !showParts; $('dmg').setAttribute('aria-pressed', showParts); inspector(); };
function inspector() {
  // damage is shown on the aircraft itself (see overlay), so only the switch is needed here
  const can = !replay && (xray || camera.value === 'cabin' || ac.dead || ac.stats.breaks > 0);
  if ($('dmg').hidden !== !can) $('dmg').hidden = !can;
}
const bbox = $('bbox'), bbChart = $('bbChart');
let bbCursor = null;
function drawBox() {
  const r = bbChart.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
  bbChart.width = Math.max(10, r.width * d); bbChart.height = Math.max(10, r.height * d);
  const c = bbChart.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
  drawCharts(c, r.width, r.height, box, bbCursor);
}
function openBox() {
  const g = box.grade();
  $('bbGrade').textContent = tr(g ? `Touchdown ${g.letter} (${g.score}) · ${g.fpm} fpm · ${g.g.toFixed(2)} g · ${g.bounces ? g.bounces + (g.bounces > 1 ? ' bounces' : ' bounce') + ', ' + g.height.toFixed(1) + ' m' : 'no bounce'}` : box.events.length ? box.events.map(e => e.label + ' ' + e.t.toFixed(1) + ' s').join(' · ') : 'No touchdown recorded');
  if (!menu.open) { keys.clear(); input.stick = input.keyStick = 0; }
  paused = true; sound.mute(true);
  bbox.showModal(); bbCursor = null; drawBox();
}
function closeBox() {
  bbox.close();
  if (!menu.open) { paused = false; sound.mute(!cfg.sound); }
}
$('bbOpen').onclick = openBox;
$('mBox').onclick = () => { openMenu(false); openBox(); };
$('bbClose').onclick = closeBox;
bbox.addEventListener('cancel', e => { e.preventDefault(); closeBox(); });
bbChart.addEventListener('pointerdown', e => { bbChart.setPointerCapture(e.pointerId); bbCursor = e.offsetX; drawBox(); });
bbChart.addEventListener('pointermove', e => { if (bbChart.hasPointerCapture(e.pointerId)) { bbCursor = e.offsetX; drawBox(); } });
window.addEventListener('resize', () => { if (bbox.open) drawBox(); });

function applyCfg() {
  $('frames').hidden=!cfg.fps;
  world.weather=env().weather;
  fx.maxP=[800,3000,6000][cfg.quality];fx.maxDebris=[100,350,700][cfg.quality];
  if(fx.p.length>fx.maxP) fx.p.length=fx.maxP;
  fx.trim();sound.configure(cfg);
  world.wind.speed = env().wind; world.wind.gust = env().gust;
  if (ac) { ac.assist = cfg.assist; ac.unlimitedFuel = cfg.fuel; }
  haptics.on = cfg.vibrate && canVibrate();
  document.body.classList.toggle('calm',cfg.calm);
  document.body.classList.toggle('digital',cfg.digital);
  map.hidden = !cfg.digital;
  if (ac && cfg.digital && !map._w) layout();
  fx.enabled = cfg.vfx;
  if (!cfg.vfx) fx.flashAmt = fx.shakeAmt = fx.foam.length = fx.p.length = fx.rings.length = fx.decals.length = 0;
  if (!cfg.cine) cineT = 0;
  sound.mute(paused || !cfg.sound);
}
function pageSelect(id){
  for(const el of document.querySelectorAll('#menu .page')) el.hidden=el.id!==id;
  for(const el of $('tabs').children) el.setAttribute('aria-pressed',el.dataset.page===id);
  $('menu').querySelector('.in').scrollTop=0;
  setPeek(id==='world');
}
// The World page shows its changes on the real scene: the menu shrinks, the aircraft moves
// into what is left, and rain and clouds keep moving while the flight itself stays paused.
let peek=false, skyTime=0;
const peekSide=()=>innerWidth>innerHeight;
function setPeek(on){
  peek=on; menu.classList.toggle('peek',on);
  layout(true);
}
for(const tab of $('tabs').children) tab.onclick=()=>pageSelect(tab.dataset.page);
function openMenu(show) {
  if (show===menu.open) return;
  if (show) {
    if(document.body.classList.contains('focus')) focusMode(false);
    showTools(false);
    keys.clear();
    touches.clear();
    input.stick=input.keyStick=0;
    buildMenu();
    menu.showModal();
    pageSelect('fly');
  } else {
    setPeek(false);
    menu.close();
    syncButtons();
    if(ac.dead || xray || camera.value==='cabin') warnPassengers();
  }
  paused=show; haptics.stop();
  sound.mute(paused || !cfg.sound);
}
menu.addEventListener('cancel',e=>{e.preventDefault();openMenu(false)});
menu.addEventListener('click',e=>{
  if(e.target===menu && e.clientY<menu.getBoundingClientRect().top) openMenu(false);
});
$('bMenu').addEventListener('click', () => openMenu(true));
$('mClose').addEventListener('click', () => openMenu(false));
$('mClean').addEventListener('click', () => { clearWorld(); openMenu(false); reset(); toast('WORLD REPAIRED', 'info', 3000); });
$('mFly').addEventListener('click', () => { openMenu(false); reset(); if(cfg.sound) sound.start(); });

// ---------- loop
$('warn').onclick=()=>{if(ac.dead) showResult()};
$('backDeck').onclick=()=>{
  document.body.classList.remove('report');
  $('result').className='';
  resultShown=false;
};
function showResult() {
  resultShown = true; report = showResult; onward = '';
  const st = ac.stats, lost = Math.round((1 - ac.mainMass / ac.totalMass) * 100);
  document.body.classList.add('report');
  $('trail').hidden = ac.ditched;
  $('resTitle').textContent = tr(ac.ditched ? (ac.waterEntry?.hard ? 'Water impact' : 'Water landing') : ac.exploded ? 'Destroyed' : 'What happened');
  // the reason first, then the few numbers that matter; the black box has the rest
  const facts = ac.ditched && ac.waterEntry
    ? [tr(`${Math.round(ac.waterEntry.speed * KT)} kt at entry`), `<span id="distance">${Math.round(ac.waterEntry.travel || 0)}</span> ${tr('m on the water')}`, tr(`${st.breaks} parts broken`)]
    : [tr(`${Math.round(st.impactIas * KT)} kt at impact`), `${Math.min(999, Math.round(st.maxG))} g`, tr(`${st.breaks} parts broken`), tr(`${lost}% torn off`)];
  const worst = !st.breaks ? [] : health(ac).filter(p => p.hp < 60).sort((a, b) => a.hp - b.hp).slice(0, 3);
  const third = mode?.result?.summary && mode.kind !== 'career' ? tr(mode.result.summary)
    : worst.length && lost < 40 ? tr('Worst:') + ' ' + worst.map(p => `${tr(p.name.toLowerCase())} ${tr(p.hp > 0 ? p.hp + '% intact' : 'destroyed')}`).join(', ') : '';
  $('resBody').innerHTML = `<span class="why">${tr(verdict(ac, box))}</span><span class="facts">${facts.join(', ')}</span>` + (third ? `<span class="facts">${third}</span>` : '');
  const s = rewinder.pick(ac.t - ac.deadT), back = s && Math.round(ac.t - ac.deadT - s.t);
  $('rewind').hidden = !s || s.t < 1;
  $('rewind').innerHTML = `${tr('Try again')}<i>${tr(back >= 1 ? back + ' s before' : 'from the start')}</i>`;
  $('again').textContent = tr('Restart');
  $('result').className = 'show bad crash' + (ac.ditched && !ac.waterEntry?.hard && st.breaks < 12 ? ' soft' : '');
}
function landedResult() {
  const g = box.grade(), n = g ? g.bounces : 0;
  resultShown = true; report = landedResult; onward = '';
  document.body.classList.add('report');
  $('resTitle').textContent = tr('Landed' + (g ? ' · grade ' + g.letter : ''));
  $('resBody').innerHTML = [[Math.round(ac.stats.touchdown * FPM), 'fpm touchdown'], [(g?.g ?? ac.stats.maxG).toFixed(1), 'G at touchdown'], [n, n === 1 ? 'bounce' : 'bounces'], [ac.stats.breaks, 'members failed']]
    .map(([v, label]) => `<span><b>${v}</b> ${tr(label)}</span>`).join('');
  $('result').className = 'show good';
  if (!ac.chimed && g && 'AB'.includes(g.letter)) { ac.chimed = true; sound.ui('chime', g.letter === 'A' ? 3 : 2); }
}
// Drawing, not physics, is what runs slow on phones: when frames take too long for a
// couple of seconds render fewer pixels; give them back once there is headroom.
let frameAvg = 0.016, slowFor = 0, fastFor = 0;
function adapt(raw) {
  if (raw > 0.25) return; // tab switch or stall, not a measure of drawing cost
  frameAvg += (raw - frameAvg) * 0.05;
  slowFor = frameAvg > .018 ? slowFor + raw : 0;
  fastFor = frameAvg < 0.0175 ? fastFor + raw : 0;
  const q = R.quality ?? 1;
  if (slowFor > .23 && q > 0.55) { R.quality = Math.max(.55,q-.15); R.resize(); slowFor = 0; }
  else if (fastFor > 6 && q < 1) { R.quality = Math.min(1, q + 0.15); R.resize(); fastFor = 0; }
}
const TICK = 6 * H;
const paint = dt => motion.render(ac,acc/TICK,()=>drawView(ac,dt));
function gauges(now = performance.now()) {
  if (document.body.classList.contains('focus')) return;
  // portrait: both gauges on one canvas; landscape: one at the foot of each rail
  const split = pfd2._w > 20;
  // (the digital horizon needs one wide screen, so it is only for portrait)
  if (split) { R.pfd(pctx, pfd._w, pfd._h, ac, 'speed'); R.pfd(pctx2, pfd2._w, pfd2._h, ac, 'height'); }
  else if (cfg.digital) R.digital(pctx, pfd._w, pfd._h, ac, now / 1000);
  else R.pfd(pctx, pfd._w, pfd._h, ac);
}
function frame(now) {
  requestAnimationFrame(frame);
  if(document.hidden){last=now;return;}
  const raw = (now - last) / 1000 || 0.016, dt = Math.max(0,Math.min(.15,raw)); last = now;
  if (!paused) adapt(raw); // a still picture keeps its sharpness and says little about flying
  if(cfg.fps && now>=(R.nextFPS??0)){
    $('frames').value=Math.round(1/frameAvg)+' FPS';
    R.nextFPS=now+250;
  }
  fx.density=R.quality??1;
  if(peek && !cfg.calm) skyTime+=dt;
  cam.ox=(cam.ox||0)+((peek && peekSide() ? (rail-menu.offsetWidth)/2 : 0)-(cam.ox||0))*(cfg.calm?1:-Math.expm1(-dt*8));
  if(replay){drawPlayback(dt);return}
  // input
  const ks = (keys.has('arrowdown') || keys.has('s') ? 1 : 0) - (keys.has('arrowup') || keys.has('w') ? 1 : 0);
  input.keyStick += clamp(ks - input.keyStick, -dt * 5, dt * 5);
  const kt = (keys.has('shift') || keys.has('=') || keys.has('pageup') ? 1 : 0) - (keys.has('control') || keys.has('-') || keys.has('pagedown') ? 1 : 0);
  if (kt && !paused) { ac.ctl.throttle = clamp(ac.ctl.throttle + kt * dt * 0.6, 0, 1); setThrottleUI(); }
  ac.ctl.stick = clamp(input.stick + input.keyStick, -1, 1);
  if (!input.stick) {
    const to = input.keyStick * (cfg.invert ? -1 : 1), at = cfg.calm ? to : to + (stickAt - to) * Math.exp(-dt * 16);
    setStickUI(Math.abs(at - to) < .004 ? to : at);
  }
  // time
  if (!paused && cfg.cine && cineT > 0) cineT -= dt;
  const target = paused ? 0 : slow ? 0.25 : cineT > 0 ? 0.22 : 1;
  timeScale += (target - timeScale) * Math.min(1, dt * (target < timeScale ? 14 : 2.5));
  if (paused) timeScale = 0;
  acc = Math.min(.2,acc + dt * timeScale);
  // Run controls, component updates and fire propagation on the same clock
  // across 30, 60 and 120 Hz screens. Six structural solves per 10 ms tick.
  const tick = TICK;
  const ticks = paused ? 0 : Math.min(12, Math.floor(acc / tick));
  const sdt = ticks * tick;
  acc -= sdt;
  for (let i = 0; i < ticks; i++) {
    if(i===ticks-1) motion.remember(ac);
    for (let j = 0; j < 6; j++) { ac.applyForces(H); sim.step(H); }
    world.time += tick;
    const wasDead=ac.dead;
    ac.update(tick);
    if (keeping) runOver(ac);
    if(ac.dead && !wasDead) {warnPassengers();haptics.impact(ac.V*KT,now);}
    fx.update(tick, ac.wind);
    stepRigs(ac,tick);
    updateRescue(ac);
    box.sample(ac);
    mode?.update(ac,tick,box);
    rewinder.sample(ac,mode,box);
    if(++sample%5===0) recorder.capture(ac);
    if(sample===5) $('replay').disabled=false;
  }
  if (ticks) {
    for (const m of ac.msgs) toast(m.text, m.kind); ac.msgs.length = 0;
    const snapped = ac.stats.breaks - felt; felt = ac.stats.breaks;
    if (snapped > 0) haptics.knock(snapped, now);
    if (ac.stall && ac.airborne && !ac.dead) haptics.stall(now);
    if (ac.stats.breaks - lastBreaks >= 3 && cineT <= 0 && ac.V > 12 && cfg.cine) cineT = 2.6;
    lastBreaks += (ac.stats.breaks - lastBreaks) * Math.min(1, sdt * 2);
    if (ac.dead && $('result').classList.contains('good')) {
      resultShown = false; $('result').classList.remove('show');
    }

    if (ac.touched) { ac.touched = false; const f = Math.round(ac.stats.touchdown * FPM); if (!ac.dead) haptics.touchdown(f, now); if (!ac.dead && ac.stats.breaks < 3 && f > -1500) toast(`Touchdown ${f} fpm · ${f > -200 ? 'smooth' : f > -500 ? 'firm' : 'hard'}`, f > -500 ? 'good' : 'warn'); }
    if (ac.airborne || Math.abs(ac.cvx)>1.5) {
      landedT=0;
      if ($('result').classList.contains('good')) {
        $('result').className=''; resultShown=false;
      }
    }
    if (!ac.dead && !ac.airborne && ac.stats.touchdown && Math.hypot(ac.cvx,ac.cvy) < 1.5 && !resultShown) {
      landedT += sdt;
      if (landedT > 1.2 && !mode) landedResult();
    }
  }
  if (cam.cyT) cam.cy = settle(cam.cy, cam.cyT, Math.min(1, dt * 4), 1);
  if (paused) fx.shakeAmt = fx.flashAmt = 0; // a frozen moment holds still
  paint(dt);
  if (now>=(R.nextGauge??0)) { R.nextGauge=now+30; gauges(now); }
  if (ac.dead && resultShown && !ac.ditched) {
    const cv = $('trail');
    if (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight) {
      cv.width = cv.clientWidth; cv.height = cv.clientHeight;
    }
    bounds = R.wreckMap(cv.getContext('2d'),cv.width,cv.height,ac,cam);
  }
  sound.frame(ac, fx.fireLevel + fx.gfires.length * 3, ac.t,cam,ac.xray,alarm);
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.15; syncButtons(); coach(); inspector();
    if (cfg.digital) R.map(mctx,map._w,map._h,ac);
    let best = null;
    for (const r of world.runways) { const d = ac.cx < r.x0 ? r.x0 - ac.cx : ac.cx > r.x1 ? ac.cx - r.x1 : 0; if (!best || d < best.d) best = { d, r, dir: ac.cx < r.x0 ? '→' : ac.cx > r.x1 ? '←' : '' }; }
    place = best.d ? best.r.name + ' ' + (best.d / 1000).toFixed(1) + ' KM ' + best.dir : (ac.airborne ? 'OVER ' : 'RUNWAY ') + best.r.name;
    $('wind').textContent = tr('WIND ' + (ac.wind.x < 0 ? '← ' : '→ ') + Math.abs(Math.round(ac.wind.x * KT)) + ' KT');
    $('info').textContent = tr(ac.dead && ac.strike && !ac.ditched ? Math.round(Math.abs(cam.x-ac.strike.x)) + ' M FROM IMPACT' : place + ' · FUEL ' + Math.round(100 * ac.fuel / ac.spec.mass.fuelMax) + '%');
    if (ac.waterEntry) {
      if (resultShown && $("distance")) $("distance").textContent=Math.round(ac.waterEntry.travel || 0);
      $('info').textContent = tr(Math.round(Math.abs(ac.cvx)* KT)+' KT · '+Math.round(ac.waterEntry.travel || 0)+' M ON WATER');
    }
    $('bSlow').classList.toggle('auto', cineT > 0 && !slow);
    // once everything has come to rest, say what happened, unless the player is busy looking
    if (document.body.dataset.phase === 'crash') {
      if (!crashAt) { crashAt = now; untouched = true; }
      else if (untouched && !resultShown && now - crashAt > 5000) { untouched = false; showResult(); }
    }
  }
}

applyCfg(); reset();
if (saved.recovered) toast('Settings restored from backup', 'warn', 4500);
requestAnimationFrame(t => { last = t; frame(t); });
window.__game = { R, warning, haptics, missing, tr, aftermath, career, get alarm() { return alarm; }, get recorder() { return recorder; }, get replay() { return replay; }, get viewHeight() { return R.viewHeight; }, get box() { return box; }, get mode() { return mode; }, health: () => health(ac), input, spawn: o => { custom = o; cfg.start = 'custom'; reset(); }, get ac() { return ac; }, get sim() { return sim; }, cfg, reset, cam, fx, world, openMenu, setZoom: v => { userZoom = v; }, pan: (x, y) => { panX = x; panY = y; } };
// Keep a copy of the game on the device, so it opens without a connection (see sw.js).
// The Android app serves the game from inside the package: no worker, no "visit online first".
const inApp = location.hostname === 'appassets.androidplatform.net';
if (inApp) document.querySelector('[data-help=offline]').closest('details').remove();
// Android's back key: close what is open, then pause into the menu. False means leave the game.
window.__back = () => {
  if (document.body.classList.contains('focus')) focusMode(false);
  else if (bbox.open) closeBox();
  else if (menu.open) return false;
  else if (replay) leaveReplay();
  else openMenu(true);
  return true;
};
// Sent to the background mid-flight: wait in the menu.
window.__pause = () => { if (!paused && !replay && !ac.dead) openMenu(true); };
if (!inApp && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol))
  addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), 1500));
// Background tab: no frames are drawn, so silence the engines and fire until it is back.
document.addEventListener('visibilitychange', () => {last=performance.now();haptics.stop();sound.hide(document.hidden)});
