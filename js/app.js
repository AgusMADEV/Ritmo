"use strict";
{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>{s=Math.max(0,Math.round(s));const m=Math.floor(s/60),x=s%60;return m+':'+String(x).padStart(2,'0')};
const parse=v=>{v=String(v).trim();if(!v)return 0;if(v.includes(':')){const[m,s]=v.split(':');return Math.max(0,(parseInt(m)||0)*60+(parseInt(s)||0))}return Math.max(0,parseInt(v)||0)};
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};

const PRESETS={
  'Circuito HIIT':{prep:10,rounds:3,rrest:60,ex:[{n:'Sentadillas',w:40,r:20},{n:'Flexiones',w:40,r:20},{n:'Zancadas',w:40,r:20},{n:'Plancha',w:40,r:20}]},
  'Tabata':{prep:10,rounds:8,rrest:0,ex:[{n:'Burpees',w:20,r:10}]},
  'EMOM 10':{prep:10,rounds:10,rrest:0,ex:[{n:'Cada minuto',w:60,r:0}]},
  'Fuerza 5×5':{prep:10,rounds:5,rrest:0,ex:[{n:'Sentadilla',m:'r',reps:5,w:45,r:120},{n:'Press banca',m:'r',reps:5,w:45,r:120}]},
  'Mixto':{prep:10,rounds:3,rrest:60,ex:[{n:'Dominadas',m:'r',reps:8,w:40,r:30},{n:'Comba',w:60,r:20},{n:'Fondos',m:'r',reps:12,w:40,r:30},{n:'Plancha',w:45,r:15}]},
};
let R=store.get('crono.current',null)||JSON.parse(JSON.stringify(PRESETS['Circuito HIIT']));
let saved=store.get('crono.saved',[]).map((x,i)=>x.id?x:{...x,id:'r'+Date.now().toString(36)+i}),colR=null;
const byName=(a,b)=>a.name.localeCompare(b.name,'es');
async function putRoutine(x){const {id,...body}=x;if(colR){try{await colR.doc(id).set(body);return}catch{}}store.set('crono.saved',saved)}
async function dropRoutine(id){if(colR){try{await colR.doc(id).delete();return}catch{}}store.set('crono.saved',saved)}
if(!R.name)R.name='Circuito HIIT';

/* ---------- Secuencia ---------- */
const isOn=e=>e.m==='r'?e.reps>0:e.w>0;
function build(){
  const s=[];const ex=R.ex.filter(isOn);
  if(R.prep>0)s.push({t:'prep',d:R.prep,n:ex[0]?.n||'',r:1,i:0});
  for(let r=1;r<=R.rounds;r++)ex.forEach((e,i)=>{
    s.push(e.m==='r'?{t:'work',d:Infinity,reps:e.reps,n:e.n||'Ejercicio '+(i+1),r,i}:{t:'work',d:e.w,n:e.n||'Ejercicio '+(i+1),r,i});
    const lastEx=i===ex.length-1,lastR=r===R.rounds;
    if(lastEx&&lastR)return;
    if(lastEx&&R.rrest>0)s.push({t:'rrest',d:R.rrest,n:'Descanso entre rondas',r,i});
    else if(e.r>0)s.push({t:'rest',d:e.r,n:'Descanso',r,i});
  });
  return s;
}
const LBL={prep:'Preparados',work:'¡Dale!',rest:'Descanso',rrest:'Descanso largo',done:'¡Terminado!'};

/* ---------- Motor ---------- */
let segs=build(),idx=0,acc=0,t0=0,running=false,lastSec=null,timer=null,sess=null,lastRec=null;
const credit=(i,t)=>{if(sess&&segs[i])sess.spent[i]=(sess.spent[i]||0)+t};
const elapsed=()=>acc+(running?(performance.now()-t0)/1000:0);

let ac=null;
function beep(f=880,d=.12,v=.25){if(!$('optBeep').checked)return;try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;o.type='sine';g.gain.setValueAtTime(v,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+d);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+d)}catch{}}
function say(t){if(!$('optVoice').checked)return;try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='es-ES';u.rate=1.05;speechSynthesis.speak(u)}catch{}}
let lock=null;async function wake(on){try{if(on&&!lock&&navigator.wakeLock)lock=await navigator.wakeLock.request('screen');else if(!on&&lock){await lock.release();lock=null}}catch{lock=null}}

function announce(){
  const s=segs[idx];if(!s){beep(660,.15);setTimeout(()=>beep(880,.15),180);setTimeout(()=>beep(1320,.5),360);say('Entrenamiento terminado. ¡Buen trabajo!');return}
  if(s.t==='work'){beep(1320,.45,.35);say(s.reps?s.reps+' repeticiones. '+s.n:s.n)}
  else if(s.t==='prep'){say('Prepárate')}
  else{beep(520,.45,.3);const nx=segs[idx+1];say(s.t==='rrest'?'Descanso entre rondas':'Descanso'+(nx?'. Siguiente: '+nx.n:''))}
}
function step(){
  if(!running)return;
  let s=segs[idx],e=elapsed();
  while(s&&e>=s.d){e-=s.d;credit(idx,s.d);idx++;acc=e;t0=performance.now();lastSec=null;s=segs[idx];announce()}
  if(!s){finish();return}
  if(s.reps){draw();return}
  const left=Math.ceil(s.d-e);
  if(left!==lastSec){if(left<=3&&left>=1&&lastSec!==null)beep(880,.12);lastSec=left}
  draw();
}
function play(){
  if(idx>=segs.length)restart();
  if(!segs.length)return;
  if(!sess)sess={at0:Date.now(),spent:[]};lastRec=null;
  running=true;t0=performance.now();
  if(acc===0)announce();
  clearInterval(timer);timer=setInterval(step,100);wake(true);draw();
}
function pause(){acc=elapsed();running=false;clearInterval(timer);wake(false);try{speechSynthesis.cancel()}catch{};draw()}
function finish(){running=false;clearInterval(timer);idx=segs.length;acc=0;wake(false);logSession(true);draw()}
function jump(d){const was=running;if(segs[idx])credit(idx,Math.min(elapsed(),segs[idx].d));acc=0;t0=performance.now();lastSec=null;idx=Math.max(0,Math.min(segs.length,idx+d));if(idx>=segs.length){finish();announce();return}if(was)announce();draw()}
function restart(){if(sess&&idx<segs.length){if(segs[idx])credit(idx,Math.min(elapsed(),segs[idx].d));logSession(false)}sess=null;running=false;clearInterval(timer);segs=build();idx=0;acc=0;lastSec=null;wake(false);draw()}

/* ---------- Dibujo ---------- */
const C=578.05;
function draw(){
  const s=segs[idx],stage=$('stage');
  const work=R.ex.filter(isOn);
  if(!s){
    stage.dataset.ph=segs.length?'done':'prep';
    $('phase').textContent=segs.length?LBL.done:'Sin ejercicios';$('clock').textContent=fmt(0);$('exname').textContent=segs.length?(lastRec?fmt(lastRec.dur)+' en total':'Buen trabajo'):'Añade un ejercicio';
    $('ring').style.strokeDashoffset=0;$('next').textContent=lastRec?'Guardado en tu historial':'';$('play').textContent=segs.length?'Repetir':'Empezar';
    $('leftLbl').textContent='Quedan 0:00';$('roundLbl').textContent='Ronda '+R.rounds+' / '+R.rounds;$('exLbl').textContent='Ejercicio '+work.length+' / '+work.length;
    drawProg();return;
  }
  const e=Math.min(elapsed(),s.d),left=s.d-e;
  stage.dataset.ph=s.t;
  const remSegs=segs.slice(idx+1),openN=remSegs.filter(x=>x.reps).length;
  const finLeft=remSegs.reduce((a,x)=>a+(x.reps?0:x.d),0)+(s.reps?0:left);
  $('leftLbl').textContent='Quedan '+fmt(finLeft)+(openN+(s.reps?1:0)?' + '+(openN+(s.reps?1:0))+' series':'');
  $('phase').textContent=LBL[s.t];
  $('clock').textContent=s.reps?'×'+s.reps:fmt(Math.ceil(left-1e-9));
  if(s.reps)$('phase').textContent='¡Dale! · '+fmt(Math.floor(elapsed()));
  $('exname').textContent=s.t==='rest'||s.t==='rrest'?'Respira':s.n;
  if(s.t==='prep')$('exname').textContent='Empieza con: '+s.n;
  $('ring').style.strokeDashoffset=s.reps?0:(C*(e/s.d)).toFixed(2);
  const nx=segs.slice(idx+1).find(x=>x.t==='work');
  $('next').innerHTML=s.t==='work'?(segs[idx+1]?'Después: <b>'+esc(segs[idx+1].t==='work'?(segs[idx+1].reps?segs[idx+1].reps+' × ':'')+segs[idx+1].n:LBL[segs[idx+1].t]+' '+fmt(segs[idx+1].d))+'</b>':'Último esfuerzo'):(nx?'Siguiente: <b>'+esc((nx.reps?nx.reps+' × ':'')+nx.n)+'</b>':'');
  $('roundLbl').textContent='Ronda '+s.r+' / '+R.rounds;
  $('exLbl').textContent='Ejercicio '+(s.i+1)+' / '+work.length;
  $('play').textContent=running?(s.reps?'Hecho ✓':'Pausa'):(acc>0||idx>0?'Seguir':'Empezar');
  drawProg();
}
let progKey='';
function drawProg(){
  const key=segs.length+'|'+idx;if(key===progKey)return;progKey=key;
  const D=x=>x.reps?30:x.d,tot=segs.reduce((a,x)=>a+D(x),0)||1;
  $('prog').innerHTML=segs.map((x,i)=>`<i class="${x.t==='work'?'w':''} ${i<idx?'past':''} ${i===idx?'now':''}" style="flex:${D(x)/tot}"></i>`).join('');
}

/* ---------- Editor ---------- */
function renderList(){
  $('list').innerHTML=R.ex.map((e,i)=>`<li data-i="${i}" class="${e.m==='r'?'reps':''}">
    <span class="n">${i+1}</span>
    <div class="nm"><label for="n${i}">Ejercicio</label><input id="n${i}" data-k="n" value="${esc(e.n)}"></div>
    <div><label for="m${i}">Tipo</label><select id="m${i}" data-k="m"><option value="t"${e.m==='r'?'':' selected'}>Por tiempo</option><option value="r"${e.m==='r'?' selected':''}>Por reps</option></select></div>
    ${e.m==='r'?`<div><label for="p${i}">Reps</label><input id="p${i}" data-k="reps" type="number" min="1" max="999" value="${e.reps||10}"></div>`:`<div><label for="w${i}">Trabajo</label><input id="w${i}" data-k="w" inputmode="numeric" value="${fmt(e.w)}"></div>`}
    <div><label for="r${i}">Descanso</label><input id="r${i}" data-k="r" inputmode="numeric" value="${fmt(e.r)}"></div>
    <div class="acts"><button data-a="up" aria-label="Subir">↑</button><button data-a="down" aria-label="Bajar">↓</button><button data-a="dup" aria-label="Duplicar">⧉</button><button data-a="del" aria-label="Eliminar">✕</button></div>
  </li>`).join('');
}
function renderForm(){$('prep').value=fmt(R.prep);$('rounds').value=R.rounds;$('rrest').value=fmt(R.rrest);renderList()}
function summary(){
  const s=build();let w=0,r=0,n=0;s.forEach(x=>x.reps?n++:x.t==='work'?w+=x.d:r+=x.d);
  $('sumRepsBox').hidden=!n;$('sumReps').textContent=n;
  $('sumTotal').textContent=fmt(w+r);$('sumWork').textContent=fmt(w);$('sumRest').textContent=fmt(r);
}
function changed(){store.set('crono.current',R);summary();if(!running&&idx===0&&acc===0){segs=build();progKey='';draw()}else if(!running){restart()}else{progKey=''}}
function renderSaved(){
  $('saved').innerHTML=saved.length?saved.map(x=>`<div><span>${esc(x.name)}</span><button data-l="${esc(x.id)}">Cargar</button><button data-d="${esc(x.id)}" aria-label="Borrar ${esc(x.name)}">✕</button></div>`).join(''):'<p class="hint" style="margin:0">Aún no has guardado ninguna rutina.</p>';
}
$('presets').innerHTML=Object.keys(PRESETS).map(k=>`<button data-p="${esc(k)}">${esc(k)}</button>`).join('');

let undoFn=null,toastT;
function toast(msg,fn){$('toastMsg').textContent=msg;undoFn=fn;$('undo').style.display=fn?'':'none';$('toast').classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>$('toast').classList.remove('on'),5000)}

/* ---------- Eventos ---------- */
$('play').onclick=()=>running?(segs[idx]?.reps?jump(1):pause()):play();
$('skip').onclick=()=>jump(1);
$('back').onclick=()=>{if(elapsed()>2||idx===0){acc=0;t0=performance.now();lastSec=null;draw()}else jump(-1)};
$('reset').onclick=restart;
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select,textarea,button'))return;
  if(e.code==='Space'){e.preventDefault();$('play').click()}
  else if(e.key==='ArrowRight')jump(1);else if(e.key==='ArrowLeft')$('back').click();
});
document.addEventListener('visibilitychange',()=>{if(running&&document.visibilityState==='visible'){lock=null;wake(true)}});

$('prep').onchange=e=>{R.prep=parse(e.target.value);e.target.value=fmt(R.prep);changed()};
$('rrest').onchange=e=>{R.rrest=parse(e.target.value);e.target.value=fmt(R.rrest);changed()};
$('rounds').onchange=e=>{R.rounds=Math.min(99,Math.max(1,parseInt(e.target.value)||1));e.target.value=R.rounds;changed()};
$('list').addEventListener('change',e=>{
  const li=e.target.closest('li'),k=e.target.dataset.k;if(!li||!k)return;const ex=R.ex[li.dataset.i];
  if(k==='n')ex.n=e.target.value.trim();
  else if(k==='m'){ex.m=e.target.value;if(ex.m==='r'&&!ex.reps)ex.reps=10;renderList();$('m'+li.dataset.i).focus()}
  else if(k==='reps'){ex.reps=Math.min(999,Math.max(1,parseInt(e.target.value)||1));e.target.value=ex.reps}
  else{ex[k]=parse(e.target.value);e.target.value=fmt(ex[k])}
  changed();
});
$('list').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const i=+b.closest('li').dataset.i,a=b.dataset.a;
  if(a==='up'&&i>0)[R.ex[i-1],R.ex[i]]=[R.ex[i],R.ex[i-1]];
  else if(a==='down'&&i<R.ex.length-1)[R.ex[i+1],R.ex[i]]=[R.ex[i],R.ex[i+1]];
  else if(a==='dup')R.ex.splice(i+1,0,{...R.ex[i]});
  else if(a==='del'){const [gone]=R.ex.splice(i,1);toast('Eliminado: '+(gone.n||'ejercicio'),()=>{R.ex.splice(i,0,gone);renderList();changed()})}
  renderList();changed();
});
$('addEx').onclick=()=>{const last=R.ex[R.ex.length-1];R.ex.push({n:'',m:last?.m||'t',reps:last?.reps||10,w:last?.w||30,r:last?.r??15});renderList();changed();$('n'+(R.ex.length-1)).focus()};
$('presets').onclick=e=>{const k=e.target.dataset?.p;if(!k)return;const old=JSON.parse(JSON.stringify(R));R=JSON.parse(JSON.stringify(PRESETS[k]));R.name=k;renderForm();restart();changed();toast('Cargado: '+k,()=>{R=old;renderForm();restart();changed()})};
$('saveR').onclick=()=>{const name=$('rname').value.trim()||'Rutina '+(saved.length+1);const j=saved.findIndex(x=>x.name===name);R.name=name;store.set('crono.current',R);
  const item={id:j>=0?saved[j].id:'r'+Date.now().toString(36),name,at:Date.now(),r:JSON.parse(JSON.stringify(R))};
  if(j>=0)saved[j]=item;else saved.push(item);saved.sort(byName);putRoutine(item);$('rname').value='';renderSaved();toast((j>=0?'Actualizada: ':'Guardada: ')+name)};
$('saved').onclick=e=>{
  const l=e.target.dataset.l,d=e.target.dataset.d;
  const x=saved.find(v=>v.id===(l??d));if(!x)return;
  if(l!==undefined){R=JSON.parse(JSON.stringify(x.r));R.name=x.name;renderForm();restart();changed();toast('Cargada: '+x.name)}
  if(d!==undefined){saved=saved.filter(v=>v!==x);dropRoutine(x.id);renderSaved();toast('Borrada: '+x.name,()=>{saved=[...saved,x].sort(byName);putRoutine(x);renderSaved()})}
};
$('undo').onclick=()=>{undoFn?.();undoFn=null;$('toast').classList.remove('on')};

/* ---------- Historial ---------- */
let hist=store.get('crono.history',[]),col=null,showN=10;
function logSession(completed){
  const S=sess;sess=null;if(!S)return;
  let work=0,rest=0,rounds=0;const ex={};
  segs.forEach((x,i)=>{const t=S.spent[i]||0;if(!t||x.t==='prep')return;
    if(x.t!=='work'){rest+=t;return}
    work+=t;if(t<1)return;rounds=Math.max(rounds,x.r);
    const k=x.i;ex[k]=ex[k]||{n:x.n,m:x.reps?'r':'t',sets:0,reps:0,t:0};
    ex[k].sets++;ex[k].t+=t;if(x.reps)ex[k].reps+=x.reps;});
  if(!completed&&work<10)return;
  const rec={at:Date.now(),start:S.at0,name:R.name||'Rutina personalizada',done:completed,dur:Math.round(work+rest),work:Math.round(work),rest:Math.round(rest),rounds,roundsTotal:R.rounds,
    ex:Object.keys(ex).sort((a,b)=>a-b).map(k=>({...ex[k],t:Math.round(ex[k].t)}))};
  rec.id='s'+rec.at;lastRec=completed?rec:null;
  hist=[rec,...hist.filter(h=>h.id!==rec.id)];renderHist();
  saveRec(rec);
  if(!completed)toast('Sesión incompleta guardada en el historial',()=>delRec(rec.id,true));
}
async function saveRec(rec){
  const {id,...body}=rec;
  if(col){try{await col.doc(id).set(body);return}catch(e){if(e?.code==='quota_exceeded'){toast('El historial está lleno: borra sesiones antiguas');return}}}
  store.set('crono.history',hist.slice(0,500));
}
function delRec(id,silent){
  const i=hist.findIndex(h=>h.id===id);if(i<0)return;const [gone]=hist.splice(i,1);renderHist();
  if(col)col.doc(id).delete().catch(()=>{});else store.set('crono.history',hist);
  if(!silent)toast('Sesión borrada',()=>{hist.splice(i,0,gone);renderHist();saveRec(gone)});
}
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate()};
function renderHist(){
  const now=new Date(),today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const monday=new Date(today);monday.setDate(today.getDate()-((today.getDay()+6)%7));
  const week=hist.filter(h=>h.at>=monday.getTime());
  $('kWeek').textContent=week.length;$('kTime').textContent=fmt(week.reduce((a,h)=>a+(h.dur||0),0));$('kAll').textContent=hist.length;
  const days=new Set(hist.map(h=>dayKey(h.at)));let streak=0;const d=new Date(today);
  if(!days.has(dayKey(d)))d.setDate(d.getDate()-1);
  while(days.has(dayKey(d))){streak++;d.setDate(d.getDate()-1)}
  $('kStreak').textContent=streak;
  const mins=[];for(let i=13;i>=0;i--){const x=new Date(today);x.setDate(today.getDate()-i);const k=dayKey(x);mins.push({x,m:hist.filter(h=>dayKey(h.at)===k).reduce((a,h)=>a+(h.dur||0),0)/60})}
  const mx=Math.max(10,...mins.map(v=>v.m));
  $('bars').innerHTML=mins.map((v,i)=>`<div class="${i===13?'today':''}" title="${v.x.toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'short'})}: ${Math.round(v.m)} min"><i class="${v.m?'':'z'}" style="height:${v.m/mx*100}%"></i><small>${'DLMXJVS'[v.x.getDay()]}</small></div>`).join('');
  if(!hist.length){$('hlist').innerHTML='<li class="empty">Aún no hay sesiones. Cuando termines un entrenamiento aparecerá aquí, con lo que hiciste en cada ejercicio.</li>';$('more').hidden=true;return}
  $('hlist').innerHTML=hist.slice(0,showN).map(h=>{
    const dt=new Date(h.at),when=dt.toLocaleDateString('es-ES',{weekday:'short',day:'numeric',month:'short'})+' · '+dt.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
    const rows=(h.ex||[]).map(e=>`<tr><td>${esc(e.n)}</td><td>${e.sets} ${e.sets===1?'serie':'series'} · ${e.m==='r'?esc(e.reps)+' reps · media '+fmt(e.t/e.sets):fmt(e.t)}</td></tr>`).join('');
    return `<li><div class="hhead"><div class="t"><b>${esc(h.name)}</b><span>${esc(when)} · ${esc(h.rounds)}/${esc(h.roundsTotal)} rondas · trabajo ${fmt(h.work)}</span></div>
      <span class="badge ${h.done?'':'part'}">${h.done?'Completa':'Incompleta'}</span><span class="d">${fmt(h.dur)}</span>
      <button class="del" data-del="${esc(h.id)}" aria-label="Borrar sesión">✕</button></div>
      ${rows?`<details><summary>Detalle por ejercicio</summary><table>${rows}</table></details>`:''}</li>`}).join('');
  $('more').hidden=hist.length<=showN;
}
$('hlist').onclick=e=>{const b=e.target.closest('[data-del]');if(b)delRec(b.dataset.del)};
$('more').onclick=()=>{showN+=20;renderHist()};
addEventListener('claude:export',e=>e.detail.setRows('#hlist',hist.map(h=>({Fecha:new Date(h.at).toLocaleString('es-ES'),Rutina:h.name,Estado:h.done?'Completa':'Incompleta',Duración:fmt(h.dur),Trabajo:fmt(h.work),Rondas:h.rounds+'/'+h.roundsTotal,Ejercicios:(h.ex||[]).map(x=>x.n+' '+x.sets+'×'+(x.m==='r'?x.reps/x.sets+' reps':fmt(x.t/x.sets))).join('; ')}))));
function syncRoutines(c){
  const note=$('savedNote');let first=true;
  c.onSnapshot(snap=>{
    colR=c;
    const remote=snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.r&&x.name);
    if(!snap.metadata.fromCache&&first){
      first=false;note.textContent='Guardadas en tu cuenta: las tienes en cualquier dispositivo.';
      if(!store.get('crono.savedSynced',false)){
        const names=new Set(remote.map(x=>x.name)),pend=saved.filter(x=>!names.has(x.name));
        store.set('crono.savedSynced',true);
        (async()=>{for(const x of pend)await putRoutine(x)})();
        saved=[...remote,...pend].sort(byName);store.set('crono.saved',saved);renderSaved();return;
      }
    }
    if(!snap.metadata.fromCache)store.set('crono.saved',remote);
    if(!first||snap.docs.length)saved=remote.sort(byName);
    renderSaved();
  },()=>{colR=null;note.textContent='Se guardan en este navegador.'});
}
// Dónde se sincronizan los datos: la base de datos del artifact en claude.ai,
// o Supabase (js/cloud.js) en la app. Sin ninguna, todo queda en el dispositivo.
async function getRoot(){
  if(window.claude?.use){
    const [db,user]=await Promise.all([window.claude.use('db'),window.claude.use('user')]);
    const id=db&&user?await user.id():null;
    return id?db.doc('data/users/'+id+'/app'):null;
  }
  return (await window.RitmoCloud?.ready)||null;
}
async function initDb(){
  const note=$('histNote');
  try{
    const root=await getRoot();
    if(!root){note.textContent='Guardado solo en este dispositivo.';return}
    syncRoutines(root.collection('routines'));
    const c=root.collection('history');
    const t=setTimeout(()=>{note.textContent='No se puede conectar con tu historial ahora mismo; se muestra la copia de este navegador.'},10000);
    let migrated=false;
    c.orderBy('at','desc').onSnapshot(snap=>{
      col=c;
      const remote=snap.docs.map(d=>({id:d.id,...d.data()}));
      const ids=new Set(remote.map(r=>r.id));
      const pend=migrated?[]:hist.filter(h=>!ids.has(h.id));
      if(!snap.metadata.fromCache){clearTimeout(t);note.textContent='Guardado en tu cuenta: lo ves desde cualquier dispositivo. Solo tú puedes verlo.';
        if(!migrated){migrated=true;store.set('crono.history',[]);(async()=>{for(const h of pend)await saveRec(h)})()}}
      hist=[...remote,...pend].sort((a,b)=>b.at-a.at);renderHist();
    },err=>{clearTimeout(t);col=null;note.textContent='Guardado solo en este dispositivo.'});
  }catch{note.textContent='Guardado solo en este dispositivo.'}
}

/* ---------- Arranque (conserva estado si la página se recarga) ---------- */
function start(d){
  if(d?.R){R=d.R;segs=build();idx=Math.min(d.idx||0,segs.length);acc=d.acc||0}
  if(d?.sess)sess=d.sess;
  renderForm();summary();renderSaved();renderHist();draw();initDb();
}
window.claude?.hot?.snapshot?.(()=>({R,idx,acc:elapsed(),sess}));
window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??{});

/* ---------- App instalable (PWA) ---------- */
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)&&!window.claude)
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
}
