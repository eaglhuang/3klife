/**
 * SaveCompatTotal — 整體存檔相容（PROG-2-11043）
 *
 * 把分散在各功能測試裡的存檔相容點串成一支整體測試：
 *   1. 最舊格式存檔（1.0.0，沒有任何新欄位）：載入→遷移→存檔→再載入，欄位有安全預設，金／銀兩總量守恆。
 *   2. 新格式存檔往返：生活圈掛單與成品庫存、季節、薪資帳本 warned、糧草下架 grainDelist、
 *      首次造訪旗標、府庫與銀兩，存檔後逐欄位不丟失。
 *   3. 損壞欄位（型別錯、負數、NaN）：有回退規則的欄位不崩潰、回退預設。
 *   4. sync06 /sync/delta 白名單與 PlayerSaveSnapshot 頂層欄位、validate 讀回欄位交叉檢查。
 *
 * Unity 對照：像一支 EditMode 整合測試，拿舊版與新版 .sav 各跑一遍讀寫，逐欄位比對。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { SAVE_VERSION_LATEST } from '../assets/scripts/core/storage/SaveVersion';
import { SAVE_EXTRA_KEYS } from '../assets/scripts/core/storage/SaveExtraFields';
import {
    PlayerSaveService,
    PLAYER_SAVE_KEY,
    PLAYER_SAVE_SCHEMA_VERSION,
    validatePlayerSaveSnapshot,
} from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import { ECONOMY_SAVE_DEFAULT } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { guardEconomySlice } from '../assets/scripts/core/economy/EconomySaveGuard';
import { SYNC_PATCH_ROOT_KEYS } from '../server/schema/sync06-patch-whitelist';
import { FIRST_YEAR_SAVE_HELD_BACK_ROOTS } from '../assets/scripts/core/systems/FirstYearSaveHeldBack';

type RawSave = Record<string, any>;

/** 寫檔時才補的流水號與新局旗標，不算往返內容 */
const withoutWriteMarks = ({ progressSeq: _seq, pristine: _pristine, ...rest }: RawSave): RawSave => rest;

const PLAYER_SAVE_SERVICE_PATH = path.resolve(__dirname, '../assets/scripts/core/services/PlayerSaveService.ts');

/** 最舊格式（1.0.0）：只有早期欄位，血緣欄位是舊名（fatherId／clanId／originalSurname）。 */
function oldFormatSave(): RawSave {
    return {
        schemaVersion: PLAYER_SAVE_SCHEMA_VERSION,
        saveVersion: '1.0.0',
        savedAt: '2026-01-01T00:00:00.000Z',
        gameTime: createInitialGameTimeState(),
        roster: [
            {
                id: 'G1',
                name: '甲',
                surname: '李',
                originalSurname: '趙',
                fatherId: 'G9',
                motherId: 'G8',
                clanId: 'C1',
                clanName: '舊家',
            },
        ],
        discoveryLevel: 2,
        discoveryExp: 5,
        clearedStageIds: ['encounter-001'],
        economy: { treasury: { gold: 500, grain: 300 }, personalGold: { G1: 20 } },
        familyState: { v: 1, members: [], branches: [], silver: 80 },
    };
}

/** 新格式：每個新欄位都放上非預設值，用來檢查往返不丟欄位。 */
function newFormatSave(): RawSave {
    return {
        ...oldFormatSave(),
        saveVersion: SAVE_VERSION_LATEST,
        economy: { treasury: { gold: 900, grain: 300 }, personalGold: { G1: 40 } },
        familyState: { v: 1, members: [], branches: [], silver: 250 },
        marketListings: [
            {
                id: 'L1',
                sellerId: 'G1',
                itemId: 'ITEM_GOOD_TEA_ROAST',
                count: 3,
                unitPriceGold: 10,
                buyerId: null,
                createdSeason: 2,
                settledAt: null,
            },
        ],
        generalProductStock: { G1: { ITEM_GOOD_TEA_ROAST: 5 } },
        generalSeasonProductSeason: 3,
        salaryLedger: { arrears: { G2: 2 }, lastSettledSeason: 4, warned: ['G2'] },
        grainDelist: { armed: false, lastFood: 120 },
        matchmakerFirstVisitDone: true,
        lifeSkills: { G1: { cooking: 12.5 } },
    };
}

/** 金兩總量：府庫黃金＋所有個人錢包黃金，銀兩為家族銀兩。 */
function goldTotal(snap: RawSave): number {
    const personal = Object.values((snap.economy?.personalGold ?? {}) as Record<string, number>);
    return (snap.economy?.treasury?.gold ?? 0) + personal.reduce((sum, v) => sum + v, 0);
}

function silverTotal(snap: RawSave): number {
    return snap.familyState?.silver ?? 0;
}

function sameJson(expected: unknown, actual: unknown): boolean {
    return JSON.stringify(expected) === JSON.stringify(actual);
}

/** 讀取 PlayerSaveSnapshot 介面宣告的頂層欄位（與 ServerSchemaSync06.test.ts 同一抽取法）。 */
function snapshotInterfaceKeys(): string[] {
    const source = fs.readFileSync(PLAYER_SAVE_SERVICE_PATH, 'utf8');
    const start = source.indexOf('export interface PlayerSaveSnapshot {');
    const end = source.indexOf('\n}', start);
    return source
        .slice(start, end)
        .split('\n')
        .map((line) => /^    ([A-Za-z_][A-Za-z0-9_]*)\??:/.exec(line))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => m[1]);
}

/** validatePlayerSaveSnapshot 函式本體中讀取 snapshot.<欄位> 的欄位（讀回端有處理的欄位）。 */
function validateReadKeys(): Set<string> {
    const source = fs.readFileSync(PLAYER_SAVE_SERVICE_PATH, 'utf8');
    const start = source.indexOf('export function validatePlayerSaveSnapshot(');
    const end = source.indexOf('\n}\n', start);
    const body = source.slice(start, end);
    const keys = new Set<string>();
    for (const m of body.matchAll(/snapshot\.([A-Za-z_][A-Za-z0-9_]*)/g)) keys.add(m[1]);
    return keys;
}

export function createSaveCompatTotalSuite(): TestSuite {
    const suite = new TestSuite('SaveCompatTotal (整體存檔相容 PROG-2-11043)');

    suite.test('最舊格式存檔：載入→遷移→存檔→再載入，欄位安全預設、金銀守恆', async () => {
        const adapter = new MemoryStorageAdapter();
        const old = oldFormatSave();
        const before = { gold: goldTotal(old), silver: silverTotal(old) };
        await adapter.init();
        await adapter.set(PLAYER_SAVE_KEY, old);

        const service = new PlayerSaveService(adapter);
        const first = await service.load();
        assert.isTrue(first !== null, '舊檔應能載入');
        const snap = first as RawSave;
        assert.equals(PLAYER_SAVE_SCHEMA_VERSION, snap.schemaVersion);
        assert.equals(SAVE_VERSION_LATEST, snap.saveVersion, '遷移後版號應升到最新');

        // 血緣遷移：舊名改新名，舊的 originalSurname 回填到 surname
        const roster = snap.roster[0] as RawSave;
        assert.equals('趙', roster.surname);
        assert.equals('舊家', roster.shimenName);
        assert.equals(undefined, roster.originalSurname);
        assert.equals(undefined, roster.clanId);
        assert.isTrue(Array.isArray(roster.mentorIds) && roster.mentorIds.includes('G9') && roster.mentorIds.includes('G8'));

        // 新欄位安全預設（沒有就是空；讀取端用 ?? 補預設）
        assert.isTrue(sameJson([], snap.marketListings ?? []), '掛單預設空表');
        assert.isTrue(sameJson({}, snap.generalProductStock ?? {}), '成品庫存預設空');
        assert.equals(undefined, snap.generalSeasonProductSeason, '季節欄位舊檔缺席');
        assert.isFalse(Boolean(snap.matchmakerFirstVisitDone), '首次造訪旗標預設 false');
        assert.isTrue(snap.salaryLedger === undefined || Array.isArray(snap.salaryLedger.warned ?? []), 'warned 預設空');

        // 守恆
        assert.equals(before.gold, goldTotal(snap), '舊檔載入後黃金總量不變');
        assert.equals(before.silver, silverTotal(snap), '舊檔載入後銀兩總量不變');

        // 存檔後再載入：內容一致、遷移不重做、總量仍守恆
        await service.save(snap as any);
        const persisted = (await adapter.get<RawSave>(PLAYER_SAVE_KEY))!;
        assert.equals(undefined, (persisted.roster[0] as RawSave).clanName, '存檔後不留舊血緣欄位');
        const second = (await service.load()) as RawSave;
        assert.isTrue(sameJson(withoutWriteMarks(snap), withoutWriteMarks(second)), '第二次載入與第一次內容完全一致（冪等）');
        assert.equals(before.gold, goldTotal(second));
        assert.equals(before.silver, silverTotal(second));
        assert.isFalse(service.lastLoadRecoveredFromBackup());
    });

    suite.test('新格式存檔往返：每個新欄位逐欄位斷言，存檔後不丟失', async () => {
        const adapter = new MemoryStorageAdapter();
        const raw = newFormatSave();
        await adapter.init();
        await adapter.set(PLAYER_SAVE_KEY, raw);
        const service = new PlayerSaveService(adapter);

        const expectFields = (snap: RawSave, label: string) => {
            assert.equals(SAVE_VERSION_LATEST, snap.saveVersion, `${label}：版號`);
            assert.isTrue(sameJson(raw.marketListings, snap.marketListings), `${label}：掛單表`);
            assert.isTrue(sameJson(raw.generalProductStock, snap.generalProductStock), `${label}：成品庫存`);
            assert.equals(3, snap.generalSeasonProductSeason, `${label}：季節`);
            assert.isTrue(sameJson(raw.salaryLedger, snap.salaryLedger), `${label}：薪資帳本含 warned`);
            assert.isTrue(sameJson(raw.grainDelist, snap.grainDelist), `${label}：糧草下架狀態`);
            assert.equals(true, snap.matchmakerFirstVisitDone, `${label}：首次造訪旗標`);
            assert.isTrue(sameJson(raw.economy, snap.economy), `${label}：府庫與個人錢包`);
            assert.equals(250, silverTotal(snap), `${label}：銀兩`);
            assert.isTrue(sameJson(raw.lifeSkills, snap.lifeSkills), `${label}：生活技能`);
            assert.equals(5, raw.generalProductStock.G1.ITEM_GOOD_TEA_ROAST, `${label}：原始資料未被改寫`);
        };

        const first = (await service.load()) as RawSave;
        expectFields(first, '讀入');
        await service.save(first as any);
        const second = (await service.load()) as RawSave;
        expectFields(second, '存檔後讀回');
        assert.isTrue(sameJson(withoutWriteMarks(first), withoutWriteMarks(second)), '往返前後整份快照一致');
    });

    suite.test('損壞欄位：型別錯、負數、NaN 不崩潰，回退預設', async () => {
        const adapter = new MemoryStorageAdapter();
        const raw = newFormatSave();
        raw.economy = { treasury: { gold: 'abc', grain: Number.NaN }, personalGold: { G1: 'x', G2: -5 } };
        raw.familyState = { v: 1, members: [], branches: [], silver: -10 };
        raw.marketListings = [
            { id: 'L1', sellerId: 'G1', itemId: 'ITEM_GOOD_TEA_ROAST', count: -3, unitPriceGold: 10 },
            { id: 'L2', sellerId: 'G1', itemId: 'ITEM_GOOD_TEA_ROAST', count: Number.NaN, unitPriceGold: 10 },
            'not-an-object',
        ];
        raw.generalProductStock = { G1: { ITEM_GOOD_TEA_ROAST: 'lots', ITEM_X: -1 }, G2: 'bad' };
        raw.salaryLedger = { arrears: 'bad', lastSettledSeason: Number.NaN, warned: 'G2' };
        raw.grainDelist = { armed: 'yes', lastFood: Number.NaN };
        // 負數 lastFood 也視為壞值（糧草不會是負數），回退 null
        const negativeFood = { ...newFormatSave(), grainDelist: { armed: true, lastFood: -5 } };
        const negSnap = validatePlayerSaveSnapshot(negativeFood) as RawSave;
        assert.equals(null, negSnap.grainDelist.lastFood, '糧草負數回退 null');
        // 府庫黃金負數回退預設（不可能有負金）
        const negGold = validatePlayerSaveSnapshot({ ...newFormatSave(), economy: { treasury: { gold: -50, grain: 300 }, personalGold: {} } }) as RawSave;
        assert.equals(ECONOMY_SAVE_DEFAULT.treasury.gold, guardEconomySlice(negGold.economy).treasury.gold, '府庫黃金負數經守衛回退預設');
        raw.matchmakerFirstVisitDone = 'yes';
        await adapter.init();
        await adapter.set(PLAYER_SAVE_KEY, raw);
        const service = new PlayerSaveService(adapter);

        let snap: RawSave | null = null;
        let threw = false;
        try {
            snap = (await service.load()) as RawSave;
        } catch {
            threw = true;
        }
        assert.isFalse(threw, '損壞欄位不應讓整份存檔讀取失敗');
        assert.isTrue(snap !== null);
        const s = snap as RawSave;

        assert.equals(ECONOMY_SAVE_DEFAULT.treasury.gold, s.economy.treasury.gold, '黃金壞值回退預設');
        assert.equals(ECONOMY_SAVE_DEFAULT.treasury.grain, s.economy.treasury.grain, '糧草 NaN 回退預設');
        // 讀檔端（GameSession 還原）再過一次 guardEconomySlice：負數歸零、非數字丟棄
        const guarded = guardEconomySlice(s.economy);
        assert.isTrue(Object.values(guarded.personalGold).every((v) => Number.isFinite(v) && v >= 0), '個人黃金經守衛後只留合法非負數字');
        assert.equals(undefined, s.familyState?.silver, '銀兩負數不寫入（視為尚未動用）');
        assert.isTrue(sameJson([], s.marketListings ?? []), '負數與 NaN 掛單被丟棄');
        assert.isTrue(sameJson({}, s.generalProductStock ?? {}), '壞庫存（非數字、負數、非物件）全部丟棄');
        assert.isTrue(sameJson({ arrears: {}, lastSettledSeason: null, warned: [] }, s.salaryLedger), '薪資帳本壞值回退預設（warned 非陣列→空表）');
        assert.isTrue(sameJson({ armed: true, lastFood: null }, s.grainDelist), '糧草下架：armed 非 false 視為武裝、lastFood NaN 回退 null');
        assert.equals(false, Boolean(s.matchmakerFirstVisitDone), '旗標壞值不視為已造訪');

        // 壞值的存檔再讀回也要安全（不會把 NaN 寫進去）
        await service.save(s as any);
        const again = (await service.load()) as RawSave;
        assert.isTrue(Number.isFinite(again.economy.treasury.gold), '存檔後黃金仍為有限數');
        assert.isTrue(Number.isFinite(again.economy.treasury.grain), '存檔後糧草仍為有限數');
    });

    suite.test('損壞欄位：季節必須是非負整數（既有設計：整份讀取失敗，由備份退回）', async () => {
        const raw = newFormatSave();
        raw.generalSeasonProductSeason = -1;
        let threw = false;
        try {
            validatePlayerSaveSnapshot(raw);
        } catch {
            threw = true;
        }
        assert.isTrue(threw, '負數季節應拋錯，交給備份退回流程');
    });

    suite.test('交叉檢查：sync06 白名單 = PlayerSaveSnapshot 頂層欄位；讀回端有處理的欄位都在白名單內', () => {
        // 暫緩上傳的欄位還沒進伺服器白名單
        // worldCityOwners 是天下六欄的一員，延後上傳（SyncDeltaDefer.SAVE_ROOT_GROUPS），白名單還沒收
        const iface = [...new Set(snapshotInterfaceKeys())].filter((k) => !FIRST_YEAR_SAVE_HELD_BACK_ROOTS.includes(k) && k !== 'worldCityOwners'
            // 打聽情報兩欄只留本機（IntelSaveHeldBack），伺服器未收
            && k !== 'intelBought' && k !== 'falseIntel'
            // 存檔三欄位：伺服器未收（加白名單前只留本機）
            && k !== 'progressSeq' && k !== 'pristine' && k !== 'heirCards' && k !== 'unificationSeen'
            // 城市規模與經驗：伺服器未收，先只留本機
            && k !== 'cityDev'
            // v66 底座八欄：伺服器未收，先只留本機（SaveExtraFields；送伺服器前由 SyncServerRoots 濾掉）
            && !(SAVE_EXTRA_KEYS as readonly string[]).includes(k)).sort();
        const whitelist = [...SYNC_PATCH_ROOT_KEYS].sort();
        const onlyIface = iface.filter((k) => !whitelist.includes(k));
        const onlyWhitelist = whitelist.filter((k) => !iface.includes(k));
        assert.equals(0, onlyIface.length, `介面有、白名單缺（/sync/delta 會拒寫）：${onlyIface.join(', ')}`);
        assert.equals(0, onlyWhitelist.length, `白名單有、介面沒有：${onlyWhitelist.join(', ')}`);

        // 讀回端：介面宣告但 validatePlayerSaveSnapshot 完全沒讀的欄位，存檔時會被丟掉
        const read = validateReadKeys();
        // 讀回端透過輔助函式間接讀取（不是 snapshot.<欄位> 形式），在此明列；其他新欄位一律要直接處理
        const viaHelper = new Set(["saveVersion", "npcPlayerId", "npcMemory"]);
        const droppedOnSave = iface.filter((k) => !read.has(k) && !viaHelper.has(k));
        assert.equals(0, droppedOnSave.length, `介面有、讀回端沒處理（存檔會丟欄位）：${droppedOnSave.join(', ')}`);
    });

    return suite;
}
