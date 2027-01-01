(async () => {
  const waitForSelector = (
    selector,
    callback,
    { root = document, timeout = 60000, once = true } = {}
  ) => {
    return new Promise((resolve, reject) => {
      const existing = root.querySelector(selector);
      if (existing) {
        callback?.(existing);
        return resolve(existing);
      }

      const timer = timeout && setTimeout(() => {
        observer.disconnect();
        resolve(null);
      }, timeout);

      const observer = new MutationObserver(() => {
          // Re-scan the full selector from the root on any DOM change. Checking only
          // the added node misses ancestor / :has() / :nth-child selectors, which
          // made injected UI intermittently fail to appear until a refresh.
          const found = root.querySelector(selector);
          if (!found) return;
          if (once) observer.disconnect();
          clearTimeout(timer);
          callback?.(found);
          resolve(found);
      });

      observer.observe(root.documentElement || root, { childList: true, subtree: true });
    });
  };

  const waitForStorage = (key, callback) => {
    if (!window.superStorage) return setTimeout(() => waitForStorage(key, callback), 50);
    const value = window.superStorage.getItem(key);
    if (value && value.length !== 0) return callback(value);
    setTimeout(() => waitForStorage(key, callback), 50);
  };

  const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

  const safeImageURL = (value) => {
    try {
      const url = new URL(String(value), location.origin);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch {
      return "";
    }
  };

  /**
   * Returns HTML code for the badge's card
   * @param {SupabaseBadge} badge
   * @param {number} userCount 
   * @returns {string}
   */
  function getBadgeCardHTML(badge, userCount) {
    const badgeName = escapeHTML(badge.name);
    const badgeID = encodeURIComponent(badge.id);
    const badgeImage = escapeHTML(safeImageURL(badge.image));

    return `
    <div class="col-4 col-md-2 nmce-gallery-item">
      <div class="card mb-2 nmce-gallery-card nmce-gallery-card--badge">
        <a href="/extras/badge/${badgeID}">
          <div class="card-header text-center text-nowrap text-ellipsis small-xs normal-sm p-1" translate="no">${badgeName}</div>
          <div class="card-body position-relative text-center checkered p-1">
            <div class="nmce-gallery-image">
              <img class="drop-shadow auto-size-square"
                   loading="lazy"
                   width="136" height="136"
                   style="image-rendering: pixelated;"
                   src="${badgeImage}"
                   alt="${badgeName}"
                   title="${badgeName}">
            </div>
            <div class="position-absolute bottom-0 right-0 text-muted mx-1 small-xs normal-sm">${userCount}★</div>
          </div>
        </a>
      </div>
    </div>
  `;
  }



  /*
   * MAIN LOGIC
   */

  function addBadges(main) {
    const supabase_data = JSON.parse(superStorage.getItem("supabase_data"));
    main.replaceChildren();

    // get user count
    const counts = new Map();

    for (const user of supabase_data.user_badges) {
      counts.set(user.badge, (counts.get(user.badge) || 0) + 1);
    }

    const badges = supabase_data.badges.map(badge => ({
      ...badge,
      usersCount: counts.get(badge.id) || 0
    }));

    badges.sort((a, b) => b.usersCount - a.usersCount);

    const badgeHTMLCards = badges.map(b => getBadgeCardHTML(b, b.usersCount)).join("");

    const badgesHTML = document.createRange().createContextualFragment(`
    <h1 class="text-center">Extras Badges</h1>
    <hr class="mt-0">
    <div class="mb-2">
      <div class="row gx-2 justify-content-center nmce-gallery-grid">
        ${badgeHTMLCards}
      </div>
    </div>
  `);

    main.append(badgesHTML);
  }

  await superStorage._ready;
  waitForStorage("supabase_data", () => waitForSelector("main", addBadges));
})();
