(async () => {
  await superStorage._ready;

  const endPoints = {
    badges: "badges",
    capes: "capes",
    nmc_capes: "capes_nmc",
    categories: "cape_categories",
    tester_categories: "tester_categories",
    tester_capes: "tester_capes",
    user_badges: "user_badges",
    user_capes: "user_capes",
    user_emoji_overrides: "user_emoji_overrides",
    announcements: "announcements",
    emojis_disabled: "emojis_disabled",
    emojis_free: "emojis_free"
  };
  const dataKeys = [...Object.keys(endPoints), "bedrock_capes", "java_capes"];

  function initBooleanKey(key) {
    if (!superStorage.getItem(key)) superStorage.setItem(key, "false");
  }

  initBooleanKey("skinArt");
  initBooleanKey("customTheme");

  function hasFreshData() {
    try {
      const data = JSON.parse(superStorage.getItem("supabase_data"));
      const expires = Number(superStorage.getItem("supabase_expires"));
      return data !== null &&
        typeof data === "object" &&
        dataKeys.every(key => Object.hasOwn(data, key)) &&
        expires > Date.now();
    } catch {
      return false;
    }
  }

  async function fetchSupabase(endPoints) {
    const keys = dataKeys;
    const urls = [
      ...Object.values(endPoints).map(ep => `https://data.faav.top/${ep}.json`),
      "https://bedrockviewer.com/api/v1/capes",
      "https://bedrockviewer.com/api/v1/java_capes"
    ];

    // Fetch everything individually so one failure won't block others
    const results = await Promise.all(
      urls.map(async (url, i) => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return await res.json();
        } catch (err) {
          console.warn(`Failed to fetch ${keys[i]} from ${url}:`, err);
          return null; // null signals failure
        }
      })
    );

    return results;
  }

  async function storeResults(results) {
    if (!results?.some(result => result !== null)) return;

    const keys = dataKeys;
    let oldData;
    try {
      oldData = JSON.parse(superStorage.getItem("supabase_data") || "{}");
    } catch {
      oldData = {};
    }
    if (!oldData || typeof oldData !== "object" || Array.isArray(oldData)) oldData = {};

    keys.forEach((key, i) => {
      if (results[i] !== null) {
        oldData[key] = results[i]; // update only successful fetch
      } else {
        console.warn(`Keeping old data for ${key}`);
      }
    });

    superStorage.setItem("supabase_data", JSON.stringify(oldData));
    superStorage.setItem("supabase_expires", Date.now() + 300_000);
  }

  async function refreshData() {
    // Another tab may have refreshed while this tab was waiting for the lock.
    if (hasFreshData()) return;
    await storeResults(await fetchSupabase(Object.values(endPoints)));
  }

  try {
    // Firefox exposes Web Locks to content scripts through an Xray wrapper. The
    // returned Promise cannot be awaited there (accessing `.then` throws
    // "Permission denied"), so use the normal freshness check without the
    // cross-tab lock. Chrome can safely retain the lock optimization.
    const isFirefox = typeof browser !== "undefined" && browser.runtime?.id;
    if (!isFirefox && navigator.locks?.request) {
      await navigator.locks.request("namemc-extras-data-refresh", refreshData);
    } else {
      await refreshData();
    }
  } catch (error) {
    console.warn("Failed to refresh NameMC Extras data:", error);
  }
})();
