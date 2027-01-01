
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

const waitForStorage = function (key, callback) {
  if (window.superStorage && window.superStorage.getItem(key) && window.superStorage.getItem(key).length != 0) {
    setTimeout(() => {
      callback();
    });
  } else {
    setTimeout(() => {
      waitForStorage(key, callback);
    }, 50);
  }
};

/*
 * UNIVERSAL VARIABLES
 */

const badgeId = location.pathname.split("/")[3];

const fetchGappleProfile = (() => {
  // Mojang's session server is documented at roughly 400 requests per
  // 10 seconds. Start at that ceiling, then adapt to the proxy's live capacity.
  const baseInterval = 25;
  const concurrency = 16;
  const pending = [];
  const requests = new Map();
  const cacheKey = 'nmceGappleProfileNames';
  const cacheLifetime = 15 * 60 * 1000;
  let active = 0;
  let interval = baseInterval;
  let nextRequestAt = 0;
  let successStreak = 0;
  const wait = delay => new Promise(resolve => setTimeout(resolve, delay));

  const readCache = () => {
    try {
      const value = JSON.parse(sessionStorage.getItem(cacheKey) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };

  const cache = readCache();
  const cacheName = (uuid, name) => {
    if (!name) return;
    cache[uuid] = { name, expires: Date.now() + cacheLifetime };
    try { sessionStorage.setItem(cacheKey, JSON.stringify(cache)); } catch { }
  };

  const throttle = async () => {
    const startAt = Math.max(Date.now(), nextRequestAt);
    nextRequestAt = startAt + interval;
    await wait(Math.max(0, startAt - Date.now()));
  };

  const retryDelay = response => {
    const header = response.headers.get('Retry-After');
    if (header) {
      const seconds = Number(header);
      if (Number.isFinite(seconds)) return Math.max(1000, seconds * 1000);
      const date = Date.parse(header);
      if (Number.isFinite(date)) return Math.max(1000, date - Date.now());
    }
    return 5000;
  };

  const run = async task => {
    try {
      await throttle();
      const response = await fetch(`https://api.gapple.pw/cors/sessionserver/${encodeURIComponent(task.uuid)}`);
      if (response.status === 429) {
        successStreak = 0;
        interval = Math.min(250, Math.ceil(interval * 1.5));
        if (task.attempt < 2) {
          const delay = response.headers.has('Retry-After')
            ? retryDelay(response)
            : task.attempt === 0 ? 1000 : 3000;
          setTimeout(() => {
            pending.push({ ...task, attempt: task.attempt + 1 });
            pump();
          }, delay);
          return;
        }
        task.resolve(null);
        return;
      }

      if (response.ok && ++successStreak >= 20) {
        interval = Math.max(baseInterval, interval - 10);
        successStreak = 0;
      }
      const data = response.ok ? await response.json() : null;
      cacheName(task.key, data?.name);
      task.resolve(data);
    } catch {
      task.resolve(null);
    } finally {
      active--;
      pump();
    }
  };

  const pump = () => {
    while (active < concurrency && pending.length) {
      active++;
      run(pending.shift());
    }
  };

  return uuid => {
    const key = String(uuid).toLowerCase();
    const cached = cache[key];
    if (cached?.name && cached.expires > Date.now()) return Promise.resolve({ name: cached.name });
    if (requests.has(key)) return requests.get(key);
    const request = new Promise(resolve => {
      pending.push({ uuid, key, resolve, attempt: 0 });
      pump();
    });
    requests.set(key, request);
    return request;
  };
})();

const renderDescription = (container, value) => {
  const text = String(value ?? "Awarded for something pretty cool this person did... I think?\nNo description available, contact a NameMC Extras developer!");
  const linkPattern = /\[([^\]]+)]\(([^)]+)\)/g;
  let cursor = 0;

  container.replaceChildren();
  for (const match of text.matchAll(linkPattern)) {
    container.append(document.createTextNode(text.slice(cursor, match.index)));
    try {
      const url = new URL(match[2], location.origin);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported URL scheme');
      const link = document.createElement('a');
      link.href = url.href;
      link.textContent = match[1];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      container.append(link);
    } catch {
      container.append(document.createTextNode(match[0]));
    }
    cursor = match.index + match[0].length;
  }
  container.append(document.createTextNode(text.slice(cursor)));
};

/*
 * FUNCTIONS
 */

async function loadPage(mainDiv) {

  mainDiv.replaceChildren();

  // get badge and update page title
  const supabase_data = JSON.parse(superStorage.getItem("supabase_data"));
  const badge = supabase_data.badges.filter(badge => badge.id == badgeId)[0];
  if (!badge) return;
  document.title = `${badge.name} | Badge | NameMC Extras`
  const badgeOwners = supabase_data.user_badges.filter(user => user.badge == badgeId);

  // update page
  var badgeRange = document.createRange();
  var badgeHTML = badgeRange.createContextualFragment(`
    ${(() => {
      var titleEl = document.createElement("h1");
      titleEl.classList.add("nmce-cape-title");
      titleEl.translate = "no";
      titleEl.textContent = `
      ${badge.name} 
      `;

      var smallEl = document.createElement("small");
      smallEl.classList.add("text-muted");
      smallEl.classList.add("text-nowrap")
      smallEl.textContent = "Extras Badge"
      titleEl.append(smallEl)

      return titleEl.outerHTML;
    })()}
    <article class="nmce-cape-layout">
      <div class="nmce-cape-primary">
        <section class="classic-card nmce-viewer-card mb-3">
          <div class="viewer nmce-viewer-stage animation-paused">
          ${(() => {
      var imageEl = document.createElement("img");
      imageEl.classList.add("drop-shadow");
      imageEl.classList.add("auto-size-square");
      imageEl.loading = "lazy";
      imageEl.width = 300;
      imageEl.height = 300;
      imageEl.style.padding = "56px";
      imageEl.style["image-rendering"] = "pixelated";
      imageEl.src = badge.image;
      imageEl.alt = badge.name;
      imageEl.title = badge.name;

      return imageEl.outerHTML;
    })()}
            <span class="count" title="Profiles">${badgeOwners.length}<i class="fa-sharp fa-solid fa-star" data-count-icon="true" aria-hidden="true"></i></span>
          </div>
        </section>
        <section class="classic-card nmce-detail-card mb-3">
          <h2>Description</h2>
          <div class="nmce-card-body" id="description"></div>
        </section>
      </div>
      <div class="nmce-cape-secondary">
        <section class="classic-card nmce-detail-card nmce-profile-list-card mb-3">
          <h2>Profiles (${badgeOwners.length})</h2>
          <div class="nmce-card-body player-list names"><div class="saving text-center"><span>•</span><span>•</span><span>•</span></div></div>
        </section>
      </div>
    </article>
  `);

  mainDiv.append(badgeHTML);

  const description = mainDiv.querySelector('#description');
  if (description) renderDescription(description, badge.description);

  const badgeOwnerNames = (await Promise.allSettled(
    badgeOwners.map(badge => fetchGappleProfile(badge.user))
  )).map(r => r.status === "fulfilled" ? r.value?.name : null);

  const playerList = mainDiv.querySelector(".player-list");
  playerList.replaceChildren(...badgeOwners.flatMap((u, i) => {
    var userEl = document.createElement("a");
    userEl.textContent = badgeOwnerNames[i] || u.user;
    userEl.href = "/profile/" + u.user;
    userEl.translate = "no";
    if (u.note) {
      userEl.setAttribute("data-note", "");
      userEl.title = u.note;
    }

    return [userEl, document.createTextNode(' ')];
  }));
}





/*
 * MAIN LOGIC
 */

waitForStorage("supabase_data", () => waitForSelector("main", loadPage));
