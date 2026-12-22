/**
 * WorldWarSummary.test.ts — 天下大勢征戰戰果摘要（PROG-2-11323）
 *
 * 涵蓋：無征戰回 null、只計 war 事件、折損合算、挑折損最多的一場、糧草句型、零傷亡句型、
 * 玩家命名走 i18n、只讀不改輸入，以及用真實事件目錄跑多季時摘要必定可讀（zh-TW 字串齊全）。
 */
import { TestSuite, assert } from './TestRunner';
import zhTWRaw from '../assets/resources/i18n/zh-TW.json';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { directWorldStage } from '../assets/scripts/core/systems/WorldStageDirector';
import type { SeasonWorldReport, WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';
import { summarizeWarSeason, type WorldWarTranslate } from '../assets/scripts/core/systems/WorldWarSummary';
import pendingRequests from '../i18n-requests/PROG-2-11323.json';

const ZH_TW = zhTWRaw as unknown as Record<string, string>;
/** 申請制：尚未併入語系檔的 zhTW（i18n-requests/PROG-2-11323.json），併入前以此補譯 */
const PENDING_ZH_TW: Readonly<Record<string, string>> = Object.fromEntries(pendingRequests.requests.map((r) => [r.key, r.zhTW]));

/** 用 zh-TW 字串表（含待併入申請檔）套 {0} {1}… 佔位，查不到鍵就回 key 本身（與 i18n 服務行為一致） */
const zhTranslate: WorldWarTranslate = (key, ...args) => (ZH_TW[key] ?? PENDING_ZH_TW[key] ?? key).replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)]));

/** 只回 key 與參數，方便斷言呼叫的是哪一句 */
const keyTranslate: WorldWarTranslate = (key, ...args) => [key, ...args].join('|');

const NAMES: Readonly<Record<string, string>> = { wei: '魏', shu: '蜀', wu: '吳', han: '漢' };
const nameOf = (id: string): string => NAMES[id] ?? id;

interface FxSpec {
    readonly stat: string;
    readonly factionId: string;
    readonly delta: number;
}

/** 構造一筆季度演出事件（只填摘要會讀的欄位） */
function event(kind: string, nationId: string, targetNationId: string | undefined, effects: FxSpec[]): WorldStageEvent {
    return {
        seq: 0, season: 0, kind, group: 'military', source: 'ai', nationId, message: '',
        id: `ws-test-${kind}-${nationId}`, headlineKey: '', effects, involvesPlayer: targetNationId === 'player',
        ...(targetNationId ? { targetNationId } : {}),
    } as unknown as WorldStageEvent;
}

function report(events: WorldStageEvent[]): SeasonWorldReport {
    return { season: 2, events };
}

export function createWorldWarSummarySuite(): TestSuite {
    const suite = new TestSuite('WorldWarSummary (征戰戰果摘要 PROG-2-11323)');

    suite.test('沒有征戰事件時回 null', () => {
        const trade = event('trade', 'wei', undefined, [{ stat: 'gold', factionId: 'wei', delta: 50 }]);
        assert.equals(null, summarizeWarSeason(report([trade]), zhTranslate, { nameOf }), '只有非征戰事件');
        assert.equals(null, summarizeWarSeason(report([]), zhTranslate, { nameOf }), '空季報');
    });

    suite.test('只計 war 事件，折損合算，挑折損最多的一場當主角', () => {
        const skirmish = event('war', 'wei', 'shu', [
            { stat: 'troops', factionId: 'wei', delta: -120 },
            { stat: 'troops', factionId: 'shu', delta: -120 },
        ]);
        const raid = event('war', 'wu', 'han', [{ stat: 'troops', factionId: 'wu', delta: -50 }]);
        const trade = event('trade', 'han', undefined, [{ stat: 'troops', factionId: 'han', delta: -999 }]);
        const line = summarizeWarSeason(report([raid, trade, skirmish]), keyTranslate, { nameOf });
        // 非 war 的 -999 不計；兩場合計 240+50=290；主角是折損 240 的魏蜀
        assert.equals('ui.worldWar.summary.base|2|魏|蜀|290', line, '基本句型與數字');
    });

    suite.test('主角若搶得糧草，用 withGrain 句型', () => {
        const siege = event('war', 'wei', 'shu', [
            { stat: 'food', factionId: 'shu', delta: -300 },
            { stat: 'food', factionId: 'wei', delta: 300 },
            { stat: 'troops', factionId: 'shu', delta: -40 },
        ]);
        const line = summarizeWarSeason(report([siege]), keyTranslate, { nameOf });
        assert.equals('ui.worldWar.summary.withGrain|1|魏|蜀|40|300', line, '含糧草');
    });

    suite.test('全部零折損用 noLoss 句型', () => {
        const probe = event('war', 'wei', 'shu', [{ stat: 'relation', factionId: 'wei', delta: -3 }]);
        assert.equals('ui.worldWar.summary.noLoss|1|魏|蜀', summarizeWarSeason(report([probe]), keyTranslate, { nameOf }), '沒有傷亡');
    });

    suite.test('玩家那一方用 ui.worldWar.playerName 命名，並產生可讀句子', () => {
        const border = event('war', 'wei', 'player', [{ stat: 'troops', factionId: 'player', delta: -150 }]);
        assert.equals('ui.worldWar.summary.base|1|魏|ui.worldWar.playerName|150', summarizeWarSeason(report([border]), keyTranslate, { nameOf }), '玩家命名鍵');
        assert.equals('本季征戰 1 場，魏 與 主公 交手，雙方共折損兵力 150。', summarizeWarSeason(report([border]), zhTranslate, { nameOf }), 'zh-TW 句子');
    });

    suite.test('摘要只讀不改輸入', () => {
        const skirmish = event('war', 'wei', 'shu', [{ stat: 'troops', factionId: 'wei', delta: -120 }]);
        const before = JSON.stringify(skirmish);
        summarizeWarSeason(report([skirmish]), zhTranslate, { nameOf });
        assert.equals(before, JSON.stringify(skirmish), '事件未被改寫');
    });

    suite.test('真實事件目錄跑多季：摘要要不是 null 就是完整可讀的句子', () => {
        const nations = createRivalWorld().nations;
        let withLine = 0;
        for (let season = 0; season < 40; season++) {
            const result = directWorldStage({ season, nations, seed: 3 });
            const line = summarizeWarSeason({ season, events: result.events as unknown as WorldStageEvent[] }, zhTranslate);
            if (line === null) continue;
            withLine++;
            assert.isTrue(!line.includes('{') && !line.includes('ui.worldWar'), `第 ${season} 季句子不可有殘留鍵：${line}`);
            assert.isTrue(line.startsWith('本季征戰'), `第 ${season} 季句型正確`);
        }
        assert.isTrue(withLine > 0, '40 季內至少出現一次征戰摘要');
    });

    return suite;
}
