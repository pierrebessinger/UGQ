// ============================================================
// Ultimate Global Quest Exchange — shared frontend library
// Loaded by every page, after config.js and the Supabase SDK.
// Keeping this in one file means every page gets the same
// escaping, error handling, and auth logic — no drift between
// pages that were each hand-edited under time pressure.
// ============================================================

// The CDN library is exposed as window.supabase. Replace it with the client
// (guarded so the file is safe to load twice). Pages use the bare name `supabase`.
if (typeof window.supabase.createClient === 'function') {
  window.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

/**
 * Escape a value before inserting it into innerHTML. Every field
 * that came from a database row (species, grade, town, email, etc.)
 * was typed by a user, and must be escaped before it goes into a
 * template string — otherwise a seller listing an animal called
 * `<img src=x onerror=alert(1)>` would run in every buyer's browser
 * the moment they viewed the listing. This is the single point that
 * guarantees that never happens, as long as every render function
 * routes user text through it.
 */
function esc(value){
  if(value === null || value === undefined) return '';
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/** Format a number as South African Rand, e.g. fmtZAR(185000) -> "R 185,000" */
function fmtZAR(n){
  if(n === null || n === undefined || isNaN(n)) return '—';
  return 'R ' + Number(n).toLocaleString('en-ZA');
}

/** Current Supabase session, or null if not logged in. */
async function getSession(){
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

/** The profiles row for a user id, or null on error. */
async function getProfile(userId){
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if(error){ console.error('getProfile failed:', error.message); return null; }
  return data;
}

/**
 * Redirects to auth.html if nobody is logged in. Use at the top of
 * any page or action that should never run for an anonymous visitor.
 * Returns the user object if logged in, or null (having already
 * redirected) if not — always check the return value.
 */
async function requireAuth(){
  const session = await getSession();
  if(!session){
    window.location.href = 'auth.html';
    return null;
  }
  return session.user;
}

/**
 * Redirects non-admins away. Returns {user, profile} on success.
 * Note this is a UX convenience, not the real security boundary —
 * the real boundary is the RLS policies in Supabase, which refuse
 * the underlying queries regardless of what this function does.
 */
async function requireAdmin(){
  const user = await requireAuth();
  if(!user) return null;
  const profile = await getProfile(user.id);
  if(!profile || profile.role !== 'admin'){
    window.location.href = 'index.html';
    return null;
  }
  return { user, profile };
}

async function logOut(){
  await supabase.auth.signOut();
  window.location.href = 'auth.html';
}

/** A small, consistent toast for success/error messages instead of alert(). */
function toast(message, kind = 'error'){
  let el = document.getElementById('ugq-toast');
  if(!el){
    el = document.createElement('div');
    el.id = 'ugq-toast';
    el.style.cssText = [
      'position:fixed', 'bottom:22px', 'left:50%', 'transform:translateX(-50%)',
      'padding:12px 20px', 'border-radius:9px', 'font-family:Inter,sans-serif',
      'font-size:13.5px', 'font-weight:600', 'z-index:9999', 'color:#fff',
      'box-shadow:0 10px 26px rgba(0,0,0,0.18)', 'transition:opacity .2s ease',
      'max-width:90vw', 'text-align:center',
    ].join(';');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.background = kind === 'error' ? '#FF5A00' : '#2C4C3B';
  el.style.opacity = '1';
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => { el.style.opacity = '0'; }, 4000);
}

/** Disable a button and swap its label while an async action runs. */
function setBusy(btn, busy, busyLabel){
  if(!btn) return;
  if(busy){
    btn.dataset.ugqLabel = btn.textContent;
    if(busyLabel) btn.textContent = busyLabel;
    btn.disabled = true;
  } else {
    btn.textContent = btn.dataset.ugqLabel || btn.textContent;
    btn.disabled = false;
  }
}

/** Basic email shape check — real validation happens server-side in Supabase Auth. */
function looksLikeEmail(value){
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');
}

/** Wraps an async handler so unexpected errors show a toast instead of failing silently. */
function guarded(fn){
  return async (...args) => {
    try {
      return await fn(...args);
    } catch(err){
      console.error(err);
      toast(err.message || 'Something went wrong. Please try again.', 'error');
    }
  };
}
