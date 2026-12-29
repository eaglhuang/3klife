/* eslint-disable */
// carryover-r51-c.ts <固定樣本.json> <own|unset|foreign|none> <輸出.json>
// 由 r51-acceptance.sh 複製到工作樹 tests/zzCarryOverR51C.ts 執行。
// 情境 C（真路徑，不注入私有欄位）：
//   放走：capturePrisoner → resolvePrisoner(uid, 'release')（同 PrisonerReleaseStale ② 寫法）
//   陣亡：以 archiver.archive 存一張 cause='age' 的英靈卡，uid＝俘虜；標來源：
//     own    ＝ sourceGameId＝本局 npcPlayerId（判準：不歸隊）
//     unset  ＝ 不帶 sourceGameId（判準：不歸隊）
//     foreign＝ sourceGameId＝別局（判準：歸隊，別局的靈卡不擋）
//     none   ＝ 不存靈卡（對照：歸隊）
//   推進：advanceSeason（到期，隨機源恆 0 → 必中來投）
// 靈卡標來源只改儲存層的卡片紀錄（spirit_cards 的 sourceGameId 欄位），不碰 GameSession 的私有快取。
const fs = require('fs'), path = require('path');
const [IN, ARM, OUTF] = process.argv.slice(2);
(async () => {
    const log = console.log, warn = console.warn, err = console.error, info = console.info, dbg = console.debug;
    console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {}; console.error = () => {};
    const res: any = { arm: ARM };
    try {
        const BASE = path.join(process.cwd(), 'assets/scripts');
        const dump = JSON.parse(fs.readFileSync(IN, 'utf8'));
        const store = new Map<string, any>(dump.store);
        const { MemoryStorageAdapter } = require(BASE + '/core/storage/MemoryStorageAdapter');
        const P = MemoryStorageAdapter.prototype as any;
        P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
        P.set = async function (k: string, v: unknown) { store.set(k, JSON.parse(JSON.stringify(v))); };
        P.delete = async function (k: string) { store.delete(k); };
        P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
        const ls = require('cc').sys.localStorage;
        for (const [k, v] of dump.ls ?? []) ls.setItem(k, v);
        const data = (n: string): any => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources', n + '.json'), 'utf8'));
        const { services } = require(BASE + '/core/managers/ServiceLoader');
        services().initialize();
        const s: any = services();
        s.resource.loadJson = async (p: string) => data(p);
        await s.loadRewardConfig?.();
        const S: any = s.session;
        S.setRosterStore(s.rosterStore); S.setAutoSave(false); S.setGeneralTemplates(data('data/generals')); S.configureFamily(data('data/family-config'));
        const flush = () => new Promise((r) => setTimeout(r, 60));
        if (!(await S.load())) throw new Error('load() 回傳失敗');
        await flush();
        const saveRaw = store.get('player.save');
        const saveObj: any = typeof saveRaw === 'string' ? JSON.parse(saveRaw) : saveRaw;
        const npc: string | null = typeof saveObj?.npcPlayerId === 'string' ? saveObj.npcPlayerId : null;
        res.npc = npc;
        const tplRaw: any = data('data/generals');
        const tpls: any[] = Array.isArray(tplRaw) ? tplRaw : (tplRaw.generals ?? []);
        const inRoster = (id: string) => S.roster.some((g: any) => g.id === id);
        const X: string = tpls.find((t: any) => t && typeof t.id === 'string' && !inRoster(t.id)).id;
        res.X = X;
        const relOf = () => (S.createSnapshot().prison.released ?? []).filter((p: any) => p.targetUid === X).map((p: any) => p.releasedSeason);
        const gen = (id: string): any => ({ id, name: id, faction: 'wei', gender: '男', age: 40, maxLifespan: 70, vitality: 100, maxVitality: 100, cha: 30, luk: 20, int: 20, pol: 20, loyalty: 40, rarityTier: 'rare', status: 'alive' });
        S.setRandomSource(() => 0);
        // 1. 放走（真路徑）
        await S.capturePrisoner(gen(X)); await flush();
        await S.resolvePrisoner(X, 'release'); await flush();
        res.pre = { released: relOf(), inRoster: inRoster(X) };
        // 2. 待歸隊期間老死（真路徑：archiver 存靈卡）
        if (ARM !== 'none') {
            const archiver = s.legacy.getArchiver();
            await archiver.archive(gen(X), { battleId: '', cause: 'age', season: 1, year: 1 });
            const owner = ARM === 'own' ? npc : ARM === 'foreign' ? 'other-npc-r51' : undefined;
            const cards: any[] = store.get('spirit_cards') ?? [];
            const card = cards.find((c: any) => c && c.uid === X);
            if (!card) throw new Error('archive 後找不到靈卡 ' + X);
            if (owner !== undefined && owner !== null) card.sourceGameId = owner;
            store.set('spirit_cards', cards);
            res.card = { uid: card.uid, cause: card.deathContext?.cause ?? null, sourceGameId: card.sourceGameId ?? null };
            res.cardCount = (await archiver.getAllSpiritCards()).length;
        }
        // 3. 到期推進一季
        await S.advanceSeason(); await flush();
        res.adv = { inRoster: inRoster(X), releasedLeft: relOf().length, dead: S.isLocallyDead(X) };
    } catch (e: any) { res.exc = String(e?.stack ?? e).slice(0, 400); }
    console.log = log; console.warn = warn; console.error = err; console.info = info; console.debug = dbg;
    fs.writeFileSync(OUTF, JSON.stringify(res, null, 1));
    process.stdout.write(JSON.stringify({ exc: res.exc ?? null, X: res.X ?? null, arm: ARM }) + '\n'); process.exit(0);
})();
