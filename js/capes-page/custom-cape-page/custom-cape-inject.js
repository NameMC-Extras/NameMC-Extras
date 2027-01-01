
const suspendViewerWhenHidden = (viewer, canvas) => {
  let visible = true;
  const sync = () => { viewer.renderPaused = document.hidden || !visible; };
  new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    sync();
  }, { rootMargin: '100px' }).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  sync();
};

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

const waitForFunc = function (func, callback) {
  if (window[func] ?? window.wrappedJSObject?.[func]) {
    setTimeout(() => {
      callback(window[func] ?? window.wrappedJSObject?.[func]);
    });
  } else {
    setTimeout(() => {
      waitForFunc(func, callback);
    }, 50);
  }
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

const waitForTooltip = function (callback) {
  if (window.bootstrap?.Tooltip) {
    setTimeout(() => {
      callback();
    });
  } else {
    setTimeout(() => {
      waitForTooltip(callback);
    }, 50);
  }
};

const waitForCape = function (callback) {
  if (skinViewer.capeTexture) {
    setTimeout(() => {
      callback();
    });
  } else {
    setTimeout(() => {
      waitForCape(callback);
    }, 50);
  }
};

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

const downloadCape = () => {
  var a = document.createElement("a");
  a.href = skinViewer.capeCanvas.toDataURL();
  a.setAttribute("download", "cape");
  a.click();
}

window.addEventListener("superstorage-ready", async () => {

  /*
   * UNIVERSAL VARIABLES
   */

  const categoryId = location.pathname.split("/")[2];
  const capeId = location.pathname.split("/")[3];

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
  const nativeAnimatePreference = localStorage.getItem('namemc_animate');
  var paused = nativeAnimatePreference !== null
    ? nativeAnimatePreference !== 'true'
    : localStorage.getItem("animate") === "false";
  var hideElytra = (superStorage.getItem("hideElytra") ?? "true") === "false";
  var hideSkinStealer = superStorage.getItem("hideSkinStealer") === "false";

  if (!document.documentElement.hasAttribute('data-theme')) {
    waitForFunc("animateSkin", () => { window.animateSkin = () => { }; });
  }


  const fixPauseBtn = () => {
    setTimeout(() => {
      var pauseBtn = document.querySelector('#play-pause-btn');
      if (!pauseBtn) return;
      var pauseIcon = pauseBtn.querySelector('i');
      if (!pauseIcon) return;
      if (paused) {
        pauseIcon.classList.remove('fa-pause');
        pauseIcon.classList.add('fa-play');
      } else {
        pauseIcon.classList.remove('fa-play');
        pauseIcon.classList.add('fa-pause');
      }
      pauseBtn.setAttribute('aria-pressed', String(!paused));
      pauseBtn.title = paused ? 'Play' : 'Pause';
      pauseBtn.setAttribute('aria-label', pauseBtn.title);
      pauseBtn.setAttribute('onclick', '');
      pauseBtn.onclick = () => {
        if (!paused) {
          paused = true;
          pauseIcon.classList.remove('fa-pause');
          pauseIcon.classList.add('fa-play');
        } else {
          paused = false;
          pauseIcon.classList.remove('fa-play');
          pauseIcon.classList.add('fa-pause');
        }
        pauseBtn.setAttribute('aria-pressed', String(!paused));
        pauseBtn.title = paused ? 'Play' : 'Pause';
        pauseBtn.setAttribute('aria-label', pauseBtn.title);
        localStorage.setItem("animate", !paused);
        localStorage.setItem('namemc_animate', String(!paused));
        skinViewer.animation.paused = paused;
      }
    })
  }

  const connectElytraButton = (viewer) => {
    const button = document.querySelector('#elytra-btn');
    if (!button) return;

    let elytraOn = false;
    button.hidden = hideElytra;
    button.addEventListener('click', event => {
      event.preventDefault();
      elytraOn = !elytraOn;
      viewer.playerObject.backEquipment = elytraOn ? 'elytra' : 'cape';
      button.title = elytraOn ? 'No Elytra' : 'Elytra';
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(elytraOn));
    });
  };

  const fixStealBtn = () => {
    if (!hideSkinStealer) {
      setTimeout(() => {
        const stealButton = document.querySelector('#steal-btn');
        if (!stealButton) return;
        stealButton.onclick = () => {
          // get cape id (last "/" of url... account for query params)
          const capeId = location.pathname.split("/").slice(-1)[0].split("?")[0];
          window.location.href = `${location.origin}/extras/skin-cape-test?cape=${capeId}&nmceCape=1`;
        }
      });
    }
  }

  const fixDownloadBtn = () => {
    setTimeout(() => {
      const downloadButton = document.querySelector('#download-btn');
      if (downloadButton) downloadButton.onclick = downloadCape;
    });
  }

  /*
   * CLASSES
   */

  class CustomCape {
    /**
     * @param {string} name 
     * @param {string} description 
     * @param {string} capeURL 
     * @param {string[]} users 
     */
    constructor(name, description, capeURL, users) {
      this.name = name;
      this.description = description;
      this.capeURL = capeURL;
      this.users = users;
    }
  }

  /*
   * FUNCTIONS
   */

  async function loadPage() {

    // get cape and update page title
    let capeCategory;
    let capeOwners;
    let cape;
    if (categoryId == "bedrock") {
      let bedrockInfo;
      try {
        const cached = JSON.parse(superStorage.getItem("supabase_data") || "{}");
        bedrockInfo = cached?.bedrock_capes?.find(item => item.id === capeId);
      } catch {}
      try {
        const response = await window.nmceFetch(`https://bedrockviewer.com/api/v1/capes/${capeId}`);
        if (response.ok) bedrockInfo = await response.json();
      } catch {}
      if (!bedrockInfo) return;
      bedrockInfo.users = Array.isArray(bedrockInfo.users) ? bedrockInfo.users : [];
      cape = new CustomCape(bedrockInfo.name, bedrockInfo.description, bedrockInfo.image_data, bedrockInfo.users);
      cape.user_count = bedrockInfo.user_count;
      capeCategory = "Bedrock";
      capeOwners = cape.users;
    } else {
      const supabase_data = JSON.parse(superStorage.getItem("supabase_data"));
      cape = supabase_data.capes.filter(cape => cape.id == capeId)[0];
      capeCategory = supabase_data.categories.filter(a => a.id == cape.category)[0]?.name;
      capeOwners = supabase_data.user_capes.filter(user => user.cape == capeId)
    }
    if (!cape) return;
    const isBedrock = categoryId === "bedrock";
    const wearerCount = Number(cape.user_count ?? capeOwners.length) || 0;
    const formattedWearerCount = new Intl.NumberFormat(document.documentElement.lang).format(wearerCount);
    document.title = `${cape.name} | ${capeCategory} Cape | NameMC Extras`
    // update page
    var capeRange = document.createRange();
    var capeHTML = capeRange.createContextualFragment(`
    ${(() => {
        var titleEl = document.createElement("h1");
        titleEl.classList.add("nmce-cape-title");
        titleEl.translate = "no";
        titleEl.textContent = `
      ${cape.name} 
      `;

        var smallEl = document.createElement("small");
        smallEl.classList.add("text-muted");
        smallEl.classList.add("text-nowrap")
        smallEl.textContent = capeCategory + " Cape"
        titleEl.append(smallEl)

        return titleEl.outerHTML;
      })()}
    <article class="nmce-cape-layout">
      <div class="nmce-cape-primary">
        <section class="classic-card nmce-viewer-card mb-3">
          <div class="viewer nmce-viewer-stage animation-paused">
            <canvas class="drop-shadow auto-size align-top" width="240" height="360" style="touch-action: none; width: 240px; height: 360px;"></canvas>
            <span class="count" title="Profiles">${formattedWearerCount}<i class="fa-sharp fa-solid fa-star" data-count-icon="true" aria-hidden="true"></i></span>
            <div class="nmce-viewer-controls controls">
              <button id="play-pause-btn" class="btn btn-secondary" title="Play" aria-label="Play"><i class="fas fa-play"></i></button>
              <button id="elytra-btn" class="btn btn-secondary" data-elytra="true" title="Elytra" aria-label="Elytra" aria-pressed="false"${hideElytra ? ' hidden' : ''}><svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 2 9 3Q12 6 11 14L9 22 2 20Q0 17 1 12ZM21 2 15 3Q12 6 13 14L15 22 22 20Q24 17 23 12Z"></path></svg></button>
              <button id="download-btn" class="btn btn-secondary" title="Download Cape" aria-label="Download Cape"><i class="fas fa-download"></i></button>
              ${(capeCategory !== "Bedrock" && !hideSkinStealer) ? `<button id="steal-btn" class="btn btn-secondary" title="Steal Cape" aria-label="Steal Cape"><i class="fas fa-user-secret"></i></button>` : ""}
            </div>
          </div>
        </section>
        <section class="classic-card nmce-detail-card mb-3">
          <h2>Description</h2>
          <div class="nmce-card-body" id="description"></div>
        </section>
      </div>
      <div class="nmce-cape-secondary">
        <section class="classic-card nmce-detail-card nmce-profile-list-card mb-3">
          <h2>${isBedrock ? 'Java ' : ''}Profiles (${isBedrock ? capeOwners.filter(a => a.java_uuid).length : capeOwners.length})</h2>
          <div class="nmce-card-body player-list names"><div class="col-auto saving text-center"><span>•</span><span>•</span><span>•</span></div></div>
        </section>
        ${isBedrock && capeOwners.filter(a => !a.java_uuid).length ? `<section class="classic-card nmce-detail-card nmce-profile-list-card mb-3">
          <h2>Bedrock Profiles (${capeOwners.filter(a => !a.java_uuid).length})</h2>
          <div class="nmce-card-body player-list names" id="bedrockList"><div class="col-auto saving text-center"><span>•</span><span>•</span><span>•</span></div></div>
        </section>` : ''}
      </div>
    </article>
  `);

    waitForSelector("main", async (mainDiv) => {
      mainDiv.append(capeHTML);

      const description = mainDiv.querySelector('#description');
      if (description) renderDescription(description, cape.description);

      // Add the graph card to the left column using functions from graph-utils.js
      const leftColumn = document.querySelector('.nmce-cape-primary');
      if (leftColumn && window.createUsageGraphCard) {
        const graphCard = window.createUsageGraphCard(capeId);
        leftColumn.appendChild(graphCard);

        // Initialize the graph after everything is set up
        setTimeout(() => {
          if (window.initializeGraph) {
            window.initializeGraph(capeId);
          }
        }, 100);
      }

      let capeOwnerNames;
      if (isBedrock) {
        // Only Java users get API fetch
        const javaOwners = capeOwners.filter(a => a.java_uuid);
        const javaPromises = javaOwners.map(cape =>
          fetchGappleProfile(cape.java_uuid)
        );

        const javaNames = (await Promise.allSettled(javaPromises))
          .map(r => r.status === "fulfilled" ? r.value?.name : null);

        capeOwnerNames = javaNames; // Bedrock users handled separately
      } else {
        // Standard capes: fetch all user data
        const promises = capeOwners.map(cape =>
          fetchGappleProfile(cape.user)
        );

        capeOwnerNames = (await Promise.allSettled(promises))
          .map(r => r.status === "fulfilled" ? r.value?.name : null);
      }

      const playerList = document.querySelector(".player-list");
      if (!playerList) return;
      playerList.innerHTML = (isBedrock ? capeOwners.filter(a => a.java_uuid) : capeOwners).map((u, i) => {
        let userEl;
        if (isBedrock && u.java_uuid) {
          userEl = document.createElement("a");
          userEl.href = "/profile/" + u.java_uuid;
        } else {
          userEl = document.createElement("a");
          userEl.href = "/profile/" + u.user;
        }
        userEl.textContent = capeOwnerNames[i];
        userEl.translate = "no";
        if (u.note) {
          userEl.setAttribute("data-note", "");
          userEl.title = u.note;
        }

        return userEl.outerHTML;
      }).join(" ");

      if (isBedrock && document.querySelector('#bedrockList')) {
        document.querySelector("#bedrockList").innerHTML = capeOwners.filter(a => !a.java_uuid).map(u => {
          let userEl;
          userEl = document.createElement("span");
          userEl.textContent = u.username;
          userEl.translate = "no";
          if (u.note) {
            userEl.setAttribute("data-note", "");
            userEl.title = u.note;
          }

          return userEl.outerHTML;
        }).join(" · ");
      }

      // create skin viewer
      waitForFunc("skinview3d", () => {
        const skinContainer = document.getElementsByTagName("canvas").item(0);
        const steveDataURL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAABJlBMVEVMaXEAf38AqKgAmZmqfWaWX0EAaGhGOqUwKHIAr691Ry8qHQ1qQDA/Pz9ra2smIVuHVTuWb1sAYGBWScwoKCgmGgovHw8AzMw6MYkkGAgoGwoAW1sjIyMAnp5RMSWGUzQsHg4pHAyBUzkrHg0fEAsoGg0mGAstHQ6aY0QnGwstIBB3QjWcZ0gzJBEyIxBiQy8rHg6dak8mGgwsHhGKWTsoGwsjFwmEUjF0SC+iakd6TjOHWDokGAqDVTucY0WIWjk6KBQoHAsvIhGcaUz///+0hG27iXJSPYlSKCaaZEqfaEmPXj4vIA2AUzQ0JRJvRSxtQyqQXkOsdlo/KhWcY0aWX0Cze2K+iGytgG1CKhK1e2e9jnK9i3K2iWycclzGloC9jnS3gnKSJOIgAAAAAXRSTlMAQObYZgAAAvxJREFUWMPtlmebojAQx5cEkAiecHcgwrGArPW2997b9d779/8SN0nMruK6oL71//iYocyPmTA6MzPTla5X4VOdK3Y1M6r0quMAoFo0QiMMxwE4js0BT0DG6ICqQ3Nw9LEB4GvbziQA5i8A12MAbCe25yiAaQxAbIN0feTX6Hl2O17sdF4mzknVTvROZzFu254n6iIPwI7iZCFJkoVvH6KThSSObAro1kUmIGrY8fLGfpz8+vHn59/3r+P9jeXYbkSiLrIjqDcjrx2dyhfy19+XZ2enUduLmnVP1EWOFLzVzb3D44vzq++XV+fy8eHe5iqcFHWRA1BvrG0pRx8//zOMLzuvjpSttUadbiKvi+w98JpLK62w+O7TU9CLWjFsrSw1vUjURSYgDFvhvLK+/eZtrbZ7cLC7vf58/tl8C36QtC6KYa5aeAR6DBLHFV5LlYddifOoUkHGrDGbDeDlPACogCYFIPA3JkphAKBpZa0AgoWuriRJPg5qO7VaEIAtBQghQhDiNmErAd0Cyn2AgqSqEkIB+BMCtoro3QAAUyKIBPR6CqD1AdiNBAUYPMFWCRdiYMKg9wN8VfXheoDhi9uYIMwBENQ9EYDhglTf9zGmbhiD6TNvOFYUxZRBJhh07Qe4boHuBQWAj4r5QzHAVMIOEAdYsqyYdwF694ACIADEALAH1BsgJgdYDGBZPQBNG3gLAiCxTbwB0CdTgNkfgQBotwDCvAgWG0YFfhygpAClkgCUSg9AkipJGNMAOABstg0KB8gKjQRS6QFwR7FCKmUKLLgAoEXmughjt8ABlswiyQCwiICARXlj+KJPBj/LTEcw1VRTTTXKvICGdeXcAwdoIgAaNliMkkJuQO+84NI+AYL/+GBgLsgGlG8aTQBNQuq2+vwArdzbqdBAWx8FcOdcMBSQmheGzgXDAWU+L9wAREvLC0ilQAEWB5h9c0E2gKdiMgDrymbOCLQUQOEAMycgPS8o3dzpaENTyQHob/fsydYkAMjdsthocyfgP7DZYc3t4J05AAAAAElFTkSuQmCC";
        const capeURL = cape.image_src ?? ("data:image/png;base64," + cape.capeURL);

        let skinViewer = new skinview3d.SkinViewer({
          canvas: skinContainer,
          width: 240,
          height: 360,
          skin: steveDataURL,
          cape: capeURL,
          preserveDrawingBuffer: true
        });
        suspendViewerWhenHidden(skinViewer, skinContainer);

        connectElytraButton(skinViewer);

        skinViewer.controls.enableRotate = true;
        skinViewer.controls.enableZoom = false;
        skinViewer.controls.enablePan = false;

        skinViewer.animation = new skinview3d.WalkingAnimation();
        skinViewer.animation.speed = 0.5;
        skinViewer.animation.paused = paused
        skinViewer.animation.headBobbing = false;

        window.skinViewer = skinViewer;

        skinViewer.fov = 38;
        skinViewer.camera.position.y = 22;
        skinViewer.camera.position.z = 57;
        skinViewer.playerWrapper.rotation.y = -90.58;
        skinViewer.globalLight.intensity = .65;
        skinViewer.cameraLight.intensity = .38;
        skinViewer.cameraLight.position.set(12, 25, 0);
        skinViewer.zoom = 0.86;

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

        fixPauseBtn()
        waitForCape(fixDownloadBtn)
        if (capeCategory != "Bedrock") waitForCape(fixStealBtn);
      })

      waitForTooltip(() => {
        document.querySelectorAll('[data-note]').forEach(element => {
          window.bootstrap.Tooltip.getOrCreateInstance(element);
        });
      });
    });
  }

  /*
   * MAIN LOGIC
   */

  if (categoryId === "bedrock") {
    void loadPage().catch(() => {});
  } else {
    waitForStorage("supabase_data", loadPage);
  }
}, { once: true });
if (typeof superStorage !== "undefined") window.dispatchEvent(new Event("superstorage-ready"));
