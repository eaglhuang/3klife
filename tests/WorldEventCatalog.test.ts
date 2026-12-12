/**
 * WorldEventCatalog.test.ts — 天下大勢事件目錄 JSON 驗證（PROG-2-11253）
 *
 * 鎖住：world-event-catalog.json 的 14 種 kind 各至少 4 筆、總數 ≥ 56；欄位型別與範圍正確；
 * 涉及主公的事件有 2～3 個選項、其餘沒有；所有 headlineKey／labelKey 在四語系都有字串；
 * 玩家可見文字不出現「AI」「系統」，天災不寫死傷。
 */
import { ALLY_AID_EVENT_STAGES, allyAidHeadlineKey } from '../assets/scripts/core/systems/diplomacy/AllyAidWorldEvents';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { WORLD_EVENT_PENDING_ZH } from '../assets/scripts/core/systems/WorldEventPendingText';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const KINDS = [
    'trade', 'gift', 'diplomacy', 'summit', 'war', 'scheme', 'intel', 'assassination',
    'marriage', 'beauty_show', 'disaster', 'unrest', 'barbarian', 'domestic',
];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const STRENGTHS = ['stronger', 'weaker', 'any'];
const ROLES = ['actor', 'target', 'player'];
const STATS = ['money', 'grain', 'troops', 'morale', 'prestige', 'relation'];
const TRAITS = ['aggression', 'ambition', 'greed', 'honor', 'cunning', 'charm', 'caution'];
const TRIBES = ['NANMAN', 'WUHUAN', 'XIANBEI', 'QIANG', 'SHANYUE', 'XIONGNU'];
const DISASTER_SEASONS: Record<string, string[]> = {
    disaster_spring_cold_snap: ['spring'],
    disaster_drought_dance: ['summer'],
    disaster_flood_fish: ['summer'],
    disaster_locust_swarm: ['autumn'],
    disaster_roof_blown: ['winter'],
};

type Effect = { role: string; stat: string; delta: number };
type Catalog = {
    kinds: string[];
    events: {
        id: string; kind: string;
        trigger: { seasons: string[]; strength: string; relation: [number, number]; needsTarget: boolean };
        baseWeight: number; personalityCoef: Record<string, number>;
        effects: Effect[]; headlineKey: string; involvesPlayer: boolean; tribeId?: string;
        playerChoices?: { id: string; labelKey: string; effects: Effect[] }[];
    }[];
};

function loadJson<T>(name: string): T {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')) as T;
}

function checkEffects(effects: Effect[]): boolean {
    return effects.every((e) => ROLES.includes(e.role) && STATS.includes(e.stat) && Number.isInteger(e.delta));
}

export function createWorldEventCatalogSuite(): TestSuite {
    const suite = new TestSuite('WorldEventCatalog (天下大勢事件目錄 PROG-2-11253)');
    const catalog = loadJson<Catalog>('world-event-catalog.json');
    const strings = loadJson<Record<string, Record<string, string>>>('world-event-strings.json');

    suite.test('14 種 kind 各至少 4 筆，總數 ≥ 56', () => {
        assert.equals(KINDS.length, catalog.kinds.length);
        for (const kind of KINDS) {
            assert.isTrue(catalog.kinds.includes(kind));
            const count = catalog.events.filter((e) => e.kind === kind).length;
            assert.isTrue(count >= 4);
        }
        assert.isTrue(catalog.events.length >= 56);
    });

    suite.test('事件 id 唯一，且 kind 都在 14 種之內', () => {
        const ids = catalog.events.map((e) => e.id);
        assert.equals(ids.length, new Set(ids).size);
        for (const e of catalog.events) assert.isTrue(KINDS.includes(e.kind));
    });

    suite.test('觸發條件、權重與個性係數欄位範圍正確', () => {
        for (const e of catalog.events) {
            assert.isTrue(e.trigger.seasons.length > 0 && e.trigger.seasons.every((s) => SEASONS.includes(s)));
            assert.isTrue(STRENGTHS.includes(e.trigger.strength));
            const [lo, hi] = e.trigger.relation;
            assert.isTrue(lo >= -100 && hi <= 100 && lo <= hi);
            assert.isTrue(e.baseWeight >= 0);  // 0 = 停用（PROG-2-11397 marriage_player_offer）
            for (const [trait, coef] of Object.entries(e.personalityCoef)) {
                assert.isTrue(TRAITS.includes(trait));
                assert.isTrue(coef >= -1 && coef <= 1);
            }
        }
    });

    suite.test('effects 的 role、stat 與 delta 合法', () => {
        for (const e of catalog.events) {
            assert.isTrue(checkEffects(e.effects));
            for (const c of e.playerChoices ?? []) assert.isTrue(checkEffects(c.effects));
        }
    });

    suite.test('外族事件帶合法 tribeId（doc_spec_0734），天災季節符合 doc_spec_0588', () => {
        for (const e of catalog.events) {
            if (e.kind === 'barbarian') assert.isTrue(e.tribeId !== undefined && TRIBES.includes(e.tribeId));
            else assert.isTrue(e.tribeId === undefined);
            const want = DISASTER_SEASONS[e.id];
            if (want) assert.equals(JSON.stringify(want), JSON.stringify(e.trigger.seasons));
        }
    });

    suite.test('涉及主公的事件有 2～3 個選項，其餘事件沒有選項', () => {
        for (const e of catalog.events) {
            if (e.involvesPlayer) {
                const n = e.playerChoices?.length ?? 0;
                assert.isTrue(n >= 2 && n <= 3);
                const choiceIds = (e.playerChoices ?? []).map((c) => c.id);
                assert.equals(choiceIds.length, new Set(choiceIds).size);
            } else {
                assert.isTrue(e.playerChoices === undefined);
            }
        }
    });

    suite.test('四語系都有 headlineKey 與 labelKey，且沒有多出的死字串', () => {
        const referenced = new Set<string>();
        for (const e of catalog.events) {
            referenced.add(e.headlineKey);
            for (const c of e.playerChoices ?? []) referenced.add(c.labelKey);
        }
        // 刺殺致死的白話句由 WorldStageDirector 直接引用（不經目錄），也算有用到
        referenced.add('world.event.assassination_death.headline');
        referenced.add('world.event.assassination_death_missing.headline');
        // 盟軍援兵事件（PROG-2-12158）由 AllyAidWorldEvents 直接引用，不經目錄
        for (const stage of ALLY_AID_EVENT_STAGES) referenced.add(allyAidHeadlineKey(stage));
        for (const locale of LOCALES) {
            const table = strings[locale];
            assert.isTrue(table !== undefined);
            // 翻譯管理員尚未收錄的申請中文字（WORLD_EVENT_PENDING_ZH）可缺譯，讀取端會顯示中文
            const needed = [...referenced].filter((key) => WORLD_EVENT_PENDING_ZH[key] === undefined);
            for (const key of needed) assert.isTrue(typeof table[key] === 'string' && table[key].length > 0);
            assert.equals(needed.length, Object.keys(table).length);
        }
    });

    suite.test('玩家可見文字不出現「AI」「系統」，天災不寫死傷', () => {
        for (const locale of LOCALES) {
            for (const text of Object.values(strings[locale])) {
                assert.isTrue(!/AI/.test(text));
                assert.isTrue(!text.includes('系統'));
            }
        }
        const disasterKeys = catalog.events
            .filter((e) => e.kind === 'disaster')
            .map((e) => e.headlineKey);
        for (const key of disasterKeys) {
            const text = strings['zh-TW'][key] ?? WORLD_EVENT_PENDING_ZH[key];
            assert.isTrue(!/死|傷|亡|血/.test(text));
        }
    });

    return suite;
}
