/* ==========================================================================
   Motor del cronómetro (sin interfaz).
   Misma semántica que la app: fases de preparación, trabajo (por tiempo o por
   repeticiones), descanso y descanso entre rondas. En lugar de pintar, emite
   eventos que cualquier visualización puede escuchar:
     load · start · pause · resume · phase · round · beat · done · reset
   ========================================================================== */
export const NOMINAL_REPS = 30; // las series por repeticiones cuentan 30 s en los gráficos, como en la app

export const PRESETS = {
  'Circuito HIIT': { prep: 10, rounds: 3, rrest: 60, ex: [{ n: 'Sentadillas', w: 40, r: 20 }, { n: 'Flexiones', w: 40, r: 20 }, { n: 'Zancadas', w: 40, r: 20 }, { n: 'Plancha', w: 40, r: 20 }] },
  'Tabata': { prep: 10, rounds: 8, rrest: 0, ex: [{ n: 'Burpees', w: 20, r: 10 }] },
  'EMOM 10': { prep: 10, rounds: 10, rrest: 0, ex: [{ n: 'Cada minuto', w: 60, r: 0 }] },
  'Fuerza 5×5': { prep: 10, rounds: 5, rrest: 0, ex: [{ n: 'Sentadilla', m: 'r', reps: 5, w: 45, r: 120 }, { n: 'Press banca', m: 'r', reps: 5, w: 45, r: 120 }] },
  'Mixto': { prep: 10, rounds: 3, rrest: 60, ex: [{ n: 'Dominadas', m: 'r', reps: 8, w: 40, r: 30 }, { n: 'Comba', w: 60, r: 20 }, { n: 'Fondos', m: 'r', reps: 12, w: 40, r: 30 }, { n: 'Plancha', w: 45, r: 15 }] },
};

/* Igual que build() de la app */
export function buildPlan(r) {
  const s = [], ex = r.ex;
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

export class Timer extends EventTarget {
  constructor(plan) { super(); this.speed = 1; this.load(plan); }

  load(plan) {
    this.plan = plan; let a = 0;
    this.nom = plan.map(x => x.reps ? NOMINAL_REPS : x.d);
    this.at = this.nom.map(n => { const s = a; a += n; return s; });
    this.total = a; this.hasReps = plan.some(x => x.reps);
    this.idx = 0; this.el = 0; this.state = 'idle'; this._sec = null;
    this.emit('load');
  }
  emit(type, detail = {}) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  get seg() { return this.plan[this.idx]; }
  get left() { const s = this.seg; return s.reps ? Infinity : Math.max(0, s.d - this.el); }
  /* Avance de la sesión entre 0 y 1 en tiempo nominal. Dentro de una serie por
     repeticiones no se sabe cuánto falta: avanza poco a poco sin llegar al final. */
  get prog() {
    if (this.state === 'done') return 1;
    const n = this.nom[this.idx], inside = this.seg.reps ? n * .9 * (1 - Math.exp(-this.el / 25)) : Math.min(this.el, n);
    return (this.at[this.idx] + inside) / this.total;
  }
  get round() { return this.seg.r; }
  snapshot() {
    const s = this.seg, i = this.idx;
    return { state: this.state, seg: s, idx: i, left: this.left, el: this.el, prog: this.prog,
      curA: this.at[i] / this.total, curB: (this.at[i] + this.nom[i]) / this.total, next: this.plan[i + 1] };
  }

  start() {
    if (this.state === 'done') this.reset();
    if (this.state === 'idle') { this.state = 'running'; this.emit('start'); this.emit('phase', { prev: null }); }
    else if (this.state === 'paused') { this.state = 'running'; this.emit('resume'); }
  }
  pause() { if (this.state === 'running') { this.state = 'paused'; this.emit('pause'); } }
  toggle() { this.state === 'running' ? this.pause() : this.start(); }
  reset() { this.idx = 0; this.el = 0; this.state = 'idle'; this._sec = null; this.emit('reset'); }

  go(i) {
    if (this.state === 'idle') this.state = 'paused';
    const prev = this.idx, fromRound = this.seg.r;
    if (i >= this.plan.length) { this.el = 0; this.state = 'done'; this.emit('round', { from: fromRound, to: null }); this.emit('done'); return; }
    this.idx = Math.max(0, i); this.el = 0; this._sec = null;
    this.emit('phase', { prev });
    if (this.seg.r !== fromRound) this.emit('round', { from: fromRound, to: this.seg.r });
  }
  next() { if (this.state !== 'done') this.go(this.idx + 1); }
  prev() { if (this.state === 'done') { this.state = 'paused'; this.go(this.plan.length - 1); return; } this.el > 2 ? (this.el = 0, this.emit('phase', { prev: this.idx })) : this.go(this.idx - 1); }
  repsDone() { if (this.seg.reps && this.state !== 'done') this.next(); }

  tick(dt) {
    if (this.state !== 'running') return;
    this.el += dt * this.speed;
    const s = this.seg;
    if (s.reps) return;
    const sec = Math.ceil(s.d - this.el);
    if (sec !== this._sec) { if (sec <= 3 && sec >= 1 && this._sec !== null) this.emit('beat', { sec }); this._sec = sec; }
    if (this.el >= s.d) this.go(this.idx + 1);
  }
}
