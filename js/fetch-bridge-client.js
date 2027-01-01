(() => {
  if (window.nmceFetch) return;

  window.nmceFetch = (url, options = {}) => new Promise((resolve, reject) => {
    const request = document.createElement('meta');
    request.dataset.nmceFetchRequest = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    request.dataset.url = String(url);
    request.dataset.method = String(options.method || 'GET').toUpperCase();

    const cleanup = () => {
      clearTimeout(timer);
      request.remove();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new TypeError('Network request timed out'));
    }, 15000);

    request.addEventListener('nmce:fetch-result', () => {
      const status = Number(request.dataset.status) || 0;
      const body = request.textContent || '';
      const ok = request.dataset.ok === 'true';
      cleanup();
      resolve({
        ok,
        status,
        headers: { get: () => null },
        text: async () => body,
        json: async () => JSON.parse(body)
      });
    }, { once: true });

    (document.head || document.documentElement).append(request);
    // The privileged listener lives on `document`, not on this temporary
    // request element. This event must bubble or the content-script bridge
    // never sees it and every request waits for the timeout.
    request.dispatchEvent(new Event('nmce:fetch-json', {
      bubbles: true,
      composed: true
    }));
  });
})();
