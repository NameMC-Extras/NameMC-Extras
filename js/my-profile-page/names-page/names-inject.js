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

waitForSelector('.card.mt-3', (historyEl) => {
    const history = [...historyEl.querySelectorAll('form')].flatMap(form => {
        const task = form.querySelector('input[name="task"]')?.value;
        const hidden = form.querySelector('input[name="hidden"]')?.value;
        const submit = form.querySelector('button[name="name_index"]');
        if (task !== 'toggle-name-visibility' || !submit?.value || submit.disabled) return [];

        const params = new URLSearchParams(new FormData(form));
        params.set('name_index', submit.value);
        return [{ visible: hidden === 'true', params }];
    });
    const hasVisible = history.some(name => name.visible);

    const header = document.createElement('div');
    header.className = 'card-header py-1';
    const row = document.createElement('div');
    row.className = 'row align-items-center';
    const title = document.createElement('div');
    title.className = 'col';
    const strong = document.createElement('strong');
    strong.textContent = 'Name History';
    title.append(strong);
    row.append(title);

    if (history.length) {
        const controls = document.createElement('div');
        controls.className = 'col-auto';
        const hideAll = document.createElement('button');
        hideAll.type = 'button';
        hideAll.id = 'hideAll';
        const action = hasVisible ? 'Hide All' : 'Show All';
        hideAll.className = 'link-button text-nowrap nmce-bulk-toggle';
        hideAll.title = `${action} Names`;
        hideAll.setAttribute('aria-label', hideAll.title);
        const icon = document.createElement('i');
        icon.className = `fa-solid fa-toggle-${hasVisible ? 'on' : 'off'}`;
        hideAll.append(icon, action);
        controls.append(hideAll);
        row.append(controls);

        hideAll.onclick = async () => {
            hideAll.disabled = true;
            hideAll.classList.add('disabled');
            document.documentElement.style.cursor = 'wait';
            const requests = history
                .filter(({ visible }) => visible === hasVisible)
                .map(({ params }) => params);

            let next = 0;
            const worker = async () => {
                while (next < requests.length) {
                    const params = requests[next++];
                    const response = await fetch(location.pathname, {
                        method: 'POST',
                        body: params.toString(),
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded',
                            'Cache-Control': 'no-cache'
                        },
                        cache: 'no-store'
                    });
                    if (!response.ok) throw new Error(`Name visibility update failed (${response.status})`);
                }
            };

            try {
                await Promise.all(Array.from({ length: Math.min(4, requests.length) }, worker));
                location.reload();
            } catch (error) {
                console.error(error);
                hideAll.disabled = false;
                hideAll.classList.remove('disabled');
                document.documentElement.style.cursor = '';
            }
        };
    }

    header.append(row);
    historyEl.prepend(header);
});
