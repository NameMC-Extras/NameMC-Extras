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
  for (let i = __wf_tasks.length - 1; i >= 0; i--) {
    const task = __wf_tasks[i];
    let ready = false;
    try { ready = !!task.cond(); } catch { }
    if (ready) {
      __wf_tasks.splice(i, 1);
      setTimeout(task.cb);
    }
  }
  if (!__wf_tasks.length && __wf_timer) { clearInterval(__wf_timer); __wf_timer = null; }
};
const waitFor = (conditionFn, callback) => {
  let ready = false;
  try { ready = !!conditionFn(); } catch { }
  if (ready) return setTimeout(callback);
  __wf_tasks.push({ cond: conditionFn, cb: callback });
  if (!__wf_timer) __wf_timer = setInterval(__wf_tick, 50);
};

// Shared MutationObserver: many waitForSelector() calls share ONE observer
// instead of each creating its own (less work per DOM mutation during load).
const __wfs_listeners = [];
let __wfs_observer = null;
const __wfs_removeListener = (listener) => {
  clearTimeout(listener.timer);
  const index = __wfs_listeners.indexOf(listener);
  if (index !== -1) __wfs_listeners.splice(index, 1);
  if (!__wfs_listeners.length && __wfs_observer) {
    __wfs_observer.disconnect();
    __wfs_observer = null;
  }
};
// Re-scan the full selector from each listener's root on any DOM change. Checking
// only the added node (matches/querySelector) misses selectors with ancestor,
// :has() or :nth-child context — the target gets inserted inside a chunk where
// node.querySelector can't see the selector's leading ancestor, so the element is
// in the DOM but never matched. That's what made features intermittently fail to
// appear (name history, settings cog, created-at/links) until a refresh.
const __wfs_handleMutations = () => {
  for (let i = __wfs_listeners.length - 1; i >= 0; i--) {
    const listener = __wfs_listeners[i];
    const match = listener.root.querySelector(listener.selector);
    if (!match) continue;
    if (listener.once) __wfs_removeListener(listener);
    try { listener.callback?.(match); } catch (e) { console.error(e); }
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
      callback?.(existing);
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

const watchSelector = (selector, callback, { root = document } = {}) => {
  // Process existing elements once
  const existing = root.querySelectorAll(selector);
  for (let i = 0; i < existing.length; i++) callback(existing[i]);

  const observer = new MutationObserver(mutations => {
    for (let i = 0; i < mutations.length; i++) {
      const mutation = mutations[i];
      const nodes = mutation.addedNodes;
      for (let j = 0; j < nodes.length; j++) {
        const node = nodes[j];
        if (node.nodeType !== 1) continue;

        // If the node itself matches
        if (node.matches(selector)) callback(node);

        // Query descendants only if node itself didn’t match
        const descendants = node.querySelectorAll(selector);
        for (let k = 0; k < descendants.length; k++) {
          callback(descendants[k]);
        }
      }
    }
  });

  observer.observe(root.documentElement || root, { childList: true, subtree: true });

  // Return a disconnect function
  return () => observer.disconnect();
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

const waitForTooltip = (callback) =>
  waitFor(() => window.bootstrap?.Tooltip, callback);

const getProfileUsername = () =>
  document.querySelector('main h1[translate="no"]')?.textContent.trim();

/** Misc actions */
const downloadSkinArt = () => {
  const a = document.createElement("a");
  a.href = resizedArt.toDataURL();
  a.download = "skinart";
  a.click();
};

window.addEventListener("superstorage-ready", async () => {
  superStorage.setItem("namemc_animate", "false");

  const rows = 9;
  const columns = 3;
  const size = 32;

  var paused = localStorage.getItem("animate") === "false";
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

  /**
   * Create a cape card.
   * @param {CapeTemplate[]} capes
   * @param {string} title
   * @param {function} callback
   * @param {boolean} showAmount
   * @param {string} redirect
   */
  function createCapeCard(capes, title, callback = () => console.log("Successfully made cape card!"), showAmount = false, redirect = null) {
    const [firstWord, ...rest] = title.split(" ");
    const cardId = title.toLowerCase().replace(/\s+/g, "-");

    const cardDiv = document.createElement("div");
    cardDiv.id = cardId;
    cardDiv.className = "card mb-3";

    const nameText = `${redirect ? `<a href="${redirect}" target="_blank" rel="nofollow noopener noreferrer">${firstWord}</a>` : firstWord} ${rest.join(" ")}${showAmount ? ` (${capes.filter(cape => !cape.missing).length})` : ""}`;

    cardDiv.innerHTML = `
    <div class="card-header py-1 nmce-tools-header">
      <strong>${nameText}</strong>
      <div class="nmce-header-controls"></div>
    </div>
    <div class="card-body text-center" style="padding: 3px; width: 324px; margin: auto;"></div>
  `;

    const cardBody = cardDiv.querySelector(".card-body");

    capes.forEach(cape => {
      createCape(cape.src, cardBody, cape.name, cape.description, cape.redirect ?? cape, cape.onJava, cape.missing);
    });

    const colDiv = document.querySelector(".col-md-auto.order-md-1");
    const cardDivs = colDiv.querySelectorAll(".card.mb-3");
    (cardDivs.length > 2)
      ? colDiv.insertBefore(cardDiv, cardDivs[2].nextSibling)
      : colDiv.appendChild(cardDiv);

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
   */
  function createCape(src, parent, name = "", description = "", redirect = "", onJava = false, missing = false) {
    const canvas = document.createElement("canvas");
    canvas.className = "cape-2d align-top skin-button";
    if (missing) canvas.classList.add("cape-missing");
    const hash = `custom-${name.replace(/\s+/g, "-").toLowerCase()}`;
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
      if (frames > 1) playCape(frames, drawFrame);
      attachCapeEvents(); // only attach once
    };

    const link = document.createElement("a");
    link.href = redirect || src;
    if (onJava) link.dataset.onJava = "";
    link.dataset.toggle = "tooltip";
    link.dataset.html = "true";
    if (name) link.title = name;

    link.appendChild(canvas);
    parent.appendChild(link);
  }

  /**
   * Attaches mouseover events to all cape canvases once.
   */
  let capeEventsAttached = false;
  let selectedCapeEl = null;

  function attachCapeEvents() {
    if (capeEventsAttached) return;
    capeEventsAttached = true;

    document.addEventListener("mouseover", function (e) {
      const target = e.target.closest(".cape-2d");
      if (!target || target === selectedCapeEl) return;

      if (selectedCapeEl) {
        selectedCapeEl.classList.remove("skin-button-selected");
      }

      target.classList.add("skin-button-selected");
      selectedCapeEl = target;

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
    const icon = btn.querySelector("i");
    icon.className = paused ? "fas fa-play" : "fas fa-pause";

    btn.onclick = () => {
      paused = !paused;
      icon.className = paused ? "fas fa-play" : "fas fa-pause";
      localStorage.setItem("animate", !paused);
      skinViewer.animation.paused = paused;
    };
  };

  const getCapeScale = ({ width, height }) => {
    if (width / 22 === height / 17) return width / 22;
    if (width / 46 === height / 22) return width / 46;
    return width / 64;
  };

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
      elytraBtn.classList.toggle("nmce-hide-no-cape", hideElytra || !hasCape);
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

    waitForSelector("#elytra-btn", button => {
      elytraBtn = button;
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
    waitForSelector("#play-pause-btn", btn => {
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
    waitForSelector("#play-pause-btn", btn => {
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
      const cell = desktop.querySelector("td:nth-child(2)");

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

  // fix bug
  waitForFunc("skin3d", () => {
    window.skin3d.canvas = null;
  });

  waitForFunc("updateSkin", () => {
    window.updateSkin = () => { }
  });

  waitForFunc("animateSkin", () => {
    window.animateSkin = () => { }
  });

  waitForFunc("initializeSkin", () => {
    window.initializeSkin = () => { }
  });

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
          waitForTooltip(() => bootstrap.Tooltip.getOrCreateInstance(warningCdEl, {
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

  waitForSelector('#uuid-select', async (uuid_select) => {
    var username = getProfileUsername();
    if (!username) return;

    var uuid = uuid_select.children[0].innerText;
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
          data.animated_cape_url ? "Animated Cape" : "Static Cape",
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
      if (e.pointerType === 0 || e.target.tagName === "OPTION") document.querySelector("#uuid-select").blur();
    }

    var profileBody = document.querySelector(".profile-column-right .card-body.py-1");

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
        for (el of elements) {
          let text = el.match(/\[(.*?)\]/)[1];
          let url = el.match(/\((.*?)\)/)[1];
          let aTag = document.createElement("a");
          let urlHref = new URL(url);
          urlHref.protocol = "https:";
          aTag.href = urlHref;
          aTag.textContent = text;
          aTag.target = '_blank';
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

    watchSelector('.card-header a[href*="/my-profile/switch"]', (editLink) => {
      // Avoid double-processing
      if (editLink.dataset.replaced) return;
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

      const header = editLink.closest('.card-header');
      if (header) ensureHeaderControls(header).append(editLink);
    });

    waitForTooltip(() => {
      const popoverElements = [...document.querySelectorAll('[data-bs-content]')];
      popoverElements.forEach(element => element.addEventListener('click', () => {
        popoverElements.forEach(other => {
          if (other !== element) bootstrap.Popover.getInstance(other)?.hide();
        });
      }));
    });

    waitForSelector('.profile-column-right .card-body.py-1 > div:nth-child(2)', (views) => {
      views.outerHTML += `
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
            emojiImg.id = "emoji_override";
            emojiImg.title = emojiOverride.tooltip_text;
            waitForTooltip(() => {
              bootstrap.Tooltip.getOrCreateInstance(emojiImg, {
                placement: "top",
                boundary: "viewport"
              });
            });
            usernameEl.append(emojiImg);
          }

          const userBadgeIds = supabase_data.user_badges.filter(obj => obj.user === uuid).map(v => v.badge);
          if (userBadgeIds.length > 0) {
            const socialsTitle = document.querySelector(".col-lg-3.pe-3 strong");
            var hrEl = document.createElement("hr");
            hrEl.classList.add("my-1");
            if (!socialsTitle) profileBody.append(hrEl)

            const userBadges = supabase_data.badges.filter(b => userBadgeIds.includes(b.id));
            let badgeCardRange = document.createRange();
            let badgeCardHTML = badgeCardRange.createContextualFragment(`
        <div class="row g-0 align-items-center">
          <div class="col-auto col-lg-3 pe-3"><strong id="badgestitle">Badges</strong></div>
          <div class="col d-flex flex-wrap justify-content-end justify-content-lg-start" style="margin:0 -0.25rem" id="badges"></div>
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

            profileBody.append(badgeCardHTML)

            waitForTooltip(() => {
              const badgesTitle = document.querySelector('#badgestitle');
              badgesTitle.title = "Badges from NameMC Extras!";
              bootstrap.Tooltip.getOrCreateInstance(badgesTitle, {
                placement: "top",
                boundary: "viewport"
              });

              document.querySelectorAll('[src*=badges]').forEach(image => {
                bootstrap.Tooltip.getOrCreateInstance(image.parentElement, {
                  placement: "top",
                  boundary: "viewport"
                });
              });
            })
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

    waitForSelector('.profile-column-right .card.mb-3:has(.table > tbody > tr) > .card-header', (historyTitle) => {
      const historyCard = historyTitle.parentElement;
      const historyBody = historyCard.querySelector('tbody');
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
          .some(row => row.querySelector('td:nth-child(2)')?.textContent.trim() === '—');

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
      if (bedrockOnly) document.documentElement.style.setProperty("--bedrock-only", "none");

      fetch(`https://bedrockviewer.com/api/v1/users/java/${uuid}`)
        .then(res => res.json())
        .then(data => {
          if (!data.verified) return;

          data.capes.sort((a, b) => b.user_count - a.user_count);

          waitForSupabase(({ java_capes = [], bedrock_capes = [] }) => {
            const javaHashes = [...document.querySelectorAll(".cape-2d[data-cape]")].map(el => el.dataset.cape);
            const javaCapes = java_capes.filter(cape => javaHashes.includes(cape.namemc_cape_hash)).map(cape => cape.bedrock_equivalent);
            const bedrockIds = data.capes.map(cape => cape.id);
            const missingCapes = bedrock_capes.filter(cape => javaCapes.includes(cape.id) && !bedrockIds.includes(cape.id));

            const createTemplate = (cape, name, missing) => new CapeTemplate("data:image/png;base64," + cape.image_data, name, cape.description, "/cape/bedrock/" + cape.id, javaCapes.includes(cape.id), missing);
            const capeTemplates = [
              ...data.capes.map(cape => createTemplate(cape, cape.name, false)),
              ...missingCapes.map(cape => createTemplate(cape, `${cape.name} (Java only)`, true))
            ];

            const cardHeader = document.querySelector(".card:has(.cape-2d[data-cape]) .card-header");
            if (cardHeader) cardHeader.innerHTML = "Java " + cardHeader.innerText;

            createCapeCard(capeTemplates, "Bedrock Capes", (card) => {
              if (!card.querySelector("a[href*='/bedrock/']:not([data-on-java])")) {
                document.documentElement.style.setProperty("--bedrock-only", "contents");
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
                document.documentElement.style.setProperty("--bedrock-only", bedrockOnly ? "none" : "contents");
                bedrockBtn.firstChild.className = `fas fa-fw ${bedrockOnly ? "fa-eye" : "fa-eye-slash"}`;
              };
              card.querySelector(".nmce-header-controls").append(bedrockBtn);
            }, true);
          });
        }).catch(() => { });
    }

    waitForSVSelector('[data-skin-tabs] .skin-grid .skin-2d.skin-button', () => {
      setTimeout(createStealBtn);

      var skins = [...document.querySelectorAll('[data-skin-tabs] .skin-grid .skin-2d.skin-button')]
      var hasMultipleSkins = skins.length > 1;
      if (hasMultipleSkins) {
        const skinsContainer = skins[0].closest('.skin-grid');
        const skinsCard = skinsContainer?.closest('.card[data-skin-tabs], .card');
        const skinsTitle = skinsCard?.querySelector(':scope > .card-header');
        if (!skinsContainer || !skinsTitle) return;

        const skinControls = ensureHeaderControls(skinsTitle);

        skinControls.insertAdjacentHTML('afterbegin', `
          <a href="javascript:void(0)" id="skinArtBtn" class="color-inherit" title="Download Skin Art"><i class="fas fa-fw fa-arrow-alt-to-bottom"></i></a>
          <a href="javascript:void(0)" id="borderBtn" class="color-inherit" title="Show/Hide Borders">
            ${skinArt ? '<i class="far fa-fw fa-border-all">' : '<i class="far fa-fw fa-border-style">'}</i>
          </a>
        `);
        const skinArtBtn = skinControls.querySelector('#skinArtBtn');
        const borderBtn = skinControls.querySelector('#borderBtn');

        waitForImage(() => {
          var resizedArt = document.createElement("canvas");
          resizedArt.id = "resizedArt";
          resizedArt.width = 72;
          resizedArt.height = 24;
          resizedArt.style.display = "none";

          document.body.append(resizedArt)

          var skinArtCanvas = document.createElement("canvas");
          skinArtCanvas.id = "skinArtImage";
          skinArtCanvas.width = rows * size;
          skinArtCanvas.height = columns * size;
          skinArtCanvas.style.display = "none";

          document.body.append(skinArtCanvas)

          var ctx = skinArtImage.getContext("2d");
          var skinArtImages = []

          skins.forEach((skin) => {
            var img = new Image();
            img.onload = () => {
              skinArtImages.push(img)

              if (skinArtImages.length === skins.length) {
                for (let i = 0; i < skinArtImages.length; i += rows) {
                  const chunk = skinArtImages.slice(i, i + rows);
                  chunk.forEach((image, j, array) => {
                    if (array.length === rows) {
                      ctx.drawImage(image, size * j, size * (i / rows))
                    } else {
                      var padding = ((rows - array.length) / 2) * size
                      ctx.drawImage(image, padding + (size * j), size * (i / rows))
                    }
                  })
                }
              }

              if (skins.length === skinArtImages.length) {
                var rectx = resizedArt.getContext("2d");

                var img2 = new Image();
                img2.onload = () => {
                  rectx.drawImage(img2, 0, 0, 72, 24);
                  skinArtBtn.onclick = downloadSkinArt;
                }

                img2.src = skinArtImage.toDataURL();
              }
            };

            img.src = skin.toDataURL();
          });
        }, skins.at(-1).getAttribute("data-id"));

        if (skinArt) {
          skinsContainer.style.width = '312px';
          skinsContainer.style.margin = '6px auto';
          document.querySelectorAll('.skin-2d.skin-button').forEach(skin => {
            skin.classList.add('skinart');
          });
        }

        borderBtn.onclick = () => {
          if (!skinArt) {
            skinsContainer.style.width = '312px';
            skinsContainer.style.margin = '6px auto';
            document.querySelectorAll('.skin-2d.skin-button').forEach(skin => {
              skin.classList.add('skinart');
            });
            skinArt = true;
            superStorage.setItem("skinArt", "true");
            borderBtn.innerHTML = '<i class="far fa-fw fa-border-all">';
          } else {
            skinsContainer.style.width = '324px';
            skinsContainer.style.margin = 'auto';
            document.querySelectorAll('.skin-2d.skin-button').forEach(skin => {
              skin.classList.remove('skinart');
            });
            skinArt = false;
            superStorage.setItem("skinArt", "false");
            borderBtn.innerHTML = '<i class="far fa-fw fa-border-style">';
          }
        }
      }
    });

    waitForSVSelector('.skin-3d', () => {
      const oldContainer = document.querySelector('.skin-3d');
      oldContainer.classList.remove('skin-3d');
      const newContainer = document.createElement('canvas');
      newContainer.setAttribute('data-skin-hash', oldContainer.getAttribute('data-id'));
      newContainer.setAttribute('data-cape-hash', oldContainer.getAttribute('data-cape'));
      newContainer.setAttribute('data-model-type', oldContainer.getAttribute('data-model'));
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
      var hasEars = false;
      var optifineSelected = document.querySelector('a[href*="optifine.net/banners"] .skin-button-selected');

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
            document.querySelectorAll('.cape-2d').forEach((el) => {
              el.classList.remove('skin-button-selected');
            });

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
        if (!hideLayers) document.querySelector("#layer-btn").onclick = toggleLayers;

        // skins
        document.querySelectorAll('.skin-2d').forEach((el, _, els) => {
          el.onmouseover = () => {
            els.forEach((el) => {
              el.classList.remove('skin-button-selected');
            });
            el.classList.add('skin-button-selected');
            waitForImage(() => {
              currentSkinId = el.getAttribute('data-id');
              currentDataModel = el.getAttribute('data-model');
              skinViewer.loadSkin(window.namemc.images[currentSkinId].src, {
                model: currentDataModel
              });
            }, el.getAttribute('data-id'));
          }
        });

        // fix pause button
        setTimeout(fixPauseBtn, 1000);

        // capes
        document.querySelectorAll('.cape-2d').forEach((el, _, els) => {
          el.onmouseover = () => {
            els.forEach((el) => {
              el.classList.remove('skin-button-selected');
            });
            el.classList.add('skin-button-selected');
            currentCape = el.getAttribute('data-cape');
            nmceCape = false;
            waitForImage(() => {
              skinViewer.loadCape(window.namemc.images[el.getAttribute('data-cape')].src);
            }, el.getAttribute('data-cape'));
            setTimeout(fixPauseBtn);
          }
        });
        document.querySelector("#uuid-select").value = uuidFormat2;
      }, skinHash);
    });
    if (pinned) {
      if (!document.querySelector('.text-end > [method=POST]')) {
        const username = document.querySelector('.align-items-end .col-auto')
          || document.querySelector('main h1[translate="no"]')?.closest('.col-auto');
        if (username && username.parentElement && !document.getElementById('pin-user-btn')) {
          username.parentElement.insertAdjacentHTML('beforeend', `<div class="col">
        <div class="row justify-content-end">
          <div class="col text-end">
            <form method="POST">


            </form>
          </div>
        </div>
      </div>`);
        }
      }

      waitForFunc("UserDataUtils", () => {
        // Try the success dropdown button (the main follow button)
        waitForSelector('.text-end > [method=POST]', (form) => {
          // Create instance from globally available class
          const userDataUtils = new UserDataUtils();
          if (document.getElementById('pin-user-btn')) {
            return;
          }
          const isPinned = userDataUtils.isPinned(uuid);
          const pinButton = document.createElement('button');
          pinButton.className = `btn ${isPinned ? 'btn-warning' : 'btn-outline-secondary'} btn-sm px-0 pin-user-btn`;
          pinButton.id = 'pin-user-btn';
          pinButton.innerHTML = '<i class="fas fa-thumbtack"></i>';
          pinButton.title = `${isPinned ? 'Remove from' : 'Add to'} pinned users`;
          pinButton.style.marginRight = '0.9rem';
          pinButton.style.width = '30px';

          pinButton.addEventListener('click', (e) => {
            e.preventDefault();
            const btn = pinButton;
            const wasUnpinning = btn.classList.contains('btn-warning');

            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';

            try {
              let success = false;
              if (wasUnpinning) {
                success = userDataUtils.unpinUser(uuid);
              } else {
                success = userDataUtils.pinUser(uuid);
              }

              if (success) {
                const newIsPinned = !wasUnpinning;
                btn.className = `btn ${newIsPinned ? 'btn-warning' : 'btn-outline-secondary'} btn-sm px-0 pin-user-btn`;
                btn.innerHTML = '<i class="fas fa-thumbtack"></i>';
                btn.title = `${newIsPinned ? 'Remove from' : 'Add to'} pinned users`;
              } else {
                btn.className = `btn ${wasUnpinning ? 'btn-warning' : 'btn-outline-secondary'} btn-sm px-0 pin-user-btn`;
                btn.innerHTML = '<i class="fas fa-thumbtack"></i>';
              }
            } catch (error) {
              console.error('Error toggling pin status:', error);
              btn.className = `btn ${wasUnpinning ? 'btn-warning' : 'btn-outline-secondary'} btn-sm px-0 pin-user-btn`;
              btn.innerHTML = '<i class="fas fa-thumbtack"></i>';
            } finally {
              btn.disabled = false;
            }
          });

          if (form.querySelector('div')) {
            form.querySelector('div').prepend(pinButton);
          } else {
            form.innerHTML = `<div class="mb-3">${form.innerHTML}</div>`;
            form.querySelector('button')?.classList.remove('mb-3');
            form.querySelector('div').prepend(pinButton);
          }
        });
      });
    }
  });
}, { once: true });
if (typeof superStorage !== "undefined") window.dispatchEvent(new Event("superstorage-ready"));
