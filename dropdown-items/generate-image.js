// NameMC's Astro account menu no longer uses Bootstrap dropdown classes.
// Keep the legacy selector as a fallback for cached/older pages.
var profileImages = [...document.querySelectorAll(
    'header .account-menu .menu-panel a[href*="/my-profile/switch"] > img, ' +
    '.dropdown-menu a.dropdown-item > img.skin-2d'
 )];

var profileEls = profileImages.map(img => img.closest('a')).filter(Boolean);

function getProfileName(profile, image) {
    if (!profile) return image.getAttribute('alt')?.trim() || '';

    const structuredName = profile.querySelector('bdi, [data-profile-name], .profile-name')?.textContent?.trim();
    if (structuredName) return structuredName;

    const imageName = image.getAttribute('alt')?.trim();
    if (imageName) return imageName;

    const accessibleName = profile.getAttribute('aria-label')?.trim() || profile.getAttribute('title')?.trim();
    if (accessibleName) return accessibleName.replace(/^(?:switch(?: to)?|profile)\s*[:·-]?\s*/i, '').trim();

    return profile.textContent
        .replace(/\s+/g, ' ')
        .replace(/\b(?:active|selected|current)\b/gi, '')
        .trim();
}

var profiles = profileImages.map(image => {
    const profile = image.closest('a');
    return {
        name: getProfileName(profile, image),
        image: image.currentSrc || image.src
    };
}).filter(profile => profile.name && profile.image);

if (profiles.length > 0) {
    const imageSize = 50;
    const maxPer = 10;
    var height = 115 * profiles.length + 1;
    var loadedProfiles = []

    var profilesCanvas = document.createElement("canvas");
    profilesCanvas.id = "profilesImage";

    if (profiles.length >= 10) {
        height = 1050;
    }

    profilesCanvas.width = 600 * Math.round(Math.ceil(profiles.length / 10));
    profilesCanvas.height = height;
    profilesCanvas.style.width = "55em";

    var modalRange = document.createRange();
    var modalHTML = modalRange.createContextualFragment(`
    <div class="modal fade" id="profilesImageModal" tabindex="-1" role="dialog" aria-labelledby="profilesImageModalTitle" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered justify-content-center" role="document">
            <div class="modal-content" style="width:fit-content">
                <div class="modal-header">
                    <h5 class="modal-title" id="profilesImageModalTitle">Generated Profiles Image</h5>
                    <button type="button" class="btn" id="modalClose" data-bs-dismiss="modal" aria-label="Close">
                        <span aria-hidden="true">&times;</span>
                    </button>
                </div>
                <div class="modal-body"></div>
                <div class="modal-footer">
                    <p>Generated with NameMC Extras</p>
                </div>
            </div>  
        </div>
    </div>
    `);

    document.documentElement.append(modalHTML);

    var ctx = profilesCanvas.getContext("2d");
    const profileMenu = profileEls[0].closest('.menu-panel, .dropdown-menu');
    const menuStyle = window.getComputedStyle(profileMenu);
    const pageStyle = window.getComputedStyle(document.body);
    const menuBackground = menuStyle.backgroundColor;
    const profileColor = window.getComputedStyle(profileEls[0]).color;
    const textColor = !profileColor || profileColor === 'transparent' || /rgba\([^)]*,\s*0\s*\)$/.test(profileColor)
        ? pageStyle.color
        : profileColor;
    ctx.fillStyle = !menuBackground || menuBackground === 'transparent' || /rgba\([^)]*,\s*0\s*\)$/.test(menuBackground)
        ? pageStyle.backgroundColor
        : menuBackground;
    ctx.fillRect(0, 0, profilesCanvas.width, profilesCanvas.height);

    function roundedImage(x, y, width, height, radius) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + width - radius, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        ctx.lineTo(x + width, y + height - radius);
        ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        ctx.lineTo(x + radius, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
    }

    let settledProfiles = 0;

    function renderProfiles() {
        const drawableProfiles = loadedProfiles.filter(Boolean);

        for (let i = 0; i < drawableProfiles.length; i += maxPer) {
            const chunk = drawableProfiles.slice(i, i + maxPer);

            chunk.forEach((loadedProfile, j) => {
                ctx.save();
                roundedImage(60 * i + imageSize, 100 * j + imageSize, imageSize, imageSize, 10);
                ctx.clip();
                ctx.drawImage(
                    loadedProfile.img,
                    60 * i + imageSize,
                    100 * j + imageSize,
                    imageSize,
                    imageSize
                );
                ctx.restore();

                ctx.fillStyle = textColor || '#ffffff';
                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";
                var textSize = loadedProfile.name.length > 8 ? 42.5 : 47.5;
                ctx.font = `${textSize}px Helvetica, Arial, sans-serif`;
                ctx.fillText(loadedProfile.name, 60 * i + 125, 100 * j + 90);
            });
        }

        const generateImageButton = document.querySelector("#generate-image");
        if (!generateImageButton) return;

        generateImageButton.dataset.bsToggle = "modal";
        generateImageButton.dataset.bsTarget = "#profilesImageModal";
        generateImageButton.onclick = () => {
            const modalBody = document.querySelector("#profilesImageModal .modal-body");
            if (modalBody && profilesCanvas.parentElement !== modalBody) modalBody.append(profilesCanvas);
        };
    }

    function profileSettled() {
        settledProfiles += 1;
        if (settledProfiles !== profiles.length) return;

        const fontsReady = document.fonts?.ready || Promise.resolve();
        Promise.resolve(fontsReady).then(renderProfiles, renderProfiles);
    }

    profiles.forEach((profile, index) => {
        var img = new Image();

        img.onload = () => {
            loadedProfiles[index] = { img, ...profile };
            profileSettled();
        };

        img.onerror = profileSettled;

        img.src = profile.image;
    });
}
