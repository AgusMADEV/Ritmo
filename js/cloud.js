"use strict";
/*
 * Sincronización entre dispositivos con Supabase.
 * Inicio de sesión con email y contraseña (no necesita editar plantillas de email).
 *
 * Ofrece a app.js la misma forma que la base de datos de los artifacts de
 * Claude (collection → doc().set/delete, orderBy().onSnapshot), así el resto
 * de la app no sabe dónde se guardan los datos.
 *
 * Funciona sin conexión: cada cambio se aplica al momento en una copia local
 * y se apunta en una cola (outbox) que se sube en cuanto hay red.
 */
{
  const cfg = window.RITMO_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseKey);
  const $ = (id) => document.getElementById(id);
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };

  let sb = null, uid = null, recovering = false;
  const listeners = new Map(); // colección → Set de {field, dir, next}

  /* ---------- Copia local y cola de cambios ---------- */
  const cacheKey = (coll) => `ritmo.cloud.${uid}.${coll}`;
  const outboxKey = () => `ritmo.cloud.${uid}.outbox`;
  const outbox = () => ls.get(outboxKey(), []);

  function view(coll) {
    const m = new Map(ls.get(cacheKey(coll), []).map((r) => [r.id, r.body]));
    for (const op of outbox()) if (op.coll === coll) op.body ? m.set(op.id, op.body) : m.delete(op.id);
    return [...m].map(([id, body]) => ({ id, body }));
  }

  function applyToCache(op) {
    const rows = ls.get(cacheKey(op.coll), []).filter((r) => r.id !== op.id);
    if (op.body) rows.push({ id: op.id, body: op.body });
    ls.set(cacheKey(op.coll), rows);
  }

  function emit(coll, fromCache) {
    const rows = view(coll);
    for (const l of listeners.get(coll) || []) {
      const sorted = rows.slice();
      if (l.field) sorted.sort((a, b) => {
        const x = a.body[l.field], y = b.body[l.field];
        const c = x < y ? -1 : x > y ? 1 : 0;
        return l.dir === 'desc' ? -c : c;
      });
      const metadata = { fromCache, hasPendingWrites: outbox().length > 0 };
      const docs = sorted.map((r) => ({ id: r.id, exists: true, data: () => r.body, metadata }));
      try { l.next({ docs, size: docs.length, empty: !docs.length, metadata, docChanges: () => [] }); } catch (e) { console.error(e); }
    }
  }

  let flushing = null;
  function flush() {
    if (!sb || !navigator.onLine) return Promise.resolve();
    if (flushing) return flushing;
    return (flushing = (async () => {
      await null; // que `flushing` quede asignado antes de que pueda terminar
      try {
        for (let ob = outbox(); ob.length; ob = outbox()) {
          const op = ob[0];
          const { error } = op.body
            ? await sb.from('docs').upsert(
                { user_id: uid, coll: op.coll, id: op.id, body: op.body, updated_at: new Date().toISOString() },
                { onConflict: 'user_id,coll,id' })
            : await sb.from('docs').delete().eq('coll', op.coll).eq('id', op.id);
          if (error) {
            // Un dato inválido no se arregla reintentando: se descarta ese cambio.
            // Cualquier otro error (red, permisos, sesión) deja el cambio en cola.
            if (error.code && /^(22|23)/.test(error.code)) console.warn('Cambio descartado', op, error);
            else throw error;
          } else applyToCache(op);
          const rest = outbox(); rest.shift(); ls.set(outboxKey(), rest);
        }
      } catch (e) {
        console.warn('Sincronización pendiente:', e?.message || e);
      } finally {
        flushing = null;
        updateStatus();
      }
    })());
  }

  function enqueue(coll, id, body) {
    ls.set(outboxKey(), [...outbox(), { coll, id, body: body ? JSON.parse(JSON.stringify(body)) : null }]);
    emit(coll, true);
    updateStatus();
    flush();
  }

  async function refresh() {
    await flush();
    if (outbox().length) return; // sin red: seguimos con la copia local
    for (const coll of listeners.keys()) {
      const { data, error } = await sb.from('docs').select('id, body').eq('coll', coll);
      if (error) return;
      ls.set(cacheKey(coll), data);
      emit(coll, false);
    }
  }
  let refreshT = null;
  const refreshSoon = () => { clearTimeout(refreshT); refreshT = setTimeout(refresh, 300); };

  /* ---------- Interfaz para app.js ---------- */
  function query(coll, field, dir) {
    return {
      onSnapshot(next) {
        const l = { field, dir, next };
        if (!listeners.has(coll)) listeners.set(coll, new Set());
        listeners.get(coll).add(l);
        // Primero la copia local (instantánea y sin red), luego la del servidor.
        setTimeout(() => {
          if (ls.get(cacheKey(coll), null) !== null || outbox().length) emit(coll, true);
          refreshSoon();
        }, 0);
        return () => listeners.get(coll)?.delete(l);
      },
    };
  }
  const root = {
    collection(coll) {
      return {
        ...query(coll),
        orderBy: (field, dir = 'asc') => query(coll, field, dir),
        doc: (id) => ({
          set: async (body) => enqueue(coll, id, body),
          delete: async () => enqueue(coll, id, null),
        }),
      };
    },
  };

  /* ---------- Cuenta: inicio de sesión con código por email ---------- */
  function updateStatus() {
    const el = $('accSync');
    if (!el || !uid) return;
    const n = outbox().length;
    el.textContent = n
      ? `${n} ${n === 1 ? 'cambio pendiente' : 'cambios pendientes'} de subir${navigator.onLine ? '…' : ' (sin conexión)'}`
      : 'Todo sincronizado.';
  }

  function show(state, email) {
    const card = $('account');
    if (!card) return;
    card.hidden = false;
    $('accOut').hidden = state !== 'out';
    $('accIn').hidden = state !== 'in';
    if (state === 'in') { $('accEmail').textContent = email || 'tu cuenta'; updateStatus(); }
  }
  const msg = (t) => { const el = $('accMsg'); if (el) el.textContent = t || ''; };

  function loadLib() {
    if (window.supabase) return Promise.resolve();
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = 'js/vendor/supabase.js';
      s.onload = ok; s.onerror = ko;
      document.head.appendChild(s);
    });
  }

  async function init() {
    if (!configured || window.claude) return null;
    try { await loadLib(); } catch { return null; }
    recovering = /type=recovery/.test(location.hash + location.search);
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });

    let session = null;
    try { session = (await sb.auth.getSession()).data.session; } catch {}
    const known = ls.get('ritmo.cloud.user', null);
    if (session) {
      uid = session.user.id;
      ls.set('ritmo.cloud.user', { id: uid, email: session.user.email });
    } else if (known && !navigator.onLine) {
      uid = known.id; // sin red: seguimos con la cuenta conocida y subimos al volver
    }

    // Entrar desde el enlace del email en otra pestaña, o cerrar sesión: recargar.
    // Entrar o cerrar sesión (aquí o desde el enlace de un email): recargar.
    // Si se viene del enlace de "he olvidado la contraseña", pedir la nueva.
    let reloadT = null;
    sb.auth.onAuthStateChange((event, s) => {
      const id = s?.user?.id || null;
      if (event === 'PASSWORD_RECOVERY') {
        recovering = true; clearTimeout(reloadT);
        setTimeout(() => { $('accReset').hidden = false; $('accNewPass').focus(); }, 0);
        return;
      }
      if ((event === 'SIGNED_IN' && id && id !== uid) || (event === 'SIGNED_OUT' && uid && navigator.onLine)) {
        if (id) ls.set('ritmo.cloud.user', { id, email: s.user.email });
        clearTimeout(reloadT);
        reloadT = setTimeout(() => { if (!recovering) location.reload(); }, 400);
      }
    });

    bindUI();
    if (recovering) $('accReset').hidden = false;
    if (!uid) { show('out'); return null; }
    show('in', session?.user?.email || known?.email);

    addEventListener('online', refreshSoon);
    addEventListener('offline', updateStatus);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshSoon(); });
    if (session) {
      sb.channel('ritmo-docs')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: `user_id=eq.${uid}` }, refreshSoon)
        .subscribe();
    }
    return root;
  }

  const ERR = {
    'Invalid login credentials': 'Email o contraseña incorrectos.',
    'Email not confirmed': 'Aún no has confirmado tu email. Busca el email de confirmación y pulsa el enlace; después entra aquí.',
    'User already registered': 'Ya existe una cuenta con ese email. Pulsa «Entrar».',
  };
  const errText = (e) => ERR[e?.message] || (/rate limit/i.test(e?.message || '')
    ? 'Demasiados intentos o emails seguidos. Espera un rato y vuelve a probar.'
    : 'No se pudo completar: ' + (e?.message || 'error de conexión'));
  const here = () => location.origin + location.pathname;

  function bindUI() {
    const mail = () => $('accMail').value.trim();
    const pass = () => $('accPass').value;
    const busy = (on) => { for (const id of ['accLogin', 'accSignup', 'accForgot']) $(id).disabled = on; };

    $('accForm').onsubmit = async (e) => {
      e.preventDefault();
      busy(true); msg('Entrando…');
      const { error } = await sb.auth.signInWithPassword({ email: mail(), password: pass() });
      busy(false);
      msg(error ? errText(error) : '¡Dentro! Cargando tus datos…'); // al entrar, la página se recarga
    };
    $('accSignup').onclick = async () => {
      if (!$('accForm').reportValidity()) return;
      busy(true); msg('Creando la cuenta…');
      const { data, error } = await sb.auth.signUp({ email: mail(), password: pass(), options: { emailRedirectTo: here() } });
      busy(false);
      if (error) msg(errText(error));
      else if (data.session) msg('¡Cuenta creada! Cargando…');
      else if (data.user && !data.user.identities?.length) msg(ERR['User already registered']);
      else msg('Te hemos enviado un email a ' + mail() + ' para confirmar la cuenta. Pulsa el enlace y después entra aquí con tu email y contraseña.');
    };
    $('accForgot').onclick = async () => {
      if (!$('accMail').reportValidity()) return;
      busy(true);
      const { error } = await sb.auth.resetPasswordForEmail(mail(), { redirectTo: here() });
      busy(false);
      msg(error ? errText(error) : 'Te hemos enviado un email a ' + mail() + ' con un enlace para poner una contraseña nueva.');
    };
    $('accReset').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: $('accNewPass').value });
      if (error) { msg(errText(error)); return; }
      $('accReset').hidden = true; recovering = false;
      history.replaceState(null, '', here());
      msg('Contraseña cambiada. Ya puedes entrar con ella en todos tus dispositivos.');
    };
    $('accLogout').onclick = async () => {
      await flush();
      if (outbox().length) {
        msg('Hay cambios sin subir. Conéctate a internet antes de cerrar sesión para no perderlos.');
        return;
      }
      // Se borra la copia local de esta cuenta para que no quede en el dispositivo.
      for (const k of ['crono.saved', 'crono.savedSynced', 'crono.history', 'ritmo.cloud.user',
        `ritmo.cloud.${uid}.routines`, `ritmo.cloud.${uid}.history`, outboxKey()]) ls.del(k);
      await sb.auth.signOut();
      location.reload();
    };
  }

  window.RitmoCloud = { ready: init() };
}
