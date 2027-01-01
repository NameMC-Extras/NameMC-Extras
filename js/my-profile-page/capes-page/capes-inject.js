(() => {
    const initializeCapeControls = () => {
        const firstCapeForm = document.querySelector('main form:has(:is(input, button)[name="task"][value="toggle-cape"])');
        if (!firstCapeForm) return false;
        if (document.querySelector('#hideAll')) return true;

        const capes = [...document.querySelectorAll('main form')].flatMap(form => {
            const task = form.querySelector(':is(input, button)[name="task"]')?.value;
            const hidden = form.querySelector('input[name="hidden"]')?.value;
            const cape = form.querySelector('input[name="cape"]')?.value;
            const submit = form.querySelector('button[type="submit"]');
            if (task !== 'toggle-cape' || !cape || submit?.disabled) return [];

            const params = new URLSearchParams(new FormData(form));
            params.set('task', task);
            return [{
                visible: hidden === 'true',
                params
            }];
        });
        if (!capes.length) return false;

        const galleryHeader = firstCapeForm.closest('section, .classic-card')?.querySelector(':scope > header.gallery-header, :scope > .gallery-header');
        if (!galleryHeader) return false;

        const hasVisible = capes.some(cape => cape.visible);
        const action = hasVisible ? 'Hide All' : 'Show All';
        const hideAll = document.createElement('button');
        hideAll.type = 'button';
        hideAll.id = 'hideAll';
        hideAll.className = 'link-button text-nowrap nmce-bulk-toggle nmce-gallery-bulk-toggle';
        hideAll.title = `${action} Capes`;
        hideAll.setAttribute('aria-label', hideAll.title);

        const icon = document.createElement('i');
        icon.className = `fa-solid fa-toggle-${hasVisible ? 'on' : 'off'}`;
        hideAll.append(icon, action);
        const showHiddenToggle = galleryHeader.querySelector('a[role="switch"]');
        galleryHeader.insertBefore(hideAll, showHiddenToggle);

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
        return true;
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

    if (initializeCapeControls()) return;
    const observer = new MutationObserver(() => {
        if (initializeCapeControls()) observer.disconnect();
        else scheduleInitialize();
    });
    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });
})();
