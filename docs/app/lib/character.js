// The hero the user picked in Settings: Lumi (the student, the default) or Nurlee (the teacher), and how the desktop's corner
// hero looks: 2D (the brand pictures, the default) or 3D (the rendered clips). Shared by the desktop and phone apps; the ids and
// folders keep their first names (pufak, ustoz), so a saved choice stays.
// Each hero's 2D art is in its own folder (assets/<art>/ on the desktop, <art>/ in the phone app); a mood without its own picture
// shows the hero's main one. Loaded in <head> after theme.js, so pictures are switched before they are seen.
(function (root) {
  'use strict';
  const KEY = 'nurim.character', LOOK_KEY = 'nurim.look', LOOKS = Object.freeze(['2d', '3d']);
  // moods: the pictures the hero has (besides the main one); clips: the desktop pet's 3D clips folder ('' = the main picture only).
  const LIST = Object.freeze({
    pufak: Object.freeze({ id: 'pufak', name: 'Lumi', role: 'shogirt', art: 'pufak', hero: 'pufak', clips: 'nur',
      moods: Object.freeze(['avatar', 'catch', 'happy', 'idea', 'sad', 'sleep', 'talk', 'think', 'wave', 'wink']) }),
    ustoz: Object.freeze({ id: 'ustoz', name: 'Nurlee', role: 'ustoz', art: 'ustoz', hero: 'ustoz', clips: 'ustoz3d',
      moods: Object.freeze(['avatar', 'catch', 'happy', 'idea', 'sad', 'sleep', 'talk', 'think', 'wave', 'wink']) })
  });
  function get() { try { const id = root.localStorage.getItem(KEY); return Object.hasOwn(LIST, id) ? id : 'pufak'; } catch { return 'pufak'; } }
  function info(id = get()) { return LIST[id] || LIST.pufak; }
  // mood: a picture name (think, happy, avatar…) or 'hero'; base: where the art folders are ('../assets/' on the desktop, '' on the phone).
  function src(mood, base = '', id = get()) { const c = info(id); return `${base}${c.art}/${c.moods.includes(mood) ? mood : c.hero}.webp`; }
  // Pictures marked <img data-art="think"> and the CSS pictures (--char-avatar, --char-happy) follow the hero.
  function apply(base = '', doc = root.document) {
    const c = info(), html = doc.documentElement;
    html.dataset.character = c.id;
    for (const img of doc.querySelectorAll('img[data-art]')) { const next = src(img.dataset.art, base); if (img.getAttribute('src') !== next) img.src = next; }
    html.style.setProperty('--char-avatar', `url("${src('avatar', base)}")`);
    html.style.setProperty('--char-happy', `url("${src('happy', base)}")`);
    return c;
  }
  function set(id) {
    if (!Object.hasOwn(LIST, id)) return get();
    try { root.localStorage.setItem(KEY, id); } catch {}
    return id;
  }
  // 2D or 3D: the desktop's corner hero shows the hero's pictures (2D) or plays its rendered clips (3D).
  function look() { try { const value = root.localStorage.getItem(LOOK_KEY); return LOOKS.includes(value) ? value : '2d'; } catch { return '2d'; } }
  function setLook(value) {
    if (!LOOKS.includes(value)) return look();
    try { root.localStorage.setItem(LOOK_KEY, value); } catch {}
    return value;
  }
  // The corner hero's clips folder, or '' when it is 2D (then it shows the pictures, one per mood where the hero has one).
  function clips(id = get()) { return look() === '3d' ? info(id).clips : ''; }
  // Settings: the radio buttons named "character" inside `group` show the current hero and switch to a new one at once.
  function bind(group, onChange) {
    for (const input of group.querySelectorAll('input[name="character"]')) {
      input.checked = input.value === get();
      input.onchange = () => { if (input.checked) { set(input.value); if (onChange) onChange(info(input.value)); } };
    }
  }
  // Settings: the radio buttons named "look" (2D / 3D) inside `group`.
  function bindLook(group, onChange) {
    for (const input of group.querySelectorAll('input[name="look"]')) {
      input.checked = input.value === look();
      input.onchange = () => { if (input.checked) { setLook(input.value); if (onChange) onChange(input.value); } };
    }
  }
  const api = { get, set, info, src, apply, bind, look, setLook, clips, bindLook, LIST, KEY, LOOK_KEY, LOOKS };
  root.NurimCharacter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
