if (globalThis.nmceSkipPage) {
  // Cloudflare owns the temporary challenge document; do not inject page code.
} else {
var fetchBridge = document.createElement('script');
fetchBridge.src = chrome.runtime.getURL('js/fetch-bridge-client.js');
fetchBridge.async = false;
fetchBridge.onload = function() { this.remove(); };
(document.head || document.documentElement).appendChild(fetchBridge);

var nativeViewerBlocker = document.createElement('script');
nativeViewerBlocker.src = chrome.runtime.getURL('js/profile-page/block-native-viewer.js');
nativeViewerBlocker.onload = function() {
    this.remove();
    var inject1 = document.createElement('script');
    inject1.src = chrome.runtime.getURL('js/skinview3d.bundle.js');
    inject1.onload = function() {
        this.remove();
    };
    (document.head || document.documentElement).appendChild(inject1);
};
(document.head || document.documentElement).appendChild(nativeViewerBlocker);

superStorage._ready.then(() => {
    if (superStorage.getItem('pinned') !== 'true') return;
    var inject2 = document.createElement('script');
    inject2.src = chrome.runtime.getURL('js/user-data-utils.js');
    inject2.onload = function() {
        this.remove();
    };
    (document.head || document.documentElement).appendChild(inject2);
});

var inject3 = document.createElement('script');
inject3.src = chrome.runtime.getURL('js/profile-page/profile-inject.js');
inject3.async = false;
inject3.onload = function() {
    this.remove();
};
(document.head || document.documentElement).appendChild(inject3);
}
