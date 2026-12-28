// 記兩條來攻路徑、守城、掠奪、城數、滅亡、天下大亂重置（源自 out/w65/zz_hook.js）
exports.install = (session, scene) => {
    const R = require(process.cwd() + '/assets/scripts/core/systems/RivalNations');
    const Z = { inv: [], raids: [], years: [], declared: [], lordDef: [], era: [], falls: {}, emitted: [] };
    const era = R.applyEraShift;
    R.applyEraShift = (w, ...a) => { const r = era(w, ...a); if (r !== w) Z.era.push({ y: session.gameTime.currentYear, q: session.gameTime.currentSeason }); return r; };
    scene._askLordDefense = () => false;
    const emit = session._emit.bind(session);
    session._emit = (n, d) => { if (d?.events?.[0]?.playerWon !== undefined) Z.emitted.push(...d.events); return emit(n, d); };
    const falls = () => { for (const n of session.rivals.nations) if (n.fallen && !Z.falls[n.id]) Z.falls[n.id] = session.gameTime.currentYear; };
    // 新路用決策層當下看到的交情（舊路結算後邦交已回歸一格）
    let relB = null;
    const lords = session._tickWorldLords.bind(session);
    session._tickWorldLords = (w) => { relB = new Map(w.nations.map((n) => [n.id, [n.relation, n.atWar, !!n.allied]])); return lords(w); };
    const tick = session._tickRivals.bind(session);
    session._tickRivals = () => {
        const t = session._clock.state.totalSeasonsElapsed, y = session.gameTime.currentYear, q = session.gameTime.currentSeason;
        const rel = new Map(session.rivals.nations.map((n) => [n.id, [n.relation, n.atWar, !!n.allied]]));
        const nN = session._rivalNotices.length;
        const r = tick();
        for (const e of Z.emitted.splice(0)) Z.inv.push({ t, y, q, p: 'A', id: e.nationId, rel: rel.get(e.nationId) });
        for (const e of session.peekLordWorldEvents()) if (e.kind === 'warDeclared' && e.targetLordId === 'player') Z.inv.push({ t, y, q, p: 'B', id: e.lordId, rel: (relB ?? rel).get(e.lordId) });
        for (const s of session._rivalNotices.slice(nN)) if (/入侵邊境/.test(s)) Z.raids.push({ t, y, q });
        falls();
        return r;
    };
    let last = -1;
    Z.after = () => {
        const t = session._clock.state.totalSeasonsElapsed, q = session.gameTime.currentSeason, y = session.gameTime.currentYear;
        for (const w of session.peekLordWorldWars?.() ?? []) if (w.defenderId === 'player' && w.outcome === undefined) { session.recordLordWorldDefense(w.warId, true, 10, 0, true); Z.lordDef.push({ y, q }); }
        falls();
        if (t === last) return; last = t;
        if (q === 1) {
            const c = {}; let total = 0;
            for (const x of Object.values(session._worldSave?.worldCities ?? {})) { c[x.ownerId || '-'] = (c[x.ownerId || '-'] ?? 0) + 1; total++; }
            Z.years.push({ y: y - 1, cities: c, total, lords: session.rivals.nations.map((n) => n.id) });
        }
        if (process.env.ZZ_AGGRO === '1' && q === 1) {
            const n = session.rivals.nations.filter((x) => !x.fallen && !x.atWar).sort((a, b) => a.relation - b.relation)[0];
            if (n) { const r = R.declareWar(session.rivals, n.id); if (r.ok) { session._rivals = r.world; Z.declared.push({ y, id: n.id }); } }
        }
    };
    return Z;
};
