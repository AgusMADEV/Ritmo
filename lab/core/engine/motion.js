/* ==========================================================================
   Paso 5 y 6 · animación conectada al motor y deformaciones.
   Escucha los eventos del cronómetro y los convierte en uniformes con muelles
   físicos, para que todo llegue con inercia y sin saltos.
   ========================================================================== */
export class Spring {
  constructor(v = 0, k = 120, d = 12) { this.x = this.t = v; this.vel = 0; this.k = k; this.d = d; }
  step(dt) {
    for (let h = dt; h > 0; h -= 1 / 120) { const s = Math.min(h, 1 / 120); this.vel += (this.k * (this.t - this.x) - this.d * this.vel) * s; this.x += this.vel * s; }
    return this.x;
  }
  kick(v) { this.vel += v; }
}

/* Cuánto se agita el fluido en cada tipo de fase */
export const AGIT = { work: 1, rest: .12, rrest: .05, prep: .3 };

export class Motion {
  constructor(U) {
    this.U = U;
    this.scale = new Spring(1, 150, 11);   // respiración del anillo entero
    this.twist = new Spring(0, 32, 8);     // giro del fluido sobre el eje del tubo al cerrar ronda
    this.agit = .2; this.pause = 0; this.clock = 0; this.fill = 0;
    this.rip = 99; this.ripS = 0; this.ripAmp = 0; this.beat = 0;
    this.done = 0; this.celeb = 0;
  }
  on(type, d = {}, snap) {
    switch (type) {
      case 'load': case 'reset': this.fill = 0; this.done = 0; this.celeb = 0; this.scale.kick(-.4); break;
      case 'start': this.scale.kick(-.9); break;
      case 'phase': if (snap) { this.rip = 0; this.ripS = snap.curA; this.ripAmp = 1; } this.scale.kick(.45); break;
      case 'round': this.twist.t += 1; this.scale.kick(1.1); break;
      case 'beat': this.beat = 1; this.scale.kick(.18); break;
      case 'done': this.done = 1; this.celeb = 0; this.scale.kick(1.4); break;
      case 'pause': this.scale.kick(-.25); break;
      case 'resume': this.scale.kick(.3); break;
    }
  }
  update(dt, snap, deform) {
    const U = this.U, st = snap.state, ease = r => 1 - Math.exp(-dt * r);
    const tgt = st === 'running' ? AGIT[snap.seg.t] * (snap.seg.reps ? .85 : 1) : st === 'idle' ? .2 : st === 'done' ? .08 : .02;
    this.agit += (tgt - this.agit) * ease(1.6);
    this.pause += ((st === 'paused' ? 1 : 0) - this.pause) * ease(4);
    this.clock += dt * (.12 + .88 * (1 - this.pause));
    this.fill = Math.min(1.06, this.fill + dt * .65);
    this.rip += dt; this.beat *= Math.exp(-dt * 7);
    if (this.done) this.celeb = Math.min(1.2, this.celeb + dt * .5);
    const sc = this.scale.step(dt), tw = this.twist.step(dt);

    U.uTime.value = this.clock;
    U.uAgit.value = deform ? this.agit : .2;
    U.uPause.value = this.pause;
    U.uFill.value = deform ? this.fill : 1.06;
    U.uRipple.value.set(this.ripS, this.rip, deform ? this.ripAmp : 0);
    U.uTwist.value = deform ? tw : 0;
    U.uBeat.value = this.beat;
    U.uEnd.value = st === 'running' && !snap.seg.reps && snap.seg.d >= 8 ? Math.max(0, Math.min(1, (5 - snap.left) / 5)) : 0;
    U.uRepsWait.value = st === 'running' && snap.seg.reps ? 1 : 0;
    U.uDone.value = this.done; U.uCeleb.value = this.celeb;
    return deform ? sc : 1;
  }
}
