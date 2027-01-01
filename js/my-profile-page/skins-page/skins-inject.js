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

const extractSkins = (doc) => {
    return [...doc.querySelectorAll('main form')].flatMap(form => {
        const task = form.querySelector(':is(input, button)[name="task"]')?.value;
        const skin = form.querySelector('input[name="skin"]')?.value;
        const submit = form.querySelector('button[type="submit"]');
        if (!skin || !['hide', 'show'].includes(task) || submit?.disabled) return [];

        const params = new URLSearchParams(new FormData(form));
        params.set('task', task);
        return [{
            visible: task === 'hide',
            params
        }];
    });
};

waitForSelector('main form:has(:is(input, button)[name="task"][value="hide"], :is(input, button)[name="task"][value="show"])', async (firstSkinForm) => {
    const skins = [];
    const parser = new DOMParser();

    const batch = async (tasks, concurrency = 4) => {
        const results = new Array(tasks.length);
        let next = 0;
        const worker = async () => {
            while (next < tasks.length) {
                const index = next++;
                results[index] = await tasks[index]();
            }
        };
        await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
        return results;
    };

    const currentUrl = new URL(location.href);
    const showHidden = currentUrl.searchParams.get('show_hidden') === 'true';
    const doc = showHidden
        ? document
        : await fetch('/my-profile/skins?show_hidden=true').then(res => res.text()).then(html => parser.parseFromString(html, 'text/html'));

    let lastPage = 1;
    const lastPageHref = doc.querySelector('a[rel="last"]')?.getAttribute('href');
    if (lastPageHref) {
        lastPage = Number(new URL(lastPageHref, location.origin).searchParams.get('page')) || 1;
    }

    skins.push(...extractSkins(doc));

    if (!skins.length) return;

    if (document.querySelector('#hideAll')) return;
    const galleryHeader = firstSkinForm.closest('section, .classic-card')?.querySelector(':scope > header.gallery-header, :scope > .gallery-header');
    if (!galleryHeader) return;

    const hideAll = document.createElement('button');
    hideAll.type = 'button';
    hideAll.id = 'hideAll';
    hideAll.className = 'link-button text-nowrap nmce-bulk-toggle nmce-gallery-bulk-toggle disabled';
    hideAll.disabled = true;
    hideAll.title = 'Loading skins…';
    hideAll.setAttribute('aria-label', 'Loading skins');
    hideAll.setAttribute('aria-disabled', 'true');
    const hideAllIcon = document.createElement('i');
    hideAllIcon.className = 'fa-solid fa-toggle-on';
    hideAll.append(hideAllIcon, 'Loading…');
    const showHiddenToggle = galleryHeader.querySelector('a[role="switch"]');
    galleryHeader.insertBefore(hideAll, showHiddenToggle);

    const pageTasks = [];
    for (let i = 2; i <= lastPage; i++) {
        pageTasks.push(() =>
            fetch(`/my-profile/skins?show_hidden=true&page=${i}`, {
                headers: { 'Cache-Control': 'no-cache' },
                cache: "no-store"
            })
                .then(res => res.text())
                .then(html => parser.parseFromString(html, 'text/html'))
                .then(doc => extractSkins(doc))
        );
    }

    const results = await batch(pageTasks);
    results.forEach(pageSkins => skins.push(...pageSkins));

    const hasVisible = skins.some(skin => skin.visible);
    hideAll.disabled = false;
    hideAll.classList.remove('disabled');
    hideAll.removeAttribute('aria-disabled');
    const action = hasVisible ? 'Hide All' : 'Show All';
    hideAll.title = `${action} Skins`;
    hideAll.setAttribute('aria-label', hideAll.title);
    hideAllIcon.className = `fa-solid fa-toggle-${hasVisible ? 'on' : 'off'}`;
    hideAll.replaceChildren(hideAllIcon, action);

    hideAll.onclick = async () => {
        const toToggle = skins.filter(({ visible }) => visible === hasVisible);
        const total = toToggle.length;
        if (!total) return;

        hideAll.disabled = true;

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop fade show';
        document.body.appendChild(backdrop);

        const modal = document.createElement('div');
        modal.className = 'modal fade show d-block';
        modal.setAttribute('tabindex', '-1');
        modal.innerHTML = `
            <div class="modal-dialog modal-dialog-centered modal-sm">
                <div class="modal-content">
                    <div class="modal-body text-center py-4">
                        <div class="mb-2"><strong>${hasVisible ? 'Hiding' : 'Showing'} skins...</strong></div>
                        <div class="progress mb-2" style="height: 20px">
                            <div class="progress-bar progress-bar-striped progress-bar-animated" id="skinProgressBar" style="width: 0%"></div>
                        </div>
                        <small class="text-muted" id="skinProgressText">0 / ${total}</small>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const bar = document.querySelector('#skinProgressBar');
        const text = document.querySelector('#skinProgressText');
        let done = 0;

        const toggleTasks = toToggle.map(({ params }) => () => {
            return fetch('/my-profile/skins', {
                method: "POST",
                body: params.toString(),
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Cache-Control': 'no-cache'
                },
                cache: "no-store"
            }).then(res => {
                done++;
                const pct = Math.round((done / total) * 100);
                bar.style.width = pct + '%';
                text.textContent = `${done} / ${total}`;
                return res;
            });
        });

        await batch(toggleTasks, 3);

        bar.classList.remove('progress-bar-animated');
        text.textContent = 'Done! Reloading...';
        location.reload();
    }
});
