/* ==========================================================================
   Shaders del motor Liquid Core.
   Todo diseño es un tubo que sigue una curve(u) (u = instante de la sesión,
   de 0 a 1). Cada forma solo aporta su curve(); cristal, fluido, segmentos y
   deformaciones son comunes.
   ========================================================================== */

export const NOISE = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 nm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=nm.x;p1*=nm.y;p2*=nm.z;p3*=nm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

/* Paso 4 · segmentos: color de cada instante y sus estados */
export const SESSION = /* glsl */`
uniform sampler2D uSeg;
uniform float uProg,uCurA,uCurB,uEnd,uBeat,uTime,uAgit,uPause,uMono,uCeleb,uDone,uRepsWait;
vec3 segAt(float s){ return texture2D(uSeg,vec2(clamp(s,0.,1.),.5)).rgb; }
vec3 sessionColor(float s, vec2 q){
  float n=snoise(vec3(s*14.,q*1.3+uTime*(.06+.3*uAgit)));
  vec3 c=vec3(0.);
  for(int i=-2;i<=2;i++) c+=segAt(s+float(i)*.006+n*.014);
  c/=5.;
  if(uMono>.5) c=vec3(.5,.82,.95)*(.85+.15*n);
  float m=smoothstep(.2,.95,snoise(vec3(s*26.,q*1.6+uTime*.18)));
  c=mix(c,c*1.18+.04,m*.4);
  float l=dot(c,vec3(.299,.587,.114));
  // lo hecho pierde el color (y lo recupera cuando la celebración final pasa por encima)
  float done=smoothstep(uProg+.0015,uProg-.0015,s)*(1.-uDone*smoothstep(uCeleb,uCeleb-.04,s));
  c=mix(c,vec3(l)*.28+.015,done*.88);
  c=mix(c,vec3(l)*.8,uPause*.3);
  float cur=step(uCurA,s)*step(s,uCurB)*(1.-uDone);
  c*=1.+cur*(.22+uEnd*.45+uBeat*1.3+uRepsWait*.28*sin(uTime*2.6));
  c+=vec3(1.)*smoothstep(.003,0.,abs(s-uProg))*1.1*(1.-uDone);
  c+=vec3(1.)*exp(-pow((s-uCeleb)/.03,2.))*uDone*1.5;
  return c;
}`;

/* Paso 1 · geometría: tubo procedural a lo largo de curve(u). Paso 6 · deformaciones del fluido. */
export const tubeVS = curve => /* glsl */`
uniform float uTime,uAgit,uTubeR,uFluid,uFill,uTwist,uClosed;
uniform vec3 uRipple; // instante, edad, fuerza de la onda que provoca cada cambio de fase
varying float vS; varying vec3 vN; varying vec3 vV; varying vec2 vQ;
${NOISE}
${curve}
void main(){
  float u=uv.x, v=uv.y*6.2831853, e=.0012;
  vec3 c=curve(u); vec3 Tn=normalize(curve(u+e)-curve(u-e));
  vec3 N=normalize(cross(Tn,vec3(0.,0.,1.))); vec3 B=normalize(cross(Tn,N));
  vec3 dir=N*cos(v)+B*sin(v);
  float vv=v+uTwist*6.2831853*uFluid;
  vec2 q=uClosed>.5?vec2(cos(u*6.2831853),sin(u*6.2831853))*1.6:vec2(u*8.,0.);
  float r=uTubeR;
  if(uFluid>.5){
    float spd=.1+.5*uAgit;
    float n1=snoise(vec3(q,uTime*spd));
    float n2=snoise(vec3(q*2.4+7.,uTime*spd*1.8));
    r=uTubeR*(.44+.2*n1+.1*n2*(.5+uAgit));
    r+=uTubeR*uAgit*.07*snoise(vec3(q*5.+vec2(cos(vv),sin(vv))*.7,uTime*2.6));
    c+=(N*snoise(vec3(q*.8+3.,uTime*spd*.7))+B*snoise(vec3(q*.8+9.,uTime*spd*.7)))*uTubeR*.13;
    float ds=abs(u-uRipple.x); if(uClosed>.5) ds=min(ds,1.-ds);
    r*=1.+exp(-pow((ds-uRipple.y*.2)/.028,2.))*exp(-uRipple.y*1.2)*uRipple.z*.55;
    r*=smoothstep(uFill,uFill-.035,u);
    r=min(r,uTubeR*.8);
  }
  if(uClosed<.5){ float k=abs(u-.5)*2.; r*=sqrt(max(0.,1.-pow(max(0.,k-.9)/.1,2.))); }
  vec3 p=c+dir*r;
  vS=u; vQ=vec2(cos(vv),sin(vv))+q*.3;
  vN=normalize(normalMatrix*dir);
  vec4 mv=modelViewMatrix*vec4(p,1.); vV=-mv.xyz;
  gl_Position=projectionMatrix*mv;
}`;

/* Paso 3 · fluido */
export const FLUID_FS = /* glsl */`
varying float vS; varying vec3 vN; varying vec3 vV; varying vec2 vQ;
${NOISE}
${SESSION}
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(vV); if(dot(N,V)<0.) N=-N;
  vec3 c=sessionColor(vS,vQ);
  float ndv=clamp(dot(N,V),0.,1.);
  c*=.24+.7*pow(ndv,.8);                                   // volumen: más denso en el centro
  c+=sessionColor(vS,vQ)*pow(1.-ndv,3.)*.25;               // luz que atraviesa los bordes
  c+=pow(max(dot(reflect(-V,N),normalize(vec3(-.4,.7,.6))),0.),40.)*.3;
  gl_FragColor=vec4(c,1.);
}`;

/* Paso 2 · cristal con refracción real: muestrea la escena ya pintada (fondo y fluido)
   desviada según la normal, con dispersión cromática, reflejo de estudio e iridiscencia */
export const GLASS_FS = /* glsl */`
uniform sampler2D tScene, uSeg; uniform vec2 uRes; uniform float uIor,uDisp,uThick,uTime,uPause;
varying float vS; varying vec3 vN; varying vec3 vV; varying vec2 vQ;
vec3 env(vec3 R){
  vec3 c=mix(vec3(.015,.016,.03),vec3(.16,.18,.24),.5+.5*R.y);
  c+=vec3(1.)*smoothstep(.86,.975,dot(R,normalize(vec3(-.55,.72,.42))))*2.4;
  c+=vec3(.62,.74,1.)*smoothstep(.9,.99,dot(R,normalize(vec3(.82,-.22,.52))))*1.1;
  c+=vec3(1.,.72,.62)*pow(max(-R.y,0.),5.)*.18;
  return c;
}
vec3 tap(vec2 uv){ return texture2D(tScene,clamp(uv,vec2(.001),vec2(.999))).rgb; }
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(vV);
  float ndv=dot(N,V); if(ndv<0.) discard;
  vec2 suv=gl_FragCoord.xy/uRes;
  vec3 I=-V; float th=uThick*(.4+.6*ndv);
  vec3 rr=refract(I,N,1./uIor), rg=refract(I,N,1./(uIor+uDisp)), rb=refract(I,N,1./(uIor+2.*uDisp));
  vec2 o=vec2(1.5/uRes.x,0.);
  vec3 col=vec3(
    (tap(suv+(rr.xy-I.xy)*th).r+tap(suv+(rr.xy-I.xy)*th+o).r)*.5,
    (tap(suv+(rg.xy-I.xy)*th).g+tap(suv+(rg.xy-I.xy)*th+o.yx).g)*.5,
    (tap(suv+(rb.xy-I.xy)*th).b+tap(suv+(rb.xy-I.xy)*th-o).b)*.5);
  col*=vec3(.93,.97,1.);
  float F=.04+.96*pow(1.-ndv,5.);
  vec3 film=.5+.5*cos(6.2831*(pow(1.-ndv,1.4)*1.3+vS*.7+uTime*.02+vec3(0.,.33,.67)));
  vec3 R=reflect(I,N);
  col=mix(col,env(R)*mix(vec3(1.),film,.6),clamp(F*1.6,0.,1.));
  col+=film*pow(1.-ndv,3.)*.22*(1.-uPause*.5);
  // marcas grabadas en el cristal en cada cambio de tramo
  float w=.0006;
  float a=texture2D(uSeg,vec2(clamp(vS-w,0.,1.),.5)).a, b=texture2D(uSeg,vec2(clamp(vS+w,0.,1.),.5)).a;
  col+=vec3(step(.001,abs(a-b))*.2*ndv*ndv);
  gl_FragColor=vec4(col,1.);
}`;

export const WIRE_FS = /* glsl */`
void main(){ gl_FragColor=vec4(.35,.85,.8,.55); }`;

/* Fondo: lo que el cristal refracta. Manchas suaves teñidas por la fase actual */
export const BACK_VS = /* glsl */`
varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,.9999,1.); }`;
export const BACK_FS = /* glsl */`
uniform vec3 uTint; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
${NOISE}
void main(){
  vec2 p=(vUv-.5)*vec2(uRes.x/uRes.y,1.);
  vec3 c=vec3(.0035,.004,.008);
  float n=snoise(vec3(p*1.3,uTime*.04));
  c+=uTint*.016*smoothstep(1.1,.1,length(p-vec2(.15*n,.05)));
  c+=vec3(.12,.2,.35)*.05*smoothstep(.9,0.,length(p-vec2(-.55,.42)));
  c+=vec3(.35,.14,.25)*.045*smoothstep(.9,0.,length(p-vec2(.6,-.38)));
  c*=1.-.35*smoothstep(.5,1.2,length(p));
  gl_FragColor=vec4(c,1.);
}`;
