/* eslint-disable */
// carryover-r52-open.ts <固定樣本.json> <輸出.json>
// 由 r52-acceptance.sh 複製到工作樹 tests/zzCarryOverR52Open.ts 執行。
// 段 B／段 C 共用：讀檔（同 swap.ts 的 load 寫法）→ 記讀前 → 進編制頁（SortieSetupController.open，公開入口）→ 記讀後 → 存檔。
// 參謀（副手）不進存檔（GameSession 的 _sortieSupport 只在記憶體），所以參謀／主將的「不變」判準在同一進程內比對。
// 未開放兵符判定只用公開函式 isTallyCardPendingEffect（ui/shared/TallyPendingEffect.ts，依 BattleSkillProfiles.pendingEffect）。
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
const [IN, OUTF] = process.argv.slice(2);
(async () => {
    const log = console.log, warn = console.warn, err = console.error, info = console.info, dbg = console.debug;
    console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {}; console.error = () => {};
    const res: any = {};
    let dumpOut: any = null;
    try {
        const dump = JSON.parse(readFileSync(IN, 'utf8'));
        const { MemoryStorageAdapter } = require('../assets/scripts/core/storage/MemoryStorageAdapter');
        const store = new Map<string, any>(dump.store);
        const P = MemoryStorageAdapter.prototype as any;
        P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
        P.set = async function (k: string, v: unknown) { store.set(k, JSON.parse(JSON.stringify(v))); };
        P.delete = async function (k: string) { store.delete(k); };
        P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
        const ls = require('cc').sys.localStorage;
        for (const [k, v] of dump.ls ?? []) ls.setItem(k, v);
        const data = (n: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', n + '.json'), 'utf8'));
        const { services } = require('../assets/scripts/core/managers/ServiceLoader');
        services().initialize();
        const s: any = services();
        s.resource.loadJson = async (p: string) => data(p);
        await s.loadRewardConfig?.();
        const session: any = s.session;
        session.setRosterStore(s.rosterStore); session.setAutoSave(false); session.setGeneralTemplates(data('data/generals')); session.configureFamily(data('data/family-config'));
        const flush = (ms = 200) => new Promise((r) => setTimeout(r, ms));
        if (!(await session.load())) throw new Error('load() 回傳失敗');
        await flush();
        const { buildTallyCardCatalog } = require('../assets/scripts/core/config/TallyCardCatalog');
        const { parsePreBattleWeights } = require('../assets/scripts/core/systems/PreBattleRecommend');
        const { SortieSetupController } = require('../assets/scripts/ui/core/SortieSetupController');
        const { isTallyCardPendingEffect } = require('../assets/scripts/ui/shared/TallyPendingEffect');
        const weights = parsePreBattleWeights(data('data/prebattle-recommend-weights'));
        const cards = Array.from(buildTallyCardCatalog().values()).map((c: any) => ({ cardId: c.tacticId ?? '', name: c.unitName, unitType: c.unitType, rarity: c.rarity, battleSkillId: c.battleSkillId }));
        const pendingIds = new Set(cards.filter((c: any) => isTallyCardPendingEffect({ battleSkillId: c.battleSkillId })).map((c: any) => c.cardId));
        const snap = () => ({
            saveExists: store.has('player.save'),
            deck: [...session.deck],
            deckPending: session.deck.filter((id: string) => pendingIds.has(id)),
            deckUnowned: session.deck.filter((id: string) => !Object.values(session.tallyCards ?? {}).some((t: any) => t.templateId === id)),
            lead: session.leadGeneralId,
            support: { ...session.sortieSupport },
            tallyTemplates: Object.values(session.tallyCards ?? {}).map((t: any) => t.templateId).sort(),
        });
        res.pre = snap();
        // 主將固定為讀入的主將；參謀副手依序試幾組可出戰武將（同進程，不存檔）；setSortieSupport 回傳檢查結果，ok 才算設定成功
        res.setTries = [];
        for (const [st, dp] of [['wei-yan', 'zhao-yun'], ['xiahou-dun', 'zhang-he'], ['sun-ce', 'gan-ning'], ['zhao-yun', 'wei-yan']]) {
            const check = session.setSortieSupport(st, dp, res.pre.lead);
            res.setTries.push({ st, dp, ok: !!check?.ok, issues: (check?.issues ?? check?.reasons ?? null) });
            if (check?.ok) break;
        }
        res.setOk = res.setTries.some((t: any) => t.ok);
        res.mid = snap();
        const ctrl = new SortieSetupController({ session, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        await flush(400);
        res.post = snap();
        res.notice = ctrl.getView?.()?.texts?.sortieNotice ?? null;
        await session.save(); await flush();
        dumpOut = { name: dump.name, meta: dump.meta, store: [...store], ls: dump.ls ?? [] };
    } catch (e: any) { res.exc = String(e?.stack ?? e).slice(0, 400); }
    console.log = log; console.warn = warn; console.error = err; console.info = info; console.debug = dbg;
    writeFileSync(OUTF, JSON.stringify({ res, dump: dumpOut }));
    process.stdout.write(JSON.stringify({ exc: res.exc ?? null, deck: res.post?.deck ?? null }) + '\n'); process.exit(0);
})();
