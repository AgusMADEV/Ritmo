"use strict";
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), x = s % 60; return m + ':' + String(x).padStart(2, '0'); };
// Tiempos con los dos puntos en su propio span (el estilo cristal los dibuja como dos puntos redondos)
const tm = s => String(s).replace(/:/g, '<span class="col">:</span>');
const setT = (el, s, extra = '') => { const k = s + '|' + extra; if (el._t !== k) { el._t = k; el.innerHTML = tm(s) + (extra ? `<span class="extra">${extra}</span>` : ''); } };
const parse = v => { v = String(v).trim(); if (!v) return 0; if (v.includes(':')) { const [m, s] = v.split(':'); return Math.max(0, (parseInt(m) || 0) * 60 + (parseInt(s) || 0)); } return Math.max(0, parseInt(v) || 0); };
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const clone = o => JSON.parse(JSON.stringify(o));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.65,0,.35,1)';

const PRESETS = {
  'Circuito HIIT': { prep: 10, rounds: 3, rrest: 60, ex: [{ n: 'Sentadillas', w: 40, r: 20 }, { n: 'Flexiones', w: 40, r: 20 }, { n: 'Zancadas', w: 40, r: 20 }, { n: 'Plancha', w: 40, r: 20 }] },
  'Tabata': { prep: 10, rounds: 8, rrest: 0, ex: [{ n: 'Burpees', w: 20, r: 10 }] },
  'EMOM 10': { prep: 10, rounds: 10, rrest: 0, ex: [{ n: 'Cada minuto', w: 60, r: 0 }] },
  'Fuerza 5×5': { prep: 10, rounds: 5, rrest: 0, ex: [{ n: 'Sentadilla', m: 'r', reps: 5, w: 45, r: 120 }, { n: 'Press banca', m: 'r', reps: 5, w: 45, r: 120 }] },
  'Mixto': { prep: 10, rounds: 3, rrest: 60, ex: [{ n: 'Dominadas', m: 'r', reps: 8, w: 40, r: 30 }, { n: 'Comba', w: 60, r: 20 }, { n: 'Fondos', m: 'r', reps: 12, w: 40, r: 30 }, { n: 'Plancha', w: 45, r: 15 }] },
};
let R = store.get('crono.current', null) || clone(PRESETS['Circuito HIIT']);
if (!R.name) R.name = 'Circuito HIIT';
let saved = store.get('crono.saved', []).map((x, i) => x.id ? x : { ...x, id: 'r' + Date.now().toString(36) + i }), colR = null;
const byName = (a, b) => a.name.localeCompare(b.name, 'es');
async function putRoutine(x) { const { id, ...body } = x; if (colR) { try { await colR.doc(id).set(body); return; } catch {} } store.set('crono.saved', saved); }
async function dropRoutine(id) { if (colR) { try { await colR.doc(id).delete(); return; } catch {} } store.set('crono.saved', saved); }

/* ---------- Preferencias ---------- */
const prefs = { beep: true, voice: true, vibe: true, ...store.get('ritmo.prefs', {}) };
prefs.sysfs ??= false; // pantalla completa del sistema: opcional (su cambio de tamaño no se puede animar)
delete prefs.fs;
prefs.skin ??= 'classic';
prefs.theme ??= 'auto';
/* Apariencia: estilo (clásico / cristal) y modo (automático / claro / oscuro) */
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const html = document.documentElement, mode = prefs.theme === 'auto' ? (darkMq.matches ? 'dark' : 'light') : prefs.theme;
  if (prefs.skin === 'glass') html.dataset.skin = 'glass'; else delete html.dataset.skin;
  html.dataset.mode = mode;
  document.querySelectorAll('#skinSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.skin === prefs.skin));
  document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === prefs.theme));
  document.querySelector('meta[name=theme-color]').content = mode === 'light' ? (prefs.skin === 'glass' ? '#e9edf5' : '#f4f4f5') : (prefs.skin === 'glass' ? '#07080d' : '#0a0a0b');
}
function setLook(k, v) {
  prefs[k] = v; store.set('ritmo.prefs', prefs);
  if (document.startViewTransition && !reduceMotion.matches && document.visibilityState === 'visible' && !stageOpen) {
    document.documentElement.dataset.vt = 'skin';
    document.startViewTransition(applyLook).finished.finally(() => delete document.documentElement.dataset.vt);
  } else applyLook();
}
document.querySelectorAll('#skinSeg button').forEach(b => b.onclick = () => b.dataset.skin !== prefs.skin && setLook('skin', b.dataset.skin));
document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => b.dataset.mode !== prefs.theme && setLook('theme', b.dataset.mode));
darkMq.addEventListener?.('change', () => prefs.theme === 'auto' && applyLook());
applyLook();
for (const [id, k] of [['optBeep', 'beep'], ['optVoice', 'voice'], ['optVibe', 'vibe'], ['optFs', 'sysfs']]) {
  $(id).checked = prefs[k];
  $(id).onchange = e => { prefs[k] = e.target.checked; store.set('ritmo.prefs', prefs); };
}

/* ---------- Secuencia ---------- */
const isOn = e => e.m === 'r' ? e.reps > 0 : e.w > 0;
function build(r = R) {
  const s = []; const ex = r.ex.filter(isOn);
  if (r.prep > 0) s.push({ t: 'prep', d: r.prep, n: ex[0]?.n || '', r: 1, i: 0 });
  for (let k = 1; k <= r.rounds; k++) ex.forEach((e, i) => {
    const n = e.n || 'Ejercicio ' + (i + 1);
    s.push(e.m === 'r' ? { t: 'work', d: Infinity, reps: e.reps, n, r: k, i } : { t: 'work', d: e.w, n, r: k, i });
    const lastEx = i === ex.length - 1, lastR = k === r.rounds;
    if (lastEx && lastR) return;
    if (lastEx && r.rrest > 0) s.push({ t: 'rrest', d: r.rrest, n: 'Descanso entre rondas', r: k, i });
    else if (e.r > 0) s.push({ t: 'rest', d: e.r, n: 'Descanso', r: k, i });
  });
  return s;
}
const D = x => x.reps ? 30 : x.d; // duración nominal (las series por reps cuentan como 30 s en los gráficos)
function totals(s) { let w = 0, r = 0, n = 0; s.forEach(x => x.reps ? n++ : x.t === 'work' ? w += x.d : r += x.d); return { w, r, n }; }
const LBL = { prep: 'Preparados', work: 'Trabajo', rest: 'Descanso', rrest: 'Descanso largo' };

/* ---------- Sonido, voz, vibración ---------- */
let ac = null;
function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch {} return ac; }
function tone(f, d, v = .2, delay = 0) {
  if (!prefs.beep || !audio()) return;
  try {
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .02);
  } catch {}
}
function say(t) { if (!prefs.voice) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'es-ES'; u.rate = 1.05; speechSynthesis.speak(u); } catch {} }
function vibe(p) { if (prefs.vibe) try { navigator.vibrate?.(p); } catch {} }
let lock = null;
async function wake(on) { try { if (on && !lock && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); else if (!on && lock) { await lock.release(); lock = null; } } catch { lock = null; } }

/* ---------- Motor ---------- */
let segs = build(), idx = 0, acc = 0, t0 = 0, running = false, lastSec = null, timer = null, sess = null, lastRec = null;
const credit = (i, t) => { if (sess && segs[i]) sess.spent[i] = (sess.spent[i] || 0) + t; };
const elapsed = () => acc + (running ? (performance.now() - t0) / 1000 : 0);
const inProgress = () => !!sess && idx < segs.length;

function announce() {
  const s = segs[idx];
  if (!s) { tone(660, .25); tone(880, .25, .2, .16); tone(1320, .7, .22, .32); vibe([80, 60, 80, 60, 160]); say('Entrenamiento terminado. ¡Buen trabajo!'); return; }
  if (s.t === 'work') { tone(880, .18, .2); tone(1320, .4, .22, .12); vibe([70, 50, 70]); say(s.reps ? s.reps + ' repeticiones. ' + s.n : s.n); }
  else if (s.t === 'prep') say('Prepárate');
  else { tone(660, .22, .18); tone(440, .5, .18, .14); vibe(120); const nx = segs[idx + 1]; say(s.t === 'rrest' ? 'Descanso entre rondas' : 'Descanso' + (nx ? '. Siguiente: ' + nx.n : '')); }
}
function step() {
  if (!running) return;
  let s = segs[idx], e = elapsed();
  while (s && e >= s.d) { e -= s.d; credit(idx, s.d); idx++; acc = e; t0 = performance.now(); lastSec = null; s = segs[idx]; announce(); }
  if (!s) { finish(); return; }
  if (!s.reps) {
    const left = Math.ceil(s.d - e);
    if (left !== lastSec) { if (left <= 3 && left >= 1 && lastSec !== null) { tone(740, .09, .16); vibe(30); } lastSec = left; }
  }
  draw();
}
function play() {
  if (idx >= segs.length) restart();
  if (!segs.length) return;
  if (!sess) sess = { at0: Date.now(), spent: [] };
  lastRec = null; running = true; t0 = performance.now();
  if (acc === 0) announce();
  clearInterval(timer); timer = setInterval(step, 100); wake(true); draw(); kick();
}
function pause() { acc = elapsed(); running = false; clearInterval(timer); wake(false); try { speechSynthesis.cancel(); } catch {} draw(); }
function finish() { running = false; clearInterval(timer); idx = segs.length; acc = 0; wake(false); logSession(true); draw(); showDone(); }
function jump(d) {
  const was = running;
  if (segs[idx]) credit(idx, Math.min(elapsed(), segs[idx].d));
  acc = 0; t0 = performance.now(); lastSec = null; idx = Math.max(0, Math.min(segs.length, idx + d));
  if (idx >= segs.length) { finish(); announce(); return; }
  if (was) announce();
  draw(); kick();
}
function restart() {
  if (sess && idx < segs.length) { if (segs[idx]) credit(idx, Math.min(elapsed(), segs[idx].d)); logSession(false); }
  sess = null; running = false; clearInterval(timer); segs = build(); idx = 0; acc = 0; lastSec = null; wake(false); draw();
}

/* ---------- Dibujo del cronómetro ---------- */
let lastIdx = -1, lastShown = '';
function draw() {
  const s = segs[idx], st = $('stage');
  st.classList.toggle('paused', !running);
  const exN = R.ex.filter(isOn).length;
  if (s) {
    st.dataset.ph = s.t; st.classList.toggle('reps', !!s.reps); st.classList.remove('finished');
    const e = Math.min(elapsed(), s.d), left = s.d - e;
    const shown = s.reps ? '×' + s.reps : fmt(Math.ceil(left - 1e-9));
    const clock = $('clock');
    if (shown !== lastShown) {
      setT(clock, shown); lastShown = shown;
      clock.classList.toggle('hot', !s.reps && running && left <= 3.05);
      if (!s.reps && left <= 3.05 && !reduceMotion.matches) { clock.classList.remove('tick'); void clock.offsetWidth; clock.classList.add('tick'); }
    }
    const phase = s.reps ? 'Trabajo · ' + fmt(Math.floor(elapsed())) : LBL[s.t];
    $('phase').textContent = phase;
    const name = s.t === 'rest' || s.t === 'rrest' ? 'Respira' : s.t === 'prep' ? 'Empieza con ' + s.n : s.n;
    if (idx !== lastIdx) {
      $('exname').textContent = name;
      for (const el of [$('exname'), $('phase')]) { el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); }
      lastIdx = idx; drawProg();
    }
    const nx = segs[idx + 1], nw = segs.slice(idx + 1).find(x => x.t === 'work');
    const label = x => x.t === 'work' ? (x.reps ? x.reps + ' × ' : '') + x.n : LBL[x.t] + ' · ' + fmt(x.d);
    $('nextLbl').textContent = nx ? 'Después' : 'Final';
    $('next').textContent = nx ? (s.t === 'work' ? label(nx) : nw ? label(nw) : label(nx)) : 'Último esfuerzo';
    const rem = segs.slice(idx + 1), open = rem.filter(x => x.reps).length + (s.reps ? 1 : 0);
    const finLeft = rem.reduce((a, x) => a + (x.reps ? 0 : x.d), 0) + (s.reps ? 0 : left);
    setT($('leftLbl'), fmt(finLeft), open ? ' + ' + open + (open === 1 ? ' serie' : ' series') : '');
    $('roundLbl').textContent = 'Ronda ' + s.r + ' de ' + R.rounds;
    $('exLbl').textContent = 'Ejercicio ' + (s.i + 1) + ' de ' + exN;
    const doneMode = running && s.reps;
    $('playIco').innerHTML = `<use href="#i-${doneMode ? 'check' : running ? 'pause' : 'play'}"/>`;
    $('playLbl').textContent = doneMode ? 'Hecho' : '';
    $('play').setAttribute('aria-label', doneMode ? 'Serie hecha' : running ? 'Pausar' : 'Seguir');
    // mini reproductor
    setT($('miniTime'), s.reps ? '×' + s.reps : fmt(Math.ceil(left - 1e-9)));
    $('miniName').textContent = (running ? '' : 'En pausa · ') + (s.t === 'work' || s.t === 'prep' ? s.n : LBL[s.t]);
    $('miniPlay').innerHTML = `<svg><use href="#i-${running ? 'pause' : 'play'}"/></svg>`;
    { const k = s.reps ? 'reps' : s.t === 'prep' ? 'prep' : s.t; $('mini').style.setProperty('--ph', `var(--ph-${k}, var(--${k}))`); }
  }
  $('mini').hidden = stageOpen || !inProgress();
  document.body.classList.toggle('has-mini', !$('mini').hidden);
  paint(); renderCta();
}
function drawProg() {
  const tot = segs.reduce((a, x) => a + D(x), 0) || 1;
  $('prog').innerHTML = segs.map((x, i) => `<i class="${x.t === 'work' ? 'w' : ''} ${i < idx ? 'past' : ''} ${i === idx ? 'now' : ''}" style="flex:${D(x) / tot}"></i>`).join('');
}
// Anillos: se pintan en cada fotograma para que avancen de forma continua.
function paint() {
  const s = segs[idx];
  const frac = !s ? 1 : s.reps ? 0 : Math.min(1, elapsed() / s.d);
  const tot = segs.reduce((a, x) => a + D(x), 0) || 1;
  const done = segs.slice(0, idx).reduce((a, x) => a + D(x), 0) + (s && !s.reps ? Math.min(elapsed(), s.d) : 0);
  $('ring').style.strokeDashoffset = (1000 * frac).toFixed(1);
  $('ringOut').style.strokeDashoffset = (1000 * (1 - (s ? done / tot : 1))).toFixed(1);
  $('miniRing').style.strokeDashoffset = (100 * frac).toFixed(1);
}
let raf = 0;
function loop() { raf = 0; if (!running || (!stageOpen && $('mini').hidden)) return; paint(); raf = requestAnimationFrame(loop); }
function kick() { if (!raf) raf = requestAnimationFrame(loop); }

/* ---------- Pantalla completa y transiciones ---------- */
let stageOpen = false, busy = false;
function origin(el) {
  const r = el?.getBoundingClientRect();
  const ok = r && r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  const x = ok ? r.left + r.width / 2 : innerWidth / 2, y = ok ? r.top + r.height / 2 : innerHeight / 2;
  const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 20;
  const de = document.documentElement.style;
  de.setProperty('--vx', x + 'px'); de.setProperty('--vy', y + 'px'); de.setProperty('--vr', rad + 'px');
  return { ok, x, y, rad };
}
const canVT = () => !!document.startViewTransition && !reduceMotion.matches;
// Espera a que el tamaño de la ventana deje de cambiar (al entrar o salir de
// pantalla completa el navegador redimensiona la página en varios pasos).
function settle(max = 1000) {
  return new Promise(res => {
    let w = innerWidth, h = innerHeight, still = 0; const t0 = performance.now();
    const f = () => {
      if (innerWidth === w && innerHeight === h) { if (++still >= 4) return res(); } else { w = innerWidth; h = innerHeight; still = 0; }
      if (performance.now() - t0 > max) return res();
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
}
async function openStage(fromEl) {
  if (stageOpen || busy) return false;
  busy = true;
  audio();
  const o = origin(fromEl), st = $('stage'), dial = $('stageDial');
  const show = () => {
    if (fromEl) fromEl.style.viewTransitionName = '';
    if (canVT() && o.ok) dial.style.viewTransitionName = 'dial';
    st.hidden = false; stageOpen = true; document.body.style.overflow = 'hidden';
    lastIdx = -1; lastShown = ''; draw();
  };
  if (!history.state?.ritmoStage) history.pushState({ ritmoStage: 1 }, '');
  const after = () => { dial.style.viewTransitionName = ''; busy = false; renderCta(); if (prefs.sysfs) setFs(true); };
  if (canVT()) {
    if (o.ok && fromEl) fromEl.style.viewTransitionName = 'dial';
    document.documentElement.dataset.vt = 'open';
    const t = document.startViewTransition(show);
    t.finished.finally(() => { delete document.documentElement.dataset.vt; after(); });
  } else {
    show();
    if (!reduceMotion.matches) {
      st.classList.add('enter');
      st.animate([{ clipPath: `circle(0px at ${o.x}px ${o.y}px)` }, { clipPath: `circle(${o.rad}px at ${o.x}px ${o.y}px)` }], { duration: 700, easing: EASE })
        .finished.finally(() => { st.classList.remove('enter'); after(); });
    } else after();
  }
  return true;
}
function closeStage() { if (history.state?.ritmoStage) history.back(); else doClose(); }
async function doClose() {
  if (!stageOpen || busy) return;
  busy = true;
  if (document.fullscreenElement) { busy = false; await setFs(false); busy = true; }
  const st = $('stage'), dial = $('stageDial');
  const finished = st.classList.contains('finished');
  if (finished) { st.classList.remove('finished'); $('done').hidden = true; segs = build(); idx = 0; acc = 0; lastIdx = -1; }
  const toMini = inProgress();
  const hero = $('heroDial');
  const heroVisible = !$('v-entrenar').hidden && (r => r.bottom > 0 && r.top < innerHeight)(hero.getBoundingClientRect());
  const target = toMini && !heroVisible ? $('mini') : heroVisible ? hero : null;
  const hide = () => {
    st.hidden = true; stageOpen = false; document.body.style.overflow = '';
    dial.style.viewTransitionName = '';
    draw();
    if (target && canVT()) target.style.viewTransitionName = 'dial';
  };
  const after = () => { if (target) target.style.viewTransitionName = ''; busy = false; renderCta(); kick(); };
  if (target) origin(target); else origin(null);
  if (canVT()) {
    dial.style.viewTransitionName = target ? 'dial' : '';
    document.documentElement.dataset.vt = 'close';
    const t = document.startViewTransition(hide);
    t.finished.finally(() => { delete document.documentElement.dataset.vt; after(); });
  } else if (!reduceMotion.matches) {
    const o = origin(target);
    st.animate([{ clipPath: `circle(${o.rad}px at ${o.x}px ${o.y}px)` }, { clipPath: `circle(0px at ${o.x}px ${o.y}px)` }], { duration: 550, easing: EASE })
      .finished.finally(() => { hide(); after(); });
  } else { hide(); after(); }
}
// Pantalla completa del sistema. El navegador cambia el tamaño de golpe y eso
// no se puede animar, así que el contenido se funde a negro durante el cambio
// y reaparece ya con el tamaño nuevo.
let fsBusy = false;
async function setFs(on) {
  if (fsBusy || !document.fullscreenEnabled || on === !!document.fullscreenElement || busy) return;
  fsBusy = true;
  const st = $('stage'), fade = !reduceMotion.matches;
  if (fade) { st.classList.add('fs-swap'); await new Promise(r => setTimeout(r, 220)); }
  try { on ? await document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : await document.exitFullscreen(); await settle(); } catch {}
  st.classList.remove('fs-swap');
  if (fade) await new Promise(r => setTimeout(r, 450));
  fsBusy = false;
}
const fsSync = () => { const on = !!document.fullscreenElement; $('fsBtn').setAttribute('aria-pressed', on); $('fsBtn').setAttribute('aria-label', on ? 'Salir de pantalla completa' : 'Pantalla completa'); };
document.addEventListener('fullscreenchange', fsSync);
$('fsBtn').hidden = !document.fullscreenEnabled;
$('fsBtn').onclick = () => setFs(!document.fullscreenElement);
addEventListener('popstate', () => { if (stageOpen) doClose(); });

function showDone() {
  const st = $('stage');
  setT($('doneTime'), fmt(lastRec?.dur || 0));
  $('doneSub').textContent = lastRec ? `${lastRec.rounds} de ${lastRec.roundsTotal} rondas · trabajo ${fmt(lastRec.work)} · guardado en tu historial` : '';
  $('done').hidden = false;
  st.dataset.ph = 'done';
  st.classList.add('finished');
  if (!stageOpen) openStage($('mini').hidden ? $('heroDial') : $('mini'));
}

/* ---------- Controles ---------- */
function startTraining(fromEl) {
  if (!segs.length) { toast('Añade al menos un ejercicio'); return; }
  openStage(fromEl).then(ok => { if (ok && !running) play(); });
}
$('start').onclick = () => startTraining($('heroDial'));
$('heroDial').onclick = () => startTraining($('heroDial'));
$('mini').onclick = () => openStage($('mini'));
$('miniPlay').onclick = e => { e.stopPropagation(); running ? pause() : play(); };
$('play').onclick = () => running ? (segs[idx]?.reps ? jump(1) : pause()) : play();
$('skip').onclick = () => jump(1);
$('back').onclick = () => { if (elapsed() > 2 || idx === 0) { acc = 0; t0 = performance.now(); lastSec = null; draw(); } else jump(-1); };
$('minimize').onclick = closeStage;
let endT = null;
$('endBtn').onclick = () => {
  const b = $('endBtn');
  if (!b.classList.contains('confirm') && (idx > 0 || elapsed() > 5)) {
    b.classList.add('confirm'); $('endLbl').textContent = 'Terminar';
    clearTimeout(endT); endT = setTimeout(() => { b.classList.remove('confirm'); $('endLbl').textContent = ''; }, 3000);
    return;
  }
  clearTimeout(endT); b.classList.remove('confirm'); $('endLbl').textContent = '';
  restart(); closeStage();
};
$('doneClose').onclick = closeStage;
$('doneAgain').onclick = () => { $('stage').classList.remove('finished'); $('done').hidden = true; restart(); play(); };
document.addEventListener('keydown', e => {
  if (!stageOpen) return;
  if (e.target.matches('input,select,textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); $('stage').classList.contains('finished') ? null : $('play').click(); }
  else if (e.key === 'ArrowRight') jump(1);
  else if (e.key === 'ArrowLeft') $('back').click();
  else if (e.key === 'Escape' && !document.fullscreenElement) closeStage();
  else if (e.key === 'f' || e.key === 'F') setFs(!document.fullscreenElement);
});
document.addEventListener('visibilitychange', () => { if (running && document.visibilityState === 'visible') { lock = null; wake(true); kick(); } });

/* ---------- Portada: dial de la sesión ---------- */
const HC = 2 * Math.PI * 88;
/* Degradado continuo de la sesión: un color por tramo, en orden, fundiéndose con el siguiente (estilo cristal) */
const SEGC = { work: 'var(--seg-work, var(--work))', rest: 'var(--seg-rest, var(--rest))', rrest: 'var(--seg-rrest, var(--rrest))', reps: 'var(--seg-reps, var(--reps))', prep: 'var(--seg-prep, var(--line2))' };
/* Malla orgánica: manchas de color en el orden de la sesión, cada una con su forma, giro y deriva.
   Por tramo, una mancha principal a lo largo del anillo y otra de transición, mezclada con el
   tramo siguiente y cruzada en otra dirección, para que no se vea el corte entre colores. */
const MESHC = { work: 'var(--work)', rest: 'var(--mesh-rest)', rrest: 'var(--mesh-rrest)', reps: 'var(--reps)', prep: 'var(--seg-prep, var(--line2))' };
function meshBlobs(s) {
  const tot = s.reduce((a, x) => a + D(x), 0) || 1, R = 43.75; // radio del anillo, en % del dial
  const col = x => MESHC[x.reps ? 'reps' : x.t];
  let off = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // pseudoaleatorio fijo: misma malla para la misma rutina
  const blob = (ang, rr, w, h, rot, c) => {
    const cx = 50 + rr * Math.sin(ang), cy = 50 - rr * Math.cos(ang);
    const shape = [0, 0, 0, 0].map(() => 35 + Math.round(rnd() * 30) + '%').join(' ');
    return `<em style="left:${cx.toFixed(2)}%;top:${cy.toFixed(2)}%;width:${w.toFixed(1)}%;height:${h.toFixed(1)}%;rotate:${rot.toFixed(1)}deg;border-radius:${shape};--c:${c};animation-duration:${(8 + rnd() * 10).toFixed(1)}s;animation-delay:-${(rnd() * 10).toFixed(1)}s;--dx:${((rnd() - .5) * 36).toFixed(0)}%;--dr:${((rnd() - .5) * 60).toFixed(0)}deg"></em>`;
  };
  return s.map((x, i) => {
    const f = D(x) / tot, a0 = off * 2 * Math.PI, mid = (off + f / 2) * 2 * Math.PI, a1 = (off + f) * 2 * Math.PI; off += f;
    const arc = f * 2 * Math.PI * R, deg = mid * 180 / Math.PI, nx = s[(i + 1) % s.length];
    const main = blob(mid, R + (rnd() - .5) * 6, Math.min(70, Math.max(10, arc * (1.4 + rnd() * .5))), 10 + rnd() * 8, deg + 90 + (rnd() - .5) * 50, col(x));
    const mixc = `color-mix(in oklab, ${col(x)}, ${col(nx)})`;
    const join = blob(a1, R + (rnd() - .5) * 8, 7 + rnd() * 8, 9 + rnd() * 9, deg + (rnd() - .5) * 120, mixc);
    return main + join;
  }).join('');
}
function fuseStops(s) {
  const tot = s.reduce((a, x) => a + D(x), 0) || 1, col = x => SEGC[x.reps ? 'reps' : x.t];
  if (!s.length) return `${SEGC.prep} 0%, ${SEGC.prep} 100%`;
  let off = 0;
  const mids = s.map(x => { const m = (off + D(x) / 2) / tot * 100; off += D(x); return `${col(x)} ${m.toFixed(2)}%`; });
  return [`${col(s[0])} 0%`, ...mids, `${col(s[s.length - 1])} 100%`].join(', ');
}
let arcKey = '';
function renderHero() {
  const s = build(), t = totals(s), exN = R.ex.filter(isOn).length;
  $('rTitle').textContent = R.name || 'Rutina personalizada';
  $('rSub').textContent = `${R.rounds} ${R.rounds === 1 ? 'ronda' : 'rondas'} · ${exN} ${exN === 1 ? 'ejercicio' : 'ejercicios'}`;
  setT($('sumTotal'), fmt(t.w + t.r)); setT($('sumWork'), fmt(t.w)); setT($('sumRest'), fmt(t.r));
  $('sumRepsBox').hidden = !t.n; $('sumReps').textContent = t.n;
  setT($('hdTime'), fmt(t.w + t.r) + (t.n ? '+' : ''));
  $('exCount').textContent = exN + (exN === 1 ? ' ejercicio' : ' ejercicios');
  for (const b of $('presets').children) b.setAttribute('aria-pressed', String(b.dataset.p === R.name));
  const key = s.map(x => x.t + D(x)).join();
  if (key === arcKey) return;
  arcKey = key;
  const fuse = $('heroDial').querySelector('.fuse');
  fuse.style.setProperty('--cg', `conic-gradient(var(--cgi,) ${fuseStops(s)})`);
  if (!reduceMotion.matches) { fuse.classList.remove('draw'); void fuse.offsetWidth; fuse.classList.add('draw'); }
  fuse.querySelector('.core i').innerHTML = meshBlobs(s);
  const tot = s.reduce((a, x) => a + D(x), 0) || 1, gap = s.length > 1 ? Math.min(2.4, HC / s.length * .35) : 0;
  let off = 0;
  const arcs = s.map(x => {
    const len = HC * D(x) / tot, cls = x.reps ? 'reps' : x.t;
    const c = `<circle class="a-${cls}" cx="100" cy="100" r="88" stroke-dasharray="${Math.max(.5, len - gap).toFixed(2)} ${HC.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
    off += len; return c;
  }).join('');
  $('arcs').innerHTML = `<circle class="halo" cx="100" cy="100" r="99"/>` + (arcs || `<circle class="a-prep" cx="100" cy="100" r="88"/>`);
  if (!reduceMotion.matches) [...$('arcs').querySelectorAll('circle:not(.halo)')].forEach((c, i) => {
    const full = c.getAttribute('stroke-dasharray');
    c.animate([{ strokeDasharray: `0 ${HC}` }, { strokeDasharray: full }], { duration: 650, delay: Math.min(i * 14, 500), easing: EASE, fill: 'backwards' });
  });
}
function renderCta() {
  const prog = inProgress() && !stageOpen && !busy;
  $('startLbl').textContent = prog ? 'Seguir entrenando' : 'Empezar';
  const s = segs[idx];
  $('startNote').textContent = prog && s ? `En curso · ronda ${s.r} de ${R.rounds}` : lastRec ? `Última sesión: ${fmt(lastRec.dur)}` : '';
}

/* ---------- Editor de ejercicios ---------- */
const stepper = (k, u, v, d, label) => `<div class="step" data-k="${k}" data-u="${u}"><button data-d="-${d}" aria-label="Menos ${label}"><svg><use href="#i-minus"/></svg></button><input value="${u === 't' ? fmt(v) : v}" inputmode="numeric" aria-label="${label}"><button data-d="${d}" aria-label="Más ${label}"><svg><use href="#i-plus"/></svg></button></div>`;
function renderList(enter = -1) {
  $('list').innerHTML = R.ex.map((e, i) => {
    const reps = e.m === 'r', nm = e.n || 'ejercicio ' + (i + 1);
    return `<li class="ex ${reps ? 'reps' : ''} ${i === enter ? 'enter' : ''}" data-i="${i}">
      <div class="ex-top"><span class="ex-n">${i + 1}</span>
        <input class="ex-name" id="n${i}" data-k="n" value="${esc(e.n)}" placeholder="Nombre del ejercicio" aria-label="Nombre del ejercicio ${i + 1}" autocomplete="off">
        <div class="ex-acts">
          <button data-a="up" aria-label="Subir ${esc(nm)}"><svg><use href="#i-up"/></svg></button>
          <button data-a="down" aria-label="Bajar ${esc(nm)}"><svg><use href="#i-down"/></svg></button>
          <button data-a="dup" aria-label="Duplicar ${esc(nm)}"><svg><use href="#i-copy"/></svg></button>
          <button data-a="del" aria-label="Eliminar ${esc(nm)}"><svg><use href="#i-x"/></svg></button>
        </div></div>
      <div class="ex-bot">
        <div class="ex-field"><span>Tipo</span><div class="seg" role="group" aria-label="Tipo de ejercicio"><button data-a="mt" aria-pressed="${!reps}">Tiempo</button><button data-a="mr" aria-pressed="${reps}">Reps</button></div></div>
        <div class="ex-field"><span>${reps ? 'Repeticiones' : 'Trabajo'}</span>${reps ? stepper('reps', 'n', e.reps || 10, 1, 'repeticiones') : stepper('w', 't', e.w, 5, 'tiempo de trabajo')}</div>
        <div class="ex-field"><span>Descanso</span>${stepper('r', 't', e.r, 5, 'descanso')}</div>
      </div></li>`;
  }).join('');
}
function renderForm() { $('prep').value = fmt(R.prep); $('rounds').value = R.rounds; $('rrest').value = fmt(R.rrest); renderList(); }
function changed() {
  store.set('crono.current', R); renderHero();
  if (!running && idx === 0 && acc === 0) { segs = build(); lastIdx = -1; draw(); }
  else if (!running) restart();
}
const LIM = { w: [5, 5999], r: [0, 5999], reps: [1, 999], prep: [0, 600], rounds: [1, 99], rrest: [0, 3600] };
function setField(stepEl, raw) {
  const li = stepEl.closest('li'), k = li ? stepEl.dataset.k : stepEl.dataset.f, u = stepEl.dataset.u, [lo, hi] = LIM[k];
  let v = u === 't' ? parse(raw) : parseInt(raw) || 0;
  v = Math.min(hi, Math.max(lo, v));
  if (li) R.ex[li.dataset.i][k] = v; else R[k] = v;
  stepEl.querySelector('input').value = u === 't' ? fmt(v) : v;
  changed();
}
function nudge(btn) {
  const st = btn.closest('.step'), li = st.closest('li'), k = li ? st.dataset.k : st.dataset.f, d = +btn.dataset.d;
  const cur = li ? R.ex[li.dataset.i][k] : R[k];
  setField(st, String((cur || 0) + d));
}
// Pulsar y mantener en los botones +/- repite el cambio.
let holdT = null, holdI = null;
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.step button'); if (!b) return;
  e.preventDefault(); nudge(b);
  holdT = setTimeout(() => { holdI = setInterval(() => nudge(b), 80); }, 420);
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(ev, () => { clearTimeout(holdT); clearInterval(holdI); }, true);
document.addEventListener('keydown', e => { const b = e.target.closest?.('.step button'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nudge(b); } });
document.addEventListener('change', e => { const st = e.target.closest('.step'); if (st && e.target.tagName === 'INPUT') setField(st, e.target.value); });

$('list').addEventListener('change', e => { if (e.target.dataset.k === 'n') { R.ex[e.target.closest('li').dataset.i].n = e.target.value.trim(); changed(); } });
$('list').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const i = +b.closest('li').dataset.i, a = b.dataset.a, ex = R.ex[i];
  if (a === 'mt' || a === 'mr') { const m = a === 'mr' ? 'r' : 't'; if ((ex.m || 't') === m) return; ex.m = m; if (m === 'r' && !ex.reps) ex.reps = 10; renderList(); changed(); $('list').children[i].querySelector(`[data-a=${a}]`).focus(); return; }
  if (a === 'up' && i > 0) [R.ex[i - 1], R.ex[i]] = [R.ex[i], R.ex[i - 1]];
  else if (a === 'down' && i < R.ex.length - 1) [R.ex[i + 1], R.ex[i]] = [R.ex[i], R.ex[i + 1]];
  else if (a === 'dup') { R.ex.splice(i + 1, 0, { ...ex }); renderList(i + 1); changed(); return; }
  else if (a === 'del') { const [gone] = R.ex.splice(i, 1); toast('Eliminado: ' + (gone.n || 'ejercicio'), () => { R.ex.splice(i, 0, gone); renderList(i); changed(); }); }
  else return;
  renderList(); changed();
  const to = $('list').children[a === 'up' ? i - 1 : a === 'down' ? i + 1 : i]; to?.querySelector(`[data-a=${a}]`)?.focus();
});
$('addEx').onclick = () => {
  const last = R.ex[R.ex.length - 1];
  R.ex.push({ n: '', m: last?.m || 't', reps: last?.reps || 10, w: last?.w || 30, r: last?.r ?? 15 });
  renderList(R.ex.length - 1); changed(); $('n' + (R.ex.length - 1)).focus();
};

/* ---------- Rutinas ---------- */
function useRoutine(r, name, from) {
  const old = clone(R);
  R = clone(r); R.name = name;
  renderForm(); arcKey = ''; restart(); changed();
  toast('Cargada: ' + name, () => { R = old; renderForm(); arcKey = ''; restart(); changed(); });
  if (from !== 'chip') go('entrenar');
}
$('presets').innerHTML = Object.keys(PRESETS).map(k => `<button data-p="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('');
$('presets').onclick = e => { const k = e.target.closest('button')?.dataset.p; if (k && k !== R.name) useRoutine(PRESETS[k], k, 'chip'); };
function card(name, r, attrs, del) {
  const s = build(r), t = totals(s), tot = s.reduce((a, x) => a + D(x), 0) || 1, exN = r.ex.filter(isOn).length;
  return `<article class="rcard">
    <h3>${esc(name)}</h3>
    <p>${r.rounds} ${r.rounds === 1 ? 'ronda' : 'rondas'} · ${exN} ${exN === 1 ? 'ejercicio' : 'ejercicios'}${t.n ? ' · ' + t.n + ' series por reps' : ''}</p>
    <div class="strip" aria-hidden="true" style="--lg: linear-gradient(90deg var(--cgi-l,), ${fuseStops(s)})">${s.map(x => `<i class="${x.reps ? 'reps' : x.t}" style="flex:${D(x) / tot}"></i>`).join('')}</div>
    <div class="row"><span class="big">${tm(fmt(t.w + t.r))}${t.n ? '+' : ''}</span><button class="solid" ${attrs}>Usar</button></div>
    ${del ? `<button class="del" ${del} aria-label="Borrar ${esc(name)}"><svg><use href="#i-x"/></svg></button>` : ''}
  </article>`;
}
function renderSaved() {
  $('saved').innerHTML = saved.length ? saved.map(x => card(x.name, x.r, `data-l="${esc(x.id)}"`, `data-d="${esc(x.id)}"`)).join('')
    : '<p class="empty">Aún no has guardado ninguna rutina. Configura una en Entrenar y pulsa «Guardar».</p>';
}
$('tpls').innerHTML = Object.entries(PRESETS).map(([k, r]) => card(k, r, `data-p="${esc(k)}"`)).join('');
$('tpls').onclick = e => { const k = e.target.closest('[data-p]')?.dataset.p; if (k) useRoutine(PRESETS[k], k); };
$('saveR').onclick = () => {
  const name = $('rname').value.trim() || R.name || 'Rutina ' + (saved.length + 1);
  const j = saved.findIndex(x => x.name === name);
  R.name = name; store.set('crono.current', R);
  const item = { id: j >= 0 ? saved[j].id : 'r' + Date.now().toString(36), name, at: Date.now(), r: clone(R) };
  if (j >= 0) saved[j] = item; else saved.push(item);
  saved.sort(byName); putRoutine(item); $('rname').value = ''; renderSaved(); renderHero();
  toast((j >= 0 ? 'Actualizada: ' : 'Guardada: ') + name);
};
$('saved').onclick = e => {
  const b = e.target.closest('[data-l],[data-d]'); if (!b) return;
  const id = b.dataset.l ?? b.dataset.d, x = saved.find(v => v.id === id); if (!x) return;
  if (b.dataset.l !== undefined) useRoutine(x.r, x.name);
  else { saved = saved.filter(v => v !== x); dropRoutine(x.id); renderSaved(); toast('Borrada: ' + x.name, () => { saved = [...saved, x].sort(byName); putRoutine(x); renderSaved(); }); }
};

/* ---------- Aviso con deshacer ---------- */
let undoFn = null, toastT;
function toast(msg, fn) { $('toastMsg').textContent = msg; undoFn = fn; $('undo').hidden = !fn; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 5000); }
$('undo').onclick = () => { undoFn?.(); undoFn = null; $('toast').classList.remove('on'); };

/* ---------- Navegación ---------- */
const VIEWS = ['entrenar', 'rutinas', 'historial', 'ajustes'];
function go(v) { if (location.hash !== '#' + v) location.hash = v; else route(); }
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'entrenar';
  for (const x of VIEWS) $('v-' + x).hidden = x !== v;
  for (const a of document.querySelectorAll('[data-view]')) a.toggleAttribute('aria-current', a.dataset.view === v);
  if (v === 'entrenar') document.querySelector('[data-view=entrenar]').setAttribute('aria-current', 'page');
  scrollTo({ top: 0 });
}
addEventListener('hashchange', route);
addEventListener('scroll', () => document.querySelector('.top').classList.toggle('scrolled', scrollY > 8), { passive: true });

/* ---------- Historial ---------- */
let hist = store.get('crono.history', []), col = null, showN = 10;
function logSession(completed) {
  const S = sess; sess = null; if (!S) return;
  let work = 0, rest = 0, rounds = 0; const ex = {};
  segs.forEach((x, i) => {
    const t = S.spent[i] || 0; if (!t || x.t === 'prep') return;
    if (x.t !== 'work') { rest += t; return; }
    work += t; if (t < 1) return; rounds = Math.max(rounds, x.r);
    const k = x.i; ex[k] = ex[k] || { n: x.n, m: x.reps ? 'r' : 't', sets: 0, reps: 0, t: 0 };
    ex[k].sets++; ex[k].t += t; if (x.reps) ex[k].reps += x.reps;
  });
  if (!completed && work < 10) return;
  const rec = { at: Date.now(), start: S.at0, name: R.name || 'Rutina personalizada', done: completed, dur: Math.round(work + rest), work: Math.round(work), rest: Math.round(rest), rounds, roundsTotal: R.rounds,
    ex: Object.keys(ex).sort((a, b) => a - b).map(k => ({ ...ex[k], t: Math.round(ex[k].t) })) };
  rec.id = 's' + rec.at; lastRec = completed ? rec : null;
  hist = [rec, ...hist.filter(h => h.id !== rec.id)]; renderHist();
  saveRec(rec);
  if (!completed) toast('Sesión incompleta guardada en el historial', () => delRec(rec.id, true));
}
async function saveRec(rec) {
  const { id, ...body } = rec;
  if (col) { try { await col.doc(id).set(body); return; } catch (e) { if (e?.code === 'quota_exceeded') { toast('El historial está lleno: borra sesiones antiguas'); return; } } }
  store.set('crono.history', hist.slice(0, 500));
}
function delRec(id, silent) {
  const i = hist.findIndex(h => h.id === id); if (i < 0) return; const [gone] = hist.splice(i, 1); renderHist();
  if (col) col.doc(id).delete().catch(() => {}); else store.set('crono.history', hist);
  if (!silent) toast('Sesión borrada', () => { hist.splice(i, 0, gone); renderHist(); saveRec(gone); });
}
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); };
function renderHist() {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const week = hist.filter(h => h.at >= monday.getTime());
  $('kWeek').textContent = week.length; setT($('kTime'), fmt(week.reduce((a, h) => a + (h.dur || 0), 0))); $('kAll').textContent = hist.length;
  const days = new Set(hist.map(h => dayKey(h.at))); let streak = 0; const d = new Date(today);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
  $('kStreak').textContent = streak;
  const mins = []; for (let i = 13; i >= 0; i--) { const x = new Date(today); x.setDate(today.getDate() - i); const k = dayKey(x); mins.push({ x, m: hist.filter(h => dayKey(h.at) === k).reduce((a, h) => a + (h.dur || 0), 0) / 60 }); }
  const mx = Math.max(10, ...mins.map(v => v.m));
  $('bars').innerHTML = mins.map((v, i) => `<div class="${i === 13 ? 'today' : ''}" title="${v.x.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}: ${Math.round(v.m)} min"><i class="${v.m ? '' : 'z'}" style="height:${v.m / mx * 100}%;animation-delay:${i * 30}ms"></i><small>${'DLMXJVS'[v.x.getDay()]}</small></div>`).join('');
  if (!hist.length) { $('hlist').innerHTML = '<li class="empty">Aún no hay sesiones. Cuando termines un entrenamiento aparecerá aquí, con lo que hiciste en cada ejercicio.</li>'; $('more').hidden = true; return; }
  $('hlist').innerHTML = hist.slice(0, showN).map(h => {
    const dt = new Date(h.at), when = dt.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + dt.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const rows = (h.ex || []).map(e => `<tr><td>${esc(e.n)}</td><td>${e.sets} ${e.sets === 1 ? 'serie' : 'series'} · ${e.m === 'r' ? esc(e.reps) + ' reps · media ' + fmt(e.t / e.sets) : fmt(e.t)}</td></tr>`).join('');
    return `<li><div class="hhead"><div class="t"><b>${esc(h.name)}</b><span>${esc(when)} · ${esc(h.rounds)}/${esc(h.roundsTotal)} rondas · trabajo ${fmt(h.work)}</span></div>
      <span class="badge ${h.done ? '' : 'part'}">${h.done ? 'Completa' : 'Incompleta'}</span><span class="d">${tm(fmt(h.dur))}</span>
      <button class="del" data-del="${esc(h.id)}" aria-label="Borrar sesión"><svg><use href="#i-x"/></svg></button></div>
      ${rows ? `<details><summary>Detalle por ejercicio</summary><table>${rows}</table></details>` : ''}</li>`;
  }).join('');
  $('more').hidden = hist.length <= showN;
}
$('hlist').onclick = e => { const b = e.target.closest('[data-del]'); if (b) delRec(b.dataset.del); };
$('more').onclick = () => { showN += 20; renderHist(); };
addEventListener('claude:export', e => e.detail.setRows('#hlist', hist.map(h => ({ Fecha: new Date(h.at).toLocaleString('es-ES'), Rutina: h.name, Estado: h.done ? 'Completa' : 'Incompleta', Duración: fmt(h.dur), Trabajo: fmt(h.work), Rondas: h.rounds + '/' + h.roundsTotal, Ejercicios: (h.ex || []).map(x => x.n + ' ' + x.sets + '×' + (x.m === 'r' ? x.reps / x.sets + ' reps' : fmt(x.t / x.sets))).join('; ') }))));

/* ---------- Sincronización ---------- */
function syncRoutines(c) {
  const note = $('savedNote'); let first = true;
  c.onSnapshot(snap => {
    colR = c;
    const remote = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.r && x.name);
    if (!snap.metadata.fromCache && first) {
      first = false; note.textContent = 'Guardadas en tu cuenta: las tienes en cualquier dispositivo.';
      if (!store.get('crono.savedSynced', false)) {
        const names = new Set(remote.map(x => x.name)), pend = saved.filter(x => !names.has(x.name));
        store.set('crono.savedSynced', true);
        (async () => { for (const x of pend) await putRoutine(x); })();
        saved = [...remote, ...pend].sort(byName); store.set('crono.saved', saved); renderSaved(); return;
      }
    }
    if (!snap.metadata.fromCache) store.set('crono.saved', remote);
    if (!first || snap.docs.length) saved = remote.sort(byName);
    renderSaved();
  }, () => { colR = null; note.textContent = 'Se guardan en este dispositivo.'; });
}
// Dónde se sincronizan los datos: la base de datos del artifact en claude.ai,
// o Supabase (js/cloud.js) en la app. Sin ninguna, todo queda en el dispositivo.
async function getRoot() {
  if (window.claude?.use) {
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const id = db && user ? await user.id() : null;
    return id ? db.doc('data/users/' + id + '/app') : null;
  }
  return (await window.RitmoCloud?.ready) || null;
}
async function initDb() {
  const note = $('histNote');
  try {
    const root = await getRoot();
    if (!root) { note.textContent = 'Guardado solo en este dispositivo.'; return; }
    syncRoutines(root.collection('routines'));
    const c = root.collection('history');
    const t = setTimeout(() => { note.textContent = 'No se puede conectar con tu historial ahora mismo; se muestra la copia de este dispositivo.'; }, 10000);
    let migrated = false;
    c.orderBy('at', 'desc').onSnapshot(snap => {
      col = c;
      const remote = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const ids = new Set(remote.map(r => r.id));
      const pend = migrated ? [] : hist.filter(h => !ids.has(h.id));
      if (!snap.metadata.fromCache) {
        clearTimeout(t); note.textContent = 'Sincronizado con tu cuenta. Solo tú puedes verlo.';
        if (!migrated) { migrated = true; store.set('crono.history', []); (async () => { for (const h of pend) await saveRec(h); })(); }
      }
      hist = [...remote, ...pend].sort((a, b) => b.at - a.at); renderHist();
    }, () => { clearTimeout(t); col = null; note.textContent = 'Guardado solo en este dispositivo.'; });
  } catch { note.textContent = 'Guardado solo en este dispositivo.'; }
}

/* ---------- Arranque (conserva estado si la página se recarga) ---------- */
function start(d) {
  if (d?.R) { R = d.R; segs = build(); idx = Math.min(d.idx || 0, segs.length); acc = d.acc || 0; }
  if (d?.sess) sess = d.sess;
  route(); renderForm(); renderHero(); renderSaved(); renderHist(); draw(); initDb();
}
window.claude?.hot?.snapshot?.(() => ({ R, idx, acc: elapsed(), sess }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});

/* ---------- App instalable (PWA) ---------- */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.claude)
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
