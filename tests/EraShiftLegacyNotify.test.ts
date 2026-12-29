/**
 * EraShiftLegacyNotify — 舊分支（eraCities、天下大亂新開關、諸侯成長都關著）天下大亂真的重排時，
 * 也發 GAME_SESSION_EVENTS.EraReshuffled，大廳才會顯示 ERA_SHIFT_TEXT。
 *
 * 規則：
 *   - 真的重排（城主表有變動）→ 恰一次；沒達門檻 → 0 次；重排但城主表 0 變動 → 0 次；
 *   - 存檔後讀檔不重發；城表分支（eraCities 開）仍恰一次，不因舊分支多發；
 *   - 文字走翻譯鍵（i18n-requests），缺鍵時回退原文；zhTW 與 ERA_SHIFT_TEXT 逐字相同。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setEraChaos } from '../assets/scripts/core/systems/EraShiftByCities';
import { homeCityId, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { CITY_ORDER } from '../assets/scripts/core/world/WorldCityOwnerCode';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import { ERA_SHIFT_TEXT, ERA_SHIFT_TEXT_KEY } from '../assets/scripts/core/systems/RivalRulerLines';
import type { WorldCity } from '../assets/scripts/shared/lords/WorldTruth';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { sys } from 'cc';

const SEAT = 'sili';
/** 年度評估季（與 EraShiftByCities 測試同一季） */
const SEASON = 32;
const PRE_SEASONS = 3;

type Raw = {
    _tickEraShift: (w: RivalWorld) => void;
    /** GameClock.state 是複本的 getter，改季數要動底下的 _state */
    _clock: { _state: { totalSeasonsElapsed: number } };
    _worldSave: { worldCities?: Record<string, WorldCity> };
    _cityOwnerCode: Record<string, string> | null;
    _rivals: RivalWorld;
    _emit: (name: string, payload: unknown) => void;
    playerHallMapSeat: string;
};

function gen(id: string, age: number): GeneralConfig {
    return {
        id, name: id, faction: 'player', gender: '男', age, hp: 900, str: 80, int: 60, lea: 70, pol: 50, cha: 50, luk: 40, ep: 70,
        maxLifespan: 90, vitality: 100, maxVitality: 100, fatherId: 'father', templateId: `${id}-1`,
    } as unknown as GeneralConfig;
}

function build(adapter: MemoryStorageAdapter): GameSession {
    const s = new GameSession(17);
    s.setRosterStore(new InMemoryRosterStore([gen('zhao', 28), gen('cao', 30)]));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setAutoSave(false);
    s.setRandomSource(() => 0.99);
    return s;
}

/** 魏國獨大（400 領土）：舊算法觸發重排 */
function dominantWei(): RivalWorld {
    const world = createRivalWorld();
    return { nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, territories: 400 } : n)) };
}

/** 玩家只占開局主城，其餘城全歸 wu：重排前後城主表一定不同 */
function allWuButHome(): Record<string, WorldCity> {
    const home = homeCityId(SEAT);
    return Object.fromEntries(CITY_ORDER.map((id) => [id, { ownerId: id === home ? 'player' : 'wu', garrison: 7 }]));
}

function seedOwners(raw: Raw, tableOn: boolean, cities: Record<string, WorldCity>): void {
    setWorldTableOnForTest(tableOn);
    if (tableOn) raw._worldSave = { ...raw._worldSave, worldCities: cities };
    else raw._cityOwnerCode = Object.fromEntries(Object.entries(cities).map(([id, c]) => [id, c.ownerId]));
}

/** 計數 EraReshuffled 事件 */
function countReshuffles(s: GameSession): { n: number } {
    const raw = s as unknown as Raw;
    const c = { n: 0 };
    const emitOrig = raw._emit.bind(s);
    raw._emit = (name: string, payload: unknown) => {
        if (name === GAME_SESSION_EVENTS.EraReshuffled) c.n++;
        emitOrig(name, payload);
    };
    return c;
}

/** 開一局、推 3 季，之後直接在年度評估季呼叫換季評估（舊分支：eraCities、eraChaos、rivalGrowth 都關） */
async function newSession(adapter: MemoryStorageAdapter = new MemoryStorageAdapter()): Promise<{ s: GameSession; raw: Raw }> {
    services().initialize();
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');
    setV66Switch('eraCities', false);
    setEraChaos(false);
    setPreviewUrlSwitches(true);
    (globalThis as { location?: { search: string } }).location = { search: '?cityTribute=1' };
    const s = build(adapter);
    s.startNewGame(31);
    await s.setRivals(createRivalWorld());
    for (let i = 0; i < PRE_SEASONS; i++) await s.advanceSeason();
    const raw = s as unknown as Raw;
    raw._clock._state.totalSeasonsElapsed = SEASON;
    return { s, raw };
}

function resetFlags(): void {
    setWorldTableOnForTest(null);
    setV66Switch('eraCities', null);
    setEraChaos(null);
    setPreviewUrlSwitches(false);
}

/** 讀翻譯請求檔：找出 ERA_SHIFT_TEXT_KEY 的所有條目 */
function requestEntries(): Array<{ file: string; key: string; zhTW: string }> {
    const dir = path.join(__dirname, '..', 'i18n-requests');
    const out: Array<{ file: string; key: string; zhTW: string }> = [];
    for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.json') || f.startsWith('_') || f.endsWith('.translations.json') || f === 'i18n-request.schema.json') continue;
        const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { requests?: Array<{ key: string; zhTW: string }> };
        for (const r of doc.requests ?? []) if (r.key === ERA_SHIFT_TEXT_KEY) out.push({ file: f, key: r.key, zhTW: r.zhTW });
    }
    return out;
}

export function createEraShiftLegacyNotifySuite(): TestSuite {
    const suite = new TestSuite('EraShiftLegacyNotify');

    suite.test('舊分支真的重排（城主表有變動）→ EraReshuffled 恰一次（城表開／關兩種）', async () => {
        for (const tableOn of [true, false]) {
            const { s, raw } = await newSession();
            try {
                seedOwners(raw, tableOn, allWuButHome());
                const c = countReshuffles(s);
                raw._tickEraShift(dominantWei());
                assert.equals(1, c.n, `tableOn=${tableOn} 重排應恰一次`);
            } finally { resetFlags(); }
        }
    });

    suite.test('沒達門檻（不重排）→ 0 次', async () => {
        const { s, raw } = await newSession();
        try {
            seedOwners(raw, true, allWuButHome());
            const c = countReshuffles(s);
            raw._tickEraShift(createRivalWorld());
            assert.equals(0, c.n, '未達門檻不應發事件');
        } finally { resetFlags(); }
    });

    suite.test('重排但城主表 0 變動 → 0 次', async () => {
        const { s, raw } = await newSession();
        try {
            seedOwners(raw, true, allWuButHome());
            // 先重排一次，得到重排後的城主表；再在同一張表上重排：城主表不再動，就不發
            raw._tickEraShift(dominantWei());
            const settled = raw._worldSave.worldCities;
            assert.isTrue(settled !== undefined && Object.keys(settled).length > 0, '第一次重排應留下城表');
            const c = countReshuffles(s);
            raw._tickEraShift(dominantWei());
            assert.equals(0, c.n, '城主表沒變就不發');
        } finally { resetFlags(); }
    });

    suite.test('存檔後讀檔不重發', async () => {
        const adapter = new MemoryStorageAdapter();
        const { s, raw } = await newSession(adapter);
        try {
            seedOwners(raw, true, allWuButHome());
            const first = countReshuffles(s);
            raw._tickEraShift(dominantWei());
            assert.equals(1, first.n, '先確認重排本身有發一次');
            await s.save();
            // 讀檔端：新 Session、同一份存檔，不呼叫 setRivals、不換季
            const b = build(adapter);
            const c = countReshuffles(b);
            assert.isTrue(await b.load(), '讀檔成功');
            assert.equals(0, c.n, '讀檔不得發 EraReshuffled');
        } finally { resetFlags(); }
    });

    suite.test('城表分支（eraCities 開）仍恰一次', async () => {
        const { s, raw } = await newSession();
        try {
            setV66Switch('eraCities', true);
            seedOwners(raw, true, allWuButHome());
            // 城表分支要連續多季過門檻：先把連續季數墊到足夠，只為了讓這一季能重排
            (raw as unknown as { _eraStreak: number })._eraStreak = 10;
            const c = countReshuffles(s);
            raw._tickEraShift(dominantWei());
            assert.equals(1, c.n, `城表分支重排應恰一次（實得 ${c.n}，streak=${(raw as unknown as { _eraStreak: number })._eraStreak}）`);
        } finally { resetFlags(); }
    });

    suite.test('文字經翻譯鍵取得，zhTW 與 ERA_SHIFT_TEXT 逐字相同', () => {
        const entries = requestEntries();
        assert.equals(1, entries.length, `ERA_SHIFT_TEXT_KEY「${ERA_SHIFT_TEXT_KEY}」應在 i18n-requests 出現恰一次`);
        assert.equals(ERA_SHIFT_TEXT, entries[0].zhTW, 'zhTW 與原文逐字相同');
        // 缺鍵（多語系未載入）時回退原文
        assert.equals(ERA_SHIFT_TEXT, services().i18n.tr(ERA_SHIFT_TEXT_KEY, ERA_SHIFT_TEXT), '缺鍵回退原文');
    });

    return suite;
}
