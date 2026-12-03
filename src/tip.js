// The tip beside the pet: one nearby place without a website or Telegram. "Ko‘rish" opens the Ish topish list.
const $ = id => document.getElementById(id);
// The window takes the card's height, so a long name never cuts the buttons off.
window.tip.onShow(data => { $('text').textContent = String(data?.text || ''); requestAnimationFrame(() => window.tip.size($('tip').offsetHeight + 14)); });
$('open').onclick = () => window.tip.open();
$('later').onclick = $('close').onclick = () => window.tip.close();
document.addEventListener('keydown', event => { if (event.key === 'Escape') window.tip.close(); });
