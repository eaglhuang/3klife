/**
 * LateWorldEvents.test.ts — 第 7～10 年新事件（預覽版，?lateWorldEvents=1 才併入）
 *
 * 鎖住：旗標預設關、年份窗為季序號 24～39、條目 schema 與主目錄同格式、
 * 效果的 role／stat 合法且數值落在主目錄同 role|stat 的既有範圍內、每個選項有得有失、
 * 文字都有繁中後備字、不出現「AI」「系統」，天災不寫死傷。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { lateWorldEntriesFor, lateWorldEventsFlagged } from '../assets/scripts/core/systems/LateWorldEvents';
import { WORLD_EVENT_PENDING_ZH } from '../assets/scripts/core/systems/WorldEventPendingText';
import { directWorldStage, loadWorldStageData, normalizeCatalog } from '../assets/scripts/core/systems/WorldStageDirector';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage');
const KINDS = [
    'trade', 'gift', 'diplomacy', 'summit', 'war', 'scheme', 'intel', 'assassination',
    'marriage', 'beauty_show', 'disaster', 'unrest', 'barbarian', 'domestic',
];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const ROLES = ['actor', 'target', 'player'];
const STATS = ['money', 'grain', 'troops', 'morale', 'prestige', 'relation'];

type Effect = { role: string; stat: string; delta: number };
type Late = {
    id: string; kind: string; minSeason: number; maxSeason: number;
    trigger: { seasons: string[]; strength: string; relation: [number, number]; needsTarget: boolean };
    baseWeight: number; personalityCoef: Record<string, number>; effects: Effect[];
    headlineKey: string; involvesPlayer: boolean; declaration: boolean; harassment: boolean;
    playerChoices?: { id: string; labelKey: string; effects: Effect[] }[];
};

function loadJson<T>(name: string): T {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')) as T;
}

export function createLateWorldEventsSuite(): TestSuite {
    const suite = new TestSuite('LateWorldEvents (第 7～10 年天下大勢新事件，預覽版)');
    const late = loadJson<{ events: Late[] }>('late-world-event-catalog.json').events;
    const main = loadJson<{ events: { effects: Effect[]; playerChoices?: { effects: Effect[] }[] }[] }>('world-event-catalog.json').events;

    /** 主目錄每個 role|stat 的既有數值範圍（效果與選項效果合併） */
    const range = new Map<string, [number, number]>();
    for (const ev of main) {
        for (const e of [...ev.effects, ...(ev.playerChoices ?? []).flatMap((c) => c.effects)]) {
            const k = `${e.role}|${e.stat}`;
            const cur = range.get(k);
            range.set(k, cur ? [Math.min(cur[0], e.delta), Math.max(cur[1], e.delta)] : [e.delta, e.delta]);
        }
    }

    suite.test('旗標預設關：沒有預覽建置或網址沒帶 ?lateWorldEvents=1 都不併入', () => {
        assert.isFalse(lateWorldEventsFlagged(false, '?lateWorldEvents=1'));
        assert.isFalse(lateWorldEventsFlagged(true, ''));
        assert.isFalse(lateWorldEventsFlagged(true, '?lateWorldEvents=10'));
        assert.isFalse(lateWorldEventsFlagged(true, '?intelForecast=1'));
        assert.isTrue(lateWorldEventsFlagged(true, '?x=1&lateWorldEvents=1'));
    });

    suite.test('年份窗：季序號 24（第 7 年春）到 39（第 10 年冬）；窗外一件都不給', () => {
        assert.equals(0, lateWorldEntriesFor(23).length);
        assert.equals(16, lateWorldEntriesFor(24).length);
        assert.equals(18, lateWorldEntriesFor(39).length);
        assert.equals(0, lateWorldEntriesFor(40).length);
        assert.equals(18, late.length);
    });

    suite.test('每件都是涉及主公的事件、2～3 個選項、kind 合法、季節合法', () => {
        const ids = new Set<string>();
        for (const e of late) {
            assert.isTrue(!ids.has(e.id));
            ids.add(e.id);
            assert.isTrue(!main.some((m) => (m as unknown as { id: string }).id === e.id));
            assert.isTrue(KINDS.includes(e.kind));
            assert.isTrue(e.trigger.seasons.length > 0 && e.trigger.seasons.every((s) => SEASONS.includes(s)));
            assert.isTrue(e.involvesPlayer === true && e.declaration === false && e.harassment === false);
            assert.isTrue(e.baseWeight > 0);
            const n = e.playerChoices?.length ?? 0;
            assert.isTrue(n >= 2 && n <= 3);
            assert.equals(n, new Set((e.playerChoices ?? []).map((c) => c.id)).size);
        }
    });

    suite.test('效果的 role、stat 合法，數值落在主目錄同 role|stat 的既有範圍內', () => {
        for (const e of late) {
            const effects = [...e.effects, ...(e.playerChoices ?? []).flatMap((c) => c.effects)];
            for (const x of effects) {
                assert.isTrue(ROLES.includes(x.role) && STATS.includes(x.stat) && Number.isInteger(x.delta));
                const r = range.get(`${x.role}|${x.stat}`);
                assert.isTrue(r !== undefined, `${e.id} ${x.role}|${x.stat} 主目錄沒有`);
                assert.isTrue(x.delta >= r![0] && x.delta <= r![1], `${e.id} ${x.role}|${x.stat}=${x.delta} 超出 ${r}`);
            }
        }
    });

    suite.test('每個選項有得有失（至少一項正、一項負）', () => {
        for (const e of late) {
            for (const c of e.playerChoices ?? []) {
                const d = c.effects.map((x) => x.delta);
                assert.isTrue(d.some((x) => x > 0) && d.some((x) => x < 0), `${e.id}/${c.id}`);
            }
        }
    });

    suite.test('標題與選項都有繁中後備字；不出現「AI」「系統」；天災不寫死傷', () => {
        for (const e of late) {
            const texts = [e.headlineKey, ...(e.playerChoices ?? []).map((c) => c.labelKey)];
            for (const key of texts) assert.isTrue(typeof WORLD_EVENT_PENDING_ZH[key] === 'string', key);
            for (const key of texts) {
                const text = WORLD_EVENT_PENDING_ZH[key];
                assert.isTrue(!/AI/.test(text) && !text.includes('系統'), key);
                if (e.kind === 'disaster') assert.isTrue(!/死|傷|亡|血/.test(text), key);
            }
        }
    });

    suite.test('併入後：第 7 年可抽到新事件，第 6 年以前不會出現', () => {
        const nations = createRivalWorld().nations;
        const base = loadWorldStageData();
        const withLate = (season: number) => ({ ...base, catalog: [...base.catalog, ...normalizeCatalog({ events: lateWorldEntriesFor(season) })] });
        const lateIds = new Set(late.map((e) => e.id));
        let hitAt24 = 0;
        for (let seed = 0; seed < 20; seed++) {
            hitAt24 += directWorldStage({ season: 24, nations, seed, data: withLate(24) }).events.filter((e) => lateIds.has(String(e.entryId))).length;
        }
        assert.isTrue(hitAt24 > 0, '第 7 年春應該抽得到新事件');
        assert.equals(0, lateWorldEntriesFor(23).length);
    });

    return suite;
}
