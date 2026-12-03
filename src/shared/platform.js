// Ustozim Nurim platformasi (ustozimnurim.uz): NurimAI is ready to connect to it, but nothing is sent there and nothing is shown
// while PLATFORM.enabled is false. Connecting later (PLATFORM.md): set enabled (course links under answers) and, once the
// platform offers its API, PLATFORM.api (sign-in, the learner's courses and progress). Shared by the router (desktop and server).
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.NurimPlatform = factory(); })(typeof self !== 'undefined' ? self : this, function () {
const PLATFORM = Object.freeze({ name: 'Ustozim Nurim', site: 'https://ustozimnurim.uz', api: '', enabled: false });
// The platform's public courses (its sitemap) and the words that point to them.
const COURSES = Object.freeze([
  { slug: 'python-asoslari', title: 'Python asoslari', words: ['python', 'piton'] },
  { slug: 'javascript-asoslari', title: 'JavaScript asoslari', words: ['javascript', 'js', 'typescript', 'node.js', 'nodejs'] },
  { slug: 'html-css-asoslari', title: 'HTML va CSS asoslari', words: ['html', 'css', 'veb-sahifa', 'sayt yasash'] },
  { slug: 'ui-ux-asoslari', title: 'UI/UX asoslari', words: ['ui/ux', 'ux', 'figma', 'dizayner', 'interfeys dizayni'] }
]);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// The course that fits a question, or null (always null while the link is off).
function courseFor(question, { enabled = PLATFORM.enabled } = {}) {
  if (!enabled) return null;
  const q = String(question || '').toLowerCase();
  return COURSES.find(c => c.words.some(w => new RegExp(`(^|[^\\p{L}])${escapeRe(w)}($|[^\\p{L}])`, 'u').test(q))) || null;
}
const courseLink = course => `${PLATFORM.site}/kurslar/${course.slug}`;
// The line under an answer that points to the course.
const courseLine = course => `🎓 ${PLATFORM.name}’da «${course.title}» kursi: ${courseLink(course)}`;
// The platform's API as NurimAI will call it (the contract is in PLATFORM.md). Every call needs PLATFORM.api; a learner's
// calls also need the token from "Ustozim Nurim bilan kirish".
function client({ api = PLATFORM.api, token = '', fetcher = (...args) => fetch(...args) } = {}) {
  const call = async (path, init = {}) => {
    if (!api) throw new Error('Ustozim Nurim platformasi hali ulanmagan.');
    const response = await fetcher(`${api.replace(/\/$/, '')}${path}`, { ...init, redirect: 'error', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    if (!response.ok) throw new Error(`Ustozim Nurim platformasi javob bermadi (${response.status}).`);
    return response.json();
  };
  return {
    ready: Boolean(api),
    courses: () => call('/v1/courses'),
    me: () => call('/v1/me'),
    // A learning event (a quiz or flashcards done), sent only with the learner's consent: { kind, topic, score, total, at }.
    progress: event => call('/v1/events', { method: 'POST', body: JSON.stringify(event) })
  };
}
return { PLATFORM, COURSES, courseFor, courseLink, courseLine, client };
});
