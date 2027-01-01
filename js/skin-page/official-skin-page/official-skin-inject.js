
/*
 * HELPERS
 */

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

window.addEventListener("superstorage-ready", async () => {
  const nativeAnimatePreference = localStorage.getItem('namemc_animate');
  let paused = nativeAnimatePreference !== null
    ? nativeAnimatePreference !== 'true'
    : localStorage.getItem('animate') === 'false';
  /*
   * UNIVERSAL VARIABLES
   */
  const hideSkinStealer = superStorage.getItem("hideSkinStealer") === "false";

  const removeCapeOnlyControls = () => {
    waitForSelector('#elytra-btn, skin-viewer [data-elytra]', (elytraBtn) => {
      elytraBtn.remove();
    });
  };

  const mountExtrasViewer = () => {
    waitForSelector('.skin-3d, skin-viewer canvas', oldCanvas => {
      waitForFunc('skinview3d', () => {
        if (document.getElementById('skin_container')) return;
        const skinHash = oldCanvas.dataset.skinHash || oldCanvas.dataset.id;
        const texture = oldCanvas.dataset.texture
          || (skinHash ? `https://s.namemc.com/i/${skinHash}.png` : null);
        if (!texture) return;

        const model = oldCanvas.dataset.modelType || oldCanvas.dataset.model || 'classic';
        const canvas = document.createElement('canvas');
        canvas.id = 'skin_container';
        canvas.className = 'drop-shadow auto-size align-top';
        canvas.dataset.skinUrl = texture;
        canvas.dataset.modelType = model;
        oldCanvas.replaceWith(canvas);

        const viewer = new skinview3d.SkinViewer({
          canvas,
          width: 276,
          height: 368,
          skin: texture,
          preserveDrawingBuffer: true
        });
        suspendViewerWhenHidden(viewer, canvas);
        viewer.controls.enableRotate = true;
        viewer.controls.enableZoom = false;
        viewer.controls.enablePan = false;
        viewer.animation = new skinview3d.WalkingAnimation();
        viewer.animation.speed = .5;
        viewer.animation.headBobbing = false;
        viewer.animation.paused = paused;
        viewer.fov = 38;
        viewer.camera.position.y = 22;
        viewer.camera.position.z = 57;
        viewer.playerWrapper.rotation.y = .53;
        viewer.globalLight.intensity = .65;
        viewer.cameraLight.intensity = .38;
        viewer.cameraLight.position.set(12, 25, 0);
        viewer.zoom = .86;
        viewer.loadSkin(texture, { model });
        window.skinViewer = viewer;

        const play = document.querySelector('skin-viewer [data-play], #play-pause-btn');
        if (play) {
          play.hidden = false;
          play.setAttribute('aria-pressed', String(!paused));
          play.title = paused ? (play.dataset.play || 'Play') : (play.dataset.pause || 'Pause');
          play.setAttribute('aria-label', play.title);
          const initialIcon = play.querySelector('i');
          if (initialIcon) initialIcon.className = paused ? 'fa-solid fa-play' : 'fa-solid fa-pause';
          play.onclick = () => {
            paused = !paused;
            viewer.animation.paused = paused;
            play.setAttribute('aria-pressed', String(!paused));
            play.title = paused ? (play.dataset.play || 'Play') : (play.dataset.pause || 'Pause');
            play.setAttribute('aria-label', play.title);
            const icon = play.querySelector('i');
            if (icon) icon.className = paused ? 'fa-solid fa-play' : 'fa-solid fa-pause';
            localStorage.setItem('animate', String(!paused));
            localStorage.setItem('namemc_animate', String(!paused));
          };
        }
      });
    });
  };

  /*
   * MAIN
   */

  const createStealBtn = () => {
    if (hideSkinStealer) return;

    waitForSelector('a > .fa-arrow-alt-to-bottom, skin-viewer .controls [data-play]', (likeIcon) => {
      if (document.getElementById("steal-btn")) return;

      const stealBtn = document.createElement('button');
      stealBtn.id = 'steal-btn';
      stealBtn.className = 'btn btn-secondary p-0 m-1';
      stealBtn.style.width = '36px';
      stealBtn.style.height = '36px';
      stealBtn.title = "Steal Skin";

      const stealIcon = document.createElement('i');
      stealIcon.className = 'fas fa-user-secret';
      stealBtn.appendChild(stealIcon);

      const viewerControls = likeIcon.closest('skin-viewer .controls');
      if (viewerControls) viewerControls.append(stealBtn);
      else likeIcon.parentElement.parentElement.before(stealBtn);

      const skinCanvas = document.querySelector('#skin_container, canvas[data-texture], canvas[data-id]');
      const currentSkinId = skinCanvas?.dataset.id
        || skinCanvas?.dataset.skinUrl?.match(/\/([0-9a-f]{16,64})\.png/i)?.[1]
        || skinCanvas?.dataset.texture?.match(/\/([0-9a-f]{16,64})\.png/i)?.[1];
      const currentDataModel = skinCanvas?.dataset.modelType || skinCanvas?.dataset.model;

      stealBtn.onclick = () => {
        const queryParams = [];
        if (currentSkinId) queryParams.push(`skin=${currentSkinId}`);
        if (currentDataModel) queryParams.push(`model=${currentDataModel}`);

        const url = `${location.origin}/extras/skin-cape-test?${queryParams.join('&')}`;
        window.location.href = url;
      };
    });
  };

  const addHolidayTools = () => {
    waitForSelector('[action*="/transform-skin"]', () => {
      if (document.querySelector('[data-nmce-holiday-tools]')) return;

      const transformForms = [...document.querySelectorAll('form[action*="/transform-skin"]')];
      const standardToolsForm = transformForms.find(form =>
        form.querySelector('[name="transformation"][value="grayscale"], [name="transformation"][value="invert"], [name="transformation"][value^="rotate-"]')
      ) || transformForms[0];
      if (!standardToolsForm) return;

      // NameMC sometimes adds its own seasonal form. Remove only a form made
      // entirely of hat transformations; never remove the standard skin tools.
      transformForms.forEach(form => {
        if (form === standardToolsForm) return;
        const transformations = [...form.querySelectorAll('[name="transformation"]')];
        if (transformations.length && transformations.every(button => button.value.startsWith('hat-'))) {
          form.previousElementSibling?.matches('hr') && form.previousElementSibling.remove();
          form.remove();
        }
      });

      const skinId = standardToolsForm.querySelector('input[name="skin"]')?.value
        || standardToolsForm.querySelector('canvas[data-id]')?.getAttribute('data-id');
      if (!skinId) return;

      standardToolsForm.insertAdjacentHTML('beforebegin', `
      <form class="d-flex flex-wrap justify-content-center p-1" method="POST" action="/transform-skin" data-nmce-holiday-tools="pumpkin">
        <input type="hidden" name="skin" value="${skinId}">
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin" title="Pumpkin Head">
            <img class="skin-2d" src="https://s.namemc.com/2d/skin/face.png?id=dcec6ffd1405d8cb&scale=4" width="32" height="32">
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin-creeper" title="Pumpkin Head (Creeper)">
            <img class="skin-2d" src="https://s.namemc.com/2d/skin/face.png?id=a65fbd99e7d84995&scale=4" width="32" height="32">
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin-mask-1" title="Pumpkin Mask #1">
            <canvas class="skin-2d d-block" data-id="${skinId}" data-head="da2a87844a21457b" width="32" height="32"></canvas>
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin-mask-2" title="Pumpkin Mask #2">
            <canvas class="skin-2d d-block" data-id="${skinId}" data-head="d3c77a19e1038d4f" width="32" height="32"></canvas>
        </button>
        <div class="col-12 d-none d-md-block"></div>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin-mask-3" title="Pumpkin Mask #3">
            <canvas class="skin-2d d-block" data-id="${skinId}" data-head="b556a38d0082a5ab" width="32" height="32"></canvas>
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin-mask-4" title="Pumpkin Mask #4">
            <canvas class="skin-2d d-block" data-id="${skinId}" data-head="dc4f431c01153e3b" width="32" height="32"></canvas>
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-pumpkin-mask-5" title="Pumpkin Mask #5">
            <canvas class="skin-2d d-block" data-id="${skinId}" data-head="dded880a92d541f0" width="32" height="32"></canvas>
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-skeleton-mask-1" title="Skeleton Mask">
            <img class="skin-2d" src="https://s.namemc.com/2d/skin/face.png?id=5dafebb887cfc5bb&scale=4" width="32" height="32">
        </button>
        <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-spider-mask-1" title="Spider Mask">
            <img class="skin-2d" src="https://s.namemc.com/2d/skin/face.png?id=a89342a07fe40015&scale=4" width="32" height="32">
        </button>
      </form>
      <hr class="nmce-separator my-0">
      <form class="d-flex flex-wrap justify-content-center p-1" method="POST" action="/transform-skin" data-nmce-holiday-tools="winter">
          <input type="hidden" name="skin" value="${skinId}">
          <!--<button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-santa-2" title="Santa Hat">
              <canvas class="skin-2d d-block" data-id="${skinId}" data-head="c0fd0edf3ba58e8a" width="32" height="32"></canvas>
          </button>-->
          <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-santa" title="Santa Hat">
              <canvas class="skin-2d d-block" data-id="${skinId}" data-head="659771ecfb902f62" width="32" height="32"></canvas>
          </button>
          <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-santa-red" title="Red Santa Hat">
              <canvas class="skin-2d d-block" data-id="${skinId}" data-head="f5a6f022f84361ce" width="32" height="32"></canvas>
          </button>
          <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-santa-red-side" title="Red Santa Hat (Side)">
              <canvas class="skin-2d d-block" data-id="${skinId}" data-head="e8116988f107376c" width="32" height="32"></canvas>
          </button>
          <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-santa-green" title="Green Santa Hat">
              <canvas class="skin-2d d-block" data-id="${skinId}" data-head="35a2eed82baa3e72" width="32" height="32"></canvas>
          </button>
          <button class="btn btn-outline-secondary m-1 p-1" style="height: auto" type="submit" name="transformation" value="hat-santa-green-side" title="Green Santa Hat (Side)">
              <canvas class="skin-2d d-block" data-id="${skinId}" data-head="cdba23ad864c8992" width="32" height="32"></canvas>
          </button>
      </form>
      <hr class="nmce-separator my-0">
    `);
    });

    const loadHolidayHeads = () => {
      [...document.querySelectorAll('[data-nmce-holiday-tools] [data-head]')].forEach(head => {
        const script = document.createElement("script");
        script.src = "https://s.namemc.com/i/" + head.getAttribute("data-head") + ".js";
        script.defer = true;
        document.head.appendChild(script);
      });
    };
    if (document.documentElement.hasAttribute('data-theme')) {
      waitForSelector('[data-nmce-holiday-tools] [data-head]', loadHolidayHeads);
    } else {
      waitForFunc('nmci', () => waitForSelector('[data-nmce-holiday-tools] [data-head]', loadHolidayHeads));
    }
  }

  addHolidayTools();
  removeCapeOnlyControls();
  mountExtrasViewer();
  createStealBtn();
}, { once: true });
if (typeof superStorage !== "undefined") window.dispatchEvent(new Event("superstorage-ready"));
