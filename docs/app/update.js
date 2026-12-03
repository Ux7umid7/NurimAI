// Yangilanish (Android ilova): its pages live inside the APK, so a new version is a new APK. At each start the app asks the
// site which version is out; when it is newer, a sheet says so at once with one button that downloads it. Android installs
// an APK only with the user's yes, so this is as automatic as it can be. The web app updates itself (its service worker).
(function () {
  if (!NATIVE || QA) return;
  const SITE = 'https://ux7umid7.github.io/NurimAI/app/config.js', APK = 'https://github.com/Ux7umid7/NurimAI/releases/latest/download/NurimAI-Android.apk';
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  setTimeout(async () => {
    try {
      const text = await (await fetch(SITE, { cache: 'no-store', signal: AbortSignal.timeout(15000) })).text();
      const latest = /version: '(\d+\.\d+\.\d+)'/.exec(text)?.[1];
      if (!latest || !newer(latest, window.NURIM_CONFIG.version)) return;
      $('update-title').textContent = `NurimAI ${latest} chiqdi — yangilash kerak`;
      $('update-go').href = APK; $('update-sheet').showModal();
    } catch { /* offline: asked again next start */ }
  }, 1500);
  $('update-later').onclick = () => $('update-sheet').close();
  $('update-go').onclick = () => setTimeout(() => $('update-sheet').close(), 300);
})();
