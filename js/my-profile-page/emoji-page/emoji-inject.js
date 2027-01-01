const waitForSelector = (
    selector,
    callback,
    { root = document, timeout = 60000, once = true } = {}
) => new Promise((resolve) => {
    const existing = root.querySelector(selector);
    if (existing) {
        callback?.(existing);
        resolve(existing);
        return;
    }

    let timer = null;
    const observer = new MutationObserver(() => {
        const found = root.querySelector(selector);
        if (!found) return;
        if (once) observer.disconnect();
        if (timer) clearTimeout(timer);
        callback?.(found);
        resolve(found);
    });

    observer.observe(root.documentElement || root, { childList: true, subtree: true });
    if (timeout) {
        timer = setTimeout(() => {
            observer.disconnect();
            resolve(null);
        }, timeout);
    }
});

const EMOJI_GROUPS = [
    'activities',
    'animals-nature',
    'flags',
    'food-drink',
    'objects',
    'people-body',
    'smileys-emotion',
    'symbols',
    'travel-places'
];

const CATALOG_CACHE_MAX_AGE = 15 * 60 * 1000;
const normalizeSearchText = (value) => String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const getCatalogCacheKey = () => {
    const language = document.documentElement.lang || 'en';
    const actor = document.querySelector('main form.emoji-grid input[name="actor"]')?.value || 'anonymous';
    return `nmce-emoji-catalog:${language}:${actor}`;
};

const readCachedCatalog = () => {
    try {
        const cached = JSON.parse(sessionStorage.getItem(getCatalogCacheKey()));
        if (!cached || Date.now() - cached.savedAt > CATALOG_CACHE_MAX_AGE || !Array.isArray(cached.items)) {
            return null;
        }
        return cached.items;
    } catch {
        return null;
    }
};

const writeCachedCatalog = (items) => {
    try {
        sessionStorage.setItem(getCatalogCacheKey(), JSON.stringify({ savedAt: Date.now(), items }));
    } catch {
        // Searching still works when storage is blocked or full.
    }
};

const parseCatalogPage = (html) => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    return [...page.querySelectorAll('main form.emoji-grid button[name="emoji"][value]')]
        .map((button) => {
            const emoji = button.querySelector('.symbol img.emoji');
            const badge = button.querySelector('.symbol img.badge');
            const badgeTitle = badge?.getAttribute('title') || badge?.getAttribute('alt') || '';
            const value = button.getAttribute('value')?.trim() || '';
            const name = button.querySelector('.gallery-header')?.textContent?.trim()
                || button.getAttribute('title')?.trim()
                || emoji?.getAttribute('alt')?.trim()
                || value;

            return {
                value,
                name,
                character: emoji?.getAttribute('alt') || '',
                image: emoji?.src || '',
                badgeImage: badge?.src || '',
                badgeTitle,
                disabled: button.disabled,
                free: /everyone|egg-32/i.test(`${badgeTitle} ${badge?.src || ''}`)
            };
        })
        .filter((item) => item.value && item.image);
};

const fetchEmojiCatalog = async () => {
    const cached = readCachedCatalog();
    if (cached) return cached;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
        const pages = await Promise.all(EMOJI_GROUPS.map(async (group) => {
            const url = new URL(location.pathname, location.origin);
            url.searchParams.set('group', group);
            const response = await fetch(url, {
                credentials: 'same-origin',
                headers: { Accept: 'text/html' },
                signal: controller.signal
            });
            if (!response.ok) throw new Error(`NameMC emoji group ${group} returned ${response.status}`);
            return parseCatalogPage(await response.text());
        }));

        const catalog = [...new Map(pages.flat().map((item) => [item.value, item])).values()];
        if (!catalog.length) throw new Error('NameMC returned an empty emoji catalog');
        writeCachedCatalog(catalog);
        return catalog;
    } finally {
        clearTimeout(timeout);
    }
};

const searchCatalog = (catalog, query) => {
    const terms = normalizeSearchText(query).split(' ').filter(Boolean);
    if (!terms.length) return catalog;

    return catalog.filter((item) => {
        const haystack = normalizeSearchText([
            item.name,
            item.character,
            item.value,
            item.badgeTitle
        ].join(' '));
        return terms.every((term) => haystack.includes(term));
    });
};

const createEmojiButton = (item) => {
    const button = document.createElement('button');
    button.type = 'submit';
    button.className = 'classic-card nmce-emoji-card';
    button.name = 'emoji';
    button.value = item.value;
    button.title = item.name;
    button.setAttribute('aria-pressed', 'false');
    button.disabled = item.disabled;

    const heading = document.createElement('span');
    heading.className = 'card-heading gallery-header';
    heading.setAttribute('translate', 'no');
    heading.textContent = item.name;

    const symbol = document.createElement('span');
    symbol.className = 'symbol';

    const emoji = document.createElement('img');
    emoji.className = 'emoji';
    emoji.src = item.image;
    emoji.alt = item.character;
    emoji.width = 80;
    emoji.height = 80;
    emoji.draggable = false;
    emoji.referrerPolicy = 'no-referrer';

    symbol.append(emoji);
    if (item.badgeImage) {
        const badge = document.createElement('img');
        badge.className = 'badge';
        badge.src = item.badgeImage;
        badge.title = item.badgeTitle;
        badge.alt = item.badgeTitle;
        badge.width = 32;
        badge.height = 32;
        badge.referrerPolicy = 'no-referrer';
        symbol.append(badge);
    }

    button.append(heading, symbol);
    return button;
};

waitForSelector('main nav[aria-label="Emoji"], main .nav.mt-3', async (navEl) => {
    if (document.getElementById('emojiSearch')) return;

    const urlParams = new URLSearchParams(location.search);
    const query = urlParams.get('search');
    const isFree = urlParams.get('filter') === 'free';

    const searchForm = document.createElement('form');
    searchForm.id = 'emojiSearch';
    searchForm.className = 'field-group nmce-emoji-search';
    searchForm.innerHTML = `
        <select id="filterDropdown" class="control form-select" name="filter" aria-label="Emoji availability">
            <option value="all"${isFree ? '' : ' selected'}>All</option>
            <option value="free"${isFree ? ' selected' : ''}>Free</option>
        </select>
        <input id="emoji-search" class="control form-control" type="search" name="search" placeholder="Search Emojis" aria-label="Search emojis" autocomplete="off" spellcheck="false">
        <button class="button btn btn-primary" id="searchEmoji" type="submit" title="Search" aria-label="Search"><i class="fa-regular fa-search" aria-hidden="true"></i></button>`;
    navEl.before(searchForm);

    searchForm.addEventListener('formdata', (event) => {
        if (event.formData.get('filter') === 'all') event.formData.delete('filter');
    });

    if (query === null) return;
    searchForm.querySelector('#emoji-search').value = query;
    navEl.querySelectorAll('[aria-current], .active').forEach((category) => {
        category.removeAttribute('aria-current');
        category.classList.remove('active');
    });

    const emojisForm = document.querySelector('main form.emoji-grid[method="post"], main form.emoji-grid[method="POST"]');
    if (!emojisForm) return;

    const actor = emojisForm.querySelector('input[name="actor"]')?.cloneNode(true);
    emojisForm.id ||= 'emojiBox';
    emojisForm.classList.add('nmce-emoji-results');
    emojisForm.replaceChildren(...(actor ? [actor] : []));

    const summary = document.createElement('p');
    summary.className = 'text-muted text-center nmce-emoji-summary';
    summary.textContent = 'Loading emoji…';
    emojisForm.append(summary);

    try {
        let results = searchCatalog(await fetchEmojiCatalog(), query);
        if (isFree) results = results.filter((item) => item.free);

        const total = results.length;
        const visibleResults = results.slice(0, 500);
        summary.textContent = total > visibleResults.length
            ? `1 – ${visibleResults.length.toLocaleString()} of ${total.toLocaleString()} results`
            : `${total.toLocaleString()} results`;
        emojisForm.append(...visibleResults.map(createEmojiButton));
    } catch (error) {
        console.error('NameMC Extras could not load the emoji catalog:', error);
        summary.textContent = 'Emoji search could not be loaded. Please try again.';
        summary.setAttribute('role', 'alert');
    }
});
