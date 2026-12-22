import { airlift } from './airlift.js';
import {Foley} from './foley.js';
import {alarmTone} from './alarms.js';
// Synthesised sound: engine, wind, scraping metal, impacts and explosions. No audio files.
export class Sound {
  constructor() { this.listener={x:0,y:0};this.mix={};this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.hidden) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.threshold.value=-9;comp.ratio.value=18;comp.attack.value=.002;
    const ceiling=c.createWaveShaper();
    ceiling.curve=Float32Array.from({length:2049},(_,i)=>.96*Math.tanh(i/1024-1));
    comp.connect(ceiling).connect(c.destination);
    this.comp=comp;
    this.filter=c.createBiquadFilter();this.filter.frequency.value=18000;
    this.pan=c.createStereoPanner(); this.pan.connect(this.filter).connect(this.master);
    this.buses={};
    for(const id of ['engine','ambient','impacts','warnings']){
      const b=this.buses[id]=c.createGain();
      b.connect(id==='warnings'?this.master:id==='impacts'?this.filter:this.pan);
    }
    // Short, filtered first reflection from a nearby facade.
    this.echo=c.createDelay(.45);
    this.returnLevel=c.createGain();this.returnLevel.gain.value=0;
    const wall=c.createBiquadFilter();wall.frequency.value=2200;
    this.buses.impacts.connect(this.echo).connect(wall).connect(this.returnLevel).connect(this.filter);
    this.foley=new Foley(c,this.buses.impacts);
    this.configure(this.mix);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (type, freq, q, bus='ambient') => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.buses[bus]); s.start(); return { f, g }; };
    this.rescueMotor=loop('lowpass',155,.85);
    this.rotor=loop('bandpass',98,1.8);
    this.siren=c.createOscillator();
    this.sirenGain=c.createGain();this.sirenGain.gain.value=0;
    this.siren.connect(this.sirenGain).connect(this.buses.ambient);this.siren.start();
    this.wind = loop('lowpass', 500, 0.5);
    this.jet = loop('bandpass', 900, 0.8,'engine');
    this.rumble = loop('lowpass', 120, 0.7,'engine');
    this.scr = loop('bandpass', 2400, 2.5,'impacts');
    this.rain=loop('highpass',2600,.5);
    this.surf=loop('bandpass',640,.5);
    this.roll=loop('lowpass',95,.9);
    // small electric motor for the flaps, a deeper hydraulic one for the gear
    this.motor=c.createOscillator();this.motor.type='sawtooth';this.motor.frequency.value=180;
    const mf=c.createBiquadFilter();mf.type='bandpass';mf.frequency.value=520;mf.Q.value=1.2;
    this.motorG=c.createGain();this.motorG.gain.value=0;this.motor.connect(mf).connect(this.motorG).connect(this.buses.ambient);this.motor.start();
    // buttons and rewards go straight out, so they are heard while the menu pauses the rest
    this.panel=c.createGain();this.panel.connect(comp);
    this.rattle=loop('bandpass',170,3);
    this.crackle=loop('highpass',3400,.45);
    this.fireN = loop('lowpass', 420, 0.4);
    this.osc = c.createOscillator(); this.osc.type = 'sawtooth'; this.osc.frequency.value = 40;
    this.oscF = c.createBiquadFilter(); this.oscF.type = 'lowpass'; this.oscF.frequency.value = 400;
    this.oscG = c.createGain(); this.oscG.gain.value = 0;
    this.osc.connect(this.oscF); this.oscF.connect(this.oscG); this.oscG.connect(this.buses.engine); this.osc.start();
    this.beep = c.createOscillator(); this.beep.type = 'square'; this.beep.frequency.value = 520;
    this.beepG = c.createGain(); this.beepG.gain.value = 0; this.beep.connect(this.beepG); this.beepG.connect(this.buses.warnings); this.beep.start();
  }
  // a hidden tab stops the frame loop; stop the sound with it, iOS 'interrupted' included
  hide(h) { this.hidden = h; if (!this.ctx) return; if (h) this.ctx.suspend(); else if (this.ctx.state !== 'running') this.ctx.resume(); }
  mute(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  set(p, v, tc = 0.08) { p.setTargetAtTime(v, this.ctx.currentTime, tc); }
  configure(cfg) {
    this.mix=cfg;
    if(!this.ctx) return;
    for(const [key,b] of Object.entries(this.buses)) this.set(b.gain,(cfg[key]??100)/100);
    this.comp.threshold.value=cfg.quiet?-26:-9;
    this.foley.limit=[16,40,64][cfg.quality]??40;
  }
  ui(kind,n=3){
    if(!this.ctx || this.hidden || this.mix.sound===false) return;
    const c=this.ctx,t=c.currentTime+.005,vol=(this.mix.warnings??100)/100;
    const note=(at,f,to,len,g,type)=>{
      const o=c.createOscillator(),v=c.createGain();
      o.type=type;o.frequency.setValueAtTime(f,at);o.frequency.exponentialRampToValueAtTime(to,at+len);
      v.gain.setValueAtTime(0,at);v.gain.linearRampToValueAtTime(g*vol,at+.004);v.gain.exponentialRampToValueAtTime(.0001,at+len);
      o.connect(v).connect(this.panel);o.start(at);o.stop(at+len+.02);
    };
    if(kind==='click') note(t,1500,700,.035,.07,'triangle');
    else for(let i=0;i<Math.max(1,n);i++) note(t+.2+i*.16,[659,831,988][i%3],[659,831,988][i%3],.55,.13,'sine');
  }
  event(e,rate=1){ if(!this.muted) this.foley?.play(e,this.listener,rate); }
  clear(){ this.foley?.clear();this.setScrape(0); }
  frame(ac, fireLevel, t,cam,cabin=false,alarm='') {
    if (!this.ctx) return;
    const type = ac.spec.engine.type;
    let n = 0, cnt = 0;
    for (const e of ac.engines) { n += e.n; cnt++; }
    n /= cnt || 1;
    this.listener=cam;
    let distance=70;
    for(const o of ac.world.obst){
      if(!o.parts || o.x1<cam.x-distance || o.x0>cam.x+distance) continue;
      distance=Math.min(distance,Math.hypot(Math.max(o.x0-cam.x,cam.x-o.x1,0),Math.max(0,cam.y-o.y1)));
    }
    this.set(this.echo.delayTime,.014+distance*2/343);
    this.set(this.returnLevel.gain,(1-distance/70)*.19);
    const rescue=ac.rescue,time=rescue?t-ac.evacStart:0;
    const vehicle=rescue && !ac.ditched?Math.min(1,time/2,Math.max(0,(10-time)/3)):0;
    this.set(this.rescueMotor.g.gain,.17*vehicle);
    this.set(this.siren.frequency,670+170*Math.sin(time*4.2));
    this.set(this.sirenGain.gain,vehicle*.014);
    const helicopter=rescue && rescue.order.length?Math.max(0,Math.min(1,time/7,(airlift(ac).arrival+15-time)/6)):0;
    this.set(this.rotor.g.gain,helicopter*(.09+.08*Math.sin(time*76)),.008);
    const dx=ac.cx-cam.x,d=Math.hypot(dx,ac.cy-cam.y);
    this.set(this.pan.pan,Math.tanh(dx/45));
    this.set(this.filter.frequency,cabin?(ac.breachT!=null?5800:1450):18000/(1+d/150));
    const relative=(dx*ac.cvx+(ac.cy-cam.y)*ac.cvy)/Math.max(1,d);
    const doppler=343/(343+(cam.stationary?Math.max(-100,Math.min(100,relative)):0));
    this.set(this.rain.g.gain,ac.world.weather==='rain'?.064:0);
    this.set(this.surf.g.gain,ac.ditched?.055+Math.min(.21,Math.abs(ac.cvx)*.008):0);
    this.set(this.rattle.g.gain,ac.stall?.14:Math.min(.08,(ac.fx.scrapeLvl||0)*.12));
    const far = (ac.dead ? .5 : 1)/(1+d/100);
    if (type === 'prop') {
      this.set(this.osc.frequency, (28+n*70)*doppler); this.set(this.oscF.frequency, 250 + n * 900); this.set(this.oscG.gain, n > 0.03 ? (0.1 + n * 0.22) * far : 0);
      this.set(this.jet.g.gain, 0); this.set(this.rumble.g.gain, n * 0.15 * far);
    } else {
      this.set(this.osc.frequency, (60+n*240)*doppler); this.set(this.oscF.frequency, 900); this.set(this.oscG.gain, n * 0.025 * far);
      this.set(this.jet.f.frequency, (500+n*2600)*doppler); this.set(this.jet.g.gain, n * n * 0.28 * far + (n > 0.05 ? 0.03*far : 0));
      this.set(this.rumble.g.gain, n * 0.4 * far);
    }
    // moving parts: heard while the position is actually changing
    const at=this.ctx.currentTime,gear=ac.gearPos??0,flap=ac.flap??0;
    if(this.lastAc===ac && !ac.dead){
      if(Math.abs(gear-this.lastGear)>1e-4){this.motorKind='gear';this.motorUntil=at+.12;}
      else if(Math.abs(flap-this.lastFlap)>1e-4){this.motorKind='flap';this.motorUntil=at+.12;}
    }
    this.lastAc=ac;this.lastGear=gear;this.lastFlap=flap;
    this.set(this.motor.frequency,this.motorKind==='gear'?112:205);
    this.set(this.motorG.gain,at<(this.motorUntil??0)?(this.motorKind==='gear'?.075:.05)*far:0,.04);
    const wheels=ac.gears.some(g=>!g.broken&&g.wheel.contact),run=wheels?Math.min(1,Math.abs(ac.cvx)/65):0;
    this.set(this.roll.f.frequency,70+run*110);this.set(this.roll.g.gain,run*.5*far);
    const v = Math.min(1, (ac.dead?Math.hypot(ac.cvx,ac.cvy):ac.V) / 180);
    this.set(this.wind.f.frequency, 250 + v * 1600); this.set(this.wind.g.gain, v * v * 0.45 * far + (ac.stall ? 0.12 : 0));
    const flame=Math.min(.5,fireLevel*.05*far);
    this.set(this.fireN.g.gain,flame);
    this.set(this.crackle.g.gain,flame*.12*Math.pow(Math.max(0,Math.sin(t*29)*Math.cos(t*19)),3),.018);
    // cockpit warnings keep real time, whatever the slow motion
    const now=this.ctx.currentTime;
    if(alarm!==this.alarm){this.alarm=alarm;this.alarmAt=now;}
    const tone=alarmTone(alarm.split('|')[0],now-this.alarmAt);
    if(tone.type && this.beep.type!==tone.type) this.beep.type=tone.type;
    if(tone.f) this.set(this.beep.frequency,tone.f,.004);
    this.set(this.beepG.gain,tone.g,tone.soft?.09:.004);
  }
  setScrape(k) { if (this.ctx) this.set(this.scr.g.gain, Math.min(0.5, k * 0.5), 0.03); }
}
