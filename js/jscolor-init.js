(() => {
  if (!window.jscolor) return;

  const initialize = () => {
    const modal = document.getElementById('settingsModal');
    if (!document.body || !modal) return;
    if (!document.body.contains(modal)) document.body.append(modal);

    try {
      window.jscolor.presets.default.format = 'hex';
      window.jscolor.presets.default.alpha = false;
      window.jscolor.init();
    } catch {}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
