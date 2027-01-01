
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
    <hr class="mt-0">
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
    badgeOwners.map(badge => fetch(`https://api.gapple.pw/cors/sessionserver/${badge.user}`).then(r => r.json()))
  )).map(r => r.status === "fulfilled" ? r.value.name : null);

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
