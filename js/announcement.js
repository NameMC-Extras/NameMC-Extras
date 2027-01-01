class AnnouncementManager {
    constructor() {
        this.storageKey = 'namemc_extras_dismissed_announcements';
        this.announcementContainer = null;
        this.currentAnnouncement = null;
        this.dismissedCache = null; // cache dismissed IDs
    }

    initialize() {
        if (globalThis.nmceSkipPage) return;
        if (!document.contentType.startsWith('text/html')) return;
        if (window.location.hostname === 'store.namemc.com') return;

        const load = (raw, fullDataset = false) => {
            if (!raw) return false;
            try {
                const parsed = JSON.parse(raw);
                const latestAnnouncement = (fullDataset ? parsed.announcements : parsed)?.[0];
                if (latestAnnouncement && !this.isDismissed(latestAnnouncement.id)) {
                    this.currentAnnouncement = latestAnnouncement;
                    this.createAnnouncementBanner();
                }
            } catch (error) {
                // Announcements are optional; leave the page unchanged when unavailable.
            }
            return true;
        };

        if (load(superStorage.getItem('supabase_announcements'))) return;
        // Backward-compatible one-time fallback for an old cache. data-preload
        // writes the compact key as soon as it validates or refreshes that cache.
        if (load(superStorage.getItem('supabase_data'), true)) return;
        const onStorageSync = (event) => {
            if (event.detail?.key !== 'supabase_announcements') return;
            if (load(event.detail.value)) window.removeEventListener('superstorage-sync', onStorageSync);
        };
        window.addEventListener('superstorage-sync', onStorageSync);
    }

    isDismissed(id) {
        if (!this.dismissedCache) {
            const dismissed = superStorage.getItem(this.storageKey);
            this.dismissedCache = dismissed ? JSON.parse(dismissed) : [];
        }
        return this.dismissedCache.includes(id);
    }

    saveDismissedAnnouncement(id) {
        if (!this.dismissedCache) this.dismissedCache = this.getDismissedAnnouncements();
        this.dismissedCache.push(id);
        superStorage.setItem(this.storageKey, JSON.stringify(this.dismissedCache));
    }

    dismissAnnouncement() {
        if (this.announcementContainer) {
            this.announcementContainer.classList.add('hidden');
            document.body.classList.remove('has-announcement');
            setTimeout(() => {
                this.announcementContainer.remove();
                this.announcementContainer = null;
            }, 300);
        }
    }

    getDismissedAnnouncements() {
        if (!this.dismissedCache) {
            const dismissed = superStorage.getItem(this.storageKey);
            this.dismissedCache = dismissed ? JSON.parse(dismissed) : [];
        }
        return this.dismissedCache;
    }

    renderMessage(container, value) {
        const text = String(value ?? '');
        const linkPattern = /\[([^\]]+)]\(([^)]+)\)/g;
        let cursor = 0;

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
                link.className = 'announcement-link';
                container.append(link);
            } catch {
                container.append(document.createTextNode(match[0]));
            }
            cursor = match.index + match[0].length;
        }
        container.append(document.createTextNode(text.slice(cursor)));
    }

    createAnnouncementBanner() {
        if (!this.currentAnnouncement) return;

        const banner = document.createElement('div');
        banner.className = 'announcement-banner';

        const message = document.createElement('div');
        message.className = 'message';
        this.renderMessage(message, this.currentAnnouncement.message);
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'close-button';
        close.setAttribute('aria-label', 'Dismiss announcement');
        close.textContent = '×';
        banner.append(message, close);

        close.addEventListener('click', () => {
            this.dismissAnnouncement(this.currentAnnouncement.id);
        });

        document.body.insertBefore(banner, document.body.firstChild);

        setTimeout(() => {
            banner.classList.add('visible');
            this.saveDismissedAnnouncement(this.currentAnnouncement.id);
            document.body.classList.add('has-announcement');
        }, 100);

        this.announcementContainer = banner;
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await superStorage._ready;
    new AnnouncementManager().initialize();
});
