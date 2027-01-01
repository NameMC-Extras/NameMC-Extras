(async () => {
  if (globalThis.nmceSkipPage) return;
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
  const DATA_SCHEMA = "1";

  function initBooleanKey(key) {
    if (!superStorage.getItem(key)) superStorage.setItem(key, "false");
  }

  initBooleanKey("skinArt");
  initBooleanKey("customTheme");

  function hasFreshData() {
    const expires = Number(superStorage.getItem("supabase_expires"));
    if (expires <= Date.now() || !superStorage.getItem("supabase_data")) return false;
    if (superStorage.getItem("supabase_schema") === DATA_SCHEMA) return true;

    // One-time migration for caches written by older extension versions. Future
    // page loads use the compact schema marker instead of parsing the full blob.
    try {
      const data = JSON.parse(superStorage.getItem("supabase_data"));
      const complete = data !== null &&
        typeof data === "object" &&
        dataKeys.every(key => Object.hasOwn(data, key));
      if (complete) {
        superStorage.setItem("supabase_schema", DATA_SCHEMA);
        superStorage.setItem("supabase_announcements", JSON.stringify(data.announcements || []));
      }
      return complete;
    } catch {
      return false;
    }
  }

  async function fetchSupabase(endPoints) {
    const urls = [
      ...Object.values(endPoints).map(ep => `https://data.faav.top/${ep}.json`),
      "https://bedrockviewer.com/api/v1/capes",
      "https://bedrockviewer.com/api/v1/java_capes"
    ];

    // Fetch everything individually so one failure won't block others
    const results = await Promise.all(
      urls.map(async (url) => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return await res.json();
        } catch {
          return null; // null signals failure
        }
      })
    );

    return results;
  }

  async function storeResults(results) {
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
      } else if (!Object.hasOwn(oldData, key)) oldData[key] = [];
    });

    superStorage.setItem("supabase_data", JSON.stringify(oldData));
    superStorage.setItem("supabase_schema", DATA_SCHEMA);
    superStorage.setItem("supabase_announcements", JSON.stringify(oldData.announcements || []));
    superStorage.setItem("supabase_expires", Date.now() + 300_000);
  }

  async function refreshData() {
    // Another tab may have refreshed while this tab was waiting for the lock.
    if (hasFreshData()) return;
    await storeResults(await fetchSupabase(Object.values(endPoints)));
  }

  try {
    // Firefox exposes the Web Locks result through an Xray wrapper whose `.then`
    // cannot be accessed from this content-script compartment. The freshness
    // check still prevents routine refetches; only Chrome uses the cross-tab lock.
    const isFirefox = navigator.userAgent.includes("Firefox/");
    if (!isFirefox && navigator.locks?.request) {
      await navigator.locks.request("namemc-extras-data-refresh", refreshData);
    } else {
      await refreshData();
    }
  } catch {}
})();
