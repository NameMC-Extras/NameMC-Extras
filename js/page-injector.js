(async () => {
    if (!document.contentType.startsWith('text/html')) return;
    if (window.location.hostname === 'store.namemc.com') return;

    const root = document.documentElement;
    const copyButtonSelector = '.copy-button[data-clipboard-text], #uuid-copy-button';

    // Start watching before the first await so dynamically inserted copy buttons
    // are converted in the same mutation cycle, before their text is painted.
    const replaceCopyButton = (copyButton) => {
        if (!copyButton || copyButton.querySelector('.fa-copy')) return;
        copyButton.dataset.nmceCopyIcon = 'true';

        const icon = document.createElement('i');
        icon.className = 'far fa-fw fa-copy';
        copyButton.replaceChildren(icon);
        copyButton.classList.add('color-inherit');
        copyButton.title = 'Copy';
    };

    const processCopyButtons = (node = document) => {
        if (node.nodeType === Node.ELEMENT_NODE && node.matches(copyButtonSelector)) {
            replaceCopyButton(node);
        }
        node.querySelectorAll?.(copyButtonSelector).forEach(replaceCopyButton);
    };

    processCopyButtons();
    const copyButtonObserver = new MutationObserver(mutations => {
        mutations.forEach(mutation => {
            processCopyButtons(mutation.target);
            mutation.addedNodes.forEach(processCopyButtons);
        });
    });
    copyButtonObserver.observe(root, { childList: true, characterData: true, subtree: true });

    await superStorage._ready;

    // bypass anti ad blocker
    if (superStorage.getItem("disableAdBlock") !== "true") {
    var iframeEl = document.createElement("iframe");
    iframeEl.width = 0;
    iframeEl.height = 0;
    iframeEl.style.display = "none";
    iframeEl.srcdoc = `<script>
const patch = (win) => {
    try {
        win.confirm = () => {};
    } catch {}
};

patch(window.top);

const patchIframe = (iframe) => {
    try {
        patch(iframe.contentWindow);
    } catch {}
};

const onIframeLoad = (e) => patchIframe(e.target);

// Patch existing iframes
const iframes = window.top.document.getElementsByTagName("iframe");
for (let i = 0; i < iframes.length; i++) {
    const iframe = iframes[i];
    patchIframe(iframe);
    iframe.addEventListener("load", onIframeLoad);
}

// Watch for new iframes
const observer = new MutationObserver(mutations => {
    for (const m of mutations) {
        for (const node of m.addedNodes) {
            if (node.nodeType !== 1) continue;

            if (node.tagName === "IFRAME") {
                patchIframe(node);
                node.addEventListener("load", onIframeLoad);
                continue;
            }

            const frames = node.getElementsByTagName?.("iframe");
            if (!frames) continue;

            for (let i = 0; i < frames.length; i++) {
                const f = frames[i];
                patchIframe(f);
                f.addEventListener("load", onIframeLoad);
            }
        }
    }
});

observer.observe(window.top.document.documentElement, {
    childList: true,
    subtree: true
});
</script>`;

    document.documentElement.append(iframeEl);
    }

    let currentUrl = location.href;

    let cleanUrl = currentUrl.replace(/\/+$/, '');

    if (currentUrl !== cleanUrl && currentUrl !== location.origin + '/') location.href = cleanUrl;

    // Shared state
    const __wfs_listeners = [];
    let __wfs_observer = null;

    function waitForSelector(
        selector,
        callback,
        { root = document, timeout = 10000, once = true } = {}
    ) {
        return new Promise((resolve, reject) => {
            const searchRoot = root.documentElement || root;

            // Immediate check
            const existing = searchRoot.querySelector(selector);
            if (existing) {
                callback?.(existing);
                return resolve(existing);
            }

            const listener = {
                selector,
                callback,
                resolve,
                reject,
                once,
                root: searchRoot
            };

            __wfs_listeners.push(listener);

            // Setup timeout (optional)
            if (timeout) {
                const armTimeout = () => {
                    if (__wfs_listeners.indexOf(listener) === -1) return; // already resolved
                    listener.timer = setTimeout(() => {
                        removeListener(listener);
                        resolve(null);
                    }, timeout);
                };
                if (document.readyState === 'complete') armTimeout();
                else window.addEventListener('load', armTimeout, { once: true });
            }

            // Start shared observer if not running
            if (!__wfs_observer) {
                __wfs_observer = new MutationObserver(handleMutations);
                __wfs_observer.observe(document.documentElement, {
                    childList: true,
                    subtree: true
                });
            }
        });
    }

    // Re-scan the full selector from each listener's root on any DOM change. Checking
    // only the added node misses selectors with ancestor / :has() / :nth-child context
    // (the target is inserted inside a chunk where node.querySelector can't see the
    // selector's leading ancestor), which is what made the settings cog and other
    // injected UI intermittently fail to appear until a refresh.
    function handleMutations() {
        for (let i = __wfs_listeners.length - 1; i >= 0; i--) {
            const listener = __wfs_listeners[i];
            const match = listener.root.querySelector(listener.selector);
            if (!match) continue;

            if (listener.once) removeListener(listener);
            try { listener.callback?.(match); } catch (e) { console.error(e); }
            listener.resolve(match);
        }
    }

    function removeListener(listener) {
        clearTimeout(listener.timer);
        const index = __wfs_listeners.indexOf(listener);
        if (index !== -1) __wfs_listeners.splice(index, 1);

        // Auto-stop observer if nothing listening
        if (__wfs_listeners.length === 0 && __wfs_observer) {
            __wfs_observer.disconnect();
            __wfs_observer = null;
        }
    }

    const waitForHtmlDataTheme = (callback, { timeout = 10000 } = {}) => {
        return new Promise((resolve) => {
            const html = document.documentElement;

            // Fast path
            const theme = html.getAttribute("data-bs-theme");
            if (theme !== null) {
                callback?.(html);
                return resolve(html);
            }

            let done = false;
            let timer = null;

            const observer = new MutationObserver(mutations => {
                for (let i = 0; i < mutations.length; i++) {
                    const mutation = mutations[i];
                    if (mutation.type === "attributes" && mutation.target.getAttribute("data-bs-theme") !== null) {
                        done = true;
                        observer.disconnect();
                        clearTimeout(timer);
                        callback?.(html);
                        return resolve(html);
                    }
                }
            });

            observer.observe(html, {
                attributes: true,
                attributeFilter: ["data-bs-theme"]
            });

            // Only arm the grace timeout after the page has loaded; resolve(null)
            // (not reject) so a slow load never throws or breaks the settings button.
            const armTimeout = () => {
                if (done || !timeout) return;
                timer = setTimeout(() => {
                    observer.disconnect();
                    resolve(null);
                }, timeout);
            };
            if (document.readyState === 'complete') armTimeout();
            else window.addEventListener('load', armTimeout, { once: true });
        });
    };

    await superStorage._ready;

    var theme = localStorage.getItem("theme");
    var customThemeOn = superStorage.getItem("customTheme") === "true";
    var customBg = superStorage.getItem("customBg") || (theme == "dark" ? "#12161A" : "#EEF0F2");
    var customText = superStorage.getItem("customText") || (theme == "dark" ? "#dee2e6" : "#212529");
    var customLink = superStorage.getItem("customLink") || (theme == "dark" ? "#7ba7ce" : "#236dad");
    var customBtn = superStorage.getItem("customBtn") || "#236dad";
    var customBase = superStorage.getItem("customBase") || (theme == "dark" ? "dark" : "light");
    var customFont = superStorage.getItem("customFont") || "";
    var customFontSize = superStorage.getItem("customFontSize") || "100";
    var customFontCode = superStorage.getItem("customFontCode") === "true";
    var disableAdBlock = superStorage.getItem("disableAdBlock") === "true";
    var customCss = superStorage.getItem("customCss") || "";
    var hideHeadCmd2 = superStorage.getItem("hideHeadCmd2") === "false";
    var hideDegreesOfSep2 = superStorage.getItem("hideDegreesOfSep2") === "false";
    var hideBadges2 = superStorage.getItem("hideBadges2") === "false";
    var pinned = superStorage.getItem("pinned") === "true";
    var hideSkinTester = superStorage.getItem("hideSkinTester") === "false";

    var bedrockCapes = superStorage.getItem("bedrockCapes") === "true";
    var mccCapes = superStorage.getItem("mccCapes") == "true"
    var linksTextArea = superStorage.getItem("linksTextArea") ?? `[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})`;
    var hideCreatedAt = superStorage.getItem("hideCreatedAt") === "false";
    var hideElytra = (superStorage.getItem("hideElytra") ?? "true") === "false";
    var hideLayers = superStorage.getItem("hideLayers") === "false";
    var hideSkinStealer = superStorage.getItem("hideSkinStealer") === "false";
    var hideServers = superStorage.getItem("hideServers") === "false";
    var hideFollowing = superStorage.getItem("hideFollowing") === "false";
    var hideOptifine = superStorage.getItem("hideOptifine") === "false";
    var hideLocatorBar = superStorage.getItem("hideLocatorBar") === "false";
    var createdAtNotFound = superStorage.getItem("createdAtNotFound") === "true";

    // Function to inject user-data-utils and check for pinned users
    const checkPinnedUsers = () => {
        return new Promise((resolve) => {
            // Inject user-data-utils script
            var inject = document.createElement('script');
            inject.src = chrome.runtime.getURL('js/user-data-utils.js');
            inject.onload = function () {
                this.remove();

                // Wait for UserDataUtils to be available
                const waitForUserDataUtils = () => {
                    if (window.UserDataUtils) {
                        const userDataUtils = new UserDataUtils();
                        const pinnedUsers = userDataUtils.getPinnedUsers();
                        resolve(pinnedUsers.length > 0);
                    } else {
                        setTimeout(waitForUserDataUtils, 50);
                    }
                };
                waitForUserDataUtils();
            };
            inject.onerror = function () {
                this.remove();
                resolve(false); // Default to false if script fails to load
            };
            (document.head || root).appendChild(inject);
        });
    };

    function hexToRgb(hex) {
        var result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16)
        } : null;
    }

    // Background-derived theme variables (dropdown, tertiary bg, checkered). Shared by
    // setCustomTheme() and the live background-color handler so the logic lives in one place.
    function applyBgVars() {
        var bgRgb = hexToRgb(customBg);
        if (!bgRgb) return;

        // dropdown
        root.style.setProperty("--ne-dropdown", `rgb(${bgRgb["r"] * 1.667}, ${bgRgb["g"] * 1.545}, ${bgRgb["b"] * 1.462})`);

        let multiplier = 1.15;
        let opacity = .5;
        if (customBase === 'dark') {
            multiplier = 1.35;
            opacity = .45;

            if (!(bgRgb["r"] == 0 && bgRgb["g"] == 0 && bgRgb["b"] == 0) && !(bgRgb["r"] == 255 && bgRgb["g"] == 255 && bgRgb["b"] == 255)) {
                root.style.setProperty("--bs-tertiary-bg", `rgb(${bgRgb["r"] * 2.389}, ${bgRgb["g"] * 2.182}, ${bgRgb["b"] * 2.038})`);
                root.style.setProperty("--bs-tertiary-bg-rgb", `${bgRgb["r"] * 2.389}, ${bgRgb["g"] * 2.182}, ${bgRgb["b"] * 2.038}`);
            } else {
                root.style.removeProperty("--bs-tertiary-bg");
                root.style.removeProperty("--bs-tertiary-bg-rgb");
            }
        } else {
            if (!(bgRgb["r"] == 0 && bgRgb["g"] == 0 && bgRgb["b"] == 0) && !(bgRgb["r"] == 255 && bgRgb["g"] == 255 && bgRgb["b"] == 255)) {
                root.style.setProperty("--bs-tertiary-bg", `rgb(${bgRgb["r"] * 1.042}, ${bgRgb["g"] * 1.038}, ${bgRgb["b"] * 1.033})`);
                root.style.setProperty("--bs-tertiary-bg-rgb", `${bgRgb["r"] * 1.042}, ${bgRgb["g"] * 1.038}, ${bgRgb["b"] * 1.033}`);
            } else {
                root.style.removeProperty("--bs-tertiary-bg");
                root.style.removeProperty("--bs-tertiary-bg-rgb");
            }
        }

        // checkered
        root.style.setProperty("--ne-checkered", `rgba(${bgRgb["r"] * multiplier}, ${bgRgb["g"] * multiplier}, ${bgRgb["b"] * multiplier}, ${opacity})`);
    }

    function setCustomTheme() {
        try {
            var linkRgb = hexToRgb(customLink);
            var btnRgb = hexToRgb(customBtn);
            root.style.setProperty("--bs-body-bg", customBg);
            root.style.setProperty("--bs-body-color", customText);
            root.style.setProperty("--ne-link-rgb", `${linkRgb["r"]}, ${linkRgb["g"]}, ${linkRgb["b"]}`);
            root.style.setProperty("--ne-btn-rgb", `${btnRgb["r"]}, ${btnRgb["g"]}, ${btnRgb["b"]}`);
            root.setAttribute("data-bs-theme", customBase);
            root.classList.add("customTheme");
            localStorage.theme = customBase;

            applyBgVars();
        } catch {

        }
    }

    // Scale all site text by adjusting the root font-size (rem-based, so text and
    // spacing scale together, like zoom). 100% = default. An inline style on <html>
    // beats any stylesheet rule, so this needs no !important and no page-world helper.
    function applyFontSize(pct) {
        var n = parseInt(pct, 10);
        if (n && n >= 50 && n <= 200 && n !== 100) root.style.fontSize = n + "%";
        else root.style.removeProperty("font-size");
    }

    if (customThemeOn) setCustomTheme();
    applyFontSize(customFontSize);

    // Font list for the settings dropdown. Ordered by category so the unfiltered list
    // reads sensibly: system fonts (no download), the most-used Google Fonts, full
    // category coverage (sans / serif / mono / display / pixel), and a few pixel faces.
    const FONT_LIST = [
        // System (no download)
        "Arial", "Helvetica", "Verdana", "Tahoma", "Trebuchet MS", "Segoe UI", "Calibri",
        "Georgia", "Times New Roman", "Garamond", "Courier New", "Consolas", "Comic Sans MS", "Impact",
        // Sans-serif (Google, most popular)
        "Roboto", "Open Sans", "Lato", "Montserrat", "Poppins", "Inter", "Nunito", "Raleway",
        "Work Sans", "Rubik", "Ubuntu", "Source Sans 3", "Noto Sans", "DM Sans", "Manrope",
        "Kanit", "Barlow", "Oswald", "Bebas Neue", "Anton",
        // Serif
        "Merriweather", "Playfair Display", "Lora", "PT Serif",
        // Monospace
        "JetBrains Mono", "Fira Code", "Source Code Pro", "Space Mono", "IBM Plex Mono",
        // Display / handwriting / pixel
        "Comfortaa", "Quicksand", "Pacifico", "Dancing Script", "Caveat", "Lobster",
        "Permanent Marker", "Orbitron", "Press Start 2P", "VT323", "Silkscreen"
    ];
    // These render without a download; everything else in FONT_LIST is a Google Font.
    const SYSTEM_FONTS = new Set(["Arial", "Helvetica", "Verdana", "Tahoma", "Trebuchet MS", "Segoe UI", "Calibri", "Georgia", "Times New Roman", "Garamond", "Courier New", "Consolas", "Comic Sans MS", "Impact"]);

    // The custom font is applied by a PAGE-CONTEXT helper (js/font-inject.js).
    // A <link> created in the page's own world is a normal request, so it isn't
    // blocked by ORB the way a content-script-injected one is. The current value and
    // the dropdown's preview-font list are passed via dataset (read same-world, so it
    // works in Firefox — a cross-world CustomEvent detail does not); later font changes
    // propagate over the superstorage-sync event.
    var fontInject = document.createElement('script');
    fontInject.src = chrome.runtime.getURL('js/font-inject.js');
    fontInject.dataset.font = customFont;
    fontInject.dataset.previewFonts = FONT_LIST.filter(f => !SYSTEM_FONTS.has(f)).join(",");
    fontInject.onload = function () { this.remove(); };
    (document.head || root).appendChild(fontInject);

    // Apply the font override rule from the content script. This is just a CSS rule
    // (font-family only, no web-font request) so it doesn't hit ORB — the font FILE is
    // loaded page-side by font-inject.js. NameMC hardcodes font-family on body/headings,
    // so beat those with !important, skipping elements with their own inline font-family.
    // Reads the persistent settings straight from superStorage, like the other options.
    function applyFontOverride() {
        var clean = (customFont || "").replace(/["'<>]/g, "").trim();
        document.getElementById("ne-custom-font-style")?.remove();
        if (!clean) {
            root.style.removeProperty("--bs-body-font-family");
            return;
        }
        var stack = `"${clean}", var(--bs-font-sans-serif, system-ui, sans-serif)`;
        root.style.setProperty("--bs-body-font-family", stack);
        var targets = ["body", "h1", "h2", "h3", "h4", "h5", "h6", ".navbar-brand"];
        if (customFontCode) targets.push("code", "pre", "kbd", "samp", ".mono", ".font-monospace", "#uuid-select", "#uuid-select:focus");
        var sel = targets.map(function (s) { return s + ':not([style*="font-family"])'; }).join(",")+',[style*="monospace"]';
        var style = document.createElement("style");
        style.id = "ne-custom-font-style";
        style.textContent = sel + "{font-family:" + stack + " !important}";
        (document.head || root).appendChild(style);
    }
    applyFontOverride();
    if (hideHeadCmd2) root.style.setProperty("--head-cmd", hideHeadCmd2 ? 'none' : 'flex');
    if (hideServers) root.style.setProperty("--servers", hideServers ? 'none' : 'flex');
    if (hideFollowing) root.style.setProperty("--following", hideFollowing ? 'none' : 'flex');
    if (hideDegreesOfSep2) root.style.setProperty("--degrees-of-sep", hideDegreesOfSep2 ? 'none' : 'flex');
    if (hideOptifine) root.style.setProperty("--optifine", hideOptifine ? 'none' : 'flex');
    if (hideLocatorBar) root.style.setProperty("--locatorbar", hideLocatorBar ? 'none' : 'flex');

    const createSettingsButton = () => {
        const modalHTML = `
            <div class="modal fade" id="settingsModal" tabindex="-1" role="dialog" aria-labelledby="settingsModalLabel" aria-hidden="true">
                <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg" role="document" style="max-width:600px">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h5 class="modal-title" id="settingsModalLabel">NameMC Extras Settings</h5>
                            <button type="button" class="btn" data-bs-dismiss="modal" aria-label="Close">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                        <div class="modal-body">
                            <div class="settings-section mb-4">
                                <h6 class="settings-heading">
                                    <i class="fas fa-palette me-2"></i>Theme Settings
                                </h6>
                                <div class="card">
                                    <div class="card-body">
                                        <label class="form-label mb-2">
                                            <strong>Base Theme:</strong>
                                            <small class="text-muted ms-2">Choose between light, dark, or custom theme</small>
                                        </label>
                                        <div class="btn-group w-100 mb-4" role="group" aria-label="Theme">
                                            <button type="button" class="btn btn-light" data-bs-theme-value="light" id="lightTheme">
                                                <img class="emoji" draggable="false" src="https://s.namemc.com/img/emoji/google/2600-fe0f.svg" alt="☀️">
                                                Light
                                            </button>
                                            <button type="button" class="btn btn-dark" data-bs-theme-value="dark" id="darkTheme">
                                                <img class="emoji" draggable="false" src="https://s.namemc.com/img/emoji/google/1f319.svg" alt=" ">
                                                Dark
                                            </button>
                                            <button type="button" class="btn btn-secondary" id="customTheme">
                                                <img class="emoji" draggable="false" src="https://s.namemc.com/img/emoji/google/1f308.svg" alt=" ">
                                                Custom
                                            </button>
                                        </div>

                                        <div class="custom-theme-section">
                                            <div class="d-flex flex-wrap align-items-end mb-2">
                                                <strong class="me-auto">Custom Theme:</strong>
                                                <div class="btn-group btn-group-sm flex-wrap mt-2 mt-sm-0 clean-control">
                                                    <a class="btn bg-body-tertiary" title="Reset back to base colors" id="resetcustom" href="javascript:void(0)">
                                                        <i class="fas fa-undo-alt"></i> Reset
                                                    </a>
                                                    <a class="btn bg-body-tertiary" title="Export custom theme" id="exportcustom" href="javascript:void(0)">
                                                        <i class="fas fa-upload"></i> Export
                                                    </a>
                                                    <a class="btn bg-body-tertiary" title="Import custom theme" id="importcustom" href="javascript:void(0)">
                                                        <i class="fas fa-download"></i> Import
                                                    </a>
                                                </div>
                                            </div>
                                            <div class="input-group mb-2">
                                                <span class="input-group-text">Base Theme</span>
                                                <select class="form-select" id="selectBase">
                                                    <option value="light">Light</option>
                                                    <option value="dark" ${(customBase == "dark") ? "selected" : ""}>Dark</option>
                                                </select>
                                                <div class="form-text w-100">Select the base theme that custom colors will be built upon</div>
                                            </div>
                                            <div class="input-group mb-2">
                                                <span class="input-group-text">Background</span>
                                                <input type="text" class="form-control" placeholder="#FFFFFF" value="${customBg}" aria-label="Custom Background Color" id="custombgcolor" data-jscolor="{previewPosition:'right'}">
                                                <div class="form-text w-100">Main background color for the website</div>
                                            </div>
                                            <div class="input-group mb-2">
                                                <span class="input-group-text">Text</span>
                                                <input type="text" class="form-control" placeholder="#000000" value="${customText}" aria-label="Custom Text Color" id="customtextcolor" data-jscolor="{previewPosition:'right'}">
                                                <div class="form-text w-100">Primary text color used throughout the site</div>
                                            </div>
                                            <div class="input-group mb-2">
                                                <span class="input-group-text">Links</span>
                                                <input type="text" class="form-control" placeholder="#7ba7ce" value="${customLink}" aria-label="Custom Link Color" id="customlinkcolor" data-jscolor="{previewPosition:'right'}">
                                                <div class="form-text w-100">Color for clickable links and hover states</div>
                                            </div>
                                            <div class="input-group">
                                                <span class="input-group-text">Buttons</span>
                                                <input type="text" class="form-control" placeholder="#236DAD" value="${customBtn}" aria-label="Custom Button Color" id="custombtncolor" data-jscolor="{previewPosition:'right'}">
                                                <div class="form-text w-100">Color for interactive buttons and controls</div>
                                            </div>
                                        </div>
                                        <hr class="my-3">
                                        <div class="input-group">
                                            <span class="input-group-text">Font</span>
                                            <input type="text" class="form-control" placeholder="Default — search fonts…" value="${customFont.replace(/"/g, '&quot;').replace(/</g, '&lt;')}" aria-label="Custom Font" id="customfont" autocomplete="off">
                                        </div>
                                        <div id="customFontMenu" class="dropdown-menu p-1 w-100 border" style="display:none;position:static;max-height:240px;overflow-y:auto;margin-top:.25rem"></div>
                                        <div class="form-text mt-1">Search or type any font. <a href="javascript:void(0)" id="customFontReset">Reset to default</a></div>
                                        <div class="form-check form-switch mt-2">
                                            <input class="form-check-input" type="checkbox" role="switch" id="customfontcode"${customFontCode ? " checked" : ""}>
                                            <label class="form-check-label" for="customfontcode">Override monospace font</label>
                                        </div>
                                        <div class="mt-3">
                                            <label class="form-label mb-1 d-flex justify-content-between align-items-center w-100">
                                                <strong>Font Size</strong>
                                                <span id="customfontsizeval" class="text-muted">${parseInt(customFontSize, 10) || 100}%</span>
                                            </label>
                                            <input type="range" class="form-range" id="customfontsize" min="80" max="150" step="5" value="${parseInt(customFontSize, 10) || 100}">
                                            <div class="form-text">Scales all text. 100% = default.</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="settings-section mb-4">
                                <h6 class="settings-heading">
                                    <i class="fas fa-sliders-h me-2"></i>Interface Elements
                                </h6>
                                <div class="card">
                                    <div class="card-body">
                                        <div class="mb-2">
                                            <label class="form-label"><strong>Skin Viewer Controls:</strong></label>
                                            <div class="btn-group w-100 toggle-group" role="group">
                                                <button type="button" class="btn btn-outline-primary${!hideLayers ? ' active' : ''}" id="hideLayers" data-bs-toggle="tooltip" title="Toggle skin layer visibility controls">
                                                    <i class="fas fa-clone"></i> Layers
                                                </button>
                                                <button type="button" class="btn btn-outline-primary${!hideSkinStealer ? ' active' : ''}" id="hideSkinStealer" data-bs-toggle="tooltip" title="Enable skin download functionality">
                                                    <i class="fas fa-user-secret"></i> Steal Skin
                                                </button>
                                                <button type="button" class="btn btn-outline-primary${!hideElytra ? ' active' : ''}" id="hideElytra" data-bs-toggle="tooltip" title="Show NameMC's native Elytra control">
                                                    <i class="fas fa-dove"></i> Elytra
                                                </button>
                                            </div>
                                        </div>

                                        <div class="mb-2">
                                            <label class="form-label"><strong>Profile Information:</strong></label>
                                            <div class="btn-group w-100 toggle-group" role="group">
                                                <button type="button" class="btn btn-outline-primary${!hideCreatedAt ? ' active' : ''}" id="hideCreatedAt" data-bs-toggle="tooltip" title="Show account creation date">Created At</button>
                                                <button type="button" class="btn btn-outline-primary${!hideBadges2 ? ' active' : ''}" id="hideBadges2" data-bs-toggle="tooltip" title="Display profile badges">Badges</button>
                                                <button type="button" class="btn btn-outline-primary${!hideFollowing ? ' active' : ''}" id="hideFollowing" data-bs-toggle="tooltip" title="Show following/follower information">Follows</button>
                                            </div>
                                        </div>

                                        <div class="mb-2">
                                            <label class="form-label"><strong>Cape Settings:</strong></label>
                                            <div class="btn-group w-100 toggle-group" role="group">
                                                <button type="button" class="btn btn-outline-primary${!hideOptifine ? ' active' : ''}" id="hideOptifine" data-bs-toggle="tooltip" title="Display OptiFine capes">OptiFine</button>
                                                <button type="button" class="btn btn-outline-primary${bedrockCapes ? ' active' : ''}" id="bedrockCapes" data-bs-toggle="tooltip" title="Show Bedrock Edition capes">Bedrock</button>
                                                <button type="button" class="btn btn-outline-primary${mccCapes ? ' active' : ''}" id="mccCapes" data-bs-toggle="tooltip" title="Show MinecraftCapes capes">MinecraftCapes Mod</button>
                                            </div>
                                        </div>

                                        <div class="mb-2">
                                            <label class="form-label"><strong>Additional Features:</strong></label>
                                            <div class="btn-group w-100 toggle-group" role="group">
                                                <button type="button" class="btn btn-outline-primary${!hideServers ? ' active' : ''}" id="hideServers" data-bs-toggle="tooltip" title="Show favorite servers on profile">Favorite Servers</button>
                                                <button type="button" class="btn btn-outline-primary${!hideHeadCmd2 ? ' active' : ''}" id="hideHeadCmd2" data-bs-toggle="tooltip" title="Display head command">Head Command</button>
                                                <button type="button" class="btn btn-outline-primary${!hideDegreesOfSep2 ? ' active' : ''}" id="hideDegreesOfSep2" data-bs-toggle="tooltip" title="Show degree of separation">Degree of Separation</button>
                                                <button type="button" class="btn btn-outline-primary${!hideLocatorBar ? ' active' : ''}" id="hideLocatorBar" data-bs-toggle="tooltip" title="Hide locator bar color">Locator Bar Color</button>
                                            </div>
                                        </div>

                                        <div>
                                            <label class="form-label"><strong>Custom Pages:</strong></label>
                                            <div class="btn-group w-100 toggle-group" role="group">
                                                <button type="button" class="btn btn-outline-primary${pinned ? ' active' : ''}" id="pinned" data-bs-toggle="tooltip" title="Enable pinned users page">Pinned Users</button>
                                                <button type="button" class="btn btn-outline-primary${!hideSkinTester ? ' active' : ''}" id="hideSkinTester" data-bs-toggle="tooltip" title="Enable skin tester">Skin Tester</button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="settings-section mb-4">
                                <h6 class="settings-heading">
                                    <i class="fas fa-link me-2"></i>Quick Links
                                </h6>
                                <div class="card">
                                    <div class="card-body">
                                        <div>
                                            <label for="linksTextArea" class="form-label">
                                                <strong>External Profile Links:</strong>
                                                <small class="text-muted ms-2">Configure links to external Minecraft profile services</small>
                                            </label>
                                            <textarea class="form-control" id="linksTextArea" rows="3" placeholder="[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})">${linksTextArea}</textarea>
                                            <div class="form-text mb-3">Use Markdown format: [Label](URL) with {uuid} and {username} as placeholders</div>
                                            <button style="min-width:6rem" class="btn btn-primary" id="linksTextBtn">Save</button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="settings-section">
                                <button class="btn btn-link settings-heading advanced-settings-toggle w-100 text-start p-0 mb-2 collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#advancedSettings" aria-expanded="false" aria-controls="advancedSettings">
                                    <i class="fas fa-code me-2"></i>Advanced Settings
                                    <i class="fas fa-chevron-down ms-auto advanced-settings-chevron"></i>
                                </button>
                                <div class="collapse" id="advancedSettings">
                                    <div class="card">
                                        <div class="card-body">
                                            <div class="form-check form-switch mb-3">
                                                <input class="form-check-input" type="checkbox" role="switch" id="disableAdBlock"${disableAdBlock ? " checked" : ""}>
                                                <label class="form-check-label" for="disableAdBlock">
                                                    <strong>Disable ad block</strong>
                                                </label>
                                                <div class="form-text">Allow NameMC advertisements to display. You may need to refresh the page for this setting to take effect.</div>
                                            </div>
                                            <div class="form-check form-switch mb-3">
                                                <input class="form-check-input" type="checkbox" role="switch" id="createdAtNotFound"${createdAtNotFound ? " checked" : ""}>
                                                <label class="form-check-label" for="createdAtNotFound">
                                                    <strong>Show "Not Found" for missing Created At</strong>
                                                </label>
                                                <div class="form-text">Show "Not Found" instead of hiding the Created At section when no creation date is available.</div>
                                            </div>
                                            <label for="customCss" class="form-label"><strong>Custom CSS</strong></label>
                                            <textarea class="form-control font-monospace" id="customCss" rows="8" placeholder="/* Add CSS applied to every NameMC page */">${customCss.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</textarea>
                                            <div class="form-text mb-3">Saved CSS is applied after the extension styles and updates across open tabs.</div>
                                            <div class="d-flex gap-2">
                                                <button class="btn btn-primary" id="saveCustomCss">Save CSS</button>
                                                <button class="btn btn-outline-secondary" id="resetCustomCss">Clear</button>
                                                <span class="text-muted small align-self-center" id="customCssStatus" aria-live="polite"></span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        const createSettingsToggle = (name) => {
            var settingEl = document.querySelector(`#${name}`);
            if (typeof superStorage[name] == "undefined") {
                if (name.startsWith('hide')) superStorage[name] = true;
                else superStorage[name] = false;
            }
            settingEl.onclick = () => {
                settingEl.classList.toggle('active');
                superStorage[name] = settingEl.classList.contains('active');
                globalThis[name] = settingEl.classList.contains('active');
            }
        }

        waitForHtmlDataTheme(() => {
            if (document.querySelector(".no-js")) return;

            waitForSelector("[href*=namemc]", () => {
                // inject modal html
                root.insertAdjacentHTML('beforeend', modalHTML);
                const settingsModalEl = document.querySelector("#settingsModal");

                const releaseStaleModalLock = () => {
                    // Never unlock the page underneath another legitimately open modal.
                    if (document.querySelector(".modal.show")) return;

                    document.body?.classList.remove("modal-open");
                    document.body?.style.removeProperty("overflow");
                    document.body?.style.removeProperty("padding-right");
                    root.style.removeProperty("overflow");
                    root.style.removeProperty("padding-right");
                    document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.remove());
                };

                settingsModalEl.addEventListener("hidden.bs.modal", releaseStaleModalLock);
                settingsModalEl.addEventListener("hide.bs.modal", () => {
                    // Bootstrap's fade is normally complete well before this. The
                    // fallback covers a show/hide race where hidden.bs.modal is skipped.
                    setTimeout(releaseStaleModalLock, 500);
                });

                // firefox support
                var customTheme = document.querySelector("#customTheme");
                var lightTheme = document.querySelector("#lightTheme");
                var darkTheme = document.querySelector("#darkTheme");
                var custombgcolor = document.querySelector("#custombgcolor");
                var customtextcolor = document.querySelector("#customtextcolor");
                var customlinkcolor = document.querySelector("#customlinkcolor");
                var custombtncolor = document.querySelector("#custombtncolor");
                var selectBase = document.querySelector("#selectBase");
                var resetcustom = document.querySelector("#resetcustom");
                var exportcustom = document.querySelector("#exportcustom");
                var importcustom = document.querySelector("#importcustom");
                var customfont = document.querySelector("#customfont");
                var customFontMenu = document.querySelector("#customFontMenu");
                var customFontReset = document.querySelector("#customFontReset");
                var customfontsize = document.querySelector("#customfontsize");
                var customfontsizeval = document.querySelector("#customfontsizeval");
                var customfontcode = document.querySelector("#customfontcode");
                var disableAdBlockEl = document.querySelector("#disableAdBlock");
                var createdAtNotFoundEl = document.querySelector("#createdAtNotFound");
                var customCssEl = document.querySelector("#customCss");
                var saveCustomCss = document.querySelector("#saveCustomCss");
                var resetCustomCss = document.querySelector("#resetCustomCss");
                var customCssStatus = document.querySelector("#customCssStatus");

                disableAdBlockEl.onchange = () => {
                    disableAdBlock = disableAdBlockEl.checked;
                    superStorage.disableAdBlock = disableAdBlock;
                };

                createdAtNotFoundEl.onchange = () => {
                    createdAtNotFound = createdAtNotFoundEl.checked;
                    superStorage.createdAtNotFound = createdAtNotFound;
                };

                const persistCustomCss = () => {
                    customCss = customCssEl.value;
                    superStorage.customCss = customCss;
                    customCssStatus.textContent = customCss ? "Saved" : "Cleared";
                    setTimeout(() => { customCssStatus.textContent = ""; }, 1500);
                };
                saveCustomCss.onclick = persistCustomCss;
                resetCustomCss.onclick = () => {
                    customCssEl.value = "";
                    persistCustomCss();
                };
                customCssEl.addEventListener("keydown", (event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") persistCustomCss();
                });

                if (customfont && customFontMenu) {
                    // Preview fonts are loaded by font-inject.js (page world) when this input
                    // is focused (its focusin handler) — done there to dodge ORB, with no
                    // cross-world messaging so it works in Firefox. System fonts need no load.
                    const renderFontMenu = (filter) => {
                        const q = (filter || "").trim().toLowerCase();
                        customFontMenu.replaceChildren();
                        if (!q || "default".includes(q)) {
                            const d = document.createElement("a");
                            d.className = "dropdown-item";
                            d.href = "javascript:void(0)";
                            d.textContent = "Default (site font)";
                            d.dataset.font = "";
                            // Preview the real site default, not the current custom font it
                            // would otherwise inherit from the (overridden) body.
                            d.style.fontFamily = "Roboto, system-ui, sans-serif";
                            customFontMenu.appendChild(d);
                        }
                        FONT_LIST.filter(f => !q || f.toLowerCase().includes(q)).forEach(f => {
                            const a = document.createElement("a");
                            a.className = "dropdown-item text-truncate";
                            a.href = "javascript:void(0)";
                            a.textContent = f;
                            a.style.fontFamily = `"${f}", sans-serif`; // preview in its own font
                            a.dataset.font = f;
                            customFontMenu.appendChild(a);
                        });
                        if (!customFontMenu.children.length) {
                            const none = document.createElement("span");
                            none.className = "dropdown-item-text text-muted small";
                            none.textContent = filter ? `Press Enter to use "${filter}"` : "No fonts";
                            customFontMenu.appendChild(none);
                        }
                    };

                    const openFontMenu = () => {
                        renderFontMenu(customfont.value);
                        customFontMenu.style.display = "block";
                    };
                    const closeFontMenu = () => { customFontMenu.style.display = "none"; };
                    const chooseFont = (val) => {
                        customfont.value = val;
                        superStorage.customFont = val;                // persist (used on next load)
                        customFont = val;
                        applyFontOverride();                           // update the override rule (this world)
                        root.setAttribute("data-ne-font", val);        // signal font-inject.js to load the font file
                        closeFontMenu();
                    };

                    customfont.addEventListener("focus", openFontMenu);
                    customfont.addEventListener("input", () => { customFontMenu.style.display = "block"; renderFontMenu(customfont.value); });
                    customfont.addEventListener("keydown", (e) => {
                        if (e.key === "Enter") { e.preventDefault(); chooseFont(customfont.value.trim()); }
                        else if (e.key === "Escape") closeFontMenu();
                    });
                    customFontMenu.addEventListener("mousedown", (e) => {
                        const item = e.target.closest("[data-font]");
                        if (!item) return;
                        e.preventDefault(); // choose before the input blurs
                        chooseFont(item.dataset.font);
                    });
                    document.addEventListener("mousedown", (e) => {
                        if (customfont !== e.target && !customFontMenu.contains(e.target)) closeFontMenu();
                    });
                }

                if (customFontReset) {
                    customFontReset.onclick = () => {
                        customfont.value = "";
                        superStorage.customFont = "";
                        customFont = "";
                        applyFontOverride();
                        root.setAttribute("data-ne-font", "");
                    }
                }

                if (customfontcode) {
                    customfontcode.onchange = () => {
                        superStorage.customFontCode = customfontcode.checked;
                        customFontCode = customfontcode.checked;
                        applyFontOverride();   // just re-applies the CSS rule (same world) — no font reload, no attribute
                    }
                }

                if (customfontsize) {
                    // Live preview while dragging...
                    customfontsize.oninput = () => {
                        if (customfontsizeval) customfontsizeval.textContent = customfontsize.value + "%";
                        applyFontSize(customfontsize.value);
                    }
                    // ...persist on release.
                    customfontsize.onchange = () => {
                        superStorage.customFontSize = customfontsize.value;
                        customFontSize = customfontsize.value;
                    }
                }

                if (typeof superStorage.customBase == "undefined") superStorage.customBase = customBase;

                customTheme.onclick = () => {
                    superStorage.customTheme = true;
                    customThemeOn = true;
                    setCustomTheme();
                }

                lightTheme.onclick = () => {
                    superStorage.customTheme = false;
                    localStorage.theme = "light";
                    customThemeOn = false;
                    root.style.removeProperty("--bs-body-bg");
                    root.style.removeProperty("--bs-body-color");
                    root.style.removeProperty("--ne-link-rgb");
                    root.style.removeProperty("--ne-btn-rgb");
                    root.classList.remove("customTheme");
                    root.setAttribute("data-bs-theme", "light");

                    root.style.setProperty("--ne-checkered", "unset");
                    root.style.removeProperty("--bs-tertiary-bg");
                    root.style.removeProperty("--bs-tertiary-bg-rgb");

                    if (customBg == "#12161A" && customText == "#dee2e6") {
                        var iframeEl = document.createElement("iframe");
                        iframeEl.width = 0;
                        iframeEl.height = 0;
                        iframeEl.style.display = 'none';
                        iframeEl.srcdoc = `<script>
                            window.top.document.querySelector("#custombgcolor").jscolor.fromString("#EEF0F2");
                            window.top.document.querySelector("#customtextcolor").jscolor.fromString("#212529");
                        </script>`;
                        root.append(iframeEl);
                        setTimeout(() => iframeEl.remove(), 1000);

                        superStorage.customBg = "#EEF0F2";
                        superStorage.customText = "#212529";
                        superStorage.customBase = "light";
                        superStorage.customLink = "#236dad";
                        customBg = "#EEF0F2";
                        customText = "#212529";
                        customBase = "light";
                        customLink = "#236dad";
                        custombgcolor.value = "#EEF0F2";
                        customtextcolor.value = "#212529";
                        selectBase.value = "light";
                        customlinkcolor.value = "#236dad";
                    }
                }

                darkTheme.onclick = () => {
                    superStorage.customTheme = false;
                    localStorage.theme = "dark";
                    customThemeOn = false;
                    root.style.removeProperty("--bs-body-bg");
                    root.style.removeProperty("--bs-body-color");
                    root.style.removeProperty("--ne-link-rgb");
                    root.style.removeProperty("--ne-btn-rgb");
                    root.classList.remove("customTheme");
                    root.setAttribute("data-bs-theme", "dark");

                    root.style.setProperty("--ne-checkered", "unset");
                    root.style.removeProperty("--bs-tertiary-bg");
                    root.style.removeProperty("--bs-tertiary-bg-rgb");

                    if (customBg == "#EEF0F2" && customText == "#212529") {
                        var iframeEl = document.createElement("iframe");
                        iframeEl.width = 0;
                        iframeEl.height = 0;
                        iframeEl.style.display = 'none';
                        iframeEl.srcdoc = `<script>
                            window.top.document.querySelector("#custombgcolor").jscolor.fromString("#12161A");
                            window.top.document.querySelector("#customtextcolor").jscolor.fromString("#dee2e6");
                        </script>`;
                        root.append(iframeEl);
                        setTimeout(() => iframeEl.remove(), 1000);

                        superStorage.customBg = "#12161A";
                        superStorage.customText = "#dee2e6";
                        superStorage.customBase = "dark";
                        superStorage.customLink = "#7ba7ce";
                        customBg = "#12161A";
                        customText = "#dee2e6";
                        customBase = "dark";
                        customLink = "#7ba7ce";
                        custombgcolor.value = "#12161A";
                        customtextcolor.value = "#dee2e6";
                        selectBase.value = "dark";
                        customlinkcolor.value = "#7ba7ce";
                    }
                }

                custombgcolor.onchange = () => {
                    if (customThemeOn) root.style.setProperty("--bs-body-bg", custombgcolor.value);
                    superStorage.customBg = custombgcolor.value;
                    customBg = custombgcolor.value;

                    applyBgVars();
                    customTheme.click();
                }

                customtextcolor.onchange = () => {
                    if (customThemeOn) root.style.setProperty("--bs-body-color", customtextcolor.value);
                    superStorage.customText = customtextcolor.value;
                    customText = customtextcolor.value;
                    customTheme.click();
                }

                customlinkcolor.onchange = () => {
                    var linkRgb = hexToRgb(customlinkcolor.value);
                    if (customThemeOn) root.style.setProperty("--ne-link-rgb", `${linkRgb["r"]}, ${linkRgb["g"]}, ${linkRgb["b"]}`);

                    superStorage.customLink = customlinkcolor.value;
                    customLink = customlinkcolor.value;
                    customTheme.click();
                }

                custombtncolor.onchange = () => {
                    var btnRgb = hexToRgb(custombtncolor.value);
                    if (customThemeOn) root.style.setProperty("--ne-btn-rgb", `${btnRgb["r"]}, ${btnRgb["g"]}, ${btnRgb["b"]}`);

                    superStorage.customBtn = custombtncolor.value;
                    customBtn = custombtncolor.value;
                    customTheme.click();
                }

                selectBase.onchange = () => {
                    if (customThemeOn) root.setAttribute("data-bs-theme", selectBase.value);
                    superStorage.customBase = selectBase.value;
                    localStorage.theme = selectBase.value;
                    customBase = selectBase.value;
                    customTheme.click();
                }

                resetcustom.onclick = () => {
                    if (confirm("Are you sure you want to reset your custom theme?")) {
                        if (customBase == "dark") {
                            var iframeEl = document.createElement("iframe");
                            iframeEl.width = 0;
                            iframeEl.height = 0;
                            iframeEl.style.display = 'none';
                            iframeEl.srcdoc = `<script>
                                window.top.document.querySelector("#custombgcolor").jscolor.fromString("#12161A");
                                window.top.document.querySelector("#customtextcolor").jscolor.fromString("#dee2e6");
                                window.top.document.querySelector("#customlinkcolor").jscolor.fromString("#7ba7ce");
                                window.top.document.querySelector("#custombtncolor").jscolor.fromString("#236DAD");
                            </script>`;
                            root.append(iframeEl);
                            setTimeout(() => iframeEl.remove(), 1000);

                            superStorage.customBg = "#12161A";
                            superStorage.customText = "#dee2e6";
                            superStorage.customLink = "#7ba7ce";
                            superStorage.customBtn = "#236DAD";
                            customBg = "#12161A";
                            customText = "#dee2e6";
                            customLink = "#7ba7ce";
                            customBtn = "#236DAD";
                            custombgcolor.value = "#12161A";
                            customtextcolor.value = "#dee2e6";
                            customlinkcolor.value = "#7ba7ce";
                            custombtncolor.value = "#236DAD";
                        } else {
                            var iframeEl = document.createElement("iframe");
                            iframeEl.width = 0;
                            iframeEl.height = 0;
                            iframeEl.style.display = 'none';
                            iframeEl.srcdoc = `<script>
                                window.top.document.querySelector("#custombgcolor").jscolor.fromString("#EEF0F2");
                                window.top.document.querySelector("#customtextcolor").jscolor.fromString("#212529");
                                window.top.document.querySelector("#customlinkcolor").jscolor.fromString("#236DAD");
                                window.top.document.querySelector("#custombtncolor").jscolor.fromString("#236DAD");
                            </script>`;
                            root.append(iframeEl);
                            setTimeout(() => iframeEl.remove(), 1000);

                            superStorage.customBg = "#EEF0F2";
                            superStorage.customText = "#212529";
                            superStorage.customLink = "#236DAD";
                            superStorage.customBtn = "#236DAD";
                            customBg = "#EEF0F2";
                            customText = "#212529";
                            customLink = "#236DAD";
                            customBtn = "#236DAD";
                            custombgcolor.value = "#EEF0F2";
                            customtextcolor.value = "#212529";
                            customlinkcolor.value = "#236DAD";
                            custombtncolor.value = "#236DAD";
                        }

                        if (customThemeOn) setCustomTheme();
                    }
                    customTheme.click();
                }

                exportcustom.onclick = () => {
                    var code = `${customBg};${customText};${customLink};${customBtn};${customBase == "dark" ? 1 : 0}`;
                    prompt("You can copy this custom theme code below: ", code);
                    customTheme.click();
                }

                importcustom.onclick = () => {
                    var code = prompt("You can paste this custom theme code below: ");

                    if (code) {
                        code = code.split(";");

                        if (code.length == 4 || code.length == 5) {
                            var hexRegex = new RegExp(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/);

                            if (customBase == "dark") {
                                if (!hexRegex.test(code[0])) code[0] = "#12161A";
                                if (!hexRegex.test(code[1])) code[1] = "#dee2e6";
                                if (!hexRegex.test(code[2])) code[2] = "#7ba7ce";
                                if (!hexRegex.test(code[3])) code[3] = "#236DAD";
                            } else {
                                if (!hexRegex.test(code[0])) code[0] = "#EEF0F2";
                                if (!hexRegex.test(code[1])) code[1] = "#212529";
                                if (!hexRegex.test(code[2])) code[2] = "#7ba7ce";
                                if (!hexRegex.test(code[3])) code[3] = "#1f6098";
                            }

                            var iframeEl = document.createElement("iframe");
                            iframeEl.width = 0;
                            iframeEl.height = 0;
                            iframeEl.style.display = 'none';
                            iframeEl.srcdoc = `<script>
                            window.top.document.querySelector("#custombgcolor").jscolor.fromString("${code[0].replace(/"/g, '')}");
                            window.top.document.querySelector("#customtextcolor").jscolor.fromString("${code[1].replace(/"/g, '')}");
                            window.top.document.querySelector("#customlinkcolor").jscolor.fromString("${code[2].replace(/"/g, '')}");
                            window.top.document.querySelector("#custombtncolor").jscolor.fromString("${code[3].replace(/"/g, '')}");
                        </script>`;
                            root.append(iframeEl);
                            setTimeout(() => iframeEl.remove(), 1000);

                            superStorage.customBg = code[0];
                            superStorage.customText = code[1];
                            superStorage.customLink = code[2];
                            superStorage.customBtn = code[3];
                            customBg = code[0];
                            customText = code[1];
                            customLink = code[2];
                            customBtn = code[3];
                            custombgcolor.value = code[0];
                            customtextcolor.value = code[1];
                            customlinkcolor.value = code[2];
                            custombtncolor.value = code[3];

                            if (code[4] && code[4].length > 0) {
                                if (code[4] == "1") {
                                    superStorage.customBase = "dark";
                                    customBase = "dark";
                                    selectBase.value = "dark";
                                } else {
                                    superStorage.customBase = "light";
                                    customBase = "light";
                                    selectBase.value = "light";
                                }
                            }

                            if (customThemeOn) setCustomTheme();
                        } else {
                            alert("You entered a invalid custom theme code!")
                        }
                    }
                    customTheme.click();
                }

                if (!customThemeOn) {
                    if (root.getAttribute("data-bs-theme") == "dark") {
                        darkTheme.onclick();
                    } else {
                        lightTheme.onclick();
                    }
                }

                waitForSelector("[data-jscolor]", () => {
                    setTimeout(() => {
                        var iframeEl = document.createElement("iframe");
                        iframeEl.width = 0;
                        iframeEl.height = 0;
                        iframeEl.style.display = 'none';
                        iframeEl.srcdoc = `<script>
                            try {
                                window.top.jscolor.presets.default.format = 'hex';
                                window.top.jscolor.presets.default.alpha = false;
                                window.top.jscolor.init();
                            } catch {}
                        </script>`;
                        root.append(iframeEl);
                        setTimeout(() => iframeEl.remove(), 1000);
                    }, 1000);
                });

                // PROFILE SETTINGS
                [...document.querySelectorAll("#settingsModal .btn-outline-primary")].forEach(a => createSettingsToggle(a.id));

                var linksTextAreaEl = document.querySelector("#linksTextArea");
                var linksTextBtn = document.querySelector("#linksTextBtn");
                if (typeof superStorage.linksTextArea == "undefined") superStorage.linksTextArea = `[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})`;
                linksTextBtn.onclick = () => {
                    superStorage.linksTextArea = linksTextAreaEl.value;
                    linksTextArea = linksTextAreaEl.value;
                }
            });

            waitForSelector('nav .nav-item [data-bs-theme-value]',
                /**
                 * @param {HTMLElement} themeButton
                 */
                (themeButton) => {
                    const navItem = themeButton.closest('.nav-item');
                    if (!navItem || navItem.querySelector('[data-bs-target="#settingsModal"]')) return;

                    const settingsButton = document.createElement('button');
                    settingsButton.type = 'button';
                    settingsButton.className = 'nav-link pe-0';
                    settingsButton.dataset.bsToggle = 'modal';
                    settingsButton.dataset.bsTarget = '#settingsModal';
                    settingsButton.title = 'NameMC Extras Settings';
                    settingsButton.setAttribute('aria-label', 'NameMC Extras Settings');

                    const icon = document.createElement('i');
                    icon.className = 'fas fa-cog';
                    settingsButton.append(icon);
                    navItem.replaceChildren(settingsButton);
                }
            )
        })
    }

    // Insert `el` among its extras siblings so they stay in ascending `order`,
    // independent of which page's async wait resolves first. Falls back to
    // inserting before `fallbackBefore` when no higher-ordered sibling exists.
    const insertOrdered = (el, order, container, fallbackBefore) => {
        let ref = fallbackBefore;
        for (const sibling of container.querySelectorAll(':scope > [data-extras-order]')) {
            if (Number(sibling.dataset.extrasOrder) > order) { ref = sibling; break; }
        }
        container.insertBefore(el, ref);
    };

    const customPage = (page, name, title, icon, order = 0) => {
        waitForSelector('.nav-link[href="https://store.namemc.com/category/emerald"]', (emeraldLink) => {
            var isPage = location.pathname == "/extras/" + page;
            var storeNavBar = emeraldLink?.parentElement;
            if (!storeNavBar) return;

            // Navbar item — placed by order index so timing races can't shuffle it.
            const navList = storeNavBar.parentElement;
            if (navList && !navList.querySelector(`:scope > .nav-item[data-extras-page="${page}"]`)) {
                const navItem = document.createRange().createContextualFragment(
                    `<li class='nav-item' data-extras-page='${page}' data-extras-order='${order}'><a class='nav-link${isPage ? " active" : ""}' href='/extras/${page}'>${name}</a></li>`
                ).firstElementChild;
                insertOrdered(navItem, order, navList, storeNavBar);
            }

            // Dropdown menu item — same ordered insertion.
            waitForSelector('.dropdown-divider:nth-of-type(2)', (dropDivider) => {
                const dropMenu = dropDivider.parentElement;
                if (!dropMenu || dropMenu.querySelector(`:scope > .dropdown-item[data-extras-page="${page}"]`)) return;
                const dropItem = document.createRange().createContextualFragment(
                    `<a class='dropdown-item' id='${page}' data-extras-page='${page}' data-extras-order='${order}' href='/extras/${page}' title='${name}'><i class="${icon} menu-icon"></i>${name}</a>`
                ).firstElementChild;
                insertOrdered(dropItem, order, dropMenu, dropDivider);
            });

            if (isPage) {
                document.title = title + " | NameMC Extras";

                var inject1 = document.createElement('script');
                inject1.src = chrome.runtime.getURL(`pages/${encodeURIComponent(page)}.js`);
                inject1.onload = function () {
                    this.remove();
                };
                (document.head || root).appendChild(inject1);

                var inject2 = document.createElement('script');
                inject2.src = chrome.runtime.getURL('js/skinview3d.bundle.js');
                inject2.onload = function () {
                    this.remove();
                };
                (document.head || root).appendChild(inject2);

                if (page === 'pinned') {
                    var inject3 = document.createElement('script');
                    inject3.src = chrome.runtime.getURL('js/user-data-utils.js');
                    inject3.onload = function () {
                        this.remove();
                    };
                    (document.head || root).appendChild(inject3);
                }

                document.querySelector('.dropdown-menu > .active')?.classList.remove('active');
                document.querySelector('.dropdown-item#' + page)?.classList.add('active');
            }
        })
    }

    const customMenuItem = (id, name, href, location, classes, newTab = false) => {
        waitForSelector('[href="/my-account"]', (myAccountBtn) => {
            var dropDownMenu = myAccountBtn.parentElement;
            var menuItem = document.createElement("a")
            menuItem.classList.add("dropdown-item");
            menuItem.id = id;
            menuItem.href = href;
            menuItem.textContent = name;
            if (classes) {
                var iconEl = document.createElement("i");
                iconEl.setAttribute("class", classes + " menu-icon")

                menuItem.insertBefore(iconEl, menuItem.lastChild);
            }

            if (newTab) {
                menuItem.target = "_blank";
            } else {
                var inject1 = document.createElement('script');
                inject1.src = chrome.runtime.getURL(`dropdown-items/${encodeURIComponent(id)}.js`);
                inject1.type = "module";
                inject1.onload = function () {
                    this.remove();
                };
                (document.head || root).appendChild(inject1);
            }

            dropDownMenu.insertBefore(menuItem, dropDownMenu.childNodes[location]);
        })
    }

    const injectPages = (pages, delay = 0) => {
        pages.forEach((page, i) => {
            setTimeout(() => customPage(...page, i), delay);
        });
    };

    const injectMenus = (menus, delay = 0) => {
        menus.forEach(menu => {
            setTimeout(() => customMenuItem(...menu), delay);
        });
    };

    var inject3 = document.createElement('script');
    inject3.src = chrome.runtime.getURL('js/jscolor.min.js');
    inject3.onload = function () {
        this.remove();
    };
    (document.head || root).appendChild(inject3);

    // INJECT SETTINGS BUTTON
    createSettingsButton();

    // Initialize pages with basic pages
    const initializePages = async () => {
        const pages = [];

        if (!hideSkinTester) pages.push(['skin-cape-test', 'Tester', 'Skin & Cape Tester', 'fas fa-rectangle-portrait']);

        if (!hideBadges2) pages.push(['badges', 'Badges', 'Badges', 'fas fa-award']);

        if (pinned) pages.push(['pinned', 'Pinned', 'Pinned Users', 'fas fa-thumbtack']);

        // INJECT PAGES
        injectPages(pages);
    };

    // Initialize pages asynchronously
    initializePages();

    // INJECT MENU ITEMS
    injectMenus([
        ['generate-image', 'Generate Image', 'javascript:void(0)', 17, 'far fa-image'],
        ['generate-skinart', 'Generate Skin Art', 'javascript:void(0)', 18, 'far fa-palette']
    ]);

    waitForSelector("body", async () => {
        // REMOVE NAME LENGTH RESTRICTIONS
        if (location.pathname === "/minecraft-names") {
            waitForSelector("#name-length", (input) => {
                input.removeAttribute('min');
                input.removeAttribute('max');
            });
        }

        if (pinned) {
            const hasPinnedUsers = await checkPinnedUsers();
            if (hasPinnedUsers) {
                if (location.pathname === "/search") {
                    waitForSelector(".mono", (search) => {
                        if (search.innerText?.trim()?.toLowerCase() === "tierlist") {
                            search.onclick = () => {
                                location.href = "/extras/pinned?tierlist=true";
                            }
                            search.style.cursor = "pointer";
                            search.style.textDecoration = "underline";
                        }
                    });
                }
            }
        }

        // MARK ALL READ
        waitForSelector('.dropdown-header:nth-child(6)', async (header) => {
            const markAllRead = document.createElement('a');
            markAllRead.href = 'javascript:void(0)';
            markAllRead.id = 'markAllRead';
            markAllRead.className = 'color-inherit';
            markAllRead.title = 'Mark All Read';
            markAllRead.setAttribute('aria-label', 'Mark All Read');
            markAllRead.style.cursor = 'pointer';
            const markAllReadIcon = document.createElement('i');
            markAllReadIcon.className = 'far fa-envelope-open';
            markAllRead.append(markAllReadIcon);
            header.append(markAllRead);

            const activeProfileLink = document.querySelector(
                '.dropdown-menu .dropdown-item.active[href*="/my-profile/switch"]'
            );
            let currProfile = activeProfileLink?.href || null;
            const profiles = [...new Set(
                [...document.querySelectorAll('[href*="%2Ffollowers%3Fsort%3Ddate%3Adesc"]')]
                    .map(link => link.href)
            )];
            const currURL = document.querySelector('[href*="/followers?sort=date:desc"]')?.href;

            if (!currURL) {
                markAllRead.title = 'Unable to identify the active profile';
                markAllRead.removeAttribute('href');
                markAllRead.style.cursor = 'not-allowed';
                return;
            }

            const resolveCurrentProfile = async () => {
                if (currProfile) return currProfile;

                // NameMC no longer includes the active account in the switcher. Its
                // followers URL still contains the exact profile slug, so load that
                // profile and read the UUID NameMC already renders in #uuid-select.
                const followersURL = new URL(currURL);
                const profilePath = followersURL.pathname.replace(/\/followers\/?$/, '');
                const profileResponse = await fetch(profilePath, {
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                if (!profileResponse.ok) throw new Error(`Could not resolve active profile (${profileResponse.status})`);

                const profileDocument = new DOMParser().parseFromString(
                    await profileResponse.text(),
                    'text/html'
                );
                const uuid = profileDocument.querySelector('#uuid-select option')?.textContent
                    ?.trim()
                    .match(/[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i)?.[0];
                if (!uuid) throw new Error('Could not find the active profile UUID');

                const switchURL = new URL('/my-profile/switch', location.origin);
                switchURL.searchParams.set('profile', uuid);
                switchURL.searchParams.set('redirect', '/');
                currProfile = switchURL.href;
                return currProfile;
            };

            const setMarkAllReadBusy = (busy) => {
                markAllRead.dataset.busy = busy ? 'true' : 'false';
                markAllRead.setAttribute('aria-disabled', String(busy));
                markAllRead.style.pointerEvents = busy ? 'none' : '';
            };

            const modalHTML = `
            <div class="modal fade" id="captchaModal" tabindex="-1" role="dialog" aria-labelledby="captchaModalLabel" aria-hidden="true">
                <div class="modal-dialog modal-dialog-centered modal-lg" role="document" style="max-width:300px">
                    <div class="modal-content">
                        <div class="modal-body">
                            <iframe src="${currURL}" id="captchaIf"></iframe>
                        </div>
                        <button type="button" id="captchaModalClose" class="d-none" data-bs-dismiss="modal" aria-label="Close"></button>
                    </div>
                </div>
            </div>`;

            root.insertAdjacentHTML('beforeend', modalHTML);

            const fetchAllProfiles = async () => {
                setMarkAllReadBusy(true);
                root.style.cursor = 'wait';
                const restoreProfile = await resolveCurrentProfile();

                try {
                    for (const url of profiles.filter(url => url !== restoreProfile)) {
                        const response = await fetch(url, {
                            credentials: 'same-origin',
                            cache: 'no-store'
                        });
                        if (!response.ok) throw new Error(`Mark All Read failed (${response.status})`);
                    }
                } finally {
                    // Switching profiles changes NameMC's server-side active account.
                    // Always switch back, including when an earlier request fails.
                    const restoreResponse = await fetch(restoreProfile, {
                        credentials: 'same-origin',
                        cache: 'no-store'
                    });
                    if (!restoreResponse.ok) throw new Error(`Could not restore active profile (${restoreResponse.status})`);
                }
            }

            const finishMarking = async () => {
                try {
                    await fetchAllProfiles();
                    location.reload();
                } catch (error) {
                    console.error(error);
                    setMarkAllReadBusy(false);
                    root.style.cursor = '';
                }
            };

            markAllRead.onclick = async () => {
                if (markAllRead.dataset.busy === 'true') return;
                setMarkAllReadBusy(true);
                let curr;
                try {
                    curr = await fetch(currURL, { credentials: 'same-origin', cache: 'no-store' });
                } catch (error) {
                    console.error(error);
                    setMarkAllReadBusy(false);
                    return;
                }
                if (curr.status === 403) {
                    const captchaTrigger = document.createElement('button');
                    captchaTrigger.type = 'button';
                    captchaTrigger.className = 'd-none';
                    captchaTrigger.dataset.bsToggle = 'modal';
                    captchaTrigger.dataset.bsTarget = '#captchaModal';
                    root.append(captchaTrigger);
                    captchaTrigger.click();
                    captchaTrigger.remove();

                    setTimeout(() => {
                        document.querySelector('#captchaIf').contentWindow.addEventListener('visibilitychange', async () => {
                            document.querySelector('#captchaModalClose').click();
                            await finishMarking();
                        }, { once: true });
                    }, 1000);
                    return;
                }

                if (!curr.ok) {
                    console.error(`Mark All Read failed (${curr.status})`);
                    setMarkAllReadBusy(false);
                    return;
                }

                await finishMarking();
            }
        })
    });

    // INJECT CREDITS
    waitForSelector("footer .row", (footer) => {
        var creditsRange = document.createRange();
        var creditsHTML = creditsRange.createContextualFragment(`<div class="col-6 col-sm-4 col-lg py-1"><small>Using <a class="text-nowrap" href="https://github.com/NameMC-Extras/NameMC-Extras" target="_blank">NameMC Extras</a></small></div>`);
        footer?.insertBefore(creditsHTML, footer?.lastElementChild)
    });
})()
