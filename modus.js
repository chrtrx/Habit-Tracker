// Aussehen: dunkel, hell oder automatisch wie das Gerät. Ohne Auswahl dunkel, darauf ist die Gestaltung ausgelegt. Läuft im Kopf der Seite, damit nichts aufblitzt.
(() => {
  const KEY = 'np:modus', dark = matchMedia('(prefers-color-scheme:dark)');
  // Einmalig: Eine Auswahl aus der Zeit vor dem neuen Aussehen gilt nicht mehr, danach zählt jede neue Wahl
  try { if (!localStorage.getItem('planer:look')) { localStorage.removeItem(KEY); localStorage.setItem('planer:look', '2'); } } catch { /* egal */ }
  const get = () => { try { const m = JSON.parse(localStorage.getItem(KEY)); return ['hell', 'auto'].includes(m) ? m : 'dunkel'; } catch { return 'dunkel'; } };
  function apply() {
    const m = get(), on = m === 'dunkel' || (m === 'auto' && dark.matches);
    document.getElementById('dunkel').media = on ? 'all' : 'not all';
    document.querySelector('meta[name=theme-color]').content = on ? '#060507' : '#ffd9c2';
  }
  dark.addEventListener('change', apply);
  apply();
  const NAMES = [['dunkel', 'Dunkel'], ['hell', 'Hell'], ['auto', 'Automatisch']];
  // Karte in den Einstellungen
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
