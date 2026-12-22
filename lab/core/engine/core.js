/* ==========================================================================
   Liquid Core · núcleo de render de los cronómetros visuales de Ritmo.
   Uso:
     const core = new LiquidCore(canvas, { shape: 'ring', palette: 'Ritmo' });
     core.bind(timer);          // un Timer de ./timer.js
   Una forma nueva solo necesita añadirse a SHAPES con su curve(u); el cristal,
   el fluido, los segmentos, el movimiento y la refracción son los mismos.
   ========================================================================== */
import * as T from '../../vendor/three-r188.min.js';
import { tubeVS, FLUID_FS, GLASS_FS, WIRE_FS, BACK_VS, BACK_FS } from './shaders.js';
import { Motion } from './motion.js';

export const SHAPES = {
  ring: {
    name: 'Anillo', closed: true, tubeR: .36, fit: 4.15,
    curve: /* glsl */`uniform float uR; vec3 curve(float u){ float th=u*6.2831853; return vec3(sin(th),cos(th),0.)*uR; }`,
    uniforms: { uR: 1.5 },
  },
};

export const PALETTES = {
  Ritmo: { work: '#ff7f5c', reps: '#ff7fbf', rest: '#e6e9f4', rrest: '#ade7e0', prep: '#8f98b8' },
  Referencia: { work: '#33d6c5', reps: '#4fb4ff', rest: '#ff6f61', rrest: '#ff4f9a', prep: '#8f98b8' },
};
const kindOf = s => s.reps ? 'reps' : s.t;

export class LiquidCore {
  constructor(canvas, o = {}) {
    this.layers = { geometry: false, glass: true, fluid: true, segments: true, engine: true, motion: true };
    const R = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(35, 1, .1, 100);
    this.root = new T.Group(); this.scene.add(this.root);
    this.rt = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
    this.composer = new T.EffectComposer(R);
    this.composer.addPass(new T.RenderPass(this.scene, this.camera));
    this.bloom = new T.UnrealBloomPass(new T.Vector2(1, 1), .32, .6, .82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new T.OutputPass());

    this.TW = 1024; this.tdata = new Uint8Array(this.TW * 4);
    const tex = this.segTex = new T.DataTexture(this.tdata, this.TW, 1, T.RGBAFormat);
    tex.colorSpace = T.SRGBColorSpace; tex.magFilter = tex.minFilter = T.NearestFilter; tex.generateMipmaps = false;

    const f = v => ({ value: v });
    this.U = {
      uTime: f(0), uAgit: f(.2), uProg: f(0), uCurA: f(0), uCurB: f(0), uEnd: f(0), uBeat: f(0), uPause: f(0), uMono: f(0),
      uCeleb: f(0), uDone: f(0), uRepsWait: f(0), uFill: f(0), uTwist: f(0), uRipple: f(new T.Vector3(0, 99, 0)), uSeg: f(tex),
      tScene: f(this.rt.texture), uRes: f(new T.Vector2(1, 1)), uIor: f(1.45), uDisp: f(.022), uThick: f(.07),
    };
    this.motion = new Motion(this.U);

    // Fondo que el cristal refracta
    this.back = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { uTint: f(new T.Color(.5, .5, .6)), uTime: this.U.uTime, uRes: this.U.uRes }, vertexShader: BACK_VS, fragmentShader: BACK_FS, depthWrite: false,
    }));
    this.back.frustumCulled = false; this.back.renderOrder = -1; this.scene.add(this.back);
    this.tint = new T.Color(.5, .5, .6);

    this.pal = o.palette || 'Ritmo';
    this.setShape(o.shape || 'ring');
    this.ptr = { x: 0, y: 0, tx: 0, ty: 0 };
    addEventListener('pointermove', e => { this.ptr.tx = e.clientX / innerWidth - .5; this.ptr.ty = e.clientY / innerHeight - .5; });
    addEventListener('resize', () => this.resize());
    this.resize();
    this.last = performance.now();
    const loop = now => { this.frame(Math.min(.05, (now - this.last) / 1000)); this.last = now; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /* Paso 1 · geometría: un plano subdividido que el vertex shader curva en tubo */
  setShape(name) {
    const S = this.shape = SHAPES[name];
    if (this.group) { this.root.remove(this.group); this.group.traverse(o => o.material?.dispose()); }
    const per = { uTubeR: { value: S.tubeR }, uClosed: { value: S.closed ? 1 : 0 } };
    for (const [k, v] of Object.entries(S.uniforms)) per[k] = { value: v };
    const geo = new T.PlaneGeometry(1, 1, 560, 48); geo.translate(.5, .5, 0);
    const vs = tubeVS(S.curve);
    const mat = (fs, fluid, extra = {}) => new T.ShaderMaterial({ uniforms: { ...this.U, ...per, uFluid: { value: fluid } }, vertexShader: vs, fragmentShader: fs, side: T.DoubleSide, ...extra });
    const mesh = (m, order) => { const x = new T.Mesh(geo, m); x.frustumCulled = false; x.renderOrder = order; return x; };
    this.fluid = mesh(mat(FLUID_FS, 1), 0);
    this.glass = mesh(mat(GLASS_FS, 0), 2);
    this.wire = mesh(mat(WIRE_FS, 0, { wireframe: true, transparent: true, depthWrite: false }), 3);
    this.group = new T.Group(); this.group.add(this.fluid, this.glass, this.wire);
    this.root.add(this.group); this.resize();
  }

  setPalette(name) { this.pal = name; if (this.timer) this.paint(); }

  /* Paso 4 · segmentos: una textura con el color de cada instante (RGB) y el índice del tramo (A) */
  paint() {
    const P = PALETTES[this.pal], t = this.timer;
    let k = 0;
    for (let i = 0; i < this.TW; i++) {
      const tt = (i + .5) / this.TW * t.total;
      while (k < t.plan.length - 1 && tt >= t.at[k] + t.nom[k]) k++;
      const h = P[kindOf(t.plan[k])];
      this.tdata.set([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), (k * 53) % 256], i * 4);
    }
    this.segTex.needsUpdate = true;
  }

  /* Paso 5 · conexión con el motor del cronómetro */
  bind(timer) {
    this.timer = timer; this.paint();
    for (const ev of ['load', 'reset', 'start', 'pause', 'resume', 'phase', 'round', 'beat', 'done'])
      timer.addEventListener(ev, e => { if (ev === 'load') this.paint(); if (this.layers.engine) this.motion.on(ev, e.detail, timer.snapshot()); });
  }

  resize() {
    const w = innerWidth, h = innerHeight, a = w / h, fit = 2 * Math.tan(T.MathUtils.degToRad(17.5));
    this.camera.aspect = a; this.camera.position.set(0, 0, Math.max(8.6, (this.shape?.fit || 4) * (a < .8 ? 1.0 : 1.12) / (fit * a)));
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    const b = this.renderer.getDrawingBufferSize(new T.Vector2());
    this.rt.setSize(b.x, b.y); this.U.uRes.value.copy(b);
  }

  frame(dt) {
    const L = this.layers, t = this.timer;
    if (!t) return;
    if (L.engine) t.tick(dt);
    const snap = L.engine ? t.snapshot() : { state: 'idle', seg: t.plan[0], left: 0, prog: 0, curA: -1, curB: -1 };
    const sc = this.motion.update(dt, snap, L.motion);
    const U = this.U;
    U.uProg.value = snap.state === 'idle' ? -1 : snap.prog; // en reposo no hay nada hecho
    U.uCurA.value = snap.state === 'idle' ? -1 : snap.curA; U.uCurB.value = snap.state === 'idle' ? -1 : snap.curB;
    U.uMono.value = L.segments ? 0 : 1;
    this.fluid.visible = L.fluid;
    this.group.scale.setScalar(sc);
    const p = this.ptr; p.x += (p.tx - p.x) * .05; p.y += (p.ty - p.y) * .05;
    this.root.rotation.y = p.x * .35 + Math.sin(U.uTime.value * .2) * .05;
    this.root.rotation.x = p.y * .25 + Math.cos(U.uTime.value * .17) * .035;
    const ph = snap.state === 'running' || snap.state === 'paused' ? PALETTES[this.pal][kindOf(snap.seg)] : '#8f98b8';
    this.tint.lerp(new T.Color(ph), 1 - Math.exp(-dt * 2)); this.back.material.uniforms.uTint.value.copy(this.tint);
    this.bloom.strength = .3 + U.uEnd.value * .35 + U.uBeat.value * .4 + (U.uDone.value ? .25 * Math.max(0, 1 - Math.abs(U.uCeleb.value - .5) * 2) : 0);

    // Paso 2 · refracción: primero la escena sin cristal a una textura; luego el cristal la desvía
    this.glass.visible = false; this.wire.visible = false;
    this.renderer.setRenderTarget(this.rt); this.renderer.render(this.scene, this.camera); this.renderer.setRenderTarget(null);
    this.glass.visible = L.glass; this.wire.visible = L.geometry;
    this.composer.render(dt);
  }
}
