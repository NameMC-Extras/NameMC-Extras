(async () => {
    if (globalThis.nmceSkipPage) return;
    if (!document.contentType.startsWith('text/html')) return;
    if (window.location.hostname === 'store.namemc.com') return;

    const bridgedOrigins = new Set([
        'https://bedrockviewer.com'
    ]);
    document.addEventListener('nmce:fetch-json', async event => {
        const request = event.target;
        // The request node was created in the page world. Avoid `instanceof`
        // here because Firefox can expose it through a different realm/Xray
        // wrapper, causing a valid HTMLMetaElement to fail the check.
        if (request?.nodeType !== Node.ELEMENT_NODE
            || request.localName !== 'meta'
            || !request.dataset?.nmceFetchRequest) return;

        let url;
        try {
            url = new URL(request.dataset.url);
            if (!bridgedOrigins.has(url.origin) || request.dataset.method !== 'GET') throw new Error();
            const response = await fetch(url.href, {
                method: 'GET',
                credentials: 'omit',
                cache: 'no-store',
                referrerPolicy: 'no-referrer'
            });
            request.dataset.ok = String(response.ok);
            request.dataset.status = String(response.status);
            request.textContent = await response.text();
        } catch {
            request.dataset.ok = 'false';
            request.dataset.status = '0';
            request.textContent = '';
        }
        request.dispatchEvent(new Event('nmce:fetch-result'));
    });

    if (document.documentElement.hasAttribute('data-theme')) {
        const tooltipCompat = document.createElement('script');
        tooltipCompat.src = chrome.runtime.getURL('js/bootstrap-tooltip-compat.js');
        tooltipCompat.onload = function () { this.remove(); };
        (document.head || document.documentElement).appendChild(tooltipCompat);
    }

    const root = document.documentElement;
    const isAstro = root.hasAttribute("data-theme");
    if (location.pathname.startsWith('/extras/')) root.classList.add('nmce-custom-page');
    const copyButtonSelector = '.copy-button[data-clipboard-text], #uuid-copy-button, button.text[data-copy], button.text[data-select="uuid"]';

    const closeAstroModal = (modal) => {
        if (!isAstro || !modal) return;
        if (modal.dataset.nmceClosing === 'true') return;
        modal.dataset.nmceClosing = 'true';
        modal.dispatchEvent(new Event('hide.bs.modal'));
        modal.classList.remove('show');
        modal.setAttribute('aria-hidden', 'true');
        modal.removeAttribute('aria-modal');
        const backdrop = document.querySelector('.nmce-modal-backdrop');
        backdrop?.classList.remove('show');

        clearTimeout(modal.nmceCloseTimer);
        modal.nmceCloseTimer = setTimeout(() => {
            modal.classList.remove('nmce-modal-open');
            modal.style.display = 'none';
            delete modal.dataset.nmceClosing;
            const anotherModalIsOpen = document.querySelector('.modal.nmce-modal-open:not([data-nmce-closing="true"])');
            if (document.body && !anotherModalIsOpen) {
                document.body.style.overflow = document.body.dataset.nmcePreviousOverflow || '';
                document.body.style.paddingInlineEnd = document.body.dataset.nmcePreviousPaddingInlineEnd || '';
                delete document.body.dataset.nmcePreviousOverflow;
                delete document.body.dataset.nmcePreviousPaddingInlineEnd;
                delete document.body.dataset.nmceModalLocked;
            }
            backdrop?.remove();
            modal.dispatchEvent(new Event('hidden.bs.modal'));
            modal.nmceReturnFocus?.focus?.({ preventScroll: true });
            delete modal.nmceReturnFocus;
        }, 200);
    };

    const openAstroModal = (selector) => {
        if (!isAstro) return;
        const modal = document.querySelector(selector);
        if (!modal) return;

        document.querySelectorAll('.modal.show').forEach(openModal => {
            if (openModal !== modal) closeAstroModal(openModal);
        });
        document.querySelector('.nmce-modal-backdrop')?.remove();

        clearTimeout(modal.nmceCloseTimer);
        delete modal.dataset.nmceClosing;
        modal.style.display = 'block';
        modal.classList.add('nmce-modal-open');
        modal.setAttribute('aria-hidden', 'false');
        modal.setAttribute('aria-modal', 'true');
        modal.nmceReturnFocus = document.activeElement;
        if (document.body.dataset.nmceModalLocked !== 'true') {
            const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
            document.body.dataset.nmceModalLocked = 'true';
            document.body.dataset.nmcePreviousOverflow = document.body.style.overflow;
            document.body.dataset.nmcePreviousPaddingInlineEnd = document.body.style.paddingInlineEnd;
            if (scrollbarWidth > 0) {
                const currentPadding = Number.parseFloat(getComputedStyle(document.body).paddingInlineEnd) || 0;
                document.body.style.paddingInlineEnd = `${currentPadding + scrollbarWidth}px`;
            }
            document.body.style.overflow = 'hidden';
        }
        const backdrop = document.createElement('div');
        backdrop.className = 'nmce-modal-backdrop';
        backdrop.addEventListener('pointerdown', event => {
            if (event.target === backdrop) closeAstroModal(modal);
        });
        document.body.append(backdrop);

        if (!modal.dataset.nmceOutsideCloseBound) {
            modal.dataset.nmceOutsideCloseBound = 'true';
            modal.addEventListener('pointerdown', event => {
                if (!event.target.closest?.('.modal-content')) closeAstroModal(modal);
            });
        }

        requestAnimationFrame(() => requestAnimationFrame(() => {
            modal.classList.add('show');
            backdrop.classList.add('show');
            modal.dispatchEvent(new Event('shown.bs.modal'));
            // Focus the dialog itself on open. Focusing the first control made
            // close-only modals appear as though their close button was
            // permanently selected; keyboard users still reach it with Tab.
            if (!modal.hasAttribute('tabindex')) modal.tabIndex = -1;
            modal.focus({ preventScroll: true });
        }));
    };

    if (isAstro) {
        document.addEventListener('nmce:modal-show', event => {
            const modal = event.target?.closest?.('.modal');
            if (modal?.id) openAstroModal(`#${CSS.escape(modal.id)}`);
        });
        document.addEventListener('nmce:modal-hide', event => {
            closeAstroModal(event.target?.closest?.('.modal'));
        });
        document.addEventListener('click', event => {
            const trigger = event.target.closest?.('[data-bs-toggle="modal"][data-bs-target]');
            if (trigger) {
                event.preventDefault();
                openAstroModal(trigger.dataset.bsTarget);
                return;
            }

            const closeButton = event.target.closest?.('.modal [data-bs-dismiss="modal"]');
            if (closeButton) {
                event.preventDefault();
                closeAstroModal(closeButton.closest('.modal'));
            }
        });
        document.addEventListener('keydown', event => {
            const modal = document.querySelector('.modal.show');
            if (!modal) return;
            if (event.key === 'Escape') {
                closeAstroModal(modal);
                return;
            }
            if (event.key !== 'Tab') return;
            const focusable = [...modal.querySelectorAll(
                'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
            )].filter(element => element.getClientRects().length);
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        });
    }

    // Start watching before the first await so dynamically inserted copy buttons
    // are converted in the same mutation cycle, before their text is painted.
    const replaceCopyButton = (copyButton) => {
        if (!copyButton) return;

        // Some copy controls display the value being copied, such as the Locator
        // Bar Color hex code. Preserve that useful text instead of iconifying it.
        if (copyButton.matches('[style*="background-color"]') && copyButton.dataset.clipboardText) {
            if (copyButton.querySelector('.fa-copy')) {
                copyButton.textContent = copyButton.dataset.clipboardText;
                copyButton.classList.remove('color-inherit');
                delete copyButton.dataset.nmceCopyIcon;
                if (copyButton.title === 'Copy') copyButton.removeAttribute('title');
            }
            return;
        }

        const label = copyButton.textContent.trim().toLowerCase();
        const isUuidCopy = copyButton.id === 'uuid-copy-button' || copyButton.dataset.select === 'uuid';
        const existingIcon = copyButton.querySelector(':scope > .fa-copy');
        const isCanonicalIcon = existingIcon
            && copyButton.childNodes.length === 1
            && copyButton.textContent.trim() === '';
        if (isCanonicalIcon) {
            copyButton.dataset.nmceCopyIcon = 'true';
            copyButton.classList.add('color-inherit');
            copyButton.title ||= 'Copy';
            return;
        }
        if (!isUuidCopy && label !== 'copy' && !existingIcon && copyButton.dataset.nmceCopyIcon !== 'true') return;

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
            const target = mutation.target.nodeType === Node.TEXT_NODE
                ? mutation.target.parentElement
                : mutation.target;
            if (target?.nodeType === Node.ELEMENT_NODE && target.matches(copyButtonSelector)) {
                replaceCopyButton(target);
            }
            mutation.addedNodes.forEach(processCopyButtons);
        });
    });
    copyButtonObserver.observe(root, { childList: true, subtree: true });

    let copyFeedbackTimer = null;
    const showCopyFeedback = copyButton => {
        document.querySelector('.nmce-copy-feedback')?.remove();
        clearTimeout(copyFeedbackTimer);

        const feedback = document.createElement('span');
        feedback.className = 'nmce-copy-feedback';
        feedback.setAttribute('role', 'status');
        const copiedLabel = (copyButton.dataset.copied || 'Copied').replace(/!+$/, '');
        feedback.textContent = `${copiedLabel}!`;
        document.body.append(feedback);

        const anchor = copyButton.getBoundingClientRect();
        const bubble = feedback.getBoundingClientRect();
        const left = Math.min(
            window.innerWidth - bubble.width / 2 - 6,
            Math.max(bubble.width / 2 + 6, anchor.left + anchor.width / 2)
        );
        const roomAbove = anchor.top >= bubble.height + 10;
        feedback.style.left = `${left}px`;
        feedback.style.top = `${roomAbove ? anchor.top - 7 : anchor.bottom + 7}px`;
        feedback.dataset.placement = roomAbove ? 'top' : 'bottom';
        requestAnimationFrame(() => feedback.classList.add('show'));

        copyFeedbackTimer = setTimeout(() => {
            feedback.classList.remove('show');
            setTimeout(() => feedback.remove(), 120);
        }, 1000);
    };

    document.addEventListener('click', event => {
        const copyButton = event.target.closest?.(copyButtonSelector);
        if (!copyButton || copyButton.matches(':disabled, [aria-disabled="true"]')) return;
        // Let NameMC's native Copy module (or the legacy clipboard handler) run
        // first; this is only the consistent success confirmation it no longer
        // supplies on every layout.
        queueMicrotask(() => showCopyFeedback(copyButton));
    });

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
    let __wfs_frame = 0;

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
        if (__wfs_frame) return;
        __wfs_frame = requestAnimationFrame(scanWaitForSelectors);
    }

    function scanWaitForSelectors() {
        __wfs_frame = 0;
        for (let i = __wfs_listeners.length - 1; i >= 0; i--) {
            const listener = __wfs_listeners[i];
            const match = listener.root.querySelector(listener.selector);
            if (!match) continue;

            if (listener.once) removeListener(listener);
            try { listener.callback?.(match); } catch {}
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
            if (__wfs_frame) cancelAnimationFrame(__wfs_frame);
            __wfs_frame = 0;
        }
    }

    const waitForHtmlDataTheme = (callback, { timeout = 10000 } = {}) => {
        return new Promise((resolve) => {
            const html = document.documentElement;

            // Fast path
            const theme = html.getAttribute("data-theme") ?? html.getAttribute("data-bs-theme");
            if (theme !== null) {
                callback?.(html);
                return resolve(html);
            }

            let done = false;
            let timer = null;

            const observer = new MutationObserver(mutations => {
                for (let i = 0; i < mutations.length; i++) {
                    const mutation = mutations[i];
                    if (mutation.type === "attributes" &&
                        (mutation.target.getAttribute("data-theme") !== null || mutation.target.getAttribute("data-bs-theme") !== null)) {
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
                attributeFilter: ["data-theme", "data-bs-theme"]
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
    var customBase = superStorage.getItem("customBase") || (theme == "dark" ? "dark" : "light");
    var customBg = superStorage.getItem("customBg") || (customBase == "dark" ? "#12161A" : "#EEF0F2");
    var customText = superStorage.getItem("customText") || (customBase == "dark" ? "#dee2e6" : "#212529");
    var customLink = superStorage.getItem("customLink") || (customBase == "dark" ? "#7ba7ce" : "#236dad");
    var customBtn = superStorage.getItem("customBtn") || "#236dad";
    var customFont = superStorage.getItem("customFont") || "";
    var customFontSize = superStorage.getItem("customFontSize") || "100";
    var customFontCode = superStorage.getItem("customFontCode") === "true";
    var disableAdBlock = superStorage.getItem("disableAdBlock") === "true";
    var customCss = superStorage.getItem("customCss") || "";
    var hideHeadCmd2 = superStorage.getItem("hideHeadCmd2") === "false";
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

    // NameMC removed this feature; remove its retired preference as well as
    // omitting it from the settings UI.
    superStorage.removeItem("hideDegreesOfSep2");

    const hasPinnedUsers = () => {
        try {
            const users = JSON.parse(superStorage.getItem('namemc_pinned_users') || '[]');
            return Array.isArray(users) && users.length > 0;
        } catch {
            return false;
        }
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
            var linkHover = `color-mix(in srgb, ${customLink} 80%, ${customText} 20%)`;
            root.style.setProperty("--bs-body-bg", customBg);
            root.style.setProperty("--bs-body-color", customText);
            root.style.setProperty("--ne-link-rgb", `${linkRgb["r"]}, ${linkRgb["g"]}, ${linkRgb["b"]}`);
            root.style.setProperty("--bs-link-color", customLink);
            root.style.setProperty("--bs-link-color-rgb", `${linkRgb["r"]}, ${linkRgb["g"]}, ${linkRgb["b"]}`);
            root.style.setProperty("--bs-link-hover-color", linkHover);
            root.style.setProperty("--bs-link-hover-color-rgb", `${linkRgb["r"]}, ${linkRgb["g"]}, ${linkRgb["b"]}`);
            root.style.setProperty("--ne-btn-rgb", `${btnRgb["r"]}, ${btnRgb["g"]}, ${btnRgb["b"]}`);
            root.style.colorScheme = customBase;
            root.setAttribute("data-bs-theme", customBase);
            if (root.hasAttribute("data-theme")) {
                const isDarkBase = customBase === "dark";
                const panel = isDarkBase
                    ? `color-mix(in srgb, ${customBg} 93%, white 7%)`
                    : `color-mix(in srgb, ${customBg} 30%, white 70%)`;
                const line = isDarkBase
                    ? `color-mix(in srgb, ${customBg} 77%, ${customText} 23%)`
                    : `color-mix(in srgb, ${customBg} 93%, ${customText} 7%)`;
                const tile = isDarkBase
                    ? `color-mix(in srgb, ${customBg} 85%, white 15%)`
                    : `color-mix(in srgb, ${customBg} 96%, black 4%)`;
                const checker = isDarkBase
                    ? `color-mix(in srgb, ${customBg} 88%, white 12%)`
                    : `color-mix(in srgb, ${customBg} 45%, white 55%)`;
                const panelBorder = `color-mix(in srgb, ${customText} ${isDarkBase ? 15 : 17.5}%, transparent)`;

                root.setAttribute("data-theme", customBase);
                // Astro's viewer owns its checker through --art-grid. Keep its
                // base-theme art colors instead of tinting the renderer itself.
                root.style.removeProperty("--art-light");
                root.style.removeProperty("--art-shade");
                root.style.removeProperty("--art-grid");
                const setAstroThemeVar = (property, value) => root.style.setProperty(property, value, "important");
                setAstroThemeVar("--page", customBg);
                setAstroThemeVar("--panel", panel);
                setAstroThemeVar("--ink", customText);
                setAstroThemeVar("--emphasis", customText);
                setAstroThemeVar("--muted", `color-mix(in srgb, ${customText} 75%, transparent)`);
                setAstroThemeVar("--accent", customLink);
                setAstroThemeVar("--link-hover", linkHover);
                setAstroThemeVar("--primary", customBtn);
                setAstroThemeVar("--primary-hover", `color-mix(in srgb, ${customBtn} 82%, ${customText} 18%)`);
                setAstroThemeVar("--secondary", customBtn);
                setAstroThemeVar("--secondary-hover", `color-mix(in srgb, ${customBtn} 82%, ${customText} 18%)`);
                setAstroThemeVar("--secondary-active", `color-mix(in srgb, ${customBtn} 72%, ${customText} 28%)`);
                setAstroThemeVar("--focus", customBtn);
                setAstroThemeVar("--line", line);
                setAstroThemeVar("--light-border", panelBorder);
                setAstroThemeVar("--panel-border", panelBorder);
                setAstroThemeVar("--panel-tint", `color-mix(in srgb, ${customText} 4%, transparent)`);
                setAstroThemeVar("--tile", tile);
                setAstroThemeVar("--checker", checker);
                setAstroThemeVar("--soft", `color-mix(in srgb, ${customBg} 88%, ${customLink} 12%)`);
                setAstroThemeVar("--field-border", panelBorder);
                setAstroThemeVar("--field-focus", customBtn);
                setAstroThemeVar("--focus-ring", `0 0 0 .25rem color-mix(in srgb, ${customBtn} 25%, transparent)`);
                setAstroThemeVar("--unread", `color-mix(in srgb, ${customBg} 94%, ${customText} 6%)`);
                setAstroThemeVar("--ad-backdrop", `color-mix(in srgb, ${customBg} 50%, transparent)`);
            }
            root.classList.remove(isAstro ? "customTheme" : "customThemeAstro");
            root.classList.add(isAstro ? "customThemeAstro" : "customTheme");
            localStorage.theme = customBase;

            applyBgVars();
        } catch {

        }
    }

    function clearAstroThemeOverrides(base) {
        if (!root.hasAttribute("data-theme")) return;
        root.setAttribute("data-theme", base);
        ["--page", "--panel", "--ink", "--emphasis", "--muted", "--accent", "--link-hover", "--primary", "--primary-hover",
            "--secondary", "--secondary-hover", "--secondary-active", "--focus", "--focus-ring", "--line", "--light-border",
            "--panel-border", "--panel-tint", "--tile", "--checker", "--soft", "--field-border", "--field-focus", "--unread",
            "--art-light", "--art-shade", "--art-grid", "--ad-backdrop"]
            .forEach(property => root.style.removeProperty(property));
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
            root.style.removeProperty("--font-ui");
            root.style.removeProperty("--font-heading");
            return;
        }
        var stack = `"${clean}", var(--bs-font-sans-serif, system-ui, sans-serif)`;
        root.style.setProperty("--bs-body-font-family", stack);
        root.style.setProperty("--font-ui", stack);
        root.style.setProperty("--font-heading", stack);
        var targets = ["body", "h1", "h2", "h3", "h4", "h5", "h6", ".navbar-brand"];
        if (customFontCode) targets.push("code", "pre", "kbd", "samp", ".mono", ".font-monospace", "#uuid-select", "#uuid-select:focus", "section.identity #uuid", "section.identity #uuid:focus");
        var sel = targets.map(function (s) { return s + ':not([style*="font-family"])'; }).join(",")+',[style*="monospace"]';
        var style = document.createElement("style");
        style.id = "ne-custom-font-style";
        style.textContent = sel + "{font-family:" + stack + " !important}";
        (document.head || root).appendChild(style);
    }
    applyFontOverride();
    const profileVisibilitySettings = {
        hideHeadCmd2: { cssVar: "--head-cmd", display: "block", marker: "nmce-hidden-head-command" },
        hideServers: { cssVar: "--servers", display: "block", marker: "nmce-hidden-favorite-servers" },
        hideFollowing: { cssVar: "--following", display: "block", marker: "nmce-hidden-following" },
        hideOptifine: { cssVar: "--optifine", display: "block", marker: "nmce-hidden-optifine" },
        hideLocatorBar: { cssVar: "--locatorbar", display: "block", marker: "nmce-hidden-locator-bar" }
    };

    const settingHidesFeature = name => superStorage.getItem(name) === "false";
    const featureContainer = element => {
        if (!element) return null;
        if (element.matches('dt, dd')) return element.parentElement;
        return element.closest('[data-profile-part], section, .classic-card, .card, article > div, main > div') || element;
    };

    const markFeature = (element, marker) => featureContainer(element)?.classList.add(marker);
    const markCurrentProfileFeatures = () => {
        const main = document.querySelector('main');
        if (!main || !location.pathname.startsWith('/profile/')) return;

        main.querySelectorAll('section.head-command').forEach(element => markFeature(element, 'nmce-hidden-head-command'));
        main.querySelectorAll('section.favorite-servers').forEach(element => markFeature(element, 'nmce-hidden-favorite-servers'));
        main.querySelectorAll('section.connections').forEach(element => markFeature(element, 'nmce-hidden-following'));
        main.querySelectorAll('section.locator').forEach(element => markFeature(element, 'nmce-hidden-locator-bar'));
        main.querySelectorAll('section.capes:has(form[action*="optifine.net"])').forEach(element => markFeature(element, 'nmce-hidden-optifine'));

        main.querySelectorAll('.head-command, [data-profile-part*="head-command" i]').forEach(element => markFeature(element, 'nmce-hidden-head-command'));
        main.querySelectorAll('.server-icon, [data-profile-part*="server" i]').forEach(element => markFeature(element, 'nmce-hidden-favorite-servers'));
        main.querySelectorAll('.following, [data-profile-part="following"]').forEach(element => markFeature(element, 'nmce-hidden-following'));
        main.querySelectorAll('[data-profile-part*="locator" i], [class~="locator-bar"], [data-locator-bar]').forEach(element => markFeature(element, 'nmce-hidden-locator-bar'));
        main.querySelectorAll('[data-profile-part*="optifine" i]').forEach(element => markFeature(element, 'nmce-hidden-optifine'));

        // Astro does not expose stable component classes for every server-
        // rendered profile field. Its visible labels are stable and localized
        // English pages retain these exact feature names.
        main.querySelectorAll('h2, h3, dt, .card-header, .card-heading, strong').forEach(label => {
            const text = label.textContent.trim().replace(/\s+/g, ' ').toLowerCase();
            if (/^favou?rite servers?(?:\s*\(\d+\))?$/.test(text)) markFeature(label, 'nmce-hidden-favorite-servers');
            else if (/^locator bar(?: color)?$/.test(text)) markFeature(label, 'nmce-hidden-locator-bar');
            else if (/^optifine(?: cape)?$/.test(text)) markFeature(label, 'nmce-hidden-optifine');
            else if (/^(?:follows|following)$/.test(text)) markFeature(label, 'nmce-hidden-following');
            else if (/^(?:head command|give command)$/.test(text)) markFeature(label, 'nmce-hidden-head-command');
        });
    };

    const applyProfileVisibilitySettings = () => {
        markCurrentProfileFeatures();
        for (const [name, config] of Object.entries(profileVisibilitySettings)) {
            const hidden = settingHidesFeature(name);
            root.style.setProperty(config.cssVar, hidden ? 'none' : config.display);
            document.querySelectorAll(`.${config.marker}`).forEach(element => {
                element.classList.toggle(config.marker, hidden);
            });
        }
    };

    let profileVisibilityFrame = null;
    const queueProfileVisibilityUpdate = () => {
        if (profileVisibilityFrame !== null) return;
        profileVisibilityFrame = requestAnimationFrame(() => {
            profileVisibilityFrame = null;
            applyProfileVisibilitySettings();
        });
    };
    const isProfilePage = /^\/profile\//.test(location.pathname);
    if (isProfilePage) queueProfileVisibilityUpdate();
    document.addEventListener('profile-updated', () => {
        if (/^\/profile\//.test(location.pathname)) queueProfileVisibilityUpdate();
    });
    window.addEventListener('superstorage-sync', event => {
        if (/^\/profile\//.test(location.pathname) && event.detail?.key in profileVisibilitySettings) queueProfileVisibilityUpdate();
    });
    if (isProfilePage) {
        const visibilityRoot = document.querySelector('main article.profile, main') || document.documentElement;
        const visibilityObserver = new MutationObserver(queueProfileVisibilityUpdate);
        visibilityObserver.observe(visibilityRoot, { childList: true, subtree: true });
        const retireVisibilityObserver = () => setTimeout(() => visibilityObserver.disconnect(), 10000);
        if (document.readyState === 'complete') retireVisibilityObserver();
        else window.addEventListener('load', retireVisibilityObserver, { once: true });
    }

    const createSettingsButton = () => {
        const closedSections = (superStorage.getItem("closedSettings") ?? "").split(",");

        const section = (id, icon, title, body) => `
            <details class="card" id="${id}"${closedSections.includes(id) ? "" : " open"}>
                <summary class="card-header d-flex align-items-center py-2">
                    <i class="fas fa-fw ${icon} me-2"></i>
                    <strong>${title}</strong>
                    <i class="fas fa-chevron-down ms-auto"></i>
                </summary>
                <div class="card-body">${body}</div>
            </details>
        `;

        const toggle = (id, label, description, checked, attributes = "data-setting") => `
            <label class="settings-toggle form-switch">
                <span>
                    ${label}
                    ${description && `<small class="text-muted d-block">${description}</small>`}
                </span>
                <input class="form-check-input" type="checkbox" role="switch" id="${id}" ${attributes}${checked ? " checked" : ""}>
            </label>
        `;

        const normalizeColorValue = value => {
            const color = String(value || '').trim();
            if (/^#[\da-f]{6}$/i.test(color)) return color;
            const short = color.match(/^#([\da-f])([\da-f])([\da-f])$/i);
            return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : '#000000';
        };

        const colorInput = (id, label, placeholder, value) => `
            <div class="input-group mb-2">
                <label class="input-group-text" for="${id}">${label}</label>
                <input type="text" class="form-control" placeholder="${placeholder}" value="${normalizeColorValue(value)}" id="${id}" data-jscolor="{previewPosition:'right'}">
            </div>
        `;

        const themeSection = `
            <div class="btn-group w-100" role="group" aria-label="Theme">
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
            <div class="custom-theme-section dropdown mt-2">
                <button type="button" class="btn btn-primary btn-sm w-100 dropdown-toggle" data-bs-toggle="dropdown" data-bs-auto-close="false" aria-expanded="false">
                    <i class="fas fa-paint-brush"></i> Edit Colors
                </button>
                <div class="dropdown-menu w-100 p-3">
                    <div class="input-group mb-2">
                        <label class="input-group-text" for="selectBase">Base Theme</label>
                        <select class="form-select" id="selectBase">
                            <option value="light">Light</option>
                            <option value="dark" ${(customBase == "dark") ? "selected" : ""}>Dark</option>
                        </select>
                    </div>
                    ${colorInput("custombgcolor", "Background", "#FFFFFF", customBg)}
                    ${colorInput("customtextcolor", "Text", "#000000", customText)}
                    ${colorInput("customlinkcolor", "Links", "#7ba7ce", customLink)}
                    ${colorInput("custombtncolor", "Buttons", "#236DAD", customBtn)}
                    <div class="btn-group btn-group-sm w-100 clean-control">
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
            </div>
        `;

        const fontSection = `
            <div class="nmce-font-picker">
                <input type="text" class="form-control" placeholder="Default (search fonts…)" value="${customFont.replace(/"/g, '&quot;').replace(/</g, '&lt;')}" aria-label="Custom Font" aria-controls="customFontMenu" aria-expanded="false" role="combobox" id="customfont" autocomplete="off">
                <div id="customFontMenu" class="dropdown-menu p-1 w-100 border" role="listbox"></div>
            </div>
            <div class="form-text mt-1 mb-2">Search for a font or enter a font family. <a href="javascript:void(0)" id="customFontReset">Reset to default</a></div>
            ${toggle("customfontcode", "Monospace Text", "Use the selected font for UUIDs and code", customFontCode, "")}
            <label class="d-flex justify-content-between mt-2" for="customfontsize">
                Font Size
                <span id="customfontsizeval" class="text-muted">${parseInt(customFontSize, 10) || 100}%</span>
            </label>
            <input type="range" class="form-range" id="customfontsize" min="80" max="150" step="5" value="${parseInt(customFontSize, 10) || 100}">
        `;

        const viewerSection = [
            toggle("hideLayers", "Layers Button", "Show or hide the outer skin layer", !hideLayers),
            toggle("hideElytra", "Elytra Button", "Switch between cape and elytra", !hideElytra),
            toggle("hideSkinStealer", "Steal Button", "Open the skin or cape in the tester", !hideSkinStealer)
        ].join("");

        const profileSection = [
            toggle("hideCreatedAt", "Creation Date", "", !hideCreatedAt),
            toggle("createdAtNotFound", "Missing Creation Date", "Show \"Not Found\" instead of hiding the row", createdAtNotFound, ""),
            toggle("hideBadges2", "Badges", "NameMC Extras badges", !hideBadges2),
            toggle("hideFollowing", "Follows", "", !hideFollowing),
            toggle("hideServers", "Favorite Servers", "", !hideServers),
            toggle("hideHeadCmd2", "Head Command", "Command to get the player's head", !hideHeadCmd2),
            toggle("hideLocatorBar", "Locator Bar Color", "", !hideLocatorBar)
        ].join("");

        const capesSection = [
            toggle("hideOptifine", "OptiFine", "", !hideOptifine),
            toggle("bedrockCapes", "Bedrock", "Only on verified Bedrock Viewer profiles", bedrockCapes),
            toggle("mccCapes", "MinecraftCapes Mod", "", mccCapes)
        ].join("");

        const siteSection = [
            toggle("pinned", "Pinned Users", "Pin profiles and list them on their own page", pinned),
            toggle("hideSkinTester", "Skin & Cape Tester", "", !hideSkinTester),
            toggle("disableAdBlock", "NameMC Ads", "Refresh the page to apply", disableAdBlock, "")
        ].join("");

        const linksSection = `
            <textarea class="form-control" id="linksTextArea" rows="4" aria-label="Profile links" placeholder="[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})">${linksTextArea}</textarea>
            <div class="form-text mb-2">Format: [Label](URL), with {uuid} and {username} as placeholders</div>
            <button class="btn btn-primary btn-sm" id="linksTextBtn">Save</button>
        `;

        const cssSection = `
            <textarea class="form-control font-monospace" id="customCss" rows="4" aria-label="Custom CSS" placeholder="/* Add CSS applied to every NameMC page */">${customCss.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</textarea>
            <div class="d-flex gap-2 mt-2">
                <button class="btn btn-primary btn-sm" id="saveCustomCss">Save</button>
                <button class="btn btn-outline-secondary btn-sm" id="resetCustomCss">Clear</button>
                <span class="text-muted small align-self-center" id="customCssStatus" aria-live="polite"></span>
            </div>
        `;

        const modalHTML = `
            <div class="modal fade" id="settingsModal" tabindex="-1" role="dialog" aria-labelledby="settingsModalLabel" aria-hidden="true">
                <div class="modal-dialog modal-dialog-scrollable" role="document">
                    <div class="modal-content">
                        <div class="modal-header py-2">
                            <h5 class="modal-title" id="settingsModalLabel">NameMC Extras Settings</h5>
                            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>
                        <div class="modal-body pb-0">
                            <div class="settings-columns">
                                <div>
                                    ${section("settings-theme", "fa-palette", "Theme", themeSection)}
                                    ${section("settings-font", "fa-font", "Font", fontSection)}
                                    ${section("settings-links", "fa-link", "Profile Links", linksSection)}
                                </div>
                                <div>
                                    ${section("settings-profile", "fa-user", "Profile", profileSection)}
                                    ${section("settings-viewer", "fa-cube", "Skin Viewer", viewerSection)}
                                </div>
                                <div>
                                    ${section("settings-capes", "fa-flag", "Capes", capesSection)}
                                    ${section("settings-site", "fa-window-maximize", "Site", siteSection)}
                                    ${section("settings-css", "fa-code", "Custom CSS", cssSection)}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        const createSettingsToggle = (settingEl) => {
            const name = settingEl.id;
            if (typeof superStorage[name] == "undefined") {
                if (name.startsWith('hide')) superStorage[name] = true;
                else superStorage[name] = false;
            }
            settingEl.onchange = () => {
                superStorage[name] = settingEl.checked;
                globalThis[name] = settingEl.checked;
                if (name in profileVisibilitySettings) queueProfileVisibilityUpdate();
            }
        }

        waitForHtmlDataTheme(() => {
            if (document.querySelector(".no-js")) return;

            const ensureSettingsModal = () => {
                if (document.querySelector("#settingsModal")) return;

                // inject modal html
                (document.body || root).insertAdjacentHTML('beforeend', modalHTML);
                const settingsModalEl = document.querySelector("#settingsModal");
                const colorPickerScript = document.createElement('script');
                colorPickerScript.src = chrome.runtime.getURL('js/jscolor.min.js');
                colorPickerScript.async = false;
                colorPickerScript.onload = function () {
                    this.remove();
                    const initializer = document.createElement('script');
                    initializer.src = chrome.runtime.getURL('js/jscolor-init.js');
                    initializer.onload = function () { this.remove(); };
                    (document.head || root).append(initializer);
                };
                (document.head || root).append(colorPickerScript);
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

                const sections = [...settingsModalEl.querySelectorAll("details")];
                sections.forEach(el => el.addEventListener("toggle", () => {
                    superStorage.setItem("closedSettings", sections.filter(el => !el.open).map(el => el.id).join(","));
                }));

                // firefox support
                var customTheme = document.querySelector("#customTheme");
                var lightTheme = document.querySelector("#lightTheme");
                var darkTheme = document.querySelector("#darkTheme");
                var custombgcolor = document.querySelector("#custombgcolor");
                var customtextcolor = document.querySelector("#customtextcolor");
                var customlinkcolor = document.querySelector("#customlinkcolor");
                var custombtncolor = document.querySelector("#custombtncolor");
                const syncColorPreviews = () => {
                    [custombgcolor, customtextcolor, customlinkcolor, custombtncolor]
                        .forEach(input => input.dispatchEvent(new Event('input', { bubbles: true })));
                };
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

                if (root.hasAttribute("data-theme")) {
                    const colorMenuButton = settingsModalEl.querySelector('.custom-theme-section > button');
                    const colorMenu = settingsModalEl.querySelector('.custom-theme-section > .dropdown-menu');
                    if (colorMenuButton && colorMenu) {
                        const closeColorMenu = () => {
                            colorMenu.classList.remove('show');
                            colorMenuButton.setAttribute('aria-expanded', 'false');
                        };
                        colorMenuButton.onclick = event => {
                            event.stopPropagation();
                            const open = colorMenu.classList.toggle('show');
                            colorMenuButton.setAttribute('aria-expanded', String(open));
                        };
                        colorMenu.addEventListener('click', event => event.stopPropagation());
                        document.addEventListener('click', event => {
                            if (!event.target.closest?.('.custom-theme-section, .jscolor-picker-wrap')) closeColorMenu();
                        });
                        document.addEventListener('keydown', event => {
                            if (event.key === 'Escape' && colorMenu.classList.contains('show')) {
                                closeColorMenu();
                                colorMenuButton.focus();
                            }
                        });
                    }
                }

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
                        customFontMenu.classList.add("show");
                        customfont.setAttribute("aria-expanded", "true");
                    };
                    const closeFontMenu = () => {
                        customFontMenu.classList.remove("show");
                        customfont.setAttribute("aria-expanded", "false");
                    };
                    const chooseFont = (val) => {
                        customfont.value = val;
                        superStorage.customFont = val;                // persist (used on next load)
                        customFont = val;
                        applyFontOverride();                           // update the override rule (this world)
                        root.setAttribute("data-ne-font", val);        // signal font-inject.js to load the font file
                        closeFontMenu();
                    };

                    customfont.addEventListener("focus", openFontMenu);
                    customfont.addEventListener("input", openFontMenu);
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
                    root.style.removeProperty("--bs-link-color");
                    root.style.removeProperty("--bs-link-color-rgb");
                    root.style.removeProperty("--bs-link-hover-color");
                    root.style.removeProperty("--bs-link-hover-color-rgb");
                    root.style.removeProperty("--ne-btn-rgb");
                    root.style.removeProperty("color-scheme");
                    root.classList.remove("customTheme", "customThemeAstro");
                    root.setAttribute("data-bs-theme", "light");
                    clearAstroThemeOverrides("light");

                    root.style.setProperty("--ne-checkered", "unset");
                    root.style.removeProperty("--bs-tertiary-bg");
                    root.style.removeProperty("--bs-tertiary-bg-rgb");

                }

                darkTheme.onclick = () => {
                    superStorage.customTheme = false;
                    localStorage.theme = "dark";
                    customThemeOn = false;
                    root.style.removeProperty("--bs-body-bg");
                    root.style.removeProperty("--bs-body-color");
                    root.style.removeProperty("--ne-link-rgb");
                    root.style.removeProperty("--bs-link-color");
                    root.style.removeProperty("--bs-link-color-rgb");
                    root.style.removeProperty("--bs-link-hover-color");
                    root.style.removeProperty("--bs-link-hover-color-rgb");
                    root.style.removeProperty("--ne-btn-rgb");
                    root.style.removeProperty("color-scheme");
                    root.classList.remove("customTheme", "customThemeAstro");
                    root.setAttribute("data-bs-theme", "dark");
                    clearAstroThemeOverrides("dark");

                    root.style.setProperty("--ne-checkered", "unset");
                    root.style.removeProperty("--bs-tertiary-bg");
                    root.style.removeProperty("--bs-tertiary-bg-rgb");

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
                    if (customThemeOn) {
                        root.setAttribute("data-bs-theme", selectBase.value);
                        if (root.hasAttribute("data-theme")) root.setAttribute("data-theme", selectBase.value);
                    }
                    superStorage.customBase = selectBase.value;
                    localStorage.theme = selectBase.value;
                    customBase = selectBase.value;
                    customTheme.click();
                }

                resetcustom.onclick = () => {
                    if (confirm("Are you sure you want to reset your custom theme?")) {
                        if (customBase == "dark") {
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

                        syncColorPreviews();
                        if (customThemeOn) setCustomTheme();
                    }
                    customTheme.click();
                }

                exportcustom.onclick = () => {
                    var code = `${customBg};${customText};${customLink};${customBtn};${customBase == "dark" ? 1 : 0}`;
                    prompt("Copy your custom theme code:", code);
                    customTheme.click();
                }

                importcustom.onclick = () => {
                    var code = prompt("Paste a custom theme code:");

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

                            code = code.map((value, index) => index < 4 ? normalizeColorValue(value) : value);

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
                            syncColorPreviews();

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
                            alert("That custom theme code is invalid.")
                        }
                    }
                    customTheme.click();
                }

                // PROFILE SETTINGS
                [...document.querySelectorAll("#settingsModal [data-setting]")].forEach(createSettingsToggle);

                var linksTextAreaEl = document.querySelector("#linksTextArea");
                var linksTextBtn = document.querySelector("#linksTextBtn");
                if (typeof superStorage.linksTextArea == "undefined") superStorage.linksTextArea = `[capes.me](https://capes.me/{uuid}), [LABY](https://laby.net/@{uuid}), [Livz](https://livzmc.net/user/{uuid}), [25Karma](https://25karma.xyz/player/{uuid}), [Crafty](https://crafty.gg/players/{uuid})`;
                linksTextBtn.onclick = () => {
                    superStorage.linksTextArea = linksTextAreaEl.value;
                    linksTextArea = linksTextAreaEl.value;
                }
            };

            waitForSelector('nav .nav-item [data-bs-theme-value], .skin-editor-site [data-bs-theme-value], header [data-theme-toggle]',
                /**
                 * @param {HTMLElement} themeButton
                 */
                (themeButton) => {
                    const navItem = themeButton.closest('.nav-item');
                    const editorSite = themeButton.closest('.skin-editor-site');
                    const astroTools = themeButton.matches('[data-theme-toggle]') ? themeButton.closest('.tools') : null;
                    const container = navItem || editorSite || astroTools;
                    if (!container || container.querySelector('[data-bs-target="#settingsModal"]')) return;

                    const settingsButton = document.createElement('button');
                    settingsButton.type = 'button';
                    settingsButton.className = editorSite
                        ? 'skin-editor-site-link'
                        : astroTools ? 'theme nmce-settings-trigger' : 'nav-link pe-0';
                    settingsButton.dataset.bsToggle = 'modal';
                    settingsButton.dataset.bsTarget = '#settingsModal';
                    settingsButton.title = 'NameMC Extras Settings';
                    settingsButton.setAttribute('aria-label', 'NameMC Extras Settings');
                    // Build the fairly large settings UI only when it is requested.
                    // This target-level handler runs before the document-level modal
                    // compatibility handler, so the modal exists by the time that
                    // handler resolves data-bs-target.
                    settingsButton.addEventListener('click', ensureSettingsModal, { capture: true });

                    const icon = document.createElement('i');
                    icon.className = editorSite || astroTools ? 'fa-solid fa-gear' : 'fas fa-cog';
                    settingsButton.append(icon);

                    if (astroTools) {
                        themeButton.replaceWith(settingsButton);
                    } else if (editorSite) {
                        const themeButtons = [...editorSite.querySelectorAll(':scope > [data-bs-theme-value]')];
                        editorSite.insertBefore(settingsButton, themeButtons[0]);
                        themeButtons.forEach(button => button.remove());
                    } else {
                        navItem.replaceChildren(settingsButton);
                    }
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
        const isPage = location.pathname === `/extras/${page}`;

        // Astro builds its desktop and compact menus independently. Waiting for
        // the desktop Store link and then querying the mobile menu once created
        // a race where direct mobile loads permanently missed every Extras item.
        if (isAstro) {
            waitForSelector('nav[aria-label="Main Menu"] .site-menu .menu-panel > a[href="https://store.namemc.com/category/emerald"]', (storeItem) => {
                const mobileMenu = storeItem.parentElement;
                if (!mobileMenu || mobileMenu.querySelector(`:scope > [data-extras-page="${page}"]`)) return;

                const dropItem = document.createElement('a');
                dropItem.id = page;
                dropItem.href = `/extras/${page}`;
                dropItem.dataset.extrasPage = page;
                dropItem.dataset.extrasOrder = String(order);
                dropItem.title = name;
                if (isPage) dropItem.setAttribute('aria-current', 'page');

                const dropIcon = document.createElement('i');
                dropIcon.className = icon;
                dropIcon.setAttribute('aria-hidden', 'true');
                dropItem.append(dropIcon, name);
                insertOrdered(dropItem, order, mobileMenu, storeItem);
            });
        }

        waitForSelector('.nav-link[href="https://store.namemc.com/category/emerald"], header .sections > a[href="https://store.namemc.com/category/emerald"]', (emeraldLink) => {
            var storeNavBar = emeraldLink?.parentElement;
            if (!storeNavBar) return;
            const astroNav = storeNavBar.matches('.sections');

            // Navbar item — placed by order index so timing races can't shuffle it.
            const navList = astroNav ? storeNavBar : storeNavBar.parentElement;
            if (navList && !navList.querySelector(`:scope > [data-extras-page="${page}"]`)) {
                const navItem = document.createRange().createContextualFragment(astroNav
                    ? `<a data-extras-page='${page}' data-extras-order='${order}' href='/extras/${page}'${isPage ? " aria-current='page'" : ""}>${name}</a>`
                    : `<li class='nav-item' data-extras-page='${page}' data-extras-order='${order}'><a class='nav-link${isPage ? " active" : ""}' href='/extras/${page}'>${name}</a></li>`
                ).firstElementChild;
                insertOrdered(navItem, order, navList, astroNav ? emeraldLink : storeNavBar);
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
                root.classList.add('nmce-custom-page');
                document.title = title + " | NameMC Extras";

                var inject1 = document.createElement('script');
                inject1.src = chrome.runtime.getURL(`pages/${encodeURIComponent(page)}.js`);
                inject1.onload = function () {
                    this.remove();
                };
                (document.head || root).appendChild(inject1);

                if (page === 'pinned' || page === 'skin-cape-test') {
                    var inject2 = document.createElement('script');
                    inject2.src = chrome.runtime.getURL('js/skinview3d.bundle.js');
                    inject2.onload = function () {
                        this.remove();
                    };
                    (document.head || root).appendChild(inject2);
                }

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

    const reconcileAccountActions = (menu) => {
        const savedSkins = menu.querySelector('a[href="/saved-skins"]');
        if (!savedSkins) return;
        ['generate-image', 'generate-skinart'].forEach(id => {
            const item = menu.querySelector(`#${CSS.escape(id)}`);
            if (item) menu.insertBefore(item, savedSkins);
        });
    };

    const customMenuItem = (id, name, href, location, classes, newTab = false) => {
        waitForSelector('[href="/my-account"]', (myAccountBtn) => {
            var dropDownMenu = myAccountBtn.parentElement;
            if (dropDownMenu.querySelector(`#${CSS.escape(id)}`)) return;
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

            // Astro no longer has the legacy dropdown's stable child indexes.
            // Keep extension actions together immediately before Saved Skins,
            // after the divider that starts that account-action group.
            const savedSkins = dropDownMenu.querySelector('a[href="/saved-skins"]');
            if (savedSkins) dropDownMenu.insertBefore(menuItem, savedSkins);
            else dropDownMenu.insertBefore(menuItem, dropDownMenu.childNodes[location] || null);
            reconcileAccountActions(dropDownMenu);
        })
    }

    const injectPages = (pages, delay = 0) => {
        pages.forEach((page, i) => {
            if (delay > 0) setTimeout(() => customPage(...page, i), delay);
            else customPage(...page, i);
        });
    };

    const injectMenus = (menus, delay = 0) => {
        menus.forEach(menu => {
            if (delay > 0) setTimeout(() => customMenuItem(...menu), delay);
            else customMenuItem(...menu);
        });
    };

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
            waitForSelector('form[action="/minecraft-names"] input[name="length"], #length, #name-length', (input) => {
                input.removeAttribute('min');
                input.removeAttribute('max');
            });
        }

        if (pinned) {
            if (hasPinnedUsers()) {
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
        waitForSelector('.dropdown-header:nth-child(6), header .account-menu .menu-panel', async (menu) => {
            const header = menu.matches('.menu-panel')
                ? [...menu.querySelectorAll(':scope > strong')].find(el => el.textContent.trim() === 'Switch Profile')
                : menu;
            if (!header || document.getElementById('markAllRead')) return;
            header.classList.add('nmce-switch-profile-heading');
            const headerLabel = document.createElement('span');
            headerLabel.className = 'nmce-switch-profile-label';
            headerLabel.textContent = header.textContent.trim();
            header.textContent = '';
            header.append(headerLabel);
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
                '.dropdown-menu .dropdown-item.active[href*="/my-profile/switch"], .account-menu .switches a[aria-current][href*="/my-profile/switch"]'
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

                const activeProfilePath = new URL(currURL).pathname.replace(/\/followers\/?$/, '');
                const currentUuid = location.pathname.replace(/\/$/, '') === activeProfilePath.replace(/\/$/, '')
                    ? document.querySelector('#uuid-select option, section.identity #uuid option')?.textContent
                        ?.trim()
                        .match(/[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i)?.[0]
                    : null;
                if (currentUuid) {
                    const switchURL = new URL('/my-profile/switch', location.origin);
                    switchURL.searchParams.set('profile', currentUuid);
                    switchURL.searchParams.set('redirect', '/');
                    currProfile = switchURL.href;
                    return currProfile;
                }

                // NameMC no longer includes the active account in the switcher. Its
                // followers URL still contains the exact profile slug, so load that
                // profile and read the UUID NameMC already renders in #uuid-select.
                const profileResponse = await fetch(activeProfilePath, {
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                if (!profileResponse.ok) throw new Error(`Could not resolve active profile (${profileResponse.status})`);

                const profileDocument = new DOMParser().parseFromString(
                    await profileResponse.text(),
                    'text/html'
                );
                const uuid = profileDocument.querySelector('#uuid-select option, section.identity #uuid option')?.textContent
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

            const createCaptchaModal = () => {
                let modal = document.querySelector('#captchaModal');
                if (modal) return modal;

                modal = document.createElement('div');
                modal.className = 'modal fade';
                modal.id = 'captchaModal';
                modal.tabIndex = -1;
                modal.setAttribute('role', 'dialog');
                modal.setAttribute('aria-hidden', 'true');
                modal.innerHTML = `
                    <div class="modal-dialog modal-dialog-centered modal-lg" role="document" style="max-width:300px">
                        <div class="modal-content">
                            <div class="modal-body"><iframe id="captchaIf"></iframe></div>
                            <button type="button" id="captchaModalClose" class="d-none" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>
                    </div>
                `;
                root.append(modal);
                return modal;
            };

            const fetchAllProfiles = async (restoreProfilePromise) => {
                setMarkAllReadBusy(true);
                root.style.cursor = 'wait';
                if (!profiles.length) return;

                const resolvedProfile = await restoreProfilePromise;
                // A concurrent lookup can receive the same CAPTCHA response as the
                // initial request. Retry once after the CAPTCHA has been completed.
                const restoreProfile = resolvedProfile.error
                    ? await resolveCurrentProfile()
                    : resolvedProfile.profile;
                const otherProfiles = profiles.filter(url => url !== restoreProfile);
                if (!otherProfiles.length) return;

                try {
                    // These must remain sequential: each URL changes NameMC's
                    // server-side active profile before loading its notifications.
                    for (const url of otherProfiles) {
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

            const finishMarking = async (restoreProfilePromise) => {
                try {
                    await fetchAllProfiles(restoreProfilePromise);
                    location.reload();
                } catch (error) {
                    // A stale profile switch entry is safe to skip.
                    setMarkAllReadBusy(false);
                    root.style.cursor = '';
                }
            };

            markAllRead.onclick = async () => {
                if (markAllRead.dataset.busy === 'true') return;
                setMarkAllReadBusy(true);
                const restoreProfilePromise = profiles.length
                    ? resolveCurrentProfile().then(
                        profile => ({ profile }),
                        error => ({ error })
                    )
                    : Promise.resolve({ profile: null });
                let curr;
                try {
                    curr = await fetch(currURL, { credentials: 'same-origin', cache: 'no-store' });
                } catch (error) {
                    // Network failures leave notifications unread for a later retry.
                    setMarkAllReadBusy(false);
                    return;
                }
                if (curr.status === 403) {
                    const captchaModal = createCaptchaModal();
                    const captchaFrame = captchaModal.querySelector('#captchaIf');
                    const captchaTrigger = document.createElement('button');
                    captchaTrigger.type = 'button';
                    captchaTrigger.className = 'd-none';
                    captchaTrigger.dataset.bsToggle = 'modal';
                    captchaTrigger.dataset.bsTarget = '#captchaModal';
                    root.append(captchaTrigger);
                    captchaFrame.src = currURL;
                    captchaTrigger.click();
                    captchaTrigger.remove();

                    setTimeout(() => {
                        captchaFrame.contentWindow.addEventListener('visibilitychange', async () => {
                            captchaModal.querySelector('#captchaModalClose').click();
                            await finishMarking(restoreProfilePromise);
                        }, { once: true });
                    }, 1000);
                    return;
                }

                if (!curr.ok) {
                    setMarkAllReadBusy(false);
                    return;
                }

                await finishMarking(restoreProfilePromise);
            }
        })
    });

    // INJECT CREDITS
    waitForSelector("footer .row, footer .links", (footer) => {
        if (footer.querySelector('[data-nmce-credit]')) return;
        var creditsRange = document.createRange();
        var creditsHTML = creditsRange.createContextualFragment(root.hasAttribute('data-theme')
            ? `<span data-nmce-credit>Using <a href="https://github.com/NameMC-Extras/NameMC-Extras" target="_blank" rel="noopener">NameMC Extras</a></span>`
            : `<div data-nmce-credit class="col-6 col-sm-4 col-lg py-1"><small>Using <a class="text-nowrap" href="https://github.com/NameMC-Extras/NameMC-Extras" target="_blank">NameMC Extras</a></small></div>`);
        footer?.insertBefore(creditsHTML, footer?.lastElementChild)
    });
})()
