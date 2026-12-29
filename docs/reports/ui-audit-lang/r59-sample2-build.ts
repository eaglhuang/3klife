/**
 * r59-sample2-build.ts：服務層樣本 2 建置（走 ServiceLoader 組好的存檔 store）。
 *
 * 流程（入口）：
 *  0. ROOT = process.cwd()（不寫死）；印 ROOT、git HEAD、git status 是否乾淨。
 *  1. new ServiceLoader()；覆寫 createSaveStorageAdapter 為 MemoryStorageAdapter；initialize()
 *     → bindSaveStorage()（ServiceLoader.ts:624–636）組出 OutboxSaveStore(PlayerSaveService, CommandOutbox)，
 *     取 loader.localApi.api。
 *  2. 各類都用 loader.session 的正常入口做（不直接改快照欄位）：
 *     卡組 setDeck（4 張，catalogIds＝虎符目錄 key＝tacticId，含 tiger-tally- 前綴）；
 *     兵符 registerTallyCards（新開放 16 張＋預設 2 張）；
 *     虎符 equipTally（張飛、魏延）；
 *     裝備 grantSlainGeneralGear → equipGear（驗收用 ?gearBind=1，見下）；
 *     坐騎 captureFamousHorse（famous-horses.json 第一匹）；
 *     學府 graduateFromAcademy（child-a 結業）＋ setAcademyRecord（child-b 在學）；
 *     婚配 becomeLifeConfidants（lifeBonds 旗標維持預設，不強開；做不出來就記未驗）。
 *  3. 存：loader.session.save(via)，via.save ＝ localApi.api.cmd('save.full', { snapshot })。
 *     不呼叫 PlayerSaveService、不手拿掉欄位。
 *  4. 讀：localApi.api.query('save.load') 取快照，算各類計數。
 *  5. 匯出：adapter 內 player.save 原始值（唯讀匯出，供 roundtrip 腳本當輸入）→ r59-sample2.json；印 sha256。
 *
 * 驗收用 ?gearBind=1：以 globalThis.location.search 與 setPreviewUrlSwitches(true) 模擬預覽網址（僅本樣本）。
 *
 * 用法（cwd = 任一工作樹根目錄，例 r89-wt-r58）：
 *   node_modules/.bin/ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json <本檔絕對路徑>
 * 輸出：同目錄 r59-sample2-build.out.txt、r59-sample2.json（env R_OUT_DIR 可改）。
 */
import { execSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const ROOT = process.cwd();
const OUT_DIR = process.env.R_OUT_DIR ?? '/home/user/cloud-sim-work/r43-wt/docs/reports/ui-audit-lang';
const OUT_TXT = join(OUT_DIR, 'r59-sample2-build.out.txt');
const OUT_JSON = join(OUT_DIR, 'r59-sample2.json');
const BASE = '447e590adcbc683c59f3b6e4c69f3d27c75580a8';
const MAIN = 'player.save';
const SEED = 59059;

const req = (p: string): any => require(join(ROOT, p));
const DATA = join(ROOT, 'assets/resources/data');
const read = (name: string): any => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));
const log: string[] = [];
const say = (s: string): void => { log.push(s); console.log(s); };
const flush = (): void => writeFileSync(OUT_TXT, log.join('\n') + '\n');
const git = (args: string): string => execSync(`git -C "${ROOT}" ${args}`, { encoding: 'utf8' }).trim();

/** 16 張新開放兵符（r57-accept.md §5 清單，tacticId 不含前綴）＋ 2 張預設 */
const NEW_TALLIES = ['dan-yang', 'tie-qi', 'changshan-nu', 'teng-jia', 'xian-deng', 'jie-fan', 'da-qiao', 'wu-guo', 'jin-fan', 'bai-er', 'yuan-rong', 'long-dan', 'hu-chi-fu', 'e-lai-fu', 'feng-xiao-fu', 'lang-gu-fu'];
const DEFAULT_TALLIES = ['cavalry-shock', 'infantry-wall'];
const P = 'tiger-tally-';
const DECK = [`${P}dan-yang`, `${P}tie-qi`, `${P}cavalry-shock`, `${P}infantry-wall`];
const TALLY_HOLDERS: Array<[string, string]> = [[`${P}dan-yang`, 'zhang-fei'], [`${P}cavalry-shock`, 'wei-yan']];

const step = async <T>(label: string, fn: () => T | Promise<T>): Promise<T | undefined> => {
    try {
        const r = await fn();
        say(`[ok] ${label}`);
        return r;
    } catch (e) {
        say(`[fail] ${label}: ${(e as Error).message}`);
        return undefined;
    }
};

const sha256 = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

async function main(): Promise<void> {
    if (!existsSync(join(ROOT, 'assets/scripts/core/managers/ServiceLoader.ts'))) throw new Error(`ROOT 不是產品工作樹：${ROOT}`);
    say('[r59-sample2 build]');
    say(`ROOT=${ROOT}`);
    say(`HEAD=${git('rev-parse HEAD')}`);
    const dirty = git('status --porcelain');
    say(`status --porcelain：${dirty === '' ? '乾淨' : `非乾淨（${dirty.split('\n').length} 行）`}`);

    const { MemoryStorageAdapter } = req('assets/scripts/core/storage/MemoryStorageAdapter.ts');
    const { ServiceLoader } = req('assets/scripts/core/managers/ServiceLoader.ts');
    const { configureFirstYearFlow } = req('assets/scripts/core/systems/FirstYearFlow.ts');
    const { buildTallyCardCatalog } = req('assets/scripts/core/config/TallyCardCatalog.ts');
    const { createAcademySnapshot } = req('assets/scripts/core/systems/nurture/AcademyTrainingEngine.ts');
    const { AcademyId } = req('assets/scripts/core/systems/nurture/AcademyTypes.ts');
    const { YINGCHUAN_GIMMICK } = req('assets/scripts/core/systems/nurture/YingchuanAcademy.ts');
    const { EQUIP_SLOTS } = req('assets/scripts/core/systems/GeneralBackpack.ts');
    const { setPreviewUrlSwitches } = req('assets/scripts/core/systems/PreviewUrl.ts');
    const { isLifeBondsEnabled } = req('assets/scripts/core/life/LifeBonds.ts');

    const generals: any[] = read('generals');
    const adapter = new MemoryStorageAdapter();
    const loader: any = new ServiceLoader();
    loader.createSaveStorageAdapter = (): unknown => adapter;
    try {
        loader.initialize();
        say('[ok] ServiceLoader.initialize()（bindSaveStorage 已組 store）');
    } catch (e) {
        say(`[fail] ServiceLoader.initialize(): ${(e as Error).message}`);
        flush();
        return;
    }
    const api = loader.localApi?.api;
    if (!api) { say('[fail] 找不到 localApi.api'); flush(); return; }
    const session = loader.session;
    configureFirstYearFlow({ firstYearRework: false });
    session.setGeneralTemplates(generals);
    session.configureFamily({ ...read('family-config'), spouseCapByHallLevel: { '1': 9, '2': 9, '3': 9, '4': 9, '5': 9 } });
    session.configureOccupancyMatrix(read('occupancy-matrix'));
    session.setRandomSource(() => 0.5);
    say(`isLifeBondsEnabled()（預設）=${isLifeBondsEnabled()}`);

    // 新局＋武將
    await step('startNewGameWithStarters', () => session.startNewGameWithStarters(SEED, generals, {}));
    const find = (id: string): any => generals.find((g) => g.id === id);
    const childA = { ...find('cao-cao'), id: 'child-a', age: 15 };
    const childB = { ...find('liu-bei'), id: 'child-b', age: 15 };
    await step('enrollGenerals（child-a、child-b）', () => session.enrollGenerals([childA, childB]));
    await step('enrollGenerals（張飛、魏延）', () => session.enrollGenerals([find('zhang-fei'), find('wei-yan')]));
    const adults = generals.filter((g) => (g.age ?? 30) >= 20 && !session.roster.some((r: any) => r.id === g.id)).slice(0, 4);
    await step('enrollGenerals（補至 5 人以上）', () => session.enrollGenerals(adults));
    say(`名冊人數：${session.roster.length}`);

    // 兵符：新開放 16＋預設 2，全部登記
    const catalog: Map<string, any> = buildTallyCardCatalog();
    const catalogIds: string[] = [...catalog.keys()];
    const cards = [...NEW_TALLIES.map((t) => `${P}${t}`), ...DEFAULT_TALLIES.map((t) => `${P}${t}`)].map((tacticId) => ({
        uid: `r59s2:${tacticId}`, templateId: tacticId, sourceGeneralUid: '', quality: 'R', score: 0, source: 'surrender',
        producedSeason: 0, troopType: catalog.get(tacticId)?.unitType, stars: 1,
    }));
    say(`登記兵符候選 ${cards.length} 張（目錄 ${catalogIds.length} 張；候選不在目錄：${cards.filter((c) => !catalog.has(c.templateId)).map((c) => c.templateId).join(',') || '無'}）`);
    await step(`registerTallyCards（${cards.length}）`, () => session.registerTallyCards(cards));

    // 卡組：4 張，含新開放 2 張
    const deckOut = await step('setDeck（4）', () => session.setDeck(DECK, catalogIds));
    say(`setDeck 回傳卡組：${JSON.stringify(deckOut)}`);

    // 虎符
    for (const [tally, gen] of TALLY_HOLDERS) {
        await step(`equipTally ${tally} -> ${gen}`, () => session.equipTally(`r59s2:${tally}`, gen));
    }

    // 裝備（驗收用 ?gearBind=1）
    (globalThis as any).location = { search: '?gearBind=1' };
    setPreviewUrlSwitches(true);
    const gearIdsBefore = new Set(session.inventoryRecords.map((r: any) => r.Inventory_ID));
    let gearUid: string | null = null;
    let gearOwner: string | null = null;
    const gearTry = ['zhang-fei', 'wei-yan', ...session.roster.map((r: any) => r.id)].filter((v, i, a) => a.indexOf(v) === i);
    for (const gid of gearTry) {
        if (gearUid) break;
        await step(`grantSlainGeneralGear（${gid}）`, () => session.grantSlainGeneralGear({ generalId: gid, nationId: 'shu', season: 1, fame: 100, cause: 'battle' }));
        const rec = session.inventoryRecords.find((r: any) => !gearIdsBefore.has(r.Inventory_ID) && r.Gear_ID);
        if (rec) { gearUid = rec.Inventory_ID; gearOwner = gid; }
    }
    if (gearUid && gearOwner) {
        const eq = await step(`equipGear ${gearUid} -> ${gearOwner}`, () => session.equipGear(gearUid, gearOwner, EQUIP_SLOTS[0]));
        say(`equipGear 結果：${JSON.stringify(eq)}`);
    } else {
        say(`[未做] 裝備：試了 ${gearTry.length} 位武將，grantSlainGeneralGear 無新增裝備紀錄（掉落為機率，未強塞）`);
    }

    // 坐騎
    const famous = JSON.parse(readFileSync(join(DATA, 'riding/famous-horses.json'), 'utf8'));
    const horseId: string | undefined = famous?.horses?.[0]?.id;
    if (horseId) {
        const got = await step(`captureFamousHorse ${horseId}`, () => session.captureFamousHorse(horseId, famous));
        say(`captureFamousHorse 回傳：${got}（false＝已擁有或 not_found）`);
    } else say('[未做] 坐騎：famous-horses.json 無 horses[0].id');

    // 學府：child-a 結業、child-b 在學
    const snapFor = (childId: string): any => createAcademySnapshot({
        worldSeed: 'w59s2', clanUuid: 'clan59s2', childId, academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
    const gradA = { ...snapFor('child-a'), graduated: true, stats: { str: 210, lea: 180, int: 150, pol: 120, cha: 140 }, learnedTactics: ['TAC_LIAODI_JIXIAN'] };
    await step('graduateFromAcademy child-a', () => session.graduateFromAcademy('child-a', gradA));
    await step('setAcademyRecord child-b（在學）', () => session.setAcademyRecord({ committed: snapFor('child-b'), before: null, action: null, acknowledged: true }));

    // 婚配（生活圈）：旗標維持預設，不強開
    const bond = await step('becomeLifeConfidants zhang-fei + wei-yan', () => session.becomeLifeConfidants('zhang-fei', 'wei-yan'));
    say(`becomeLifeConfidants 結果：${JSON.stringify(bond)}`);

    // 存：session.save(via)，via 只接 localApi.api 的 save.full
    const via = {
        save: async (snapshot: unknown): Promise<void> => {
            const r: any = await api.cmd('save.full', { snapshot });
            if (!r?.ok) throw new Error(`save.full：${JSON.stringify(r?.error ?? r).slice(0, 200)}`);
        },
    };
    await step('session.save（via localApi.api save.full）', () => session.save(via));

    // 讀：save.load
    const L: any = await api.query('save.load', {});
    const snap: any = L?.result?.snapshot ?? null;
    if (!snap) { say(`[fail] save.load 無快照：${JSON.stringify(L).slice(0, 300)}`); flush(); return; }
    say(`save.load 快照頂層鍵數：${Object.keys(snap).length}`);

    // 計數（從 save.load 讀回的快照算）
    const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
    const holdersObj = snap.tallyHoldings?.holders ?? snap.tallyHoldings ?? {};
    const deckLen = arr(snap.deck).length;
    const tallyCount = Array.isArray(snap.tallyCards) ? snap.tallyCards.length : Object.keys(snap.tallyCards ?? {}).length;
    const holdCount = Object.values(holdersObj ?? {}).filter((v) => typeof v === 'string' && v).length;
    const gearEquipped = arr(snap.inventoryRecords ?? snap.inventory).filter((r: any) => r?.Gear_ID && r.equippedBy).length;
    const gearAll = arr(snap.inventoryRecords ?? snap.inventory).filter((r: any) => r?.Gear_ID).length;
    const stableHorses = Object.keys(snap.stable?.horses ?? snap.stable?.owned ?? snap.stable ?? {}).filter((k) => k !== 'schemaVersion').length;
    const academyCommitted = snap.academy?.committed?.childId ?? snap.academyRecord?.committed?.childId ?? null;
    const lifeBonds = arr(snap.lifeBonds);
    say('');
    say('── 計數（save.load 讀回）──');
    say(`卡組 deck：${deckLen}  ${JSON.stringify(snap.deck)}`);
    say(`兵符 tallyCards：${tallyCount}；已上身（tallyHoldings 非空）：${holdCount}  ${JSON.stringify(Object.fromEntries(Object.entries(holdersObj ?? {}).filter(([, v]) => v)))}`);
    say(`裝備 gear 紀錄：${gearAll}（已穿：${gearEquipped}）`);
    say(`坐騎 stable：${stableHorses}  ${JSON.stringify(snap.stable ?? null).slice(0, 200)}`);
    say(`學府 academy committed childId：${academyCommitted}；lastAcademyGraduate：${JSON.stringify(snap.lastAcademyGraduate ?? null)}`);
    say(`婚配 lifeBonds：${lifeBonds.length}`);
    say(`讀回 snapshot 含 commandOutbox：${'commandOutbox' in snap ? '是（異常）' : '否（正常，已拿掉）'}`);

    // 匯出（adapter 原始 player.save，唯讀）
    const raw = await adapter.get(MAIN);
    writeFileSync(OUT_JSON, JSON.stringify({ sample: 'r59-sample2', base: BASE, kv: { [MAIN]: raw } }, null, 2));
    say('');
    say(`匯出 ${OUT_JSON}`);
    say(`sha256 r59-sample2.json ${sha256(OUT_JSON)}`);
    flush();
}

main().catch((e) => { say(`[fatal] ${(e as Error).stack ?? e}`); flush(); console.error(e); }).finally(() => process.exit(0));
