(async () => {
    if (!document.contentType.startsWith('text/html')) return;
    if (window.location.hostname === 'store.namemc.com') return;

    class UserEntity {
        constructor(data = {}) {
            this.username = data.username || null;
            this.uuid = data.uuid || null;
            this.views = data.views || null;
            this.bio = data.bio || null;
            this.rank = data.rank || null;
            this.information = data.information || {};
            this.followingCount = data.followingCount || 0;
            this.followersCount = data.followersCount || 0;
            this.skins = data.skins || [];
            this.capes = data.capes || [];
            this.currentSkin = data.currentSkin || null;
            this.currentCape = data.currentCape || null;
            this.badges = data.badges || [];
        }
    }

    class UserDataUtils {
        constructor() {
            this.domain = window.location.origin;
            this.cache = new Map();
            this.captchaPromise = null;
            this._badgeAssignmentsByUser = new Map();
            this._capeAssignmentsByUser = new Map();
        }

        getSupabaseData() {
            try {
                const raw = superStorage.getItem('supabase_data');
                // Reuse the last parse unless the raw value actually changed.
                if (raw === this._supabaseRaw) return this._supabaseParsed;
                const parsed = raw ? JSON.parse(raw) : {};
                this._supabaseRaw = raw;
                this._supabaseParsed = parsed;
                this._badgeAssignmentsByUser = new Map();
                this._capeAssignmentsByUser = new Map();
                for (const assignment of this._supabaseParsed.user_badges || []) {
                    if (!this._badgeAssignmentsByUser.has(assignment.user)) {
                        this._badgeAssignmentsByUser.set(assignment.user, new Set());
                    }
                    this._badgeAssignmentsByUser.get(assignment.user).add(assignment.badge);
                }
                for (const assignment of this._supabaseParsed.user_capes || []) {
                    if (!this._capeAssignmentsByUser.has(assignment.user)) {
                        this._capeAssignmentsByUser.set(assignment.user, []);
                    }
                    this._capeAssignmentsByUser.get(assignment.user).push(assignment);
                }
                return this._supabaseParsed;
            } catch (error) {
                // Consumers retain their existing cached data.
                return {};
            }
        }

        getUserCustomBadges(userUuid) {
            if (!userUuid) return [];
            const { badges: allBadges = [] } = this.getSupabaseData();
            const userBadgeIds = this._badgeAssignmentsByUser.get(userUuid) || new Set();
            return allBadges.filter(badge => userBadgeIds.has(badge.id));
        }

        getUserCustomCapes(userUuid) {
            if (!userUuid) return { capes: [], equippedCape: null };
            const { capes: allCapes = [] } = this.getSupabaseData();
            const userCapeAssignments = this._capeAssignmentsByUser.get(userUuid) || [];
            const userCapeIds = new Set(userCapeAssignments.map(uc => uc.cape));

            const assignmentMap = new Map(userCapeAssignments.map(uc => [uc.cape, uc]));
            const userCustomCapes = [];

            for (const cape of allCapes) {
                if (!userCapeIds.has(cape.id)) continue;
                const assignment = assignmentMap.get(cape.id);
                userCustomCapes.push({
                    id: cape.id,
                    name: cape.name,
                    description: cape.description,
                    imageUrl: cape.image_src,
                    renderUrl: cape.image_render,
                    category: cape.category,
                    isCustom: true,
                    equipped: assignment?.equipped || false,
                    note: assignment?.note || null
                });
            }

            const equippedCape = userCustomCapes.find(c => c.equipped) || null;
            return { capes: userCustomCapes, equippedCape };
        }

        parseUserProfile(doc, uuid) {
            const username = doc.querySelector('[data-profile-part="name"], main h1 bdi, main h1')?.textContent.trim() || '';

            const rows = doc.querySelectorAll('.card-body .row');
            let views = null, bio = null, rank = null;
            for (const row of rows) {
                const strongText = row.querySelector('strong')?.textContent.trim();
                if (!strongText) continue;

                if (strongText === 'Views') {
                    const el = row.querySelector('.col-auto');
                    if (el && el.textContent.includes('/ month')) {
                        const numbers = el.textContent.replace(/[^\d]/g, '');
                        views = numbers ? parseInt(numbers, 10) : null;
                    }
                } else if (strongText === 'Bio') {
                    bio = row.querySelector('.col-12.order-lg-2.col-lg')?.textContent.trim() || null;
                } else if (strongText === 'Rank') {
                    rank = row.querySelector('.namemc-rank')?.textContent.trim() || null;
                }
            }

            // Astro profile facts use semantic definition lists instead of
            // Bootstrap rows. Prefer these values when present.
            for (const fact of doc.querySelectorAll('section.identity dl > div, [data-profile-part="identity"] dl > div')) {
                const label = fact.querySelector('dt')?.textContent.trim();
                const value = fact.querySelector('dd')?.textContent.trim();
                if (label === 'Views' && value?.includes('/ month')) {
                    const number = value.replace(/[^\d]/g, '');
                    views = number ? parseInt(number, 10) : null;
                } else if (label === 'Bio') bio = value || null;
                else if (label === 'Rank') rank = value || null;
            }

            const information = {};
            for (const link of doc.querySelectorAll('.card-body .row .col .d-inline-block')) {
                const popover = link.getAttribute('data-bs-content');
                const href = link.getAttribute('href');
                const imgSrc = link.querySelector('img')?.getAttribute('src');
                if (!imgSrc) continue;

                if (imgSrc.includes('/emoji/twitter/') && popover?.match(/^[A-Za-z\s]+$/) && (!href || href === 'javascript:void(0)')) {
                    information.country = popover.trim();
                    continue;
                }

                if (imgSrc.includes('/service/')) {
                    const match = imgSrc.match(/\/service\/([^\.]+)\.svg/);
                    if (match) {
                        const serviceName = match[1];
                        information[serviceName] = (href && href !== 'javascript:void(0)') ? href : (popover?.trim() || true);
                    }
                }
            }
            for (const item of doc.querySelectorAll('section.identity [data-service], [data-profile-part="identity"] [data-service]')) {
                const service = item.dataset.service;
                if (!service || Object.hasOwn(information, service)) continue;
                const href = item.getAttribute('href');
                const popoverId = item.getAttribute('popovertarget');
                const value = popoverId ? doc.getElementById(popoverId)?.textContent.trim() : null;
                information[service] = href || value || item.title?.split(' · ').slice(1).join(' · ') || true;
            }

            const parseCount = el => parseInt((el?.textContent.match(/\(([0-9,]+)\)/)?.[1] || '0').replace(/,/g, ''), 10);
            const followingCount = parseCount(doc.querySelector('#following-tab'));
            const followersCount = parseCount(doc.querySelector('#followers-tab'));

            const skins = [];
            let currentSkin = null;
            for (const canvas of doc.querySelectorAll('a[href*="/skin/"] canvas.skin-2d, a[data-preview="skin"][data-hash] canvas')) {
                const link = canvas.closest('a');
                const skinId = canvas.getAttribute('data-id') || link?.dataset.hash;
                const skinData = {
                    id: skinId,
                    url: link?.getAttribute('href') || null,
                    imageUrl: skinId ? `https://s.namemc.com/i/${skinId}.png` : null,
                    faceUrl: skinId ? `https://s.namemc.com/2d/skin/face.png?id=${skinId}&scale=8` : null
                };
                skins.push(skinData);
                if (canvas.classList.contains('skin-button-selected') || link?.classList.contains('wearing')) currentSkin = skinData;
            }

            const capes = [];
            let currentCape = null;
            for (const el of doc.querySelectorAll('a[href*="/cape/"] canvas, a[href*="/cape/"] img')) {
                const link = el.closest('a');
                const capeUrl = link?.getAttribute('href') || null;
                const capeId = capeUrl?.match(/\/cape\/([^\/]+)/)?.[1] || null;
                const isSelected = [...el.classList].some(c => c.includes('-selected')) || link?.classList.contains('wearing');

                const capeData = { id: capeId, url: capeUrl, imageUrl: capeId ? `https://s.namemc.com/i/${capeId}.png` : null, isCustom: false };
                capes.push(capeData);
                if (isSelected) currentCape = capeData;
            }

            const customCapes = this.getUserCustomCapes(uuid);
            capes.push(...customCapes.capes);
            if (!currentCape && customCapes.equippedCape) currentCape = customCapes.equippedCape;

            return new UserEntity({
                username, uuid, views, bio, rank, information, followingCount, followersCount,
                skins, capes, currentSkin, currentCape, badges: this.getUserCustomBadges(uuid)
            });
        }

        async fetchUserProfile(uuid) {
            if (this.cache.has(uuid)) return this.cache.get(uuid);

            const expectedTitle = "| Minecraft Profile | NameMC";

            // If captcha is currently being solved, wait
            if (this.captchaPromise) {
                await this.captchaPromise;
            }

            return new Promise((resolve, reject) => {
                const iframe = document.createElement('iframe');
                iframe.style.display = 'none';
                iframe.src = `/profile/${uuid}`;
                document.documentElement.appendChild(iframe);

                const interval = setInterval(async () => {
                    try {
                        const doc = iframe.contentDocument;
                        if (!doc) return;

                        const ready = doc.readyState;
                        const title = (doc.title || "").trim();

                        // ⏳ Wait until DOM has started parsing AND title exists
                        if (
                            (ready !== "interactive" && ready !== "complete") ||
                            !title
                        ) {
                            return;
                        }

                        clearInterval(interval);

                        // ✅ Success
                        if (title.includes(expectedTitle)) {
                            iframe.remove();

                            const userEntity = this.parseUserProfile(doc, uuid);
                            this.cache.set(uuid, userEntity);
                            resolve(userEntity);
                            return;
                        }

                        // ❌ CAPTCHA detected
                        iframe.remove();

                        // If someone else already triggered captcha, wait
                        if (this.captchaPromise) {
                            await this.captchaPromise;
                            resolve(this.fetchUserProfile(uuid));
                            return;
                        }

                        // Create shared captcha promise
                        let captchaResolve;
                        this.captchaPromise = new Promise(r => captchaResolve = r);

                        const captchaIframe = document.createElement('iframe');
                        captchaIframe.style.position = "fixed";
                        captchaIframe.style.top = "0";
                        captchaIframe.style.left = "0";
                        captchaIframe.style.width = "100%";
                        captchaIframe.style.height = "100%";
                        captchaIframe.style.zIndex = "999999";
                        captchaIframe.src = `/profile/${uuid}`;
                        document.body.appendChild(captchaIframe);

                        const captchaCheck = setInterval(() => {
                            try {
                                const captchaDoc = captchaIframe.contentDocument;
                                if (!captchaDoc) return;

                                const captchaReady = captchaDoc.readyState;
                                const captchaTitle = (captchaDoc.title || "").trim();

                                if (
                                    (captchaReady === "interactive" || captchaReady === "complete") &&
                                    captchaTitle.includes(expectedTitle)
                                ) {
                                    clearInterval(captchaCheck);
                                    captchaIframe.remove();
                                    captchaResolve();
                                    this.captchaPromise = null;
                                }
                            } catch { }
                        }, 500);

                        await this.captchaPromise;

                        resolve(this.fetchUserProfile(uuid));

                    } catch (err) {
                        clearInterval(interval);
                        iframe.remove();
                        reject(err);
                    }
                }, 50);
            });
        }

        getPinnedUsers() {
            try {
                const pinnedData = superStorage.getItem('namemc_pinned_users');
                return pinnedData ? JSON.parse(pinnedData) : [];
            } catch (error) {
                // Pinned users are optional on network failure.
                return [];
            }
        }

        isPinned(uuid) {
            const pinned = this.getPinnedUsers();
            return pinned.some(u => u.uuid === uuid);
        }

        pinUser(uuid) {
            try {
                const pinned = this.getPinnedUsers();
                if (!this.isPinned(uuid)) {
                    pinned.push({ uuid, pinnedAt: Date.now() });
                    superStorage.setItem('namemc_pinned_users', JSON.stringify(pinned));
                }
                return true;
            } catch (error) {
                // The caller restores the unchanged UI state.
                return false;
            }
        }

        unpinUser(uuid) {
            try {
                const filtered = this.getPinnedUsers().filter(u => u.uuid !== uuid);
                superStorage.setItem('namemc_pinned_users', JSON.stringify(filtered));
                return true;
            } catch (error) {
                // The caller restores the unchanged UI state.
                return false;
            }
        }

        async getPinnedUserProfiles() {
            const profiles = [];
            for (const u of this.getPinnedUsers()) {
                try {
                    const test = await this.fetchUserProfile(u.uuid)
                    profiles.push(test);
                } catch (e) {
                    // Skip profiles that are temporarily unavailable.
                }
            }
            return profiles;
        }
    }

    if (typeof window.superStorage === 'undefined') {
        window.addEventListener("superstorage-ready", async () => {
            if (superStorage.getItem("pinned") !== "true") return;
            window.UserDataUtils = UserDataUtils;
        });
    } else {
        await superStorage._ready;
        if (superStorage.getItem("pinned") !== "true") return;
        window.UserDataUtils = UserDataUtils;
    }
})();
