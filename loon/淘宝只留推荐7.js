console.log("[只留推荐] triggered len=" + (typeof $response !== "undefined" && $response.body ? $response.body.length : 0));
let body = typeof $response !== "undefined" ? $response.body : "";
try {
  const obj = JSON.parse(body);
  let changed = false;
  function isRecommend(it) {
    if (!it || typeof it !== "object") return false;
    const c = it.content || it;
    return c.text === "推荐" || c.title === "推荐" || c.tabId === "recommend" || c.businessType === "recommend";
  }
  function cleanTabs(tabs) {
    if (!tabs || typeof tabs !== "object") return tabs;
    if (Array.isArray(tabs)) {
      const kept = tabs.filter(isRecommend);
      if (kept.length && kept.length !== tabs.length) changed = true;
      return kept.length ? kept : tabs;
    }
    const keys = Object.keys(tabs).sort((a, b) => Number(a) - Number(b));
    const kept = keys.map(k => tabs[k]).filter(isRecommend);
    if (!kept.length || kept.length === keys.length) return tabs;
    changed = true;
    const next = {};
    kept.forEach((it, i) => next[String(i)] = it);
    return next;
  }
  function walk(node, depth) {
    if (!node || depth > 16 || typeof node !== "object") return;
    if (node.tabs) node.tabs = cleanTabs(node.tabs);
    if (node.tabBar && node.tabBar.item) node.tabBar.item = cleanTabs(node.tabBar.item);
    for (const k in node) walk(node[k], depth + 1);
  }
  walk(obj, 0);
  console.log("[只留推荐] changed=" + changed);
  if (changed) body = JSON.stringify(obj);
} catch (e) { console.log("[只留推荐] err=" + e); }
$done({ body });
