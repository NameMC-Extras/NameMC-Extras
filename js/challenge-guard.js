(() => {
  const params = new URLSearchParams(location.search);
  const hasChallengeToken = [...params.keys()].some(key => key.startsWith('__cf_chl'));
  const isNameMcDocument = document.documentElement?.hasAttribute('data-theme');
  globalThis.nmceSkipPage = (hasChallengeToken && !isNameMcDocument)
    || location.pathname.startsWith('/cdn-cgi/challenge-platform/')
    || location.pathname.startsWith('/cdn-cgi/challenge/');
})();
