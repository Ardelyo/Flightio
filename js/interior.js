import { clamp, hash } from './util.js';
// What is behind the skin. Everything is placed in the aircraft's own metres (x forward, y down
// from the datum), so it runs on from bay to bay and bends with the bay it is in.
const SKY = [['#5fa6dc', '#c6e4f5'], ['#7c5a86', '#f0a672'], ['#070d1c', '#1b2a48']];
const near = (x, a, r = .63) => Math.abs(x - a) < r;

const harmOf = (bay, wreck) => clamp((wreck ? .45 : 0) + (bay.crumple || 0) * 2.5 + (bay.soot || 0) * .5, 0, 1);
// The still part of a bay is kept as a picture at a few sizes; close up it is drawn as it is.
const kept = new WeakMap();
export function drawBayInside(c, bay, a, px, wreck) {
  if (px > 130 || typeof document === 'undefined') paintInterior(c, bay, a, px, wreck);
  else {
    const size = px > 65 ? 130 : px > 33 ? 65 : 33, harm = harmOf(bay, wreck);
    const key = [size, +wreck, harm * 6 | 0, bay.soot * 8 | 0, a.world?.tod, +!!a.dead, +(!a.airborne || a.gearPos > .5)].join();
    const ys = bay.n.map(n => n.ly), top = -Math.max(...ys) - .4, high = Math.max(...ys) - Math.min(...ys) + .8, x = bay.x0 - .1, wide = bay.x1 - bay.x0 + .2;
    let k = kept.get(bay);
    if (k?.key !== key) {
      const cv = k?.cv || document.createElement('canvas'); cv.width = Math.ceil(wide * size); cv.height = Math.ceil(high * size);
      const b = cv.getContext('2d'); b.scale(cv.width / wide, cv.height / high); b.translate(-x, -top); paintInterior(b, bay, a, size, wreck);
      kept.set(bay, k = { key, cv });
    }
    c.drawImage(k.cv, x, top, wide, high);
  }
  if (px > 16) loose(c, bay, a, harmOf(bay, wreck));
}
// what swings: the service unit on its wires, torn cable ends
function loose(c, bay, a, harm) {
  if (harm <= .3) return;
  const x0 = bay.x0, w = bay.x1 - x0, k = bay.i + bay.row * 40, lo = -Math.max(bay.n[2].ly, bay.n[3].ly) - .4;
  const line = (col, lw, ax, ay, bx, by) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); };
  if (harm > .55 && bay.win) { // service unit hanging by its wires
    const sw = .03 * Math.sin(a.t * 2 + k); line('#c9863f', .014, x0 + .3, -1.35, x0 + .34 + sw, -1.05); line('#3f6f8f', .014, x0 + .5, -1.35, x0 + .5 + sw, -.98);
    c.save(); c.translate(x0 + .42 + sw, -1.0); c.rotate(.35); c.fillStyle = '#cdd6d9'; c.fillRect(-.2, -.03, .4, .06); c.restore();
  }
  for (let i = 0; i < 3; i++) { const x = x0 + w * (.2 + .3 * i), y = lo + .5 + hash(k + i) * .3, sw = .05 * Math.sin(a.t * 2.3 + i + k); c.strokeStyle = ['#c9863f', '#5f8fa8', '#23292d'][i]; c.lineWidth = .02; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + .1, y + .3, x - .1 + sw, y + .5, x + .06 + sw, y + .55 + hash(k * 3 + i) * .4); c.stroke(); }
  }

// c: context already in aircraft metres and clipped to the bay. px: screen pixels per metre.
export function paintInterior(c, bay, a, px, wreck) {
  const id = a.spec.id, x0 = bay.x0, x1 = bay.x1, w = x1 - x0, k = bay.i + bay.row * 40;
  const lo = -Math.max(bay.n[2].ly, bay.n[3].ly) - .4, hi = -Math.min(bay.n[0].ly, bay.n[1].ly) + .4;
  const fine = px > 22, r = (col, x, y, ww, h) => { c.fillStyle = col; c.fillRect(x, y, ww, h); };
  const rr = (col, x, y, ww, h, q) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, ww, h, q); c.fill(); };
  const line = (col, lw, ...p) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const shade = (y0, y1, ...cols) => { const g = c.createLinearGradient(0, y0, 0, y1); cols.forEach((q, i) => g.addColorStop(i / (cols.length - 1), q)); return g; };
  const harm = harmOf(bay, wreck);
  const tod = a.world?.tod ?? 0, sky = SKY[tod] || SKY[0];

  // ---- bare structure: primed skin, frames with lightening holes, stringers and wiring
  const structure = (y0 = lo, y1 = hi) => {
    r(shade(y0, y1, '#5d6b4c', '#77865f', '#485540'), x0 - .1, y0, w + .2, y1 - y0);
    for (let y = Math.ceil(y0 / .3) * .3; y < y1; y += .3) { r('#3c4835', x0 - .1, y, w + .2, .035); r('#93a279', x0 - .1, y - .012, w + .2, .014); }
    for (const x of [x0, (x0 + x1) / 2]) {
      r('#3f4b38', x - .05, y0, .12, y1 - y0); r('#9aa980', x - .05, y0, .025, y1 - y0);
      if (fine) for (let y = Math.ceil(y0 / .26) * .26; y < y1; y += .26) { c.fillStyle = '#28311f'; c.beginPath(); c.ellipse(x + .02, y, .022, .055, 0, 0, 7); c.fill(); }
    }
  };
  const loom = y => { for (const [i, col] of ['#c9863f', '#3f6f8f', '#b5402f'].entries()) { c.strokeStyle = col; c.lineWidth = .018; c.beginPath(); c.moveTo(x0 - .1, y + i * .028); c.quadraticCurveTo((x0 + x1) / 2, y + .05 + i * .03, x1 + .1, y + i * .028); c.stroke(); } };
  // quilted blanket that lies behind every lining panel
  const blanket = (x, y, ww, h) => {
    r(shade(y, y + h, '#bfb48a', '#8f8259'), x, y, ww, h);
    c.strokeStyle = 'rgba(92,74,32,.4)'; c.lineWidth = .012; c.beginPath();
    for (let q = y + .14; q < y + h; q += .18) { c.moveTo(x, q); c.lineTo(x + ww, q); }
    for (let q = x + .15; q < x + ww; q += .2) { c.moveTo(q, y); c.lineTo(q, y + h); } c.stroke();
  };

  if (id === 'meridian') {
    const fl = .55, xm = bay.lx, door = near(xm, 11.9) || near(xm, -13.4);
    if (bay.row === 0) { // ---- under the floor
      structure(fl, hi);
      if (bay.sub === 'hold') {
        r('#aeb7b4', x0 - .1, fl + .16, w + .2, .92); r('rgba(20,32,38,.3)', x0 - .1, fl + .16, w + .2, .07);
        for (let i = 0; i < 2; i++) {
          const bx = x0 + .05 + i * w * .5, bw = w * .44, tilt = harm * (hash(k * 3 + i) - .5) * .5;
          c.save(); c.translate(bx + bw / 2, fl + 1.02); c.rotate(tilt);
          if ((bay.i >> 1) % 3 === 1) { // a baggage container
            rr('#c4ccd0', -bw / 2, -.8, bw, .8, .03); r('#8e999e', -bw / 2, -.8, bw, .04); r('#8e999e', -.012, -.8, .024, .8); r('#3a6ea5', -bw / 2 + .05, -.66, bw * .34, .1);
          } else { // stacked bags
            const col = ['#617ca2', '#a3724b', '#3d4a56', '#a33b3b', '#4f7a63', '#c2a04a'];
            for (let j = 0; j < 3; j++) {
              const hh = .2 + hash(k + i * 7 + j) * .09, yy = -.02 - j * .26 - hh, in_ = hash(k * 5 + j + i) * .08;
              rr(col[(k * 2 + i * 3 + j) % 6], -bw / 2 + in_, yy, bw - in_ * 2, hh, .04);
              r('rgba(0,0,0,.28)', -bw * .2, yy, .035, hh); r('rgba(0,0,0,.28)', bw * .16, yy, .035, hh); r('rgba(255,255,255,.22)', -bw / 2 + in_ + .03, yy + .02, bw - in_ * 2 - .06, .02);
              if (fine) r('#f2eee2', bw * .02, yy + hh * .35, .06, .08);
            }
          }
          c.restore();
        }
        if (fine && !harm) { c.strokeStyle = 'rgba(232,170,60,.55)'; c.lineWidth = .014; c.beginPath(); for (let q = -1; q < 6; q++) { c.moveTo(x0 + q * .25, fl + .2); c.lineTo(x0 + q * .25 + .8, fl + 1.02); c.moveTo(x0 + q * .25 + .8, fl + .2); c.lineTo(x0 + q * .25, fl + 1.02); } c.stroke(); }
        r('#59636a', x0 - .1, fl + 1.03, w + .2, .05);
      } else loom(fl + .5);
      r('#6d7880', x0 - .1, fl, w + .2, .05); r('#c2cbcf', x0 - .1, fl + .05, w + .2, .02);
      for (const x of [x0 + .1, x0 + w * .55]) line('#87929a', .035, x, fl + .07, x + .16, fl + .17); // floor beam struts
      loom(fl + .1);
    } else if (xm < -14.2) { // ---- behind the pressure bulkhead
      structure();
      if (xm > -15.6) { c.fillStyle = '#c0c9bb'; c.beginPath(); c.moveTo(-14.6, -3); c.quadraticCurveTo(-15.5, -.6, -14.6, 2); c.lineTo(-14.4, 2); c.quadraticCurveTo(-15.25, -.6, -14.4, -3); c.fill(); }
      loom(-1.35); line('#d7dcdf', .02, x0 - .1, -1.05, x1 + .1, -1.05); line('#d7dcdf', .02, x0 - .1, -.98, x1 + .1, -.98);
      if (xm < -17.4) { rr('#8d979d', -19.2, -1.5, 1.5, .5, .1); r('#5b656b', -18.7, -1.5, .05, .5); r('#c25a35', -18.2, -1.5, .06, .5); }
    } else {
      const deck = bay.sub === 'cockpit', top = -1.98;
      r(deck ? shade(-2, fl, '#4a5863', '#35424c', '#232d35') : shade(-2, fl, '#b9c6cb', '#93a4ac', '#6f828c'), x0 - .1, lo, w + .2, hi - lo);
      if (!deck) { r('#4d6070', x0 - .1, .12, w + .2, .43); r('#d5dde0', x0 - .1, .1, w + .2, .025); }
      // lining panels lost: the blanket, then the frames, show
      if (harm > .25) for (let i = 0; i < 2; i++) if (hash(k * 7 + i) < harm) { const px0 = x0 + i * w / 2; blanket(px0, -1.5, w / 2, 2.05); if (hash(k * 11 + i) < harm * .7) { r('#66744f', px0 + .12, -1.2 + hash(k) * .4, w * .3, .7); r('#3f4b38', px0 + .3, -1.2 + hash(k) * .4, .07, .7); } }
      if (deck) flightDeck(); else if (door) entrance(); else if (bay.win) cabin();
      r('#26364a', x0 - .1, fl - .05, w + .2, .06); r('#3f556d', x0 - .1, fl - .05, w + .2, .014);
      if (fine && !deck) for (let x = Math.ceil(x0 / .25) * .25; x < x1; x += .25) r(a.dead ? '#8dffb0' : '#6f8296', x, fl - .035, .05, .016); // floor path lighting
    }
    function cabin() {
      r('rgba(25,45,58,.35)', x0 - .008, -1.5, .016, 1.62); // panel joint
      for (const [i, u] of [.25, .75].entries()) {
        const x = x0 + w * u, y = -.52;
        rr('rgba(38,58,70,.35)', x - .2, y - .29, .4, .6, .16); rr('#e4eaec', x - .19, y - .3, .38, .58, .15); rr('#8c9ba3', x - .145, y - .245, .29, .47, .12);
        c.save(); c.beginPath(); c.roundRect(x - .13, y - .23, .26, .44, .11); c.clip();
        r(shade(y - .23, y + .21, ...sky), x - .13, y - .23, .26, .44);
        if (tod === 0) { r('rgba(255,255,255,.55)', x - .13 + hash(k + i) * .1, y + .04, .16, .03); }
        const blind = [0, 0, .14, .3, .44][hash(k * 2 + i * 5) * 5 | 0];
        if (blind) { r('#d9dfdf', x - .13, y - .23, .26, blind); r('#a3afb3', x - .13, y - .25 + blind, .26, .02); r('#7c8a90', x - .04, y - .275 + blind, .08, .015); }
        c.restore();
        if (tod < 2) { c.fillStyle = 'rgba(255,246,214,.12)'; c.beginPath(); c.moveTo(x - .12, y - .2); c.lineTo(x + .12, y - .2); c.lineTo(x + .5, fl); c.lineTo(x + .1, fl); c.fill(); }
      }
      // ceiling, cove light, lockers and the service unit over the row
      r('#e6ecee', x0 - .1, lo, w + .2, -1.86 - lo); r(harm > .5 ? '#49565c' : tod === 2 ? '#bcd3ff' : '#fff3d2', x0 - .1, -1.88, w + .2, .035);
      const open = harm > .2 && hash(k * 13) < harm;
      rr('rgba(20,36,46,.28)', x0 + .02, -1.4, w - .04, .07, .03);
      rr(open ? '#33434d' : shade(-1.84, -1.36, '#f4f7f8', '#dbe2e5', '#b5c1c7'), x0 + .015, -1.84, w - .03, .48, [.03, .03, .1, .1]);
      if (open) {
        for (let j = 0; j < 3; j++) rr(['#7a4b2a', '#3f6a8f', '#a33b3b', '#59626a'][(k + j) % 4], x0 + .1 + j * .36, -1.62 + hash(k + j) * .05, .3, .2, .04);
        c.save(); c.translate(x0 + .06, -1.82); c.rotate(-.12 - hash(k) * .3); rr('#dfe6e8', 0, -.05, w * .9, .06, .02); c.restore();
      } else { r('#9fadb4', x0 + w / 2 - .006, -1.83, .012, .44); for (const u of [.27, .77]) { rr('#8796a0', x0 + w * u - .07, -1.45, .14, .035, .015); } r('rgba(255,255,255,.7)', x0 + .05, -1.8, w - .1, .02); }
      rr('#cdd6d9', x0 + .16, -1.37, w - .32, .055, .02);
      if (fine) {
        for (const u of [.3, .36, .42]) { c.fillStyle = '#6f7e86'; c.beginPath(); c.arc(x0 + w * u, -1.335, .016, 0, 7); c.fill(); }
        r(harm > .5 ? '#5b666c' : '#ffd98a', x0 + w * .52, -1.352, .08, .03); r(a.dead || !a.airborne || a.gearPos > .5 ? '#ffb13d' : '#80909a', x0 + w * .66, -1.352, .09, .03);
        c.fillStyle = '#4c5d68'; c.font = '700 .09px Panel'; c.textAlign = 'center'; c.fillText(String(13 - Math.round((bay.i % 20)) + 10), x0 + w * .62, -1.405);
      }
    }
    function entrance() {
      const x = near(xm, 11.9) ? 11.9 : -13.4;
      rr('#77888f', x - .47, -1.5, .94, 2.05, .12); rr(shade(-1.45, fl, '#dfe6e8', '#b7c3c8'), x - .42, -1.45, .84, 2, .1);
      rr('#5c6c75', x - .13, -.75, .26, .34, .1); rr(sky[1], x - .1, -.72, .2, .28, .08);
      rr('#7f8d94', x - .24, -.2, .48, .09, .04); rr('#c0392b', x + .05, -.18, .17, .05, .02); rr('#aab7bd', x - .36, .1, .72, .36, .05); // handle and slide pack
      rr('#1d7a45', x - .2, -1.7, .4, .15, .03); if (fine) { c.fillStyle = '#eafff0'; c.font = '700 .12px Panel'; c.textAlign = 'center'; c.fillText('EXIT', x, -1.58); }
    }
    function flightDeck() {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) r('#141b21', 12.75 + i * .1, -.95 + j * .12, .05, .05); // breaker panel
      rr('#19222a', 13.1, -1.72, 1.4, .26, .05);
      if (fine) for (let i = 0; i < 11; i++) { r(['#ffb13d', '#6ce1c3', '#dce6ea', '#6ce1c3'][i % 4], 13.18 + i * .12, -1.63, .045, .03); r('#58666f', 13.18 + i * .12, -1.57, .045, .05); }
      c.fillStyle = shade(-.9, 0, ...sky); c.beginPath(); c.moveTo(13.45, -.12); c.lineTo(13.45, -.78); c.lineTo(16, -.6); c.lineTo(16, -.1); c.fill(); // side windows
      for (const x of [13.45, 14.35, 15.3]) r('#28333c', x - .03, -.8, .06, .72);
      c.fillStyle = '#1a232b'; c.beginPath(); c.moveTo(14.75, -.12); c.lineTo(15.6, -.18); c.lineTo(15.6, .6); c.lineTo(14.95, .6); c.lineTo(14.8, .1); c.fill();
      rr('#0b1a22', 14.78, -.08, .5, .24, .03); r('#2f86c4', 14.8, -.06, .2, .1); r('#8a5a32', 14.8, .04, .2, .1); r('#0f2b22', 15.03, -.06, .22, .2);
      line('#6ce1c3', .014, 15.05, .1, 15.1, .02, 15.16, .06, 15.23, -.03); r('#ffb13d', 14.88, .2, .05, .03); r('#6ce1c3', 14.96, .2, .05, .03);
      line('#39464f', .05, 14.55, .5, 14.62, .05); rr('#59676f', 14.52, -.02, .2, .06, .03); // control column
      r('#2c3942', 14.05, .3, .42, .25); line('#aab6bc', .03, 14.2, .3, 14.28, .1); rr('#dfe5e7', 14.24, .05, .1, .06, .02); // thrust levers
    }
  } else {
    // ---- the small aircraft
    structure();
    const finch = id === 'finch', [cb, cf] = a.spec.canopy, sill = finch ? .45 : .6, seats = finch ? [-.2] : [.9, 2.3];
    if (bay.sub === 'cockpit') {
      r(shade(-1.4, -sill, ...sky), x0 - .1, lo, w + .2, -sill - lo); r('rgba(255,255,255,.14)', x0 - .1, -sill - .5, w + .2, .1);
      r(shade(-sill, .7, finch ? '#66737c' : '#46515a', finch ? '#46525b' : '#2b343b', '#232b31'), x0 - .1, -sill, w + .2, hi + sill);
      r('#1c2329', x0 - .1, -sill - .035, w + .2, .07); r('#8c9aa2', x0 - .1, -sill - .035, w + .2, .012);
      // stitched side trim, armrest and the shoulder harness reel
      rr('rgba(255,255,255,.07)', x0 + .03, -sill + .09, w - .06, .34, .04); rr('rgba(0,0,0,.18)', x0 + .03, -sill + .47, w - .06, .3, .04);
      if (fine) for (let x = x0 + .07; x < x1 - .05; x += .06) r('rgba(255,255,255,.2)', x, -sill + .11, .03, .008);
      for (const s of seats) { r('#1b2227', s - .42, -sill + .3, .72, .045); line('#c9a23c', .03, s - .3, -sill - .06, s - .22, -sill + .22); rr('#aab6bc', s - .33, -sill - .1, .07, .06, .02); }
      if (finch) { rr('#c0392b', -1.2, .12, .11, .34, .04); r('#20272c', -1.17, .08, .05, .05); }
      if (harm > .3) blanket(x0 + .08, -sill + .1, w * .6, .5);
      for (const s of seats) {
        const d = s + (finch ? .62 : .72); // instrument panel facing each seat
        c.fillStyle = '#171d22'; c.beginPath(); c.moveTo(d - .1, -sill - .1); c.quadraticCurveTo(d + .12, -sill - .19, d + .36, -sill - .02); c.lineTo(d + .3, .12); c.lineTo(d + .06, .12); c.fill();
        r('#39444c', d - .06, -sill - .02, .045, .5);
        for (let j = 0; j < 3; j++) { c.fillStyle = '#dfe7ea'; c.beginPath(); c.ellipse(d - .035, -sill + .07 + j * .15, .022, .055, 0, 0, 7); c.fill(); c.fillStyle = '#0c1216'; c.beginPath(); c.ellipse(d - .035, -sill + .07 + j * .15, .016, .043, 0, 0, 7); c.fill(); r(harm > .5 ? '#39444c' : ['#6ce1c3', '#ffb13d', '#ff7a4d'][j], d - .042, -sill + .055 + j * .15, .014, .03); }
        line('#4c5860', .035, s + .42, .5, s + .46, .02); rr('#161b20', s + .43, -.08, .07, .13, .03); // stick
        rr('#39444c', s + .1, -.08, .34, .06, .02); line('#aab6bc', .02, s + .28, -.08, s + .34, -.2); c.fillStyle = finch ? '#c0392b' : '#1b2126'; c.beginPath(); c.arc(s + .34, -.21, .035, 0, 7); c.fill(); // throttle
        line('#8c979d', .022, d + .02, .42, d + .1, .3); r('#a9b4ba', d + .06, .24, .1, .03); // pedals
        rr('#59666e', s - .3, .02, .24, .2, .02); r('#e7e2d0', s - .27, -.03, .15, .09); // map pocket
      }
    } else if (bay.x0 >= cf - .3) {
      if (finch) { // firewall, flat four, exhaust and mounts
        r('#b9c2c6', cf + .02, lo, .05, hi - lo); line('#d2d8da', .03, cf + .05, -.3, cf + .5, -.06); line('#d2d8da', .03, cf + .05, .4, cf + .5, .16);
        rr(shade(-.3, .36, '#5d666c', '#a3adb2', '#3b4348'), cf + .38, -.2, .92, .46, .08);
        for (let i = 0; i < 2; i++) { const x = cf + .48 + i * .4; rr('#7d888e', x, -.28, .3, .3, .03); for (let j = 0; j < 6; j++) r('#3a4247', x, -.26 + j * .045, .3, .016); r('#c25a35', x + .1, -.33, .1, .05); }
        line('#8a5a3c', .07, cf + .6, .28, cf + 1.0, .36, cf + .55, .52); line('#e0762f', .016, cf + .3, -.36, cf + .6, -.32, cf + 1.1, -.3); rr('#e3b23c', cf + .14, -.42, .2, .16, .03);
      } else { r('#39444c', x0 - .1, .18, w + .2, .05); for (let i = 0; i < 3; i++) { const x = cf + .12 + i * .42; rr(['#1c2429', '#59666e', '#2c3942'][i], x, -.12, .34, .3, .02); if (fine) for (let j = 0; j < 4; j++) r('#93a1a8', x + .04, -.08 + j * .06, .2, .018); r('#6ce1c3', x + .27, -.07, .03, .02); } loom(-.22); }
    } else if (!finch && x1 < -1.2) { // turbofan: fan, compressor, burner, turbine, jet pipe
      const y = -.12, H = .46, g = shade(y - H, y + H, '#4d565c', '#c0c8cc', '#5c666c', '#2f373c');
      r(g, -4.4, y - H, 3.2, H * 2); r('#20272b', -1.32, y - H, .1, H * 2);
      for (let i = 0; i < 5; i++) { r('rgba(20,28,33,.55)', -1.55 - i * .2, y - H, .035, H * 2); }
      r('#b56a3c', -3.1, y - H * .8, .5, H * 1.6); r('#e09a4f', -3.0, y - .12, .3, .08);
      r('#6b4b3a', -4.3, y - H * .75, 1.0, H * 1.5); r('#3a2c25', -3.7, y - H * .75, .04, H * 1.5);
      if (fine) { line('#d7dcdf', .02, -1.6, y + H * .7, -2.5, y + H * .8, -3.1, y + H * .6); line('#c9863f', .02, -1.5, y - H * .6, -2.8, y - H * .7); }
    } else if (!finch) { rr(shade(-.4, .5, '#8f9a9f', '#c3ccd0', '#6f7b81'), -1.15, -.42, 1.35, .8, .12); r('#59656b', -.5, -.42, .03, .8); r('#c0392b', -.3, -.48, .16, .07); loom(.45); }
    if (bay.x1 <= cb + .1) {
      loom(-.3); line('#dfe4e6', .014, x0 - .1, .02, x1 + .1, .02); line('#dfe4e6', .014, x0 - .1, .07, x1 + .1, .07); // control cables
      if (finch) { rr('#d9692f', -2.15, -.02, .26, .16, .02); rr('#2d3439', -1.8, .08, .22, .2, .02); }
    }
  }
  if (wreck) { r(shade(lo, hi, 'rgba(18,16,14,.5)', 'rgba(18,16,14,.16)', 'rgba(18,16,14,.42)'), x0 - .2, lo, w + .4, hi - lo); } // no power, dust and shadow
  if (bay.soot > .05) { r(`rgba(14,11,9,${Math.min(.82, bay.soot * .85)})`, x0 - .2, lo, w + .4, hi - lo); }
}
