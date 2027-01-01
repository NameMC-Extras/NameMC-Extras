(async () => {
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
    const nativeAnimatePreference = localStorage.getItem('namemc_animate');
    var paused = nativeAnimatePreference !== null
        ? nativeAnimatePreference !== 'true'
        : localStorage.getItem("animate") === "false";
    var layer = true;
    var currentCape = null;
    var currentOptifineMode = "steal";
    var officialCapes = {};
    var officialCapesCategoryOrder = [];
    var specialCapes = {};
    let skinViewer = null;
    let ofCapeTop = null;
    let ofCapeBottom = null;
    let ofText = null;
    let ofShadow = null;
    let ofBannerTop = null;
    let ofBannerBottom = null;
    const UUIDRegex = /([0-9a-f]{8})(?:-|)([0-9a-f]{4})(?:-|)(4[0-9a-f]{3})(?:-|)([89ab][0-9a-f]{3})(?:-|)([0-9a-f]{12})/;
    var model = "auto-detect";

    /** Utility waiters */
    const waitFor = (conditionFn, callback, timeout = 30000) => {
        const deadline = performance.now() + timeout;
        const check = () => {
            let value;
            try { value = conditionFn(); } catch { }
            if (value) return callback();
            if (performance.now() < deadline) setTimeout(check, 50);
        };
        check();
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

    const waitForFunc = (funcName, callback) =>
        waitFor(() => window[funcName] || window.wrappedJSObject?.[funcName], () => callback(window[funcName] || window.wrappedJSObject?.[funcName]));

    const waitForSupabase = (callback) =>
        waitFor(() => window.superStorage && window.superStorage.getItem("supabase_data"), () =>
            callback(JSON.parse(window.superStorage.getItem("supabase_data")))
        );

    // toggle skin layers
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

    // fix pause button
    const fixPauseBtn = () => {
        const btn = document.querySelector("#play-pause-btn");
        const icon = btn.querySelector("i");
        icon.className = paused ? "fas fa-play" : "fas fa-pause";
        btn.setAttribute('aria-pressed', String(!paused));
        btn.title = paused ? (btn.dataset.playTitle || 'Play') : (btn.dataset.pauseTitle || 'Pause');
        btn.setAttribute('aria-label', btn.title);

        btn.onclick = () => {
            paused = !paused;
            icon.className = paused ? "fas fa-play" : "fas fa-pause";
            btn.setAttribute('aria-pressed', String(!paused));
            btn.title = paused ? (btn.dataset.playTitle || 'Play') : (btn.dataset.pauseTitle || 'Pause');
            btn.setAttribute('aria-label', btn.title);
            localStorage.setItem("animate", !paused);
            localStorage.setItem('namemc_animate', String(!paused));
            skinViewer.animation.paused = paused;
        };
    };

    const connectElytraButton = (viewer) => {
        const button = document.querySelector('#elytra-btn');
        if (!button) return;

        const hideElytra = (window.superStorage?.getItem('hideElytra') ?? 'true') === 'false';
        const loadCape = viewer.loadCape.bind(viewer);
        let hasCape = false;
        let elytraOn = false;

        const sync = () => {
            button.hidden = hideElytra || !hasCape;
            button.classList.toggle('nmce-hide-no-cape', hideElytra || !hasCape);
            if (!hasCape) elytraOn = false;
            button.title = elytraOn ? 'No Elytra' : 'Elytra';
            button.setAttribute('aria-label', button.title);
            button.setAttribute('aria-pressed', String(elytraOn));
        };

        viewer.loadCape = (source, options = {}) => {
            const previousHasCape = hasCape;
            hasCape = source !== null && source !== undefined && source !== '';
            sync();
            const result = loadCape(source, elytraOn ? { ...options, backEquipment: 'elytra' } : options);
            if (result && typeof result.then === 'function') {
                return result.catch(error => {
                    hasCape = previousHasCape;
                    sync();
                    throw error;
                });
            }
            return result;
        };

        button.addEventListener('click', event => {
            event.preventDefault();
            elytraOn = !elytraOn;
            viewer.playerObject.backEquipment = elytraOn ? 'elytra' : 'cape';
            sync();
        });

        sync();
    };

    /** Get skin texture URL from UUID */
    const getSkinFromId = async (uuid) => {
        try {
            const response = await fetch(`https://api.gapple.pw/cors/sessionserver/${encodeURIComponent(uuid)}`);
            if (!response.ok) return null;

            const sessionJSON = await response.json();
            const sessionData = JSON.parse(atob(sessionJSON.properties[0].value));
            return sessionData.textures?.SKIN?.url?.replace('http:', 'https:') ?? null;
        } catch {
            return null;
        }
    };

    /** Get/cache special capes */
    const getSpecialCapes = (supabase_data) => {
        if (Object.keys(specialCapes).length) return specialCapes;

        supabase_data.categories.forEach(cat => {
            specialCapes[cat.name] = supabase_data.capes.filter(cape => cape.category === cat.id);
        });

        return specialCapes;
    };

    /** Get/cache official capes */
    const getOfficialCapes = (supabase_data) => {
        if (Object.keys(officialCapes).length) return officialCapes;

        const tempOrder = [];
        supabase_data.tester_categories.forEach(cat => {
            officialCapes[cat.name] = [
                ...supabase_data.nmc_capes.filter(cape => cape.tester_category === cat.id),
                ...supabase_data.tester_capes.filter(cape => cape.category === cat.id)
            ];
            tempOrder[cat.position] = cat.name;
        });

        officialCapesCategoryOrder = tempOrder;
        return officialCapes;
    };

    waitForFunc("animateSkin", () => {
        window.animateSkin = () => { }
    });

    waitForSelector('main', (main) => {
        // get url params for applying skin/cape
        const urlParams = new URLSearchParams(window.location.search);
        const skinParam = urlParams.get('skin');
        const capeParam = urlParams.get('cape');
        const nmceCapeParam = urlParams.get('nmceCape');
        const modelParam = urlParams.get('model');
        const nameParam = urlParams.get('username');

        if (modelParam) model = modelParam;

        main.innerHTML = `<h1 class="nmce-section-title">Skin & Cape Tester</h1>
        <div class="nmce-tester-layout">
          <div>
            <section class="classic-card nmce-viewer-card nmce-viewer-card-profile mb-3">
                <div class="viewer nmce-viewer-stage animation-paused">
                  <canvas class="drop-shadow auto-size align-top" id="skin_container" width="276" height="368"
                    style="touch-action: none; width: 276px; height: 368px;"></canvas>
                  <div class="nmce-viewer-controls controls">
                    <button id="play-pause-btn" class="btn btn-secondary" title="Play" aria-label="Play" data-play-title="Play" data-pause-title="Pause"><i class="fas fa-pause"></i></button>
                    <button id="elytra-btn" class="btn btn-secondary nmce-hide-no-cape" data-elytra="true" title="Elytra" aria-label="Elytra" aria-pressed="false" hidden><svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 2 9 3Q12 6 11 14L9 22 2 20Q0 17 1 12ZM21 2 15 3Q12 6 13 14L15 22 22 20Q24 17 23 12Z"></path></svg></button>
                    <button id="capture" class="btn btn-secondary" title="Capture" aria-label="Capture"><i class="fas fa-camera"></i></button>
                    <button id="download" class="btn btn-secondary" title="Download" aria-label="Download"><i class="fas fa-arrow-alt-to-bottom"></i></button>
                    <button id="layer-btn" class="btn btn-secondary" title="No Layers" aria-label="No Layers"><i class="fas fa-clone"></i></button>
                  </div>
                </div>
            </section>
          </div>
          <div>
            <div class="card mb-3">
              <div class="card-header py-1"><strong>Settings</strong></div>
              <div class="card-body">
                <div id="settings">
                  <div class="row g-1 mb-3">
                    <label class="col-3 col-form-label" for="skin"><strong>Choose a Skin:</strong></label>
                    <div class="col">
                      <div class="input-group">
                        <input class="form-control" id="skin" name="skin" type="text"
                          placeholder="Name / UUID / Texture ID / NameMC ID">
                      </div>
                      <div class="input-group" style="margin-top:.5rem">
                        <input class="form-control" id="uploadskin" name="uploadskin" type="file" accept="image/*">
                      </div>
                      <div class="mt-2 d-flex gap-3">
                        <div class="d-flex gap-2 align-items-center">
                          <input type="radio" id="auto" name="modelRadio"${!modelParam ? ' checked' : ''}>
                          <label for="auto">Auto</label>
                        </div>
                        <div class="d-flex gap-2 align-items-center">
                          <input type="radio" id="classic" name="modelRadio"${modelParam === 'classic' ? ' checked' : ''}>
                          <label for="classic">Classic</label>
                        </div>
                        <div class="d-flex gap-2 align-items-center">
                          <input type="radio" id="slim" name="modelRadio"${modelParam === 'slim' ? ' checked' : ''}>
                          <label for="slim">Slim</label>
                        </div>
                      </div>
                    </div>
                    <div class="col-12"></div>
                    <div class="form-group">
                      <label for="capeselection"><strong>Choose a Cape Type:</strong></label>
                      <br>
                      <div>
                        <input type="radio" id="none" name="capeRadio" checked>
                        <label for="none">None</label>
                      </div>
                      <div>
                        <input type="radio" id="vanilla" name="capeRadio">
                        <label for="vanilla">Official</label>
                      </div>
                      <div>
                        <input type="radio" id="optifine" name="capeRadio">
                        <label for="optifine">OptiFine</label>
                      </div>
                      <div>
                        <input type="radio" id="special" name="capeRadio">
                        <label for="special">Third-Party</label>
                      </div>
                      <div>
                        <input type="radio" id="upload" name="capeRadio">
                        <label for="upload">Upload</label>
                      </div>
                    </div>
                    <div class="form-group" id="capemenu" style="display:none;"></div>
                  </div>
                  <hr class="nmce-separator mt-0">
                  <div class="text-center">
                    <button class="btn btn-primary px-4" type="submit" id="apply">Apply</button>
                  </div>
                  </div>
                </div>
              </div>
            </div>
          </div>`;
        const byId = id => main.querySelector(`#${CSS.escape(id)}`);
        const auto = byId('auto');
        const classic = byId('classic');
        const slim = byId('slim');
        const capture = byId('capture');
        const download = byId('download');
        const skin = byId('skin');
        const uploadskin = byId('uploadskin');
        const apply = byId('apply');
        const none = byId('none');
        const vanilla = byId('vanilla');
        const optifine = byId('optifine');
        const special = byId('special');
        const upload = byId('upload');
        const capemenu = byId('capemenu');

        waitForFunc("skinview3d", () => {
            const skinContainer = document.querySelector('#skin_container');
            skinViewer = new skinview3d.SkinViewer({
                canvas: skinContainer,
                width: 276,
                height: 368,
                skin: null,
                preserveDrawingBuffer: true
            });
            suspendViewerWhenHidden(skinViewer, skinContainer);

            connectElytraButton(skinViewer);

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

            fixPauseBtn();

            if (Math.floor(Math.random() * 2) == 1) {
                skinViewer.loadSkin('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAdVBMVEUAAAAAaGgAf38ApKQAr68AzMwDenoElZUFiIgKvLwkGAgmGgooKCgrHg0zJBE0JRI3Nzc6MYk/KhU/Pz9BNZtCHQpGOqVJJRBKSkpSPYlVVVVqQDB2SzN3QjWBUzmPXj6QWT+UYD6bY0mqclmzeV63g2v///9KLpkGAAAAAXRSTlMAQObYZgAAAvdJREFUWMPtlu1aozAQhWtBSdmSBYpVV4Vs0vX+L3HPmUmUdqsN/bsOSCc8zst8BGZWqyhNY3HaZoyyWiqN7XES8AK5BgBjHu5FxF3hAQLA3/WARoNwGsJygGUOm74fHVPopuWAXmKw06jHFTmwzGMzTg+QcVoQOyxrXnsICFgwHG4LaE1O9pu6trYmwfKoa91UPe/3WbHLDvKHP4fgf8q6Z0FJtvayB/QYz/ThcAgheLHSMCSQrA3UOF+Ht6fgn95C7Z3csrWAbE79be0hITw/wwNILf4jFUzHRUDd1M5P4283Pby+3kMZJ+9wk4AmBzA62JMw3j/co/4OC++4HX9AMt/KDtK2221a3wYgfLjtoqT7ZVkWCDWcBWy3bfsOgD0IZwFIk7vswWeADQE5HnwSQiEhnHgwDN2w3+87/AxQugqC56CsRal6gStMYVzgZw3h4gPQfQDwu6+MqcqyCoFX0WFZvtuX65ubNdQ5QAyHBDB3d6aACS/USSCrFPOiEgAW5wE47yDJiDrjhl6so9xA+HsEYBgkMGE0wtMJMBFQSfK8dzxEsDj2gCch+KPbBu4SEEMQh/im4kAN+NrMSplif8+BkcwVeKxJOpdiBYQAcM7KeAxg5g3dZvmgC6CIgCAAd+RBJ4ZDSsRQwcZUkrdKNKlfZcR/fd2PAY+Pab89ilRiVkkeKbSGvQkKCPrpmAHaHax+0XRHdafFgD8GZlQQEZS9ArwC/BzQtjsa7lrR2rilURZjNC9g4coCaA6dIFbf8l/KRoX7uiihfGfkW7LmhXmzZU/i52gRYN7uCXD+TFvP92BTnp0LFnhQuNzvoM4LQ+rWg84D2tqP5oKvAGKpc8Ne23kkzOeCrwBd7PcJUEVjQvI9IABamgeSpO9B+j78CziZF3Qe0HbCvnjZA+2xOrJAZy+Ko0HIKuVRCJA4EKTpICxIos4LLo0ksT1nbKK0EzQWl/q5zwSczgvJPiXhIuB0XkjzQErDZcDJvKAVZPp0Pjj9/7/jX3fLYvZOsQAAAABJRU5ErkJggg==');
            } else {
                skinViewer.loadSkin('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAZlBMVEUAAAAYOBYjYiQoKCgrVCg2NjY/Pz9PT09YWFhcOydkQSxlZWVsRi5vb29xq25yTjZ1UDh7snh8Vz6AglqGuYSMvoqUlmuUyJLUt4/egS7fxKLljT/rmD/r0LDvu7Hv2r/zqFj///9X5330AAAAAXRSTlMAQObYZgAAAy9JREFUWMPtVmtjojAQ1CrykMIFiRASCv3/f/JmNsGC1yr49bpIhOjMTjaP3d0umHXW4LLWGXyc2201BzPGsH2VYBwJ9kqc3UxgjfdshMGZ7QpGGBrPY80LCqxzGEDXIhL2BQJEb4R623Vd24JkuwLoZxy7rod13XoghIvrkQpGLoSRQ0E/b7vCsyCtHwBb6mCvk8410Z/cYfyESzRkRKB5TkB3dA2Gfuh7YbDiXFieB5ODpuv+820Y3j5771piYqDErJk+i8APk3X2FhMzrllQ3H0B//ExYBDdaEfjjAjAb88VWNO2nHvh6BlHwC13heOuWLUWClgUHQ7Tu64ZGWeLYLd+reHjB4LDIYq+CGruKVcUKWxJ0LffEqTpUsGlJYPgwfBcAf61UHDBhsIoviP4R0GttcrKKsuyoqhh+BMEIJjtpfgyJf3ym7QzgkypLK+qHAxZmmaZVkrXV0znIARqgpO6Zksn9YygzPMS+KoEAZ9AoGp1HYgHmm9aN7pp0PqGrzOCilDgq1yYKl1QgroSXyvcjZbrsrAZQU44WKAkT3EDIwhiQSAu4brpe3/Q0Pr5TCRJAullnuEhOZ8TaCZANRgpWeQZPX6nkIKLdkZwBig5C1gMIDolqGY88K1IEfZa7zfeXAFR74JNTnF84iw0ShcEIR6YZLw9IiAoCeA4SeL9fn9k/HWh1REv4OBVTAQYxJ0CgAI44Y1JKI5E7o9HPvMbtr/hoWFBEBP1ziCQJY4xhYpLhVdYf4rLb9rtnmFGEJ1OMccfn04RniNNXPYHlsniU2EJ30JwPwu/9vC4Hn3CYdZ/iYHZQRLPa/DdmsT6WMCyULvSpuPgukrB7zL43w3ZbJFsndbbDpH7gsNZ3fZbCNK7dD/ajQpIMFcw6g0KmOazqvTpXk7U2rqpOLCrCZBsmW6hBEczCKRAWNYFDwjykvlarMxmlcGyLvjJfJmAEZTCkN/XBeFACMfDDwRl5csOWigIQnmwQsFdvRCHgiAkphUEkua+6oXEJ9PJ1iggalYvbCaQVD+rF251+GoFs3qBJgHcEoN5vUCT0qyfkvsKglAvnKd6QSqCBwr+Ak0igZxltPjNAAAAAElFTkSuQmCC');
            }

            // make layer button work
            document.querySelector("#layer-btn").onclick = toggleLayers;

            const captureSkin = () => {
                var a = document.createElement("a");
                a.href = skinViewer.canvas.toDataURL();
                a.setAttribute("download", "body");
                a.click();
            }

            const downloadSkin = () => {
                var a = document.createElement("a");
                a.href = skinViewer.skinCanvas.toDataURL();
                a.setAttribute("download", "skin");
                a.click();
            }

            auto.onclick = () => model = "auto-detect";
            classic.onclick = () => model = "default";
            slim.onclick = () => model = "slim";

            capture.onclick = captureSkin;
            download.onclick = downloadSkin;

            var skinValue = "";

            skin.onchange = () => skinValue = skin.value;

            uploadskin.onclick = () => uploadskin.value = '';

            uploadskin.onchange = () => {
                const skinFile = document.querySelector("#uploadskin").files[0];
                const skinReader = new FileReader();

                skinReader.addEventListener(
                    "load",
                    () => {
                        skinValue = skinReader.result;
                    },
                    false,
                );

                if (skinFile) {
                    skinReader.readAsDataURL(skinFile)
                }
            }

            apply.onclick = async () => {
                const isNameMCID = /^[a-f0-9]{16}$/i;
                try {
                    await skinViewer.loadCape(currentCape);
                } catch {
                    alert("The cape you uploaded is invalid.");
                }

                if (isNameMCID.test(skinValue)) {
                    skinViewer.loadSkin("https://cors.faav.top/namemc/texture/" + encodeURIComponent(skinValue), {
                        model
                    });
                } else if (skinValue.startsWith("data:")) {
                    try {
                        await skinViewer.loadSkin(skinValue, {
                            model
                        });
                    } catch {
                        alert("The skin you uploaded is invalid.");
                    }
                } else if (skinValue.length > 0) {
                    if (UUIDRegex.test(skinValue)) {
                        skinViewer.loadSkin(await getSkinFromId(skinValue), {
                            model
                        });
                    } else {
                        const nameAPI = await fetch("https://api.gapple.pw/cors/username/" + encodeURIComponent(skinValue));
                        if (nameAPI.status == 200) {
                            const nameJSON = await nameAPI.json();

                            skinViewer.loadSkin(await getSkinFromId(nameJSON.id), {
                                model
                            });
                        }
                    }
                } else {
                    skinViewer.loadSkin(skinViewer.skinCanvas.toDataURL(), {
                        model
                    });
                }

            }

            none.onchange = () => {
                if (none.checked) {
                    currentCape = null;
                    capemenu.style.display = 'none';
                }
            }

            optifine.onchange = () => {
                if (optifine.checked) {
                    capemenu.innerHTML = `<hr class="nmce-separator">
            <label class="col-4 col-form-label" for="optifinecape"><strong>OptiFine Cape:</strong></label>
            <div class="form-group" id="optifinecape">
              <div>
                <input type="radio" id="stealopti" name="ofRadio" checked>
                <label for="stealopti">Steal a user's OptiFine cape design</label>
              </div>
              <div>
                <input type="radio" id="ofdesign" name="ofRadio">
                <label for="ofdesign">Edit "OF" design</label>
              </div>
              <div>
                <input type="radio" id="banner" name="ofRadio">
                <label for="banner">Edit OptiFine banner</label>
              </div>
            </div>
            <br>
            <div class="form-group" id="optimenus" style="display:unset;"><label for="opticapestealuser">Steal the OptiFine Cape design
                    from:</label><input type="text" class="form-control input-dark" id="opticapestealuser"
                    placeholder="Username with cape" required><small class="form-text text-muted">Note: OptiFine Cape
                    usernames are case sensitive!</small>
            </div>`;

                    let opticapestealuser = capemenu.querySelector('#opticapestealuser');
                    const optimenus = capemenu.querySelector('#optimenus');
                    const stealopti = capemenu.querySelector('#stealopti');
                    const ofdesign = capemenu.querySelector('#ofdesign');
                    const banner = capemenu.querySelector('#banner');
                    opticapestealuser.onchange = () => {
                        if (opticapestealuser.value.length > 0) {
                            currentCape = "https://cors.faav.top/optifine/stealCape?username=" + opticapestealuser.value;
                        } else {
                            currentCape = null;
                        }
                    }

                    capemenu.style.display = 'unset';

                    stealopti.onchange = () => {
                        if (stealopti.checked) {
                            currentOptifineMode = "steal";
                            optimenus.innerHTML = `<label for="opticapestealuser">Steal the OptiFine Cape design
                        from:</label><input type="text" class="form-control input-dark" id="opticapestealuser"
                        placeholder="Username with cape" required><small class="form-text text-muted">Note: OptiFine Cape
                        usernames are case sensitive!</small>`;

                            opticapestealuser = optimenus.querySelector('#opticapestealuser');
                            opticapestealuser.onchange = () => {
                                if (opticapestealuser.value.length > 0) {
                                    currentCape = "https://cors.faav.top/optifine/stealCape?username=" + encodeURIComponent(opticapestealuser.value);
                                } else {
                                    currentCape = null;
                                }
                            }
                        }
                    }

                    ofdesign.onchange = () => {
                        if (ofdesign.checked) {
                            currentOptifineMode = "of";
                            optimenus.innerHTML = `<div class="form-inline skinforminline"> <label for="ofcapetop">Top: </label> <input id="ofcapetop" minlength="1"
                        maxlength="16" name="skin" placeholder="Top color" type="text" class="form-control" style="width: 150px;"
                        data-jscolor required></div>
                     <div class="form-inline skinforminline"> <label for="ofcapebottom">Bottom: </label> <input id="ofcapebottom"
                        minlength="1" maxlength="16" name="skin" placeholder="Bottom color" type="text" class="form-control"
                        style="width: 150px;" data-jscolor required></div>
                     <div class="form-inline skinforminline"> <label for="oftext">Text: </label> <input id="oftext" minlength="1"
                        maxlength="16" name="skin" placeholder="Text color" type="text" class="form-control" style="width: 150px;"
                        data-jscolor required></div>
                     <div class="form-inline skinforminline"> <label for="ofshadow">Shadow: </label> <input id="ofshadow" minlength="1"
                        maxlength="16" name="skin" placeholder="Top color" type="text" class="form-control" style="width: 150px;"
                        data-jscolor required></div>`
                        }

                        ofCapeTop = new JSColor('#ofcapetop', {
                            format: 'hex',
                            onChange: () => currentCape = `https://cors.faav.top/optifine/showCape?colTop=${ofCapeTop.toHEXString().replace('#', '')}&colBottom=${ofCapeBottom.toHEXString().replace('#', '')}&colText=${ofText.toHEXString().replace('#', '')}&colShadow=${ofShadow.toHEXString().replace('#', '')}`
                        });
                        ofCapeBottom = new JSColor('#ofcapebottom', {
                            format: 'hex',
                            onChange: () => currentCape = `https://cors.faav.top/optifine/showCape?colTop=${ofCapeTop.toHEXString().replace('#', '')}&colBottom=${ofCapeBottom.toHEXString().replace('#', '')}&colText=${ofText.toHEXString().replace('#', '')}&colShadow=${ofShadow.toHEXString().replace('#', '')}`
                        });
                        ofText = new JSColor('#oftext', {
                            format: 'hex',
                            onChange: () => currentCape = `https://cors.faav.top/optifine/showCape?colTop=${ofCapeTop.toHEXString().replace('#', '')}&colBottom=${ofCapeBottom.toHEXString().replace('#', '')}&colText=${ofText.toHEXString().replace('#', '')}&colShadow=${ofShadow.toHEXString().replace('#', '')}`
                        });
                        ofShadow = new JSColor('#ofshadow', {
                            format: 'hex',
                            onChange: () => currentCape = `https://cors.faav.top/optifine/showCape?colTop=${ofCapeTop.toHEXString().replace('#', '')}&colBottom=${ofCapeBottom.toHEXString().replace('#', '')}&colText=${ofText.toHEXString().replace('#', '')}&colShadow=${ofShadow.toHEXString().replace('#', '')}`
                        });

                        jscolor.presets.default.format = 'hex';
                        jscolor.presets.default.alpha = false;
                        jscolor.init();

                        currentCape = `https://cors.faav.top/optifine/showCape?colTop=${ofCapeTop.toHEXString().replace('#', '')}&colBottom=${ofCapeBottom.toHEXString().replace('#', '')}&colText=${ofText.toHEXString().replace('#', '')}&colShadow=${ofShadow.toHEXString().replace('#', '')}`
                    }

                    banner.onchange = () => {
                        if (banner.checked) {
                            currentOptifineMode = "banner";
                            optimenus.innerHTML = `<div class="form-inline skinforminline"> <label for="optibanner">Banner: </label> <input id="optibanner" minlength="1"
                        maxlength="128" name="skin" placeholder="Banner pattern" type="text" class="form-control input-dark"
                        style="width: 150px;" required></div>
                <div class="form-inline skinforminline"> <label for="ofbannertop">Top: </label> <input id="ofbannertop" minlength="1"
                        maxlength="16" name="skin" placeholder="Top color" type="text" class="form-control input-dark jscolor"
                        style="width: 150px; background-image: linear-gradient(to right, rgb(255, 255, 255) 0%, rgb(255, 255, 255) 30px, rgba(0, 0, 0, 0) 31px, rgba(0, 0, 0, 0) 100%), url(&quot;data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAYAAAB3AH1ZAAAAAXNSR0IArs4c6QAAAhdJREFUSEt9VduRwyAMFC1BB04lZ2aSluwCkpRgpwh8JXGjF0jYOT4S7JFgtbuSw7qsFQIAVOAVcBOgQqVtOX75dcCQSnEYzi8BYowYqY+c1yOgHEXO9jE5z7Dtn3dY11Wv1mPd/1EOeqbL3WLUMSYBx8AYfl8F87ESSdeYPM+wI4BlXehsRF0lU0igHAbwHWOKkehpF9MGLwyEpJRi4NAtFIsM7Nv+DuuyVCqBy2wS6J1EoV1SglYSU2TKTemWBQuAcuRnzj/wIQAoQRXlDHK9kyj8j4GUTtJZNsph87vZcs6w7RsCWAy/hkphBBmgCgPhNH7lw5IFgIUEa0GWwHlcyslzA2BN2D2svVAKdoG7mTQPxBoIAOsRa0H1gIXALiUAGzFw7oKuYQWW4PtKMYntR/9zzlHKhYBBTLi9w/1+b+UxTo9WKb46HjnQNm0QbS9WYYi088xM0wTP51MBtLlyQts1thB0jwyJRCeS2DfE0LgqwHRDAK93eAgDrCgbqLZBYEzmGh1P5FK7RDrp0Ijab8gATkqerX1EVZimmzDwQAlag56YdC6/sIIfNOeAb/kowctJMGinVjgf4CcOt6n5lLRZx2B8vuQ2CdADyMDQZdYRMSWZ7dcuRwmYfBXRj62e79nxJlSDXgC5NqEcVgGOY2izgck2qgd1jAQP+VQNw0ISGoCRAHl2k46NLybsEowmxOebeOAPjHk/jG5K1qQAAAAASUVORK5CYII=&quot;) !important; background-position: left top, left top !important; background-size: auto, 32px 16px !important; background-repeat: repeat-y, repeat-y !important; background-origin: padding-box, padding-box !important; padding-left: 40px !important;"
                        data-jscolor required autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
                        data-current-color="#FFFFFF"></div>
                <div class="form-inline skinforminline"> <label for="ofbannerbottom">Bottom: </label> <input id="ofbannerbottom"
                        minlength="1" maxlength="16" name="skin" placeholder="Bottom color" type="text"
                        class="form-control input-dark jscolor"
                        style="width: 150px; background-image: linear-gradient(to right, rgb(255, 255, 255) 0%, rgb(255, 255, 255) 30px, rgba(0, 0, 0, 0) 31px, rgba(0, 0, 0, 0) 100%), url(&quot;data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAYAAAB3AH1ZAAAAAXNSR0IArs4c6QAAAhdJREFUSEt9VduRwyAMFC1BB04lZ2aSluwCkpRgpwh8JXGjF0jYOT4S7JFgtbuSw7qsFQIAVOAVcBOgQqVtOX75dcCQSnEYzi8BYowYqY+c1yOgHEXO9jE5z7Dtn3dY11Wv1mPd/1EOeqbL3WLUMSYBx8AYfl8F87ESSdeYPM+wI4BlXehsRF0lU0igHAbwHWOKkehpF9MGLwyEpJRi4NAtFIsM7Nv+DuuyVCqBy2wS6J1EoV1SglYSU2TKTemWBQuAcuRnzj/wIQAoQRXlDHK9kyj8j4GUTtJZNsph87vZcs6w7RsCWAy/hkphBBmgCgPhNH7lw5IFgIUEa0GWwHlcyslzA2BN2D2svVAKdoG7mTQPxBoIAOsRa0H1gIXALiUAGzFw7oKuYQWW4PtKMYntR/9zzlHKhYBBTLi9w/1+b+UxTo9WKb46HjnQNm0QbS9WYYi088xM0wTP51MBtLlyQts1thB0jwyJRCeS2DfE0LgqwHRDAK93eAgDrCgbqLZBYEzmGh1P5FK7RDrp0Ijab8gATkqerX1EVZimmzDwQAlag56YdC6/sIIfNOeAb/kowctJMGinVjgf4CcOt6n5lLRZx2B8vuQ2CdADyMDQZdYRMSWZ7dcuRwmYfBXRj62e79nxJlSDXgC5NqEcVgGOY2izgck2qgd1jAQP+VQNw0ISGoCRAHl2k46NLybsEowmxOebeOAPjHk/jG5K1qQAAAAASUVORK5CYII=&quot;) !important; background-position: left top, left top !important; background-size: auto, 32px 16px !important; background-repeat: repeat-y, repeat-y !important; background-origin: padding-box, padding-box !important; padding-left: 40px !important;"
                        data-jscolor required autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
                        data-current-color="#FFFFFF"></div>`

                            ofBannerTop = new JSColor('#ofbannertop', {
                                format: 'hex',
                                onChange: () => currentCape = `https://api.mcuserna.me/cors/optifinenet/showBanner?format=${document.getElementById('optibanner').value}&colTop=${ofBannerTop.toHEXString().replace('#', '')}&colBottom=${ofBannerBottom.toHEXString().replace('#', '')}&valign=m`
                            });
                            ofBannerBottom = new JSColor('#ofbannerbottom', {
                                format: 'hex',
                                onChange: () => currentCape = `https://api.mcuserna.me/cors/optifinenet/showBanner?format=${document.getElementById('optibanner').value}&colTop=${ofBannerTop.toHEXString().replace('#', '')}&colBottom=${ofBannerBottom.toHEXString().replace('#', '')}&valign=m`
                            });

                            jscolor.presets.default.format = 'hex';
                            jscolor.presets.default.alpha = false;
                            jscolor.init();

                            document.getElementById('optibanner').onchange = () => {
                                currentCape = `https://api.mcuserna.me/cors/optifinenet/showBanner?format=${document.getElementById('optibanner').value}&colTop=${ofBannerTop.toHEXString().replace('#', '')}&colBottom=${ofBannerBottom.toHEXString().replace('#', '')}&valign=m`
                            }

                            currentCape = `https://api.mcuserna.me/cors/optifinenet/showBanner?format=${document.getElementById('optibanner').value}&colTop=${ofBannerTop.toHEXString().replace('#', '')}&colBottom=${ofBannerBottom.toHEXString().replace('#', '')}&valign=m`
                        }
                    }
                }
            }

            upload.onchange = () => {
                if (upload.checked) {
                    capemenu.innerHTML = `<label class="col-4 col-form-label" for="uploadcape"><strong>Upload Cape:</strong></label>
                <div class="form-group">
                    <div class="input-group">
                        <input class="form-control" id="uploadcape" name="uploadcape" type="file" accept="image/*">
                      </div>
            </div>`;

                    capemenu.style.display = 'unset';

                    const uploadcape = capemenu.querySelector('#uploadcape');
                    uploadcape.onclick = () => uploadcape.value = '';

                    uploadcape.onchange = () => {
                        const capeFile = document.querySelector("#uploadcape").files[0];
                        const capeReader = new FileReader();

                        capeReader.addEventListener(
                            "load",
                            () => {
                                currentCape = capeReader.result;
                            },
                            false,
                        );

                        if (capeFile) {
                            capeReader.readAsDataURL(capeFile)
                        }
                    }
                }
            }

            // apply skin
            if (skinParam) {
                skinViewer.loadSkin(`https://cors.faav.top/namemc/texture/${encodeURIComponent(skinParam)}`, {
                    model: modelParam
                });
                document.getElementById("skin").value = skinParam;
            }

            window.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    e.target.blur();
                    apply.click();
                    e.target.focus();
                }
            });

            waitForSupabase((supabase_data) => {
                // load official capes
                vanilla.onchange = () => {
                    if (vanilla.checked) {
                        const dictionary = getOfficialCapes(supabase_data);
                        capemenu.innerHTML = `
                    <label class="col-4 col-form-label" for="officialcapes"><strong>Official Capes:</strong></label>
                    <div class="col">
                        <select class="form-select" id="officialcapes" name="officialcapes">
                            ${officialCapesCategoryOrder.map(key => {
                            const categoryName = key
                            const capes = dictionary[key]
                            var optGroupEl = document.createElement("optgroup");
                            optGroupEl.label = categoryName;
                            optGroupEl.innerHTML = capes.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(c => {
                                var optionEl = document.createElement("option");
                                optionEl.value = c.render_texture ?? c.id;
                                optionEl.textContent = c.name;
                                optionEl.id = c.id;

                                return optionEl.outerHTML;
                            }).join("")

                            return optGroupEl.outerHTML;
                        }).join("")}
                        </select>
                    </div>
                `;

                        currentCape = "https://textures.minecraft.net/texture/" + document.querySelector("#officialcapes option:checked").value;

                        capemenu.style.display = 'unset';

                        const officialcapes = capemenu.querySelector('#officialcapes');
                        officialcapes.onchange = () => {
                            if (officialcapes.value && officialcapes.value.length > 0) {
                                currentCape = "https://textures.minecraft.net/texture/" + document.querySelector("#officialcapes option:checked").value;
                            }
                        }
                    }
                }

                // load official cape if a url param is present
                if (capeParam && !nmceCapeParam) {
                    skinViewer.loadCape(`https://cors.faav.top/namemc/texture/${encodeURIComponent(capeParam)}`);
                    document.querySelector("#vanilla").checked = true;
                    document.querySelector("#vanilla").onchange();
                    const optionEl = document.getElementById(capeParam);
                    if (optionEl) optionEl.selected = true;
                    else {
                        document.querySelector("#optifine").checked = true;
                        document.querySelector("#optifine").onchange();

                        if (nameParam) document.querySelector("#opticapestealuser").value = nameParam;
                        document.querySelector("#opticapestealuser").onchange();
                    }
                    document.querySelector("#officialcapes")?.onchange?.();
                    fixPauseBtn();
                }

                // load special capes
                special.disabled = false;
                special.onchange = () => {
                    if (special.checked) {
                        const dictionary = getSpecialCapes(supabase_data);
                        capemenu.innerHTML = `
                    <label class="col-4 col-form-label" for="specialcapes"><strong>Third-Party:</strong></label>
                    <div class="col">
                        <select class="form-select" id="specialcapes" name="specialcapes">
                            ${Object.keys(dictionary).map(key => {
                            const categoryName = key
                            const capes = dictionary[key]
                            var optGroupEl = document.createElement("optgroup");
                            optGroupEl.label = categoryName;
                            optGroupEl.innerHTML = capes.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(c => {
                                var optionEl = document.createElement("option");
                                optionEl.value = c.image_src;
                                optionEl.textContent = c.name;
                                optionEl.id = c.id;

                                return optionEl.outerHTML;
                            }).join("")

                            return optGroupEl.outerHTML;
                        }).join("")}
                        </select>
                    </div>
                `;

                        currentCape = document.querySelector("#specialcapes").value;

                        capemenu.style.display = 'unset';

                        const specialcapes = capemenu.querySelector('#specialcapes');
                        specialcapes.onchange = () => {
                            if (specialcapes.value && specialcapes.value.length > 0) {
                                currentCape = document.querySelector("#specialcapes option:checked").value;
                            }
                        }
                    }
                }

                // apply special cape if a url param is present
                if (nmceCapeParam) {
                    const cape = supabase_data.capes.find(cape => cape.id == capeParam);
                    if (cape) {
                        skinViewer.loadCape(cape.image_src);
                        special.checked = true;
                        special.onchange();
                        document.getElementById(capeParam).selected = true;
                        currentCape = document.querySelector("#specialcapes").value;
                        fixPauseBtn();
                    }
                }
            });
        });
    });
})();
