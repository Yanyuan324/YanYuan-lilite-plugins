let body = $response.body;
try {
  const obj = JSON.parse(body);
  let changed = false;
  function cleanTabBar(tb) {
    const items = tb && tb.item;
    if (!items || typeof items !== "object") return;
    if (Array.isArray(items)) {
      const kept = items.filter(it => {
        const c = (it && it.content) || it || {};
        const title = String(c.title || c.selectTitle || c.text || "");
        const biz = String(c.bizCode || "").toLowerCase();
        return title.includes("推荐") || biz.includes("tuijian");
      });
      if (kept.length && kept.length !== items.length) { tb.item = kept; changed = true; }
      return;
    }
    const keys = Object.keys(items).sort((a, b) => Number(a) - Number(b));
    const kept = [];
    for (const k of keys) {
      const it = items[k];
      const c = (it && it.content) || {};
      const title = String(c.title || c.selectTitle || c.text || "");
      const biz = String(c.bizCode || "").toLowerCase();
      if (title.includes("推荐") || biz.includes("tuijian")) kept.push(it);
    }
    if (kept.length && kept.length !== keys.length) {
      const next = {};
      kept.forEach((it, i) => next[String(i)] = it);
      tb.item = next;
      changed = true;
    }
  }
  function walk(node, depth) {
    if (!node || depth > 16 || typeof node !== "object") return;
    if (node.tabBar) cleanTabBar(node.tabBar);
    for (const k in node) walk(node[k], depth + 1);
  }
  walk(obj, 0);
  if (changed) body = JSON.stringify(obj);
} catch (e) {}
$done({ body });
