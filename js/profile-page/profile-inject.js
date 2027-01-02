const capeDB = {};

class CapeTemplate {
  /**
   *
   * @param {string} src
   * @param {string} name
   * @param {string} description
   * @param {string} redirect
   * @param {boolean} onJava
   * @param {boolean} missing
   */
  constructor(src, name, description = null, redirect = null, onJava = false, missing = false) {
    this.src = src;
    this.name = name;
    this.description = description;
    this.redirect = redirect;
    this.onJava = onJava;
    this.missing = missing;
  }
}

/** Utility waiters */
// Shared 50ms poller: many waitFor() conditions run on ONE timer instead of N.
const __wf_tasks = [];
let __wf_timer = null;
const __wf_tick = () => {
  const now = performance.now();
  for (let i = __wf_tasks.length - 1; i >= 0; i--) {
    const task = __wf_tasks[i];
    if (task.expires && now >= task.expires) {
      __wf_tasks.splice(i, 1);
      continue;
    }
    let ready = false;
    try { ready = !!task.cond(); } catch { }
    if (ready) {
      __wf_tasks.splice(i, 1);
      setTimeout(task.cb);
    }
  }
  if (!__wf_tasks.length && __wf_timer) { clearInterval(__wf_timer); __wf_timer = null; }
};
const waitFor = (conditionFn, callback, timeout = 30000) => {
  let ready = false;
  try { ready = !!conditionFn(); } catch { }
  if (ready) return setTimeout(callback);
  const task = { cond: conditionFn, cb: callback, expires: timeout ? performance.now() + timeout : 0 };
  __wf_tasks.push(task);
  if (!__wf_timer) __wf_timer = setInterval(__wf_tick, 50);
};

// Shared MutationObserver: many waitForSelector() calls share ONE observer
// instead of each creating its own (less work per DOM mutation during load).
const __wfs_listeners = [];
let __wfs_observer = null;
let __wfs_frame = 0;
const __wfs_removeListener = (listener) => {
  clearTimeout(listener.timer);
  const index = __wfs_listeners.indexOf(listener);
  if (index !== -1) __wfs_listeners.splice(index, 1);
  if (!__wfs_listeners.length && __wfs_observer) {
    __wfs_observer.disconnect();
    __wfs_observer = null;
    if (__wfs_frame) cancelAnimationFrame(__wfs_frame);
    __wfs_frame = 0;
  }
};
const __wfs_invoke = (callback, match) => {
  if (typeof callback !== 'function') return;
  try {
    const result = callback(match);
    if (result && typeof result.then === 'function') result.catch(() => undefined);
  } catch { }
};
// Re-scan the full selector from each listener's root on any DOM change. Checking
// only the added node (matches/querySelector) misses selectors with ancestor,
// :has() or :nth-child context — the target gets inserted inside a chunk where
// node.querySelector can't see the selector's leading ancestor, so the element is
// in the DOM but never matched. That's what made features intermittently fail to
// appear (name history, settings cog, created-at/links) until a refresh.
const __wfs_handleMutations = () => {
  if (__wfs_frame) return;
  __wfs_frame = requestAnimationFrame(__wfs_scan);
};
const __wfs_scan = () => {
  __wfs_frame = 0;
  for (let i = __wfs_listeners.length - 1; i >= 0; i--) {
    const listener = __wfs_listeners[i];
    const match = listener.root.querySelector(listener.selector);
    if (!match) continue;
    if (listener.once) __wfs_removeListener(listener);
    __wfs_invoke(listener.callback, match);
    listener.resolve(match);
  }
};
const waitForSelector = (
  selector,
  callback,
  { root = document, timeout = 10000, once = true } = {}
) => {
  return new Promise((resolve) => {
    const searchRoot = root.documentElement || root;
    const existing = searchRoot.querySelector(selector);
    if (existing) {
      __wfs_invoke(callback, existing);
      return resolve(existing);
    }

    const listener = { selector, callback, resolve, once, root: searchRoot };
    __wfs_listeners.push(listener);

    if (timeout) {
      const armTimeout = () => {
        if (__wfs_listeners.indexOf(listener) === -1) return; // already resolved
        listener.timer = setTimeout(() => {
          __wfs_removeListener(listener);
          resolve(null);
        }, timeout);
      };
      if (document.readyState === 'complete') armTimeout();
      else window.addEventListener('load', armTimeout, { once: true });
    }

    if (!__wfs_observer) {
      __wfs_observer = new MutationObserver(__wfs_handleMutations);
      __wfs_observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  });
};

const waitForSVSelector = (selector, callback) =>
  waitFor(() => document.querySelector(selector) && window.skinview3d?.SkinViewer, callback);

const waitForImage = (callback, hash) =>
  waitFor(() => window.namemc?.images?.[hash]?.src, callback);

const waitForFunc = (funcName, callback) =>
  waitFor(() => window[funcName] || window.wrappedJSObject?.[funcName], () => callback(window[funcName] || window.wrappedJSObject?.[funcName]));

// Parse the (potentially large) supabase_data blob at most once per raw value.
let _supabaseRaw = null, _supabaseParsed = null;
const parseSupabase = () => {
  const raw = window.superStorage.getItem("supabase_data");
  if (raw !== _supabaseRaw) {
    _supabaseRaw = raw;
    _supabaseParsed = JSON.parse(raw);
  }
  return _supabaseParsed;
};

const waitForSupabase = (callback) =>
  waitFor(() => !!window.superStorage.getItem("supabase_data"), () =>
    callback(parseSupabase()));

const waitForTooltip = (callback) => {
  waitFor(() => window.bootstrap?.Tooltip, callback);
};

const getProfileUsername = () =>
  document.querySelector('main h1[translate="no"]')?.textContent.trim();

const suspendViewerWhenHidden = (viewer, canvas) => {
  let visible = true;
  const sync = () => { viewer.renderPaused = document.hidden || !visible; };
  const observer = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    sync();
  }, { rootMargin: '100px' });
  observer.observe(canvas);
  document.addEventListener('visibilitychange', sync);
  sync();
};

window.addEventListener("superstorage-ready", async () => {
  const rows = 9;
  const columns = 3;
  const size = 32;

  const nativeAnimatePreference = localStorage.getItem('namemc_animate');
  var paused = nativeAnimatePreference !== null
    ? nativeAnimatePreference !== 'true'
    : localStorage.getItem("animate") === "false";
  var isHidden = superStorage.getItem("isHidden") !== "false";
  var skinArt = superStorage.getItem("skinArt") == "true";
  var layer = true;
  var enableBedrockCapes = superStorage.getItem("bedrockCapes") === "true";
  var enabledMccCapes = superStorage.getItem("mccCapes") === "true";
  var hideBadges2 = superStorage.getItem("hideBadges2") === "false";
  var hideCreatedAt = superStorage.getItem("hideCreatedAt") === "false";
  var createdAtNotFound = superStorage.getItem("createdAtNotFound") === "true";
  var hideElytra = (superStorage.getItem("hideElytra") ?? "true") === "false";
  var hideLayers = superStorage.getItem("hideLayers") === "false";
  var hideSkinStealer = superStorage.getItem("hideSkinStealer") === "false";
  var hideOptifine = superStorage.getItem("hideOptifine") === "false";
  var linksTextArea = superStorage.getItem("linksTextArea") ?? `[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})`;
  var bedrockOnly = superStorage.getItem("bedrockOnly") !== "false";
  var pinned = superStorage.getItem("pinned") === "true";
  var uuidFormat2 = localStorage.getItem("uuid-format") || "standard";

  var currentSkinId = null;
  var currentDataModel = "classic";
  var currentCape = null;
  var nmceCape = false;
  const lastNativePreviewSource = { skin: null, cape: null };
  const injectedCapeCards = new Map();
  const animatedCapePreviews = new Set();
  let animatedCapePreviewTimer = null;

  const registerAnimatedCapePreview = (canvas, frames, drawFrame) => {
    animatedCapePreviews.add({ canvas, frames, drawFrame, frame: 0 });
    if (animatedCapePreviewTimer !== null) return;
    animatedCapePreviewTimer = setInterval(() => {
      for (const animation of animatedCapePreviews) {
        if (!animation.canvas.isConnected) {
          animatedCapePreviews.delete(animation);
          continue;
        }
        if (paused || document.hidden) continue;
        animation.frame = (animation.frame + 1) % animation.frames;
        animation.drawFrame(animation.frame);
      }
      if (!animatedCapePreviews.size) {
        clearInterval(animatedCapePreviewTimer);
        animatedCapePreviewTimer = null;
      }
    }, 100);
  };
  const capeOrderStorageKey = "profileCapeOrder";
  const capeOrderModeStorageKey = "profileCapeOrderModes";
  const capeDefaultOrderStorageKey = "profileCapeDefaultOrder";
  const capeOrderPresetsStorageKey = "profileCapeOrderPresets";
  const capeDefaultOrders = new WeakMap();
  let capeOrderObserver = null;
  let capeOrderFrame = null;

  const capeItemKey = item => item.dataset.hash
    || item.querySelector('[data-cape-hash]')?.dataset.capeHash
    || item.getAttribute('href')
    || item.getAttribute('title');
  const getCapeCollection = section => section.querySelector(':scope > .cape-list:not(form), :scope > .card-body');
  const getCapeItems = collection => collection
    ? [...collection.children].filter(child => child.matches('a') && capeItemKey(child))
    : [];
  const capeCollectionKey = section => section.dataset.nmceCapeCard
    ? `extras:${section.dataset.nmceCapeCard}`
    : 'native:java';

  const readCapeOrders = () => {
    try {
      const value = JSON.parse(superStorage.getItem(capeOrderStorageKey) || '{}');
      return value && !Array.isArray(value) && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  };

  const readCapeOrderModes = () => {
    try {
      const value = JSON.parse(superStorage.getItem(capeOrderModeStorageKey) || '{}');
      return value && !Array.isArray(value) && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  };

  const readCapeOrderPresets = () => {
    try {
      const value = JSON.parse(superStorage.getItem(capeOrderPresetsStorageKey) || '[]');
      return Array.isArray(value)
        ? value.filter(preset => typeof preset?.name === 'string' && Array.isArray(preset?.keys))
        : [];
    } catch {
      return [];
    }
  };

  const writeCapeOrderPresets = presets => {
    superStorage.setItem(capeOrderPresetsStorageKey, JSON.stringify(presets));
  };

  const applyCapeOrder = (collection, keys) => {
    const positions = new Map(keys.map((key, index) => [key, index]));
    const current = getCapeItems(collection);
    const ordered = current
      .map((item, index) => ({ item, index }))
      .sort((a, b) => (positions.get(capeItemKey(a.item)) ?? Number.MAX_SAFE_INTEGER)
        - (positions.get(capeItemKey(b.item)) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
      .map(({ item }) => item);
    if (ordered.every((item, index) => item === current[index])) return;
    ordered.forEach(item => collection.append(item));
  };

  const getCapeReleaseTimestamp = cape => {
    if (typeof cape?.releaseDate === 'string' && cape.releaseDate.trim()) {
      const timestamp = Date.parse(cape.releaseDate);
      if (Number.isFinite(timestamp)) return timestamp;
    }

    // A year-only value is intentionally less precise, but remains useful for
    // older capes whose exact release day is unknown. Capes from the same year
    // retain their existing catalog order.
    const releaseYear = Number(cape?.releaseYear);
    return Number.isInteger(releaseYear) && releaseYear >= 2009 && releaseYear <= 9999
      ? Date.UTC(releaseYear, 0, 1)
      : null;
  };

  let capeOrderCatalog = [];

  const saveGlobalCapeOrder = (keys, label = 'Custom order') => {
    const orders = readCapeOrders();
    orders['native:java'] = keys;
    superStorage.setItem(capeOrderStorageKey, JSON.stringify(orders));
    const modes = readCapeOrderModes();
    modes['native:java'] = label;
    superStorage.setItem(capeOrderModeStorageKey, JSON.stringify(modes));
    document.querySelectorAll('[data-profile-part="wardrobe"] > section.capes').forEach(section => {
      const collection = getCapeCollection(section);
      if (collection) applyCapeOrder(collection, keys);
    });
  };

  const readOfficialCapeCatalog = () => {
    try {
      const data = parseSupabase() || {};
      return Array.isArray(data.nmc_capes)
        ? data.nmc_capes.filter(cape => /^[a-f\d]{16}$/i.test(cape?.id || ''))
        : [];
    } catch {
      return [];
    }
  };

  const loadNameMCDefaultCapeOrder = async () => {
    try {
      const cached = JSON.parse(superStorage.getItem(capeDefaultOrderStorageKey) || '[]');
      if (Array.isArray(cached?.keys) && cached.keys.length && cached.expires > Date.now()) return cached.keys;
    } catch { }

    try {
      const response = await fetch('/capes', { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`Cape catalog request failed: ${response.status}`);
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const seen = new Set();
      const pageOrder = [];
      page.querySelectorAll('a[href^="/cape/"]').forEach(link => {
        const hash = link.getAttribute('href')?.match(/^\/cape\/([a-f\d]{16})(?:[?#].*)?$/i)?.[1]?.toLowerCase();
        if (hash && !seen.has(hash)) {
          seen.add(hash);
          pageOrder.push(hash);
        }
      });
      // /capes is presented common-to-rare, while profiles use rarity order.
      const profileOrder = pageOrder.reverse();
      if (profileOrder.length) {
        superStorage.setItem(capeDefaultOrderStorageKey, JSON.stringify({
          keys: profileOrder,
          expires: Date.now() + 86_400_000
        }));
        return profileOrder;
      }
    } catch { }
    return [];
  };

  const orderCapeCatalog = (catalog, keys) => {
    const positions = new Map(keys.map((hash, index) => [hash, index]));
    return catalog
      .map((cape, index) => ({ cape, index }))
      .sort((a, b) => (positions.get(a.cape.id) ?? Number.MAX_SAFE_INTEGER)
        - (positions.get(b.cape.id) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
      .map(({ cape }) => cape);
  };

  const ensureCapeOrderModal = () => {
    let modal = document.getElementById('nmce-cape-order-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'nmce-cape-order-modal';
    modal.className = 'modal fade nmce-cape-order-modal';
    modal.tabIndex = -1;
    modal.setAttribute('aria-labelledby', 'nmce-cape-order-title');
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title" id="nmce-cape-order-title">Cape Order</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body">
            <div class="nmce-cape-order-toolbar">
              <p>Drag capes into your preferred order. Changes save automatically and apply to every profile.</p>
              <div class="nmce-cape-order-buttons">
                <button type="button" class="nmce-cape-order-command" data-nmce-cape-date-sort="newest"><i class="fa-solid fa-arrow-down-1-9" aria-hidden="true"></i> Newest first</button>
                <button type="button" class="nmce-cape-order-command" data-nmce-cape-date-sort="oldest"><i class="fa-solid fa-arrow-up-1-9" aria-hidden="true"></i> Oldest first</button>
                <button type="button" class="nmce-cape-order-command" data-tone="warning" data-nmce-cape-order-reset><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Reset to NameMC default</button>
              </div>
              <div class="nmce-cape-order-presets" aria-label="Cape order presets">
                <div class="nmce-cape-preset-use">
                  <select class="control" data-nmce-cape-preset-select aria-label="Saved cape order presets">
                    <option value="">Saved presets</option>
                  </select>
                  <button type="button" class="nmce-cape-order-command" data-nmce-cape-preset-apply disabled><i class="fa-solid fa-check" aria-hidden="true"></i> Apply</button>
                  <button type="button" class="nmce-cape-order-command" data-tone="danger" data-nmce-cape-preset-delete disabled aria-label="Delete preset" title="Delete preset"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
                </div>
                <div class="nmce-cape-preset-save">
                  <input class="control" type="text" maxlength="40" placeholder="Preset name" aria-label="Preset name" data-nmce-cape-preset-name>
                  <button type="button" class="nmce-cape-order-command" data-nmce-cape-preset-save><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Save</button>
                </div>
              </div>
            </div>
            <div class="cape-list nmce-cape-order-list" aria-label="Cape order"></div>
            <p class="nmce-cape-order-status" role="status" aria-live="polite"></p>
          </div>
        </div>
      </div>`;
    document.body.append(modal);

    const list = modal.querySelector('.nmce-cape-order-list');
    const status = modal.querySelector('.nmce-cape-order-status');
    const currentKeys = () => [...list.querySelectorAll(':scope > a[data-hash]')].map(item => item.dataset.hash);
    const setStatus = message => {
      status.textContent = message;
      clearTimeout(status.nmceTimer);
      status.nmceTimer = setTimeout(() => { status.textContent = ''; }, 2200);
    };
    const persist = (label = 'Custom order', statusMessage = `${label} saved.`) => {
      saveGlobalCapeOrder(currentKeys(), label);
      setStatus(statusMessage);
    };

    const presetSelect = modal.querySelector('[data-nmce-cape-preset-select]');
    const presetName = modal.querySelector('[data-nmce-cape-preset-name]');
    const presetApply = modal.querySelector('[data-nmce-cape-preset-apply]');
    const presetDelete = modal.querySelector('[data-nmce-cape-preset-delete]');
    const refreshPresets = (selectedName = '') => {
      const presets = readCapeOrderPresets();
      presetSelect.replaceChildren(new Option('Saved presets', ''));
      presets
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach(preset => presetSelect.add(new Option(preset.name, preset.name)));
      presetSelect.value = presets.some(preset => preset.name === selectedName) ? selectedName : '';
      const selected = Boolean(presetSelect.value);
      presetApply.disabled = !selected;
      presetDelete.disabled = !selected;
      return presets;
    };

    presetSelect.addEventListener('change', () => {
      const selected = Boolean(presetSelect.value);
      presetApply.disabled = !selected;
      presetDelete.disabled = !selected;
      if (selected) presetName.value = presetSelect.value;
    });
    modal.querySelector('[data-nmce-cape-preset-save]').addEventListener('click', () => {
      const name = presetName.value.trim().slice(0, 40);
      if (!name) {
        setStatus('Enter a preset name first.');
        presetName.focus();
        return;
      }
      const presets = readCapeOrderPresets();
      const existing = presets.find(preset => preset.name.toLocaleLowerCase() === name.toLocaleLowerCase());
      if (existing) {
        existing.name = name;
        existing.keys = currentKeys();
      } else {
        presets.push({ name, keys: currentKeys() });
      }
      writeCapeOrderPresets(presets);
      refreshPresets(name);
      setStatus(`Preset “${name}” saved.`);
    });
    presetApply.addEventListener('click', () => {
      const preset = readCapeOrderPresets().find(entry => entry.name === presetSelect.value);
      if (!preset) return;
      const positions = new Map(preset.keys.map((hash, index) => [hash, index]));
      [...list.children]
        .map((item, index) => ({ item, index }))
        .sort((a, b) => (positions.get(a.item.dataset.hash) ?? Number.MAX_SAFE_INTEGER)
          - (positions.get(b.item.dataset.hash) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
        .forEach(({ item }) => list.append(item));
      persist(`Preset “${preset.name}”`, `Preset “${preset.name}” applied.`);
    });
    presetDelete.addEventListener('click', () => {
      const name = presetSelect.value;
      if (!name) return;
      writeCapeOrderPresets(readCapeOrderPresets().filter(preset => preset.name !== name));
      refreshPresets();
      presetName.value = '';
      setStatus(`Preset “${name}” deleted.`);
    });
    refreshPresets();

    let dragged = null;
    let pointerId = null;
    let start = null;
    let moved = false;
    let placeholder = null;
    let pointerOffset = null;
    const animateCapeShift = beforeRects => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      list.querySelectorAll(':scope > a[data-hash]:not(.nmce-cape-order-dragging)').forEach(item => {
        const before = beforeRects.get(item);
        if (!before) return;
        const after = item.getBoundingClientRect();
        const x = before.left - after.left;
        const y = before.top - after.top;
        if (!x && !y) return;
        item.nmceOrderAnimation?.cancel();
        item.nmceOrderAnimation = item.animate(
          [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }],
          { duration: 140, easing: 'cubic-bezier(.2, .8, .2, 1)' }
        );
      });
    };
    const movePlaceholder = (target, before) => {
      if (!placeholder || !target || target === dragged) return;
      if ((before && target.previousElementSibling === placeholder)
        || (!before && target.nextElementSibling === placeholder)) return;
      const beforeRects = new Map([...list.querySelectorAll(':scope > a[data-hash]:not(.nmce-cape-order-dragging)')]
        .map(item => [item, item.getBoundingClientRect()]));
      target[before ? 'before' : 'after'](placeholder);
      animateCapeShift(beforeRects);
    };
    list.addEventListener('dragstart', event => event.preventDefault());
    list.addEventListener('click', event => event.preventDefault());
    list.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      const item = event.target.closest('a[data-hash]');
      if (!item || item.parentElement !== list) return;
      event.preventDefault();
      dragged = item;
      pointerId = event.pointerId;
      start = { x: event.clientX, y: event.clientY };
      const rect = item.getBoundingClientRect();
      pointerOffset = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      moved = false;
      list.setPointerCapture?.(pointerId);
    });
    list.addEventListener('pointermove', event => {
      if (!dragged || event.pointerId !== pointerId) return;
      event.preventDefault();
      if (!moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
      if (!moved) {
        moved = true;
        placeholder = document.createElement('span');
        placeholder.className = 'nmce-cape-order-placeholder';
        placeholder.setAttribute('aria-hidden', 'true');
        dragged.before(placeholder);
        dragged.classList.add('nmce-cape-order-dragging');
        document.body.append(dragged);
      }
      dragged.style.left = `${event.clientX - pointerOffset.x}px`;
      dragged.style.top = `${event.clientY - pointerOffset.y}px`;

      const scrollArea = modal.querySelector('.modal-body');
      const scrollRect = scrollArea.getBoundingClientRect();
      const edge = 48;
      if (event.clientY < scrollRect.top + edge) scrollArea.scrollBy(0, -12);
      else if (event.clientY > scrollRect.bottom - edge) scrollArea.scrollBy(0, 12);

      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.nmce-cape-order-list > a[data-hash]');
      if (!target || target === dragged || target.parentElement !== list) return;
      const rect = target.getBoundingClientRect();
      const before = event.clientY < rect.top + rect.height / 2
        || (Math.abs(event.clientY - (rect.top + rect.height / 2)) < rect.height / 3 && event.clientX < rect.left + rect.width / 2);
      movePlaceholder(target, before);
    });
    const finish = event => {
      if (!dragged || event.pointerId !== pointerId) return;
      if (list.hasPointerCapture?.(pointerId)) list.releasePointerCapture(pointerId);
      if (moved && placeholder?.isConnected) placeholder.replaceWith(dragged);
      dragged.classList.remove('nmce-cape-order-dragging');
      dragged.style.removeProperty('left');
      dragged.style.removeProperty('top');
      if (moved) persist();
      dragged = null;
      pointerId = null;
      start = null;
      pointerOffset = null;
      placeholder?.remove();
      placeholder = null;
      moved = false;
    };
    list.addEventListener('pointerup', finish);
    list.addEventListener('pointercancel', finish);
    list.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      const item = event.target.closest('a[data-hash]');
      if (!item) return;
      const items = [...list.children];
      const direction = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
      const target = items[items.indexOf(item) + direction];
      if (!target) return;
      event.preventDefault();
      target[direction < 0 ? 'before' : 'after'](item);
      persist();
      item.focus();
    });

    modal.querySelector('[data-nmce-cape-order-reset]').addEventListener('click', () => {
      const orders = readCapeOrders();
      delete orders['native:java'];
      superStorage.setItem(capeOrderStorageKey, JSON.stringify(orders));
      const modes = readCapeOrderModes();
      delete modes['native:java'];
      superStorage.setItem(capeOrderModeStorageKey, JSON.stringify(modes));
      renderCapeOrderCatalog(modal, capeOrderCatalog);
      document.querySelectorAll('[data-profile-part="wardrobe"] > section.capes').forEach(section => {
        const collection = getCapeCollection(section);
        const defaults = capeDefaultOrders.get(section);
        if (collection && defaults) applyCapeOrder(collection, defaults);
      });
      setStatus('NameMC default restored.');
    });

    modal.querySelectorAll('[data-nmce-cape-date-sort]').forEach(button => {
      button.addEventListener('click', () => {
        const direction = button.dataset.nmceCapeDateSort === 'newest' ? -1 : 1;
        const releaseDates = new Map(capeOrderCatalog.map(cape => [
          cape.id.toLowerCase(),
          getCapeReleaseTimestamp(cape)
        ]));
        const entries = [...list.children].map((item, index) => ({
          item,
          index,
          date: releaseDates.get(item.dataset.hash.toLowerCase()) ?? null
        }));
        const datedCount = entries.filter(entry => entry.date !== null).length;
        if (!datedCount) {
          setStatus('No release dates have been added to the cape catalog yet.');
          return;
        }

        entries
          .sort((a, b) => (a.date === null && b.date === null
            ? a.index - b.index
            : a.date === null
              ? 1
              : b.date === null
                ? -1
                : direction * (a.date - b.date) || a.index - b.index))
          .forEach(({ item }) => list.append(item));
        persist(direction < 0 ? 'Newest release first' : 'Oldest release first');
      });
    });
    return modal;
  };

  const renderCapeOrderCatalog = (modal, catalog) => {
    const list = modal.querySelector('.nmce-cape-order-list');
    const saved = readCapeOrders()['native:java'] || [];
    const positions = new Map(saved.map((hash, index) => [hash, index]));
    const ordered = catalog
      .map((cape, index) => ({ cape, index }))
      .sort((a, b) => (positions.get(a.cape.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(b.cape.id) ?? Number.MAX_SAFE_INTEGER) || a.index - b.index);
    list.replaceChildren(...ordered.map(({ cape }) => {
      const item = document.createElement('a');
      item.href = `/cape/${cape.id}`;
      item.dataset.hash = cape.id;
      item.dataset.preview = 'cape';
      item.dataset.src = `https://s.namemc.com/i/${cape.id}.png`;
      item.title = cape.name || cape.id;
      item.setAttribute('aria-label', cape.name || cape.id);
      item.tabIndex = 0;
      const canvas = document.createElement('canvas');
      canvas.className = 'cape-2d align-top skin-button';
      canvas.dataset.capeHash = cape.id;
      canvas.width = 40;
      canvas.height = 64;
      const image = new Image();
      image.decoding = 'async';
      image.src = item.dataset.src;
      image.addEventListener('load', () => {
        if (!canvas.isConnected) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        const scale = getCapeScale(image);
        context.imageSmoothingEnabled = false;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, scale, scale, 10 * scale, 16 * scale, 0, 0, canvas.width, canvas.height);
      }, { once: true });
      item.append(canvas);
      return item;
    }));
  };

  const openCapeOrderModal = async () => {
    const modal = ensureCapeOrderModal();
    const status = modal.querySelector('.nmce-cape-order-status');
    modal.querySelector('[data-nmce-cape-preset-select]').dispatchEvent(new Event('change'));
    modal.querySelector('.nmce-cape-order-list').replaceChildren();
    status.textContent = 'Loading cape order…';
    modal.dispatchEvent(new Event('nmce:modal-show', { bubbles: true }));
    const catalog = readOfficialCapeCatalog();
    const defaults = await loadNameMCDefaultCapeOrder();
    if (!modal.isConnected) return;
    capeOrderCatalog = orderCapeCatalog(catalog, defaults);
    renderCapeOrderCatalog(modal, capeOrderCatalog);
    status.textContent = capeOrderCatalog.length ? '' : 'Cape data is still loading. Try again in a moment.';
  };

  const bindCapeCollection = section => {
    // Ordering is a preference for NameMC's official Java cape collection.
    // Provider cards (Bedrock, MinecraftCapes, etc.) keep their own ordering
    // and controls.
    if (section.hasAttribute('data-nmce-cape-card')) return;
    const collection = getCapeCollection(section);
    const items = getCapeItems(collection);
    if (!collection || !items.length || capeCollectionKey(section) !== 'native:java') return;

    if (!capeDefaultOrders.has(section)) capeDefaultOrders.set(section, items.map(capeItemKey));

    const saved = readCapeOrders()[capeCollectionKey(section)] || [];
    if (saved.length) applyCapeOrder(collection, saved);

    const heading = section.querySelector(':scope > h2, :scope > .card-header');
    if (!heading || heading.querySelector('[data-nmce-cape-order-open]')) return;
    heading.classList.add('nmce-tools-header');
    let controls = heading.querySelector(':scope > .nmce-header-controls');
    if (!controls) {
      controls = document.createElement('span');
      controls.className = 'nmce-header-controls';
      heading.append(controls);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nmce-cape-order-action';
    button.dataset.nmceCapeOrderOpen = '';
    button.title = 'Manage cape order';
    button.setAttribute('aria-label', 'Manage cape order');
    button.innerHTML = '<i class="fa-solid fa-arrow-down-wide-short" aria-hidden="true"></i>';
    button.addEventListener('click', openCapeOrderModal);
    controls.prepend(button);
  };

  const reconcileCapeOrder = () => {
    capeOrderFrame = null;
    const wardrobe = document.querySelector('[data-profile-part="wardrobe"], .col-md-auto.order-md-1');
    if (!wardrobe) return;
    const nativeSections = [...wardrobe.children]
      .filter(child => child.matches('section.capes:not([data-nmce-cape-card]):not(:has(form[action*="optifine.net"]))'));
    nativeSections.forEach(bindCapeCollection);
    capeOrderObserver?.disconnect();
    capeOrderObserver = new MutationObserver(queueCapeOrderReconcile);
    // Once the server-rendered list has items, provider cards and profile
    // refreshes only replace direct wardrobe children. Avoid observing every
    // thumbnail/canvas mutation for the remainder of the page lifetime.
    const waitingForItems = nativeSections.some(section => !getCapeItems(getCapeCollection(section)).length);
    capeOrderObserver.observe(wardrobe, { childList: true, subtree: waitingForItems });
  };

  const queueCapeOrderReconcile = () => {
    if (capeOrderFrame === null) capeOrderFrame = requestAnimationFrame(reconcileCapeOrder);
  };

  waitForSelector('[data-profile-part="wardrobe"], .col-md-auto.order-md-1', queueCapeOrderReconcile);

  const placeInjectedCapeCard = (cardDiv) => {
    const wardrobe = document.querySelector('.col-md-auto.order-md-1, [data-profile-part="wardrobe"]');
    if (!wardrobe || cardDiv.isConnected) return;
    const nativeCapes = wardrobe.querySelector(':scope > section.capes');
    const cards = wardrobe.querySelectorAll(':scope > .card.mb-3, :scope > section');
    if (nativeCapes) nativeCapes.after(cardDiv);
    else if (cards.length > 2) wardrobe.insertBefore(cardDiv, cards[2].nextSibling);
    else wardrobe.append(cardDiv);
    queueCapeOrderReconcile();
  };

  const restoreInjectedCapeCards = () => {
    for (const card of injectedCapeCards.values()) placeInjectedCapeCard(card);
    queueCapeOrderReconcile();
  };

  /**
   * Create a cape card.
   * @param {CapeTemplate[]} capes
   * @param {string} title
   * @param {function} callback
   * @param {boolean} showAmount
   * @param {string} redirect
   */
  const copyAstroScopeAttributes = (source, target) => {
    if (!source || !target) return;
    [...source.attributes]
      .filter(attribute => attribute.name.startsWith('data-astro-cid-'))
      .forEach(attribute => target.setAttribute(attribute.name, attribute.value));
  };

  function createCapeCard(capes, title, callback = () => {}, showAmount = false, redirect = null) {
    const [firstWord, ...rest] = title.split(" ");
    const cardId = title.toLowerCase().replace(/\s+/g, "-");

    const cardDiv = document.createElement("section");
    cardDiv.id = cardId;
    cardDiv.className = "classic-card capes";
    cardDiv.dataset.nmceCapeCard = cardId;

    const nameText = `${redirect ? `<a href="${redirect}" target="_blank" rel="nofollow noopener noreferrer">${firstWord}</a>` : firstWord} ${rest.join(" ")}${showAmount ? ` (${capes.filter(cape => !cape.missing).length})` : ""}`;

    cardDiv.innerHTML = `
    <h2 class="nmce-tools-header">
      <span class="nmce-header-label">${nameText}</span>
      <div class="nmce-header-controls"></div>
    </h2>
    <div class="cape-list nmce-injected-cape-list"></div>
  `;

    const cardBody = cardDiv.querySelector(".cape-list");
    const nativeCard = document.querySelector('[data-profile-part="wardrobe"] > section.capes:not([data-nmce-cape-card])');
    const nativeHeading = nativeCard?.querySelector(':scope > h2');
    const nativeList = nativeCard?.querySelector(':scope > .cape-list');
    const nativeItem = nativeList?.querySelector(':scope > a');

    // Astro scopes the native cape layout with generated data attributes. Copy
    // the live attributes instead of maintaining a second approximation of its
    // spacing, so injected providers always follow the same layout after a
    // NameMC stylesheet update.
    if (nativeCard && nativeHeading && nativeList && nativeItem) {
      copyAstroScopeAttributes(nativeCard, cardDiv);
      copyAstroScopeAttributes(nativeHeading, cardDiv.querySelector(':scope > h2'));
      copyAstroScopeAttributes(nativeList, cardBody);
      cardDiv.dataset.nmceNativeCapeScope = '';
    }

    capes.forEach(cape => {
      createCape(cape.src, cardBody, cape.name, cape.description, cape.redirect ?? cape, cape.onJava, cape.missing, nativeItem);
    });

    injectedCapeCards.set(cardId, cardDiv);
    placeInjectedCapeCard(cardDiv);

    callback(cardDiv);
  }

  /**
   * Create a cape canvas and add to parent.
   * @param {string} src
   * @param {HTMLElement} parent
   * @param {string} name
   * @param {string} description
   * @param {string} redirect
   * @param {boolean} onJava
   * @param {boolean} missing
   * @param {HTMLElement|null} nativeItem
   */
  function createCape(src, parent, name = "", description = "", redirect = "", onJava = false, missing = false, nativeItem = null) {
    const canvas = document.createElement("canvas");
    canvas.className = "cape-2d align-top skin-button";
    if (missing) canvas.classList.add("cape-missing");
    const capeSlug = name.trim().replace(/\s+/g, "-").toLowerCase();
    let sourceHash = 2166136261;
    for (let index = 0; index < src.length; index++) {
      sourceHash ^= src.charCodeAt(index);
      sourceHash = Math.imul(sourceHash, 16777619);
    }
    const hash = `custom-${capeSlug || (sourceHash >>> 0).toString(16)}`;
    canvas.dataset.capeHash = hash;
    capeDB[hash] = src;

    canvas.width = 40;
    canvas.height = 64;

    const image = new Image();
    image.src = src;
    image.onload = () => {
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;

      const scale = getCapeScale(image);
      const drawFrame = (frame) => {
        const y = frame * image.width / 2;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, scale, y + scale, 10 * scale, 16 * scale, 0, 0, canvas.width, canvas.height);
      };

      drawFrame(0);
      const frames = countCapeFrames(image);
      if (frames > 1) registerAnimatedCapePreview(canvas, frames, drawFrame);
      attachCapeEvents(); // only attach once
    };

    const link = document.createElement("a");
    link.href = redirect || src;
    link.dataset.preview = "cape";
    link.dataset.hash = hash;
    link.dataset.src = src;
    if (onJava) link.dataset.onJava = "";
    if (name) link.setAttribute("aria-label", name);

    if (nativeItem) {
      copyAstroScopeAttributes(nativeItem, link);
      copyAstroScopeAttributes(nativeItem.querySelector(':scope > img, :scope > canvas'), canvas);
    }

    link.appendChild(canvas);
    parent.appendChild(link);
  }

  /**
   * Attaches mouseover events to all cape canvases once.
   */
  let capeEventsAttached = false;
  let selectedCapeEl = null;

  const clearCapePreviewSelection = () => {
    document.querySelectorAll('[data-preview="cape"].skin-button-selected, .cape-2d.skin-button-selected')
      .forEach(element => element.classList.remove("skin-button-selected"));
    selectedCapeEl = null;
  };

  const selectCapePreview = canvas => {
    if (!(canvas instanceof Element)) return;
    clearCapePreviewSelection();
    canvas.classList.add("skin-button-selected");
    canvas.closest('[data-preview="cape"]')?.classList.add("skin-button-selected");
    selectedCapeEl = canvas;
  };

  function attachCapeEvents() {
    if (capeEventsAttached) return;
    capeEventsAttached = true;

    document.addEventListener("mouseover", function (e) {
      const target = e.target.closest(".cape-2d");
      if (!target || target === selectedCapeEl) return;

      selectCapePreview(target);

      const hash = target.dataset.capeHash;
      if (!hash) return;

      if (hash.startsWith("custom-")) {
        skinViewer.loadCape(capeDB[hash]);
      } else {
        const url = `https://texture.namemc.com/${hash.slice(0, 2)}/${hash.slice(2, 4)}/${hash}.png`;
        skinViewer.loadCape(url);
      }
    });
  }

  const toggleLayers = () => {
    layer = !layer;
    const icon = document.querySelector("#layer-btn i");
    icon.className = layer ? "fas fa-clone" : "fas fa-square";
    icon.parentElement.title = layer ? "No Layers" : "Layers";
    const parts = skinViewer.playerObject.skin;
    ["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"].forEach(part => {
      parts[part].outerLayer.visible = layer;
    });
  };

  const fixPauseBtn = () => {
    const btn = document.querySelector("#play-pause-btn");
    if (!btn) return;
    btn.hidden = false;
    const icon = btn.querySelector("i");
    if (!icon) return;
    icon.className = paused ? "fas fa-play" : "fas fa-pause";
    btn.setAttribute('aria-pressed', String(!paused));
    btn.title = paused ? (btn.dataset.play || 'Play') : (btn.dataset.pause || 'Pause');
    btn.setAttribute('aria-label', btn.title);

    btn.onclick = () => {
      paused = !paused;
      icon.className = paused ? "fas fa-play" : "fas fa-pause";
      btn.setAttribute('aria-pressed', String(!paused));
      btn.title = paused ? (btn.dataset.play || 'Play') : (btn.dataset.pause || 'Pause');
      btn.setAttribute('aria-label', btn.title);
      localStorage.setItem("animate", !paused);
      localStorage.setItem('namemc_animate', String(!paused));
      skinViewer.animation.paused = paused;
    };
  };

  const getCapeScale = ({ width, height }) => {
    if (width % 64 === 0 && (width === height || width === height * 2)) return width / 64;
    if (height % 22 === 0) return height / 22;
    if (height % 17 === 0) return height / 17;
    return 1;
  };

  const syncNativeCapePreviewWidths = (root = document) => {
    for (const image of root.querySelectorAll('[data-preview="cape"] img')) {
      const resize = () => {
        if (!image.naturalWidth || !image.naturalHeight) return;
        const scale = getCapeScale({ width: image.naturalWidth, height: image.naturalHeight });
        const width = `${4 * image.naturalWidth / scale}px`;
        if (image.style.width !== width) image.style.width = width;
      };
      if (image.complete) resize();
      else if (!image.dataset.nmceCapeResizeBound) {
        image.dataset.nmceCapeResizeBound = 'true';
        image.addEventListener('load', resize, { once: true });
      }
    }
  };

  const registerNativePreviewTextures = (root = document) => {
    window.namemc ||= {};
    window.namemc.images ||= {};
    for (const preview of root.querySelectorAll('[data-preview][data-hash][data-src]')) {
      window.namemc.images[preview.dataset.hash] ||= { src: preview.dataset.src };
    }
  };

  const bindNativeProfilePreviews = (root = document) => {
    const bind = (preview, type) => {
      if (preview.dataset.nmceViewerBound === 'true') return;
      preview.dataset.nmceViewerBound = 'true';

      const show = () => {
        const viewer = window.skinViewer;
        const source = preview.dataset.src;
        if (!viewer || !source) return;

        for (const option of document.querySelectorAll(`[data-preview="${type}"]`)) {
          const active = option.dataset.src === source;
          option.classList.toggle('wearing', active);
          option.classList.toggle('skin-button-selected', active);
        }

        if (lastNativePreviewSource[type] === source) return;
        lastNativePreviewSource[type] = source;

        if (type === 'skin') {
          currentSkinId = preview.dataset.hash || currentSkinId;
          currentDataModel = preview.dataset.model || currentDataModel;
          viewer.loadSkin(source, { model: currentDataModel });
        } else {
          currentCape = preview.dataset.hash || currentCape;
          nmceCape = false;
          viewer.loadCape(source);
        }
        fixPauseBtn();
      };

      preview.addEventListener('pointerenter', show);
      preview.addEventListener('focus', show);
      preview.addEventListener('touchmove', show, { passive: true });
      if (preview.matches(':hover, :focus')) show();
    };

    root.querySelectorAll('[data-preview="skin"][data-src]').forEach(preview => bind(preview, 'skin'));
    root.querySelectorAll('[data-preview="cape"][data-src]').forEach(preview => bind(preview, 'cape'));
  };

  const syncAstroProfileContracts = (root = document) => {
    registerNativePreviewTextures(root);
    syncNativeCapePreviewWidths(root);
    bindNativeProfilePreviews(root);
  };

  document.addEventListener('profile-updated', () => {
    syncAstroProfileContracts();
    restoreInjectedCapeCards();
  });

  const countCapeFrames = ({ width, height }) => Math.floor(height / (width / 2));

  const playCape = (frames, drawFrame) => {
    let frame = 0;
    return setInterval(() => {
      if (paused) return;
      frame = (frame + 1) % frames;
      drawFrame(frame);
    }, 100);
  };

  const enableAnimatedCapes = (viewer) => {
    const loadCape = viewer.loadCape.bind(viewer);
    let timer;

    viewer.loadCape = (source, options) => {
      if (typeof source === "string") return loadCape(source, options);
      clearInterval(timer);

      const frames = source ? countCapeFrames(source) : 0;
      if (frames < 2) return loadCape(source, options);

      const canvas = document.createElement("canvas");
      canvas.width = source.width;
      canvas.height = source.width / 2;
      canvas.getContext("2d").drawImage(source, 0, 0);
      loadCape(canvas, options);

      timer = playCape(frames, (frame) => {
        const ctx = viewer.capeCanvas.getContext("2d");
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(source, 0, -frame * canvas.height);
        viewer.capeTexture.needsUpdate = true;
      });
    };
  };

  const connectNativeElytraButton = (viewer, initialCape) => {
    let elytraOn = false;
    let elytraBtn = null;
    let hasCape = initialCape;
    const loadCape = viewer.loadCape.bind(viewer);

    const syncElytraVisibility = () => {
      if (!elytraBtn) return;
      const shouldHide = hideElytra || !hasCape;
      elytraBtn.hidden = shouldHide;
      elytraBtn.classList.toggle("nmce-hide-no-cape", shouldHide);
    };

    // Preserve NameMC's Elytra selection whenever Extras changes the cape.
    viewer.loadCape = (source, options = {}) => {
      hasCape = source !== null && source !== undefined && source !== "";
      syncElytraVisibility();

      let result;
      try {
        result = loadCape(
          source,
          elytraOn ? { ...options, backEquipment: "elytra" } : options
        );
      } catch (error) {
        hasCape = Boolean(viewer.capeTexture);
        syncElytraVisibility();
        throw error;
      }

      if (result && typeof result.finally === "function") {
        return result.catch(error => {
          hasCape = Boolean(viewer.capeTexture);
          throw error;
        }).finally(syncElytraVisibility);
      }
      syncElytraVisibility();
      return result;
    };

    waitForSelector("#elytra-btn, [data-profile-part=\"viewer\"] [data-elytra]", button => {
      elytraBtn = button;
      if (!elytraBtn.id) elytraBtn.id = 'elytra-btn';
      syncElytraVisibility();
      if (elytraBtn.dataset.nmceViewerBound === "true") return;
      elytraBtn.dataset.nmceViewerBound = "true";
      elytraBtn.removeAttribute("onclick");

      elytraBtn.addEventListener("click", event => {
        event.preventDefault();
        event.stopImmediatePropagation();

        elytraOn = !elytraOn;
        const icon = elytraBtn.querySelector("i");
        if (icon) {
          icon.classList.toggle("fa-dove", !elytraOn);
          icon.classList.toggle("fa-rectangle-portrait", elytraOn);
        }
        elytraBtn.title = elytraOn ? "No Elytra" : "Elytra";

        if (viewer.capeTexture) {
          viewer.playerObject.backEquipment = elytraOn ? "elytra" : "cape";
        }
      }, true);
    });
  };

  const createLayerBtn = () => {
    if (hideLayers) return;
    waitForSelector("#play-pause-btn, [data-profile-part=\"viewer\"] [data-play]", btn => {
      if (!btn.id) btn.id = 'play-pause-btn';
      if (document.querySelector("#layer-btn")) return;
      const layerBtn = document.createElement("button");
      layerBtn.id = "layer-btn";
      layerBtn.className = "btn btn-secondary m-1 p-0";
      layerBtn.style = "width:36px;height:36px;";
      layerBtn.title = "No Layers";
      layerBtn.innerHTML = '<i class="fas fa-clone"></i>';
      btn.parentElement.append(layerBtn);
    });
  };

  const createStealBtn = () => {
    if (hideSkinStealer) return;
    waitForSelector("#play-pause-btn, [data-profile-part=\"viewer\"] [data-play]", btn => {
      if (!btn.id) btn.id = 'play-pause-btn';
      const username = getProfileUsername();
      if (!username || document.querySelector("#steal-btn")) return;

      const stealBtn = document.createElement("button");
      stealBtn.id = "steal-btn";
      stealBtn.className = "btn btn-secondary m-1 p-0";
      stealBtn.style = "width:36px;height:36px;";
      stealBtn.title = "Steal Skin/Cape";
      stealBtn.innerHTML = '<i class="fas fa-user-secret"></i>';
      btn.parentElement.append(stealBtn);

      stealBtn.onclick = () => {
        const params = new URLSearchParams();
        if (currentSkinId) params.set("skin", currentSkinId);
        if (currentDataModel) params.set("model", currentDataModel);
        if (currentCape) params.set("cape", currentCape);
        if (username) params.set("username", username);
        if (nmceCape) params.set("nmceCape", nmceCape);
        location.href = `${location.origin}/extras/skin-cape-test?${params.toString()}`;
      };
    });
  };

  // Update border-bottom on mobile rows based on visibility
  const updateMobileBorders = (root = document) => {
    const mobileRows = [...root.querySelectorAll("tbody tr.d-lg-none")];

    // Reset all border-bottom
    mobileRows.forEach(row => row.classList.add("border-bottom"));

    // Find the last visible mobile row
    for (let i = mobileRows.length - 1; i >= 0; i--) {
      if (!mobileRows[i].classList.contains("d-none")) {
        // Remove border-bottom only for the last visible mobile row
        mobileRows[i].classList.remove("border-bottom");
        break;
      }
    }
  };

  const setHiddenNamesVisibility = (historyCard, hide) => {
    const rows = [...historyCard.querySelectorAll("tbody tr")];

    for (let i = 0; i < rows.length; i++) {
      const desktop = rows[i];
      if (desktop.classList.contains("d-lg-none")) continue;
      const cell = desktop.querySelector("td:nth-child(2), td.past-name");

      if (cell && cell.textContent.trim() === "—") {
        desktop.classList.toggle("d-none", hide);

        const mobile = rows[i + 1];
        if (mobile && mobile.classList.contains("d-lg-none")) {
          mobile.classList.toggle("d-none", hide);
        }
      }
    }

    updateMobileBorders(historyCard);
  };

  // Legacy NameMC exposed these renderer globals. Disable them only on legacy
  // pages; Astro is stopped earlier at custom-element registration, so polling
  // forever for globals that no longer exist would waste a timer per function.
  if (!document.documentElement.hasAttribute('data-theme')) {
    waitForFunc("skin3d", () => { window.skin3d.canvas = null; });
    waitForFunc("updateSkin", () => { window.updateSkin = () => { }; });
    waitForFunc("animateSkin", () => { window.animateSkin = () => { }; });
    waitForFunc("initializeSkin", () => { window.initializeSkin = () => { }; });
  }

  if (!hideCreatedAt) {
    window.addEventListener("message", (json) => {
      if (json.origin !== 'https://gadgets.faav.top') return;
      if (typeof json.data.accountType !== 'undefined') {
        var creationDate = json.data.creationDate;

        if (creationDate !== 'null') {
          var warningCdEl = document.createElement("i")

          warningCdEl.id = "warningcd";
          warningCdEl.classList.add("fas");
          warningCdEl.classList.add("fa-exclamation-circle");

          cdate.textContent = new Date(creationDate).toLocaleDateString() + " ";
          cdate.append(warningCdEl);

          warningCdEl.title = "Creation dates are inaccurate for a lot of accounts due to a breaking change on Mojang's end. We are currently fetching dates from Ashcon's API. Please yell at Mojang (WEB-3367) in order for accurate creation dates to return.";
          waitForTooltip(() => window.bootstrap.Tooltip.getOrCreateInstance(warningCdEl, {
            placement: "top",
            boundary: "viewport"
          }));
        } else if (createdAtNotFound) {
          cdate.classList.remove("saving");
          cdate.textContent = "Not Found";
        } else {
          var createdAtSection = document.getElementById("created-at-section");
          if (createdAtSection) {
            createdAtSection.remove();
          }
        }
      }
    });
  }

  // Wait for the first option, not merely the select. Astro can insert the
  // select before populating it, and this callback initializes most profile
  // enhancements, so consuming the one-shot listener too early breaks them all.
  waitForSelector('#uuid-select option, [data-profile-part="identity"] #uuid option, section.identity #uuid option', async (uuidOption) => {
    var username = getProfileUsername();
    if (!username) return;

    const uuid_select = uuidOption.closest('select');
    const uuid = (uuidOption.value || uuidOption.textContent || '').trim();
    if (!uuid_select || !uuid) return;
    const uuidNoDash = uuid.replaceAll('-', '')

    let mccData;
    let profileSkinReady = false;
    let mccViewerExtrasApplied = false;

    const renderMinecraftCapes = (data) => {
      const capeUrl = data.animated_cape_url || data.cape_url;
      if (typeof capeUrl !== "string" || !capeUrl || document.getElementById("minecraftcapes-mod")) return;

      createCapeCard([
        new CapeTemplate(
          capeUrl,
          "",
          "",
          `https://minecraftcapes.net/user/${uuidNoDash}`
        )
      ], "MinecraftCapes Mod", undefined, false, "https://minecraftcapes.net");
    };

    // Apply results that arrive after the initial skin has already rendered.
    const applyLateMinecraftCapesViewerExtras = () => {
      const viewer = window.skinViewer;
      if (!profileSkinReady || !viewer || !mccData || mccViewerExtrasApplied) return;

      if (typeof mccData.ear_url === "string" && mccData.ear_url) {
        viewer.loadEars(mccData.ear_url);
        viewer.playerWrapper.translateY(-3);
        viewer.zoom = 0.76;
      }
      if (mccData.upsideDown === true) viewer.playerWrapper.rotation.z = Math.PI;
      mccViewerExtrasApplied = true;
    };

    // MinecraftCapes is optional and must never hold up the profile or skin viewer.
    if (enabledMccCapes) {
      fetch(`https://api.minecraftcapes.net/profile/${uuidNoDash}`)
        .then(res => res.ok ? res.json() : undefined)
        .then(data => {
          if (!data || typeof data !== "object") return;
          mccData = data;
          renderMinecraftCapes(data);
          applyLateMinecraftCapesViewerExtras();
        })
        .catch(() => undefined);
    }

    // fix uuid select
    uuid_select.onclick = (e) => {
      if (e.pointerType === 0 || e.target.tagName === "OPTION") uuid_select.blur();
    }

    var profileBody = document.querySelector(".profile-column-right .card-body.py-1, [data-profile-part=\"identity\"] .profile-facts, section.identity .profile-facts");

    // create layer buttons
    setTimeout(createLayerBtn);

    document.querySelector('[style="max-width: 700px; min-height: 216px; margin: auto"]')?.remove();

    var descText = linksTextArea.toString().split('{uuid}').join(uuid).split('{username}').join(username);
    var hasMdLink = /^(?=.*\[)(?=.*\])(?=.*\()(?=.*\))[\s\S]*$/.test(descText);
    if (!hasMdLink) {
      descText = `[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})`.toString().split('{uuid}').join(uuid);
      hasMdLink = /^(?=.*\[)(?=.*\])(?=.*\()(?=.*\))[\s\S]*$/.test(descText);
    }

    if (hasMdLink) {
      var textAreaTag = document.createElement("textarea");
      textAreaTag.textContent = descText;
      descText = textAreaTag.innerHTML.replace(/(?:\r\n|\r|\n)/g, '<br>');

      var elements = descText.match(/\[.*?\)/g);
      if (elements && elements.length > 0) {
        for (const el of elements) {
          const text = el.match(/\[(.*?)\]/)[1];
          const url = el.match(/\((.*?)\)/)[1];
          let urlHref;
          try {
            urlHref = new URL(url, location.origin);
          } catch {
            continue;
          }
          if (!['http:', 'https:'].includes(urlHref.protocol)) continue;
          const aTag = document.createElement("a");
          aTag.href = urlHref.href;
          aTag.textContent = text;
          aTag.target = '_blank';
          aTag.rel = 'noopener noreferrer';
          descText = descText.replace(el, aTag.outerHTML)
        }
      }

      linksTextArea = descText;
    }

    const ensureHeaderControls = (header) => {
      header.classList.add('nmce-tools-header');

      let controls = header.querySelector(':scope > .nmce-header-controls');
      if (!controls) {
        controls = document.createElement('div');
        controls.className = 'nmce-header-controls';
      }

      let label = header.querySelector(':scope > .nmce-header-label');
      if (!label) {
        label = header.querySelector(':scope > .flex-grow-1');
        if (label) {
          label.classList.add('nmce-header-label');
        } else {
          label = document.createElement('span');
          label.className = 'nmce-header-label';
          [...header.childNodes].forEach(node => {
            if (node !== controls && !controls.contains(node)) label.append(node);
          });
          header.append(label);
        }
      }

      header.append(controls);
      return controls;
    };

    const replaceProfileEditLink = (editLink) => {
      if (editLink.dataset.replaced) return;
      if (!/^edit$/i.test(editLink.textContent.trim())) return;
      editLink.dataset.replaced = "true";

      // replace (edit) and Copy with icons
      if (editLink.previousSibling?.nodeType === Node.TEXT_NODE) {
        editLink.previousSibling.textContent = editLink.previousSibling.textContent.replace(/\(\s*$/, '');
      }
      if (editLink.nextSibling?.nodeType === Node.TEXT_NODE) {
        editLink.nextSibling.textContent = editLink.nextSibling.textContent.replace(/^\s*\)/, '');
      }

      const editIcon = document.createElement('i');
      editIcon.className = 'far fa-fw fa-edit';
      editLink.replaceChildren(editIcon);
      editLink.classList.add("color-inherit");
      editLink.title = "Edit";

      const header = editLink.closest('.card-header, .gallery-header') || editLink.closest('h2');
      if (header) ensureHeaderControls(header).append(editLink);
    };

    const editLinkSelector = [
      'main article.profile section.identity a[href^="/my-profile/switch"][href*="redirect="]',
      'main article.profile section.history a[href^="/my-profile/switch"][href*="redirect="]',
      'main article.profile section.gallery a[href^="/my-profile/switch"][href*="redirect="]',
      'main article.profile section.capes a[href^="/my-profile/switch"][href*="redirect="]',
      'main .card-header a[href^="/my-profile/switch"][href*="redirect="]'
    ].join(',');

    const reconcileProfileEditLinks = (root = document) => {
      if (root.nodeType === Node.ELEMENT_NODE && root.matches?.(editLinkSelector)) {
        replaceProfileEditLink(root);
      }
      root.querySelectorAll?.(editLinkSelector).forEach(replaceProfileEditLink);
    };

    reconcileProfileEditLinks();
    const editLinkObserver = new MutationObserver(mutations => {
      mutations.forEach(mutation => mutation.addedNodes.forEach(reconcileProfileEditLinks));
    });
    editLinkObserver.observe(document.documentElement, { childList: true, subtree: true });
    const retireEditLinkObserver = () => setTimeout(() => editLinkObserver.disconnect(), 10000);
    if (document.readyState === 'complete') retireEditLinkObserver();
    else window.addEventListener('load', retireEditLinkObserver, { once: true });

    waitForTooltip(() => {
      if (!window.bootstrap?.Popover) return;
      const popoverElements = [...document.querySelectorAll('[data-bs-content]')];
      popoverElements.forEach(element => element.addEventListener('click', () => {
        popoverElements.forEach(other => {
          if (other !== element) window.bootstrap.Popover.getInstance(other)?.hide();
        });
      }));
    });

    waitForSelector('.profile-column-right .card-body.py-1 > div:nth-child(2), section.identity .profile-facts > dl:first-of-type', (views) => {
      if (views.matches('dl')) {
        if (!hideCreatedAt && !document.getElementById('created-at-section')) {
          views.insertAdjacentHTML('beforeend', `<div id="created-at-section"><dt>Created At</dt><dd id="cdate" class="saving"><span>•</span><span>•</span><span>•</span></dd></div>`);
        }
        if (linksTextArea && !views.querySelector('[data-nmce-profile-links]')) {
          views.insertAdjacentHTML('beforeend', `<div data-nmce-profile-links><dt>Links</dt><dd>${linksTextArea}</dd></div>`);
        }
      } else views.outerHTML += `
      ${!hideCreatedAt ? `<div class="row g-0" id="created-at-section">
        <div class="col col-lg-3"><strong>Created At</strong></div>
        <div id="cdate" class="col-auto saving"><span>•</span><span>•</span><span>•</span></div>
      </div>` : ''}
      ${linksTextArea ? `<div class="row g-0">
        <div class="col order-lg-1 col-lg-3"><strong>Links</strong></div>
        <div class="col-12 order-lg-2 col-lg">${linksTextArea}</div>
      </div>` : ''}
    `;

      // add badges
      if (!hideBadges2) {
        waitForSupabase((supabase_data) => {
          // add emoji override (if applicable)
          let emojiOverride = supabase_data.user_emoji_overrides.filter(obj => obj.uuid === uuid)[0];
          if (emojiOverride) {
            let usernameEl = document.querySelector('main h1[translate="no"]');
            if (!usernameEl) return;
            // if usernameEl has img child, remove it
            if (usernameEl.querySelector("img")) usernameEl.querySelector("img").remove();
            // add new img
            let emojiImg = document.createElement("img");
            emojiImg.draggable = false;
            emojiImg.src = emojiOverride.image_src;
            emojiImg.classList.add("emoji");
            emojiImg.width = 16;
            emojiImg.height = 16;
            emojiImg.id = "emoji_override";
            emojiImg.title = emojiOverride.tooltip_text;
            waitForTooltip(() => {
              window.bootstrap.Tooltip.getOrCreateInstance(emojiImg, {
                placement: "top",
                boundary: "viewport"
              });
            });
            usernameEl.append(emojiImg);
          }

          const userBadgeIds = supabase_data.user_badges.filter(obj => obj.user === uuid).map(v => v.badge);
          if (userBadgeIds.length > 0) {
            if (!profileBody || profileBody.querySelector('#badges')) return;
            const userBadges = supabase_data.badges.filter(b => userBadgeIds.includes(b.id));
            if (!userBadges.length) return;

            const informationRow = [...profileBody.querySelectorAll('[data-fields] dl > div, :scope > dl > div')]
              .find(row => row.querySelector(':scope > dt')?.textContent.trim() === 'Information');
            let factsList = informationRow?.parentElement || null;
            if (informationRow) {
              profileBody.querySelector('[data-nmce-badges-separator]')?.remove();
            } else if (profileBody.matches('.profile-facts')) {
              let fields = profileBody.querySelector(':scope > [data-fields], :scope > [data-nmce-badges-fields]');
              if (!fields) {
                fields = document.createElement('div');
                fields.dataset.nmceBadgesFields = '';
                profileBody.append(fields);
              }

              let separator = fields.querySelector(':scope > hr');
              if (!separator) {
                separator = document.createElement('hr');
                separator.className = 'nmce-separator';
                separator.dataset.nmceBadgesSeparator = '';
                fields.prepend(separator);
              }

              factsList = fields.querySelector(':scope > dl');
              if (!factsList) {
                factsList = document.createElement('dl');
                fields.append(factsList);
              }
            }

            let badgeCardRange = document.createRange();
            let badgeCardHTML = badgeCardRange.createContextualFragment(factsList ? `
        <div data-nmce-badges-row>
          <dt id="badgestitle">Badges</dt>
          <dd class="service-actions"><div class="services" id="badges"></div></dd>
        </div>
        ` : `
        <div class="row g-0 align-items-center" data-nmce-badges-row>
          <div class="col-auto col-lg-3 pe-3"><strong id="badgestitle">Badges</strong></div>
          <div class="col d-flex flex-wrap justify-content-end justify-content-lg-start" id="badges"></div>
        </div>
        `)
            let badgesHTML = userBadges.map(badge => {
              var badgeRange = document.createRange()
              var badgeHTML = badgeRange.createContextualFragment(`
            <a class="d-inline-block position-relative p-1" href="javascript:void(0)">
              <img class="service-icon">
            </a>
          `);

              badgeHTML.querySelector("img").src = badge.image;
              badgeHTML.querySelector("img").width = 27;
              badgeHTML.querySelector("img").height = 27;
              badgeHTML.querySelector("img").style["image-rendering"] = "pixelated";
              badgeHTML.querySelector("a").setAttribute("title", badge.name);
              badgeHTML.querySelector("a").href = `/extras/badge/${encodeURIComponent(badge.id)}`;

              return badgeHTML.querySelector("a").outerHTML;
            })

            badgeCardHTML.querySelector("#badges").innerHTML = badgesHTML.join("");

            (factsList || profileBody).append(badgeCardHTML)

            waitForTooltip(() => {
              const badgesTitle = document.querySelector('#badgestitle');
              window.bootstrap.Tooltip.getOrCreateInstance(badgesTitle, {
                placement: "top",
                boundary: "viewport"
              });

              document.querySelectorAll('[src*=badges]').forEach(image => {
                window.bootstrap.Tooltip.getOrCreateInstance(image.parentElement, {
                  placement: "top",
                  boundary: "viewport"
                });
              });
            })
            const badgesTitle = document.querySelector('#badgestitle');
            if (badgesTitle) badgesTitle.title = "Badges from NameMC Extras!";
          }
        });
      }
    });

    var gadgetIf = document.createElement('iframe');
    gadgetIf.width = 0;
    gadgetIf.height = 0;
    gadgetIf.style.display = 'none';
    gadgetIf.src = `https://gadgets.faav.top/namemc-info/${uuid}?url=${location.href}`;
    gadgetIf.onload = () => {
      gadgetIf.remove();
    };

    document.documentElement.append(gadgetIf);

    const findReadyHistoryCard = () => {
      const card = document.querySelector('[data-profile-part="history"], .profile-column-right .card.mb-3:has(.table > tbody)');
      return card?.querySelector(':scope > h2, :scope > .card-header') && card.querySelector('tbody') ? card : null;
    };

    waitFor(findReadyHistoryCard, () => {
      const historyCard = findReadyHistoryCard();
      const historyTitle = historyCard?.querySelector(':scope > h2, :scope > .card-header');
      const historyBody = historyCard?.querySelector('tbody');
      if (!historyCard || !historyTitle || !historyBody || historyCard.querySelector('#historyButtons')) return;
      const historyButtons = ensureHeaderControls(historyTitle);
      historyButtons.id = 'historyButtons';

      const histBtn = document.createElement('a');
      histBtn.href = 'javascript:void(0)';
      histBtn.className = 'color-inherit';
      histBtn.title = 'Show/Hide Hidden Names';
      histBtn.id = 'histBtn';
      historyButtons.append(histBtn);

      const copyHist = document.createElement('a');
      copyHist.href = 'javascript:void(0)';
      copyHist.className = 'color-inherit copy-button';
      copyHist.id = 'copyHist';
      copyHist.title = 'Copy';
      copyHist.innerHTML = '<i class="far fa-fw fa-copy"></i>';
      historyButtons.append(copyHist);

      const edit = historyTitle.querySelector('.fa-edit')?.parentElement;
      const trash = historyTitle.querySelector('.fa-trash')?.parentElement;
      if (edit) historyButtons.append(edit);
      if (trash && trash !== edit) {
        trash.classList.remove('position-absolute');
        historyButtons.append(trash);
      }
      const visibleHistoryText = () => [...historyCard.querySelectorAll('tbody tr:not(.d-none):not(.d-lg-none)')]
        .map(row => row.innerText.split("\t").slice(0, 2).join(" "))
        .join("\n");

      const reconcileHistory = () => {
        const hasHidden = [...historyCard.querySelectorAll('tbody tr:not(.d-lg-none)')]
          .some(row => row.querySelector('td:nth-child(2), td.past-name')?.textContent.trim() === '—');

        histBtn.hidden = !hasHidden;
        histBtn.innerHTML = isHidden
          ? '<i class="fas fa-fw fa-eye"></i>'
          : '<i class="fas fa-fw fa-eye-slash"></i>';

        if (hasHidden) setHiddenNamesVisibility(historyCard, isHidden);
        copyHist.dataset.clipboardText = visibleHistoryText();
      };

      histBtn.addEventListener('click', () => {
        isHidden = !isHidden;
        superStorage.setItem('isHidden', String(isHidden));
        reconcileHistory();
      });

      reconcileHistory();
      const historyObserver = new MutationObserver(reconcileHistory);
      historyObserver.observe(historyBody, { childList: true, subtree: true, characterData: true });

      // fix alignment
      document.querySelectorAll("a.px-1").forEach(a => a.classList.remove("px-1"))

      // make it so when holding shift and copy is copies name changes instead
      window.addEventListener("keydown", (event) => event.shiftKey ? copyHist.setAttribute("data-clipboard-text", [...historyCard.querySelectorAll('tbody tr:not(.d-lg-none)')].length - 1) : null)
      window.addEventListener("keyup", () => copyHist.setAttribute("data-clipboard-text", visibleHistoryText()))

      // give developers verification
      if (uuid === '1cf1a286-acbd-4810-8137-0fcd7a0969f2' || uuid === 'd76ca44e-af76-41ad-8b24-d012673ac436') {
        [...document.querySelectorAll(".service-icon:not([src*=badges])")].forEach(el => {
          var verifyEl = document.createElement("img");
          verifyEl.width = 15;
          verifyEl.height = 15;
          verifyEl.className = 'position-absolute bottom-0 end-0';
          verifyEl.src = 'https://s.namemc.com/img/verification-badge.svg';
          verifyEl.title = "Verified";
          el.parentElement.appendChild(verifyEl);
        });
      }
    });

    // BEDROCK CAPES CONTAINER
    if (enableBedrockCapes) {
      document.documentElement.classList.toggle('nmce-bedrock-only', bedrockOnly);

      // fetch-bridge-client.js and this file are separate page-world scripts.
      // On a fast profile render this callback can run before the bridge has
      // finished loading; a one-time `window.nmceFetch` check therefore skipped
      // Bedrock capes for the entire page. Wait for the bridge instead.
      waitFor(() => typeof window.nmceFetch === 'function', () => {
        window.nmceFetch(`https://bedrockviewer.com/api/v1/users/java/${uuid}`)
          .then(response => {
            if (!response.ok) throw new Error(`Bedrock Viewer request failed: ${response.status}`);
            return response.json();
          })
          .then(data => {
            if (!data?.verified || !Array.isArray(data.capes)) return;

            data.capes.sort((a, b) => b.user_count - a.user_count);

            waitForSupabase(({ java_capes = [], bedrock_capes = [] }) => {
              const javaHashes = [...document.querySelectorAll(".cape-2d[data-cape], [data-profile-part=\"wardrobe\"] [data-preview=\"cape\"][data-hash]")]
                .map(el => el.dataset.cape || el.dataset.hash);
              const javaCapes = java_capes.filter(cape => javaHashes.includes(cape.namemc_cape_hash)).map(cape => cape.bedrock_equivalent);
              const bedrockIds = data.capes.map(cape => cape.id);
              const missingCapes = bedrock_capes.filter(cape => javaCapes.includes(cape.id) && !bedrockIds.includes(cape.id));

              const createTemplate = (cape, name, missing) => new CapeTemplate("data:image/png;base64," + cape.image_data, name, cape.description, "/cape/bedrock/" + cape.id, javaCapes.includes(cape.id), missing);
              const capeTemplates = [
                ...data.capes.map(cape => createTemplate(cape, cape.name, false)),
                ...missingCapes.map(cape => createTemplate(cape, `${cape.name} (Java only)`, true))
              ];

              const cardHeader = document.querySelector(".card:has(.cape-2d[data-cape]) .card-header, [data-profile-part=\"wardrobe\"] section.capes > h2");
              if (cardHeader && !cardHeader.textContent.trim().startsWith('Java ')) {
                cardHeader.prepend(document.createTextNode('Java '));
              }

              createCapeCard(capeTemplates, "Bedrock Capes", (card) => {
                if (!card.querySelector("a[href*='/bedrock/']:not([data-on-java])")) {
                  // Do not leave the card empty when this profile has no capes
                  // exclusive to Bedrock.
                  document.documentElement.classList.remove('nmce-bedrock-only');
                  return;
                }

                const bedrockBtn = document.createElement("a");
                bedrockBtn.href = "javascript:void(0)";
                bedrockBtn.className = "color-inherit";
                bedrockBtn.title = "Bedrock Only Capes";
                bedrockBtn.innerHTML = `<i class="fas fa-fw ${bedrockOnly ? "fa-eye" : "fa-eye-slash"}"></i>`;
                bedrockBtn.onclick = () => {
                  bedrockOnly = !bedrockOnly;
                  superStorage.setItem("bedrockOnly", String(bedrockOnly));
                  document.documentElement.classList.toggle('nmce-bedrock-only', bedrockOnly);
                  bedrockBtn.firstChild.className = `fas fa-fw ${bedrockOnly ? "fa-eye" : "fa-eye-slash"}`;
                };
                card.querySelector(".nmce-header-controls")?.append(bedrockBtn);
              }, true);
            });
          })
          .catch(() => { });
      });
    }

    const skinEntrySelector = '[data-skin-tabs] .skin-grid .skin-2d.skin-button, [data-profile-part="wardrobe"] [data-gallery="worn"] a[data-preview="skin"]';
    const skinFaceSelector = '[data-skin-tabs] .skin-grid .skin-2d.skin-button, [data-profile-part="wardrobe"] [data-gallery="worn"] a[data-preview="skin"] canvas';
    const secondSkinEntrySelector = '[data-skin-tabs] .skin-grid .skin-2d.skin-button:nth-child(n+2), [data-profile-part="wardrobe"] [data-gallery="worn"] a[data-preview="skin"]:nth-child(n+2)';
    waitForSelector(skinEntrySelector, createStealBtn);
    waitForSelector(secondSkinEntrySelector, () => {

      var skins = [...document.querySelectorAll(skinEntrySelector)]
      if (skins.length > 1) {
        const skinsContainer = skins[0].closest('.skin-grid, [data-gallery="worn"]');
        const skinsCard = skinsContainer?.closest('.card[data-skin-tabs], .card, section.gallery');
        const skinsTitle = skinsCard?.querySelector(':scope > .card-header, :scope > .gallery-header');
        if (!skinsContainer || !skinsTitle) return;

        const skinControls = ensureHeaderControls(skinsTitle);
        if (skinControls.querySelector('#skinArtBtn, #borderBtn')) return;

        skinControls.insertAdjacentHTML('afterbegin', `
          <a href="javascript:void(0)" id="skinArtBtn" class="color-inherit" title="Download Skin Art"><i class="fas fa-fw fa-arrow-alt-to-bottom"></i></a>
          <a href="javascript:void(0)" id="borderBtn" class="color-inherit" title="Show/Hide Borders">
            ${skinArt ? '<i class="far fa-fw fa-border-all">' : '<i class="far fa-fw fa-border-style">'}</i>
          </a>
        `);
        const skinArtBtn = skinControls.querySelector('#skinArtBtn');
        const borderBtn = skinControls.querySelector('#borderBtn');

        const getFaceSource = skin => {
          const skinLink = skin.closest('a[data-preview="skin"]');
          const skinHash = skin.dataset.id || skinLink?.dataset.hash;
          return skin.dataset.face || skinLink?.dataset.face || (skinHash
            ? `https://s.namemc.com/2d/skin/face.png?id=${encodeURIComponent(skinHash)}&scale=4`
            : null);
        };

        const loadFace = src => new Promise((resolve, reject) => {
          const image = new Image();
          image.crossOrigin = 'anonymous';
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error(`Unable to load skin face: ${src}`));
          image.src = src;
        });

        const buildSkinArt = async () => {
          // Use gallery entries as the source of truth. Canvas nodes are an
          // implementation detail of NameMC's renderer and may be replaced.
          const currentSkins = [...document.querySelectorAll(skinEntrySelector)];
          const sources = currentSkins.map(getFaceSource).filter(Boolean);
          if (!sources.length) throw new Error('No skin faces were found.');

          // Promise.all preserves DOM order even when the images finish loading
          // out of order. Keep the original 9x3 minimum art format, growing it
          // vertically when a profile has more than 27 skins.
          const images = await Promise.all(sources.map(loadFace));
          const rowCount = Math.max(columns, Math.ceil(images.length / rows));
          const fullSizeArt = document.createElement('canvas');
          fullSizeArt.width = rows * size;
          fullSizeArt.height = rowCount * size;
          const context = fullSizeArt.getContext('2d');
          context.imageSmoothingEnabled = false;

          images.forEach((image, index) => {
            const row = Math.floor(index / rows);
            const indexInRow = index % rows;
            const imagesInRow = Math.min(rows, images.length - row * rows);
            const padding = ((rows - imagesInRow) * size) / 2;
            context.drawImage(image, padding + indexInRow * size, row * size, size, size);
          });

          const art = document.createElement('canvas');
          art.width = rows * 8;
          art.height = rowCount * 8;
          const artContext = art.getContext('2d');
          artContext.imageSmoothingEnabled = false;
          artContext.drawImage(fullSizeArt, 0, 0, art.width, art.height);
          return art;
        };

        skinArtBtn.addEventListener('click', async event => {
          event.preventDefault();
          if (skinArtBtn.getAttribute('aria-busy') === 'true') return;
          skinArtBtn.setAttribute('aria-busy', 'true');

          try {
            const art = await buildSkinArt();
            const download = document.createElement('a');
            download.href = art.toDataURL('image/png');
            download.download = `${getProfileUsername() || 'skin'}-art.png`;
            download.click();
          } catch (error) {
            // Leave the current preview intact when generation fails.
          } finally {
            skinArtBtn.removeAttribute('aria-busy');
          }
        });

        const applySkinBorderState = () => {
          // CSS changes only the borderless presentation. Do not rewrite the
          // native gallery's inline geometry: doing so changes its flex wrap
          // points and moves skins between rows when this setting is toggled.
          skinsContainer.classList.toggle('nmce-skin-borders-hidden', skinArt);
          document.querySelectorAll(skinFaceSelector)
            .forEach(skin => skin.classList.toggle('skinart', skinArt));
          const icon = borderBtn.querySelector('i');
          if (icon) icon.className = `far fa-fw ${skinArt ? 'fa-border-all' : 'fa-border-style'}`;
          borderBtn.setAttribute('aria-pressed', String(skinArt));
        };

        applySkinBorderState();
        const skinListObserver = new MutationObserver(applySkinBorderState);
        skinListObserver.observe(skinsContainer, { childList: true, subtree: true });

        borderBtn.onclick = () => {
          skinArt = !skinArt;
          superStorage.setItem("skinArt", String(skinArt));
          applySkinBorderState();
        }
      }
    });

    waitForSVSelector('.skin-3d, [data-profile-part="viewer"] skin-viewer canvas', () => {
      const oldContainer = document.querySelector('.skin-3d, [data-profile-part="viewer"] skin-viewer canvas');
      const nativeViewer = oldContainer.closest('skin-viewer');
      const nativePlay = nativeViewer?.querySelector('[data-play]');
      const nativeElytra = nativeViewer?.querySelector('[data-elytra]');
      if (nativePlay && !nativePlay.id) nativePlay.id = 'play-pause-btn';
      if (nativeElytra && !nativeElytra.id) nativeElytra.id = 'elytra-btn';
      oldContainer.classList.remove('skin-3d');
      const hashFromAsset = (value) => value?.match(/\/([0-9a-f]{16,64})\.png(?:[?#]|$)/i)?.[1] || '';
      const newContainer = document.createElement('canvas');
      newContainer.setAttribute('data-skin-hash', oldContainer.dataset.skinHash || oldContainer.getAttribute('data-id') || hashFromAsset(oldContainer.dataset.texture));
      newContainer.setAttribute('data-cape-hash', oldContainer.dataset.capeHash || hashFromAsset(oldContainer.getAttribute('data-cape')) || oldContainer.getAttribute('data-cape') || '');
      newContainer.setAttribute('data-model-type', oldContainer.dataset.modelType || oldContainer.getAttribute('data-model') || 'classic');
      newContainer.classList.add('drop-shadow')
      newContainer.classList.add('auto-size')
      newContainer.classList.add('align-top')
      newContainer.id = 'skin_container';
      oldContainer.outerHTML = newContainer.outerHTML;

      const skinContainer = document.querySelector('#skin_container');
      let skinViewer = new skinview3d.SkinViewer({
        canvas: skinContainer,
        width: 276,
        height: 368,
        skin: null,
        preserveDrawingBuffer: true
      });

      enableAnimatedCapes(skinViewer);
      connectNativeElytraButton(
        skinViewer,
        Boolean(skinContainer.getAttribute('data-cape-hash'))
      );

      skinViewer.controls.enableRotate = true;
      skinViewer.controls.enableZoom = false;
      skinViewer.controls.enablePan = false;

      skinViewer.animation = new skinview3d.WalkingAnimation();
      skinViewer.animation.speed = 0.5;
      skinViewer.animation.paused = paused;
      skinViewer.animation.headBobbing = false;

      window.skinViewer = skinViewer;
      suspendViewerWhenHidden(skinViewer, skinContainer);

      // NameMC's Refresh module preserves a viewer only when the existing
      // <skin-viewer> exposes refreshOutfit(). The native implementation is
      // intentionally blocked, so provide the same bridge for skinview3d.
      if (nativeViewer) {
        nativeViewer.refreshOutfit = (nextViewer) => {
          const nextCanvas = nextViewer?.querySelector('canvas');
          if (!nextCanvas) return;

          const nextSkinHash = nextCanvas.dataset.skinHash || nextCanvas.dataset.id || hashFromAsset(nextCanvas.dataset.texture);
          const nextCapeHash = nextCanvas.dataset.capeHash || hashFromAsset(nextCanvas.dataset.cape);
          const nextSkin = nextCanvas.dataset.texture || (nextSkinHash ? `https://s.namemc.com/i/${nextSkinHash}.png` : '');
          const nextCape = nextCanvas.dataset.cape || (nextCapeHash ? `https://s.namemc.com/i/${nextCapeHash}.png` : '');
          const nextModel = nextCanvas.dataset.modelType || nextCanvas.dataset.model || 'classic';

          skinContainer.dataset.skinHash = nextSkinHash;
          skinContainer.dataset.capeHash = nextCapeHash;
          skinContainer.dataset.modelType = nextModel;
          currentSkinId = nextSkinHash;
          currentDataModel = nextModel;
          currentCape = nextCapeHash;
          nmceCape = false;
          lastNativePreviewSource.skin = nextSkin || null;
          lastNativePreviewSource.cape = nextCape || null;

          if (nextSkin) skinViewer.loadSkin(nextSkin, { model: nextModel });
          if (nextCape) skinViewer.loadCape(nextCape);
          else skinViewer.loadCape(null);

          const nextPoster = nextViewer.querySelector('[data-poster]');
          const poster = nativeViewer.querySelector('[data-poster]');
          if (nextPoster && poster) {
            poster.dataset.poster = nextPoster.dataset.poster || '';
            poster.alt = nextPoster.alt;
          }
        };
      }

      skinViewer.fov = 38;
      skinViewer.camera.position.y = 22;
      skinViewer.camera.position.z = 57;
      skinViewer.playerWrapper.rotation.y = .53;
      skinViewer.globalLight.intensity = .65;
      skinViewer.cameraLight.intensity = .38;
      skinViewer.cameraLight.position.set(12, 25, 0);

      if (paused) {
        skinViewer.playerObject.skin.leftArm.rotation.x = 0.3;
        skinViewer.playerObject.skin.rightArm.rotation.x = -0.32;

        skinViewer.playerObject.skin.leftLeg.rotation.x = -0.36;
        skinViewer.playerObject.skin.rightLeg.rotation.x = 0.36;

        skinViewer.playerObject.cape.rotation.x = 0.28;
      }

      skinContainer.addEventListener(
        "contextmenu",
        (event) => event.stopImmediatePropagation(),
        true
      );

      var skinHash = skinContainer.getAttribute('data-skin-hash');
      var capeHash = skinContainer.getAttribute('data-cape-hash');
      var model = skinContainer.getAttribute('data-model-type');
      // Astro provides canonical texture URLs directly instead of populating the
      // old global image cache. Mirror only the small cache contract used below.
      window.namemc ||= {};
      window.namemc.images ||= {};
      if (skinHash) window.namemc.images[skinHash] ||= { src: `https://s.namemc.com/i/${skinHash}.png` };
      if (capeHash) window.namemc.images[capeHash] ||= { src: `https://s.namemc.com/i/${capeHash}.png` };
      syncAstroProfileContracts();
      var hasEars = false;
      var optifineSelected = document.querySelector('form[action*="optifine.net/banners"] [data-preview="cape"].wearing, a[href*="optifine.net/banners"] .skin-button-selected');

      waitForImage(async () => {
        // has ears
        if (uuid === "1e18d5ff-643d-45c8-b509-43b8461d8614") hasEars = true;

        // load skin
        currentSkinId = skinHash;
        currentDataModel = model;
        skinViewer.loadSkin(window.namemc.images[skinHash].src, {
          ears: hasEars && !mccData?.ear_url,
          model: model
        })

        // MinecraftCapes
        if (mccData?.ear_url) {
          hasEars = true
          skinViewer.loadEars(mccData.ear_url)
        }

        if (mccData?.upsideDown) {
          skinViewer.playerWrapper.rotation.z = Math.PI;
        }
        if (mccData) mccViewerExtrasApplied = true;

        // load cape
        if (capeHash !== '') {
          waitForImage(async () => {
            currentCape = capeHash;
            nmceCape = false;
            if (!(hideOptifine && optifineSelected)) await skinViewer.loadCape(window.namemc.images[capeHash].src);

          }, capeHash);
        }

        waitForSupabase(async (supabase_data) => {
          const userCapeIds = supabase_data.user_capes.filter(obj => obj.user === uuid).filter(obj => typeof obj.equipped === "undefined" || obj.equipped).map(v => v.cape);
          if (userCapeIds.length > 0) {
            clearCapePreviewSelection();

            const userCapes = supabase_data.capes.filter(b => userCapeIds.includes(b.id));
            await skinViewer.loadCape(userCapes[0].image_src);
            currentCape = userCapes[0].id;
            nmceCape = true;

          }
        });

        // upside down gang
        if (username === "Dinnerbone" || username === "Grumm") {
          skinViewer.playerWrapper.rotation.z = Math.PI;
        }

        // deadmau5 ears
        if (hasEars) {
          skinViewer.playerWrapper.translateY(-3); // move player down
          skinViewer.zoom = 0.76; // zoom out
        } else {
          skinViewer.zoom = 0.86;
        }

        profileSkinReady = true;
        applyLateMinecraftCapesViewerExtras();

        // make layer button work
        const layerButton = document.querySelector("#layer-btn");
        if (!hideLayers && layerButton) layerButton.onclick = toggleLayers;

        // skins
        document.querySelectorAll('.skin-2d').forEach((el, _, els) => {
          el.onmouseover = () => {
            els.forEach((el) => {
              el.classList.remove('skin-button-selected');
            });
            el.classList.add('skin-button-selected');
            waitForImage(() => {
              const link = el.closest('a[data-preview="skin"]');
              currentSkinId = el.getAttribute('data-id') || link?.dataset.hash;
              currentDataModel = el.getAttribute('data-model') || link?.dataset.model;
              skinViewer.loadSkin(window.namemc.images[currentSkinId].src, {
                model: currentDataModel
              });
            }, currentSkinId);
          }
        });

        // fix pause button
        fixPauseBtn();

        // capes
        document.querySelectorAll('.cape-2d').forEach((el) => {
          el.onmouseover = () => {
            selectCapePreview(el);
            currentCape = el.getAttribute('data-cape') || el.dataset.hash;
            nmceCape = false;
            const capeSource = el.dataset.src || window.namemc.images[currentCape]?.src;
            if (capeSource) skinViewer.loadCape(capeSource);
            setTimeout(fixPauseBtn);
          }
        });
        // Match Profile.astro's stable selected-index contract. Option values
        // are the rendered UUID strings, not the format names.
        const uuidFormatAliases = {
          compact: 'hyphenless',
          'no-dashes': 'hyphenless',
          int: 'int-array'
        };
        const uuidFormats = ['standard', 'hyphenless', 'int-array'];
        const normalizedUuidFormat = uuidFormatAliases[uuidFormat2] || uuidFormat2;
        const preferredUuidIndex = uuidFormats.indexOf(normalizedUuidFormat);
        uuid_select.selectedIndex = preferredUuidIndex >= 0 ? preferredUuidIndex : 0;
      }, skinHash);
    });
    if (pinned) {
      waitForFunc("UserDataUtils", () => {
        waitForSelector('.profile-title', (profileTitle) => {
          const userDataUtils = new UserDataUtils();
          if (document.getElementById('pin-user-btn')) return;

          let relationship = profileTitle.querySelector(':scope > .relationship');
          if (!relationship) {
            relationship = document.createElement('div');
            relationship.className = 'relationship nmce-profile-relationship';
            profileTitle.append(relationship);
          }

          let actions = relationship.querySelector('.relation-buttons');
          if (!actions) {
            actions = document.createElement('div');
            actions.className = 'relation-buttons';
            relationship.append(actions);
          }

          const pinButton = document.createElement('button');
          pinButton.type = 'button';
          pinButton.className = 'nmce-profile-pin';
          pinButton.id = 'pin-user-btn';
          pinButton.innerHTML = '<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>';

          const updatePinButton = isPinned => {
            const label = `${isPinned ? 'Remove from' : 'Add to'} pinned users`;
            pinButton.dataset.pinned = String(isPinned);
            pinButton.setAttribute('aria-pressed', String(isPinned));
            pinButton.setAttribute('aria-label', label);
            pinButton.title = label;
            pinButton.innerHTML = '<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>';
          };
          updatePinButton(userDataUtils.isPinned(uuid));

          pinButton.addEventListener('click', (e) => {
            e.preventDefault();
            const wasPinned = pinButton.dataset.pinned === 'true';

            pinButton.disabled = true;
            pinButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>';

            try {
              const success = wasPinned
                ? userDataUtils.unpinUser(uuid)
                : userDataUtils.pinUser(uuid);
              updatePinButton(success ? !wasPinned : wasPinned);
            } catch {
              updatePinButton(wasPinned);
            } finally {
              pinButton.disabled = false;
            }
          });

          actions.prepend(pinButton);
        });
      });
    }
  });
}, { once: true });
if (typeof superStorage !== "undefined") window.dispatchEvent(new Event("superstorage-ready"));
