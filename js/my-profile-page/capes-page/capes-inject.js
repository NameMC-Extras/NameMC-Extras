(() => {
    const initializeCapeControls = () => {
        const capesEl = document.querySelector('.card.my-3:has(form input[name="task"][value="toggle-cape"])');
        if (!capesEl || capesEl.querySelector('#hideAll')) return;

        const capes = [...capesEl.querySelectorAll('form')].flatMap(form => {
            const task = form.querySelector('input[name="task"]')?.value;
            const hidden = form.querySelector('input[name="hidden"]')?.value;
            const cape = form.querySelector('input[name="cape"]')?.value;
            const submit = form.querySelector('button[type="submit"]');
            if (task !== 'toggle-cape' || !cape || submit?.disabled) return [];

            return [{
                visible: hidden === 'true',
                params: new URLSearchParams(new FormData(form))
            }];
        });
        if (!capes.length) return;

        const headerRow = capesEl.querySelector('.card-header .row');
        if (!headerRow) return;
        let headerControls = headerRow.querySelector(':scope > .col-auto');
        if (!headerControls) {
            headerControls = document.createElement('div');
            headerControls.className = 'col-auto';
            headerRow.append(headerControls);
        }

        const hasVisible = capes.some(cape => cape.visible);
        const action = hasVisible ? 'Hide All' : 'Show All';
        const hideAll = document.createElement('button');
        hideAll.type = 'button';
        hideAll.id = 'hideAll';
        hideAll.className = 'link-button text-nowrap nmce-bulk-toggle';
        hideAll.title = `${action} Capes`;
        hideAll.setAttribute('aria-label', hideAll.title);

        const icon = document.createElement('i');
        icon.className = `fa-solid fa-toggle-${hasVisible ? 'on' : 'off'}`;
        hideAll.append(icon, action);
        headerControls.prepend(hideAll);

        hideAll.onclick = async () => {
            hideAll.disabled = true;
            hideAll.classList.add('disabled');
            document.documentElement.style.cursor = 'wait';
            const requests = capes
                .filter(({ visible }) => visible === hasVisible)
                .map(({ params }) => params);

            let next = 0;
            const worker = async () => {
                while (next < requests.length) {
                    const params = requests[next++];
                    const response = await fetch('/my-profile/capes', {
                        method: 'POST',
                        body: params.toString(),
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded',
                            'Cache-Control': 'no-cache'
                        },
                        cache: 'no-store'
                    });
                    if (!response.ok) throw new Error(`Cape visibility update failed (${response.status})`);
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
    };

    let scheduled = false;
    const scheduleInitialize = () => {
        if (scheduled) return;
        scheduled = true;
        queueMicrotask(() => {
            scheduled = false;
            initializeCapeControls();
        });
    };

    initializeCapeControls();
    new MutationObserver(scheduleInitialize).observe(document.documentElement, {
        childList: true,
        subtree: true
    });
})();
