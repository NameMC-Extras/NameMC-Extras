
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

const waitForSVSelector = function (selector, callback) {
  if (document.querySelector(selector) && typeof window.skinview3d !== 'undefined' && typeof window.skinview3d !== 'undefined' && typeof window.skinview3d.SkinViewer !== 'undefined' && window.skinview3d.SkinViewer) {
    setTimeout(() => {
      callback();
    });
  } else {
    setTimeout(() => {
      waitForSVSelector(selector, callback);
    }, 50);
  }
};

const waitForImage = function (callback, hash) {
  if (typeof window.namemc !== 'undefined' && typeof window.namemc.images !== 'undefined' && typeof window.namemc.images[hash] !== 'undefined' && window.namemc.images[hash].src) {
    setTimeout(() => {
      callback();
    });
  } else {
    setTimeout(() => {
      waitForImage(callback, hash);
    }, 50);
  }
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

const renderDescription = (container, value) => {
  const text = String(value ?? '');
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

window.addEventListener("superstorage-ready", async () => {

  /*
   * UNIVERSAL VARIABLES
   */

  const nativeAnimatePreference = localStorage.getItem('namemc_animate');
  var paused = nativeAnimatePreference !== null
    ? nativeAnimatePreference !== 'true'
    : localStorage.getItem("animate") === "false";
  var hideElytra = (superStorage.getItem("hideElytra") ?? "true") === "false";
  var hideSkinStealer = superStorage.getItem("hideSkinStealer") === "false";

  // Fix for pause button
  const fixPauseBtn = () => {
    var pauseBtn = document.querySelector('#play-pause-btn');
    if (!pauseBtn) return;
    pauseBtn.hidden = false;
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
    pauseBtn.title = paused ? (pauseBtn.dataset.play || 'Play') : (pauseBtn.dataset.pause || 'Pause');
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
      pauseBtn.title = paused ? (pauseBtn.dataset.play || 'Play') : (pauseBtn.dataset.pause || 'Pause');
      pauseBtn.setAttribute('aria-label', pauseBtn.title);
      localStorage.setItem("animate", !paused);
      localStorage.setItem('namemc_animate', String(!paused));
      skinViewer.animation.paused = paused;
    }
  }

  // Function to download the cape
  const downloadCape = () => {
    var a = document.createElement("a");
    a.href = skinViewer.capeCanvas.toDataURL();
    a.setAttribute("download", "cape");
    a.click();
  }

  const connectNativeElytraButton = (viewer) => {
    let elytraOn = false;
    let elytraBtn = null;
    const loadCape = viewer.loadCape.bind(viewer);

    const syncElytraVisibility = () => {
      if (!elytraBtn) return;
      elytraBtn.hidden = hideElytra;
      elytraBtn.classList.toggle('nmce-hide-no-cape', hideElytra);
    };

    viewer.loadCape = (source, options = {}) => {
      return loadCape(
        source,
        elytraOn ? { ...options, backEquipment: "elytra" } : options
      );
    };

    waitForSelector('#elytra-btn, skin-viewer [data-elytra]', button => {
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
        const icon = elytraBtn.querySelector('i');
        if (icon) {
          icon.classList.toggle('fa-dove', !elytraOn);
          icon.classList.toggle('fa-rectangle-portrait', elytraOn);
        }
        elytraBtn.title = elytraOn ? "No Elytra" : "Elytra";
        elytraBtn.setAttribute('aria-label', elytraBtn.title);
        elytraBtn.setAttribute('aria-pressed', String(elytraOn));

        // No texture reload is needed: skinview3d can swap the rendered back
        // equipment synchronously, avoiding the hide/show flicker entirely.
        viewer.playerObject.backEquipment = elytraOn ? 'elytra' : 'cape';
      }, true);
    });
  };

  // Create download button
  const createDownloadBtn = () => {
    waitForSelector('#play-pause-btn, skin-viewer [data-play]', (playButton) => {
      if (!playButton.id) playButton.id = 'play-pause-btn';
      var pauseBtn = document.querySelector('#play-pause-btn');
      if (document.querySelector('#download-btn')) return;
      var downloadBtn = document.createElement('button');
      downloadBtn.id = 'download-btn';
      downloadBtn.setAttribute('class', 'btn btn-secondary m-1 p-0');
      downloadBtn.setAttribute('style', 'width:36px;height:36px;')
      downloadBtn.title = "Download Cape";
      downloadIcon = document.createElement('i');
      downloadIcon.classList.add('fas');
      downloadIcon.classList.add('fa-download');
      downloadBtn.innerHTML = downloadIcon.outerHTML;
      pauseBtn.parentElement.append(downloadBtn);
      downloadBtn.onclick = downloadCape;
    });
  }

  // Create steal button
  const createStealBtn = () => {
    if (!hideSkinStealer) {
      waitForSelector('#play-pause-btn, skin-viewer [data-play]', (pauseBtn) => {
        if (!pauseBtn.id) pauseBtn.id = 'play-pause-btn';
        if (!document.querySelector("#steal-btn")) {
          let stealBtn = document.createElement('button');
          stealBtn.id = 'steal-btn';
          stealBtn.setAttribute('class', 'btn btn-secondary m-1 p-0')
          stealBtn.setAttribute('style', 'width:36px;height:36px;')
          stealBtn.title = "Steal Cape";
          let stealIcon = document.createElement('i');
          stealIcon.classList.add('fas');
          stealIcon.classList.add('fa-user-secret');
          stealBtn.innerHTML = stealIcon.outerHTML;
          pauseBtn.parentElement.append(stealBtn);

          stealBtn.onclick = () => {
            const url = `${location.origin}/extras/skin-cape-test?cape=${location.pathname.split("/").slice(-1)[0].split("?")[0]}`;
            window.location.href = url;
          }
        }
      });
    }
  }

  // These globals belong to NameMC's pre-Astro renderer. Astro is blocked at
  // custom-element registration instead, so do not leave permanent poll timers.
  if (!document.documentElement.hasAttribute('data-theme')) {
    waitForFunc("updateSkin", () => { window.updateSkin = () => { }; });
    waitForFunc("animateSkin", () => { window.animateSkin = () => { }; });
  }

  // Wait for the actual page column, not merely <main>. Astro inserts <main>
  // before its article contents, so accepting it here races and permanently
  // mounts the cards outside the two-column cape layout.
  const officialCapeColumnSelector = document.documentElement.hasAttribute('data-theme')
    ? 'main article > div:first-child:has(skin-viewer)'
    : '.col-md-6';
  waitForSelector(officialCapeColumnSelector, (resolvedLeftColumn) => {
    if (document.getElementById('description')) return;
    // create html for card
    var descriptionRange = document.createRange();
    var descriptionHTML = descriptionRange.createContextualFragment(`
    <div class="card mb-3">
      <div class="d-flex flex-column" style="max-height: 25rem">
        <div class="card-header py-1">
          <strong>Description</strong>
        </div>
        <div class="card-body py-2" id="description"></div>
      </div>
    </div>
  `);

    // inject card
    const leftColumn = resolvedLeftColumn;
    if (!leftColumn) return;
    leftColumn.appendChild(descriptionHTML);

    const capeHash = location.href.split("/").pop();
    if (window.createUsageGraphCard) {
      const graphCard = window.createUsageGraphCard(capeHash);
      leftColumn.appendChild(graphCard);

      setTimeout(() => {
        if (window.initializeGraph) {
          window.initializeGraph(capeHash);
        }
      }, 100);
    }

    waitForStorage("supabase_data", () => {
      // get cape data from supabase
      const supabase_data = JSON.parse(superStorage.getItem("supabase_data"));
      let cape = supabase_data.nmc_capes.filter(cape => cape.id == capeHash)[0];
      if (!cape) {
        cape = {
          "description": "Hmm... we haven't seen this cape just yet...\n\nPlease contact a NameMC Extras developer to fix this!"
        }
      };

      const description = leftColumn.querySelector('#description');
      if (description) renderDescription(description, cape.description);
    });

    // create skin viewer
    waitForSVSelector('.skin-3d, skin-viewer canvas', () => {
      const oldContainer = document.querySelector('.skin-3d, skin-viewer canvas');
      oldContainer.classList.remove('skin-3d');
      const hashFromAsset = value => value?.match(/\/([0-9a-f]{16,64})\.png(?:[?#]|$)/i)?.[1] || '';
      const newContainer = document.createElement('canvas');
      newContainer.setAttribute('data-skin-hash', oldContainer.dataset.skinHash || oldContainer.getAttribute('data-id') || hashFromAsset(oldContainer.dataset.texture));
      newContainer.setAttribute('data-cape-hash', oldContainer.dataset.capeHash || hashFromAsset(oldContainer.getAttribute('data-cape')) || oldContainer.getAttribute('data-cape') || location.pathname.split('/').pop());
      newContainer.setAttribute('data-model-type', oldContainer.dataset.modelType || oldContainer.getAttribute('data-model') || 'classic');
      newContainer.classList.add('drop-shadow')
      newContainer.classList.add('auto-size')
      newContainer.classList.add('align-top')
      newContainer.id = 'skin_container';
      oldContainer.outerHTML = newContainer.outerHTML;

      createDownloadBtn();
      createStealBtn();

      const steveDataURL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAABJlBMVEVMaXEAf38AqKgAmZmqfWaWX0EAaGhGOqUwKHIAr691Ry8qHQ1qQDA/Pz9ra2smIVuHVTuWb1sAYGBWScwoKCgmGgovHw8AzMw6MYkkGAgoGwoAW1sjIyMAnp5RMSWGUzQsHg4pHAyBUzkrHg0fEAsoGg0mGAstHQ6aY0QnGwstIBB3QjWcZ0gzJBEyIxBiQy8rHg6dak8mGgwsHhGKWTsoGwsjFwmEUjF0SC+iakd6TjOHWDokGAqDVTucY0WIWjk6KBQoHAsvIhGcaUz///+0hG27iXJSPYlSKCaaZEqfaEmPXj4vIA2AUzQ0JRJvRSxtQyqQXkOsdlo/KhWcY0aWX0Cze2K+iGytgG1CKhK1e2e9jnK9i3K2iWycclzGloC9jnS3gnKSJOIgAAAAAXRSTlMAQObYZgAAAvxJREFUWMPtlmebojAQx5cEkAiecHcgwrGArPW2997b9d779/8SN0nMruK6oL71//iYocyPmTA6MzPTla5X4VOdK3Y1M6r0quMAoFo0QiMMxwE4js0BT0DG6ICqQ3Nw9LEB4GvbziQA5i8A12MAbCe25yiAaQxAbIN0feTX6Hl2O17sdF4mzknVTvROZzFu254n6iIPwI7iZCFJkoVvH6KThSSObAro1kUmIGrY8fLGfpz8+vHn59/3r+P9jeXYbkSiLrIjqDcjrx2dyhfy19+XZ2enUduLmnVP1EWOFLzVzb3D44vzq++XV+fy8eHe5iqcFHWRA1BvrG0pRx8//zOMLzuvjpSttUadbiKvi+w98JpLK62w+O7TU9CLWjFsrSw1vUjURSYgDFvhvLK+/eZtrbZ7cLC7vf58/tl8C36QtC6KYa5aeAR6DBLHFV5LlYddifOoUkHGrDGbDeDlPACogCYFIPA3JkphAKBpZa0AgoWuriRJPg5qO7VaEIAtBQghQhDiNmErAd0Cyn2AgqSqEkIB+BMCtoro3QAAUyKIBPR6CqD1AdiNBAUYPMFWCRdiYMKg9wN8VfXheoDhi9uYIMwBENQ9EYDhglTf9zGmbhiD6TNvOFYUxZRBJhh07Qe4boHuBQWAj4r5QzHAVMIOEAdYsqyYdwF694ACIADEALAH1BsgJgdYDGBZPQBNG3gLAiCxTbwB0CdTgNkfgQBotwDCvAgWG0YFfhygpAClkgCUSg9AkipJGNMAOABstg0KB8gKjQRS6QFwR7FCKmUKLLgAoEXmughjt8ABlswiyQCwiICARXlj+KJPBj/LTEcw1VRTTTXKvICGdeXcAwdoIgAaNliMkkJuQO+84NI+AYL/+GBgLsgGlG8aTQBNQuq2+vwArdzbqdBAWx8FcOdcMBSQmheGzgXDAWU+L9wAREvLC0ilQAEWB5h9c0E2gKdiMgDrymbOCLQUQOEAMycgPS8o3dzpaENTyQHob/fsydYkAMjdsthocyfgP7DZYc3t4J05AAAAAElFTkSuQmCC";

      const skinContainer = document.querySelector('#skin_container');
      const capeHash = skinContainer.getAttribute('data-cape-hash');
      window.namemc ||= {};
      window.namemc.images ||= {};
      if (capeHash) window.namemc.images[capeHash] ||= { src: `https://s.namemc.com/i/${capeHash}.png` };

      let skinViewer = new skinview3d.SkinViewer({
        canvas: skinContainer,
        width: 240,
        height: 360,
        skin: steveDataURL,
        cape: null,
        preserveDrawingBuffer: true
      });
      suspendViewerWhenHidden(skinViewer, skinContainer);

      connectNativeElytraButton(skinViewer);

      waitForImage(() => {
        skinViewer.loadCape(window.namemc.images[skinContainer.getAttribute("data-cape-hash")].src);

      }, skinContainer.getAttribute("data-cape-hash"))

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
    });
  });
}, { once: true });
if (typeof superStorage !== "undefined") window.dispatchEvent(new Event("superstorage-ready"));
