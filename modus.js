// Aussehen: automatisch wie das Gerät, hell oder dunkel. Läuft im Kopf der Seite, damit nichts aufblitzt.
(() => {
  const KEY = 'np:modus', dark = matchMedia('(prefers-color-scheme:dark)');
  const get = () => { try { const m = JSON.parse(localStorage.getItem(KEY)); return ['hell', 'dunkel'].includes(m) ? m : 'auto'; } catch { return 'auto'; } };
  function apply() {
    const m = get(), on = m === 'dunkel' || (m === 'auto' && dark.matches);
    document.getElementById('dunkel').media = on ? 'all' : 'not all';
    document.querySelector('meta[name=theme-color]').content = on ? '#0b0a0d' : '#ffd9c2';
  }
  dark.addEventListener('change', apply);
  apply();
  const NAMES = [['auto', 'Automatisch'], ['hell', 'Hell'], ['dunkel', 'Dunkel']];
  // Karte unter „Jahr“
  function card() {
    const c = document.createElement('section');
    c.className = 'card w12';
    c.id = 'cModus';
    const draw = () => { c.innerHTML = `<div class="hd"><h2>Aussehen</h2></div><div class="drei" role="group" aria-label="Aussehen">${NAMES.map(([id, n]) => `<button data-modus="${id}" aria-pressed="${id === get()}">${n}</button>`).join('')}</div>${get() === 'auto' ? '<p class="mute" style="margin:10px 0 0">Richtet sich nach deinem Gerät.</p>' : ''}`; };
    draw();
    c.onclick = e => {
      const m = e.target.closest('[data-modus]')?.dataset.modus;
      if (!m) return;
      localStorage.setItem(KEY, JSON.stringify(m));
      apply();
      draw();
      c.querySelector(`[data-modus=${m}]`).focus({ preventScroll: true });
    };
    return c;
  }
  window.modus = { card };
})();
