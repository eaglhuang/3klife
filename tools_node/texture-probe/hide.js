return await page.evaluate(async () => { const cc = await System.import('cc'); const cv = cc.director.getScene().getChildByName('Canvas'); const d = () => window.__tex.stats().draws;
  const wait = () => new Promise((r) => setTimeout(r, 5000)); const out = { base: d() }; const off = [];
  for (const n of ['LobbyHallHost', 'CityHubHost', 'LeadSelectHost', 'DeckSelectHost', 'Year1GoalsHost']) { const h = cv.getChildByName(n); if (h && h.active) { h.active = false; off.push(n); await wait(); out[n] = d(); } }
  window.__off = off; return out; });
