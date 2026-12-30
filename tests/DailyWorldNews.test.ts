/**
 * PROG-2-11358：三國日報接上天下大勢事件（每季事件在該季每天輪流報 1～2 則）
 */

import { assert, TestSuite } from './TestRunner';
import {
    DAILY_NEWS_EMOTION, EMPTY_DAILY_NEWS, markDailyNewsRead, normalizeDailyNewsState, refreshDailyNews, type DailyNewsState,
} from '../assets/scripts/core/systems/DailyNewsEngine';
import {
    normalizeWorldNewsState, storeSeasonWorldNews, takeWorldNewsForDay, WORLD_NEWS_PER_DAY, worldNewsSourcesOf, type WorldNewsState,
} from '../assets/scripts/core/systems/DailyWorldNews';
import textData from '../assets/resources/data/daily-world-news.json';
import type { SeasonWorldReport, WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';
import { EVENT_WORLD_SEASON_REPORT } from '../assets/scripts/core/systems/WorldStageTypes';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const ZERO_RANDOM = () => 0;
const ROSTER = [{ name: '張飛' }];
const DAY1 = Date.parse('2026-12-09T10:00:00+08:00');
const DAY2 = Date.parse('2026-12-10T10:00:00+08:00');

function ev(id: string, group: string, message: string, involvesPlayer = false, targetNationId?: string): WorldStageEvent {
    return {
        seq: 1, season: 2, kind: 'trade', group, source: 'ai', nationId: 'wei', message, id,
        headlineKey: `world.event.${id}.headline`, effects: [], involvesPlayer,
        ...(targetNationId ? { targetNationId } : {}),
    } as unknown as WorldStageEvent;
}

function report(events: WorldStageEvent[]): SeasonWorldReport {
    return { season: 2, events };
}

function sampleState(): WorldNewsState {
    return storeSeasonWorldNews(report([
        ev('trade_silk', 'diplomacy', '西域絲綢商隊路過，順便把貨賣了個好價錢。'),
        ev('war_skirmish', 'military', '邊境小衝突打了一天，雙方都說是對方先動的手。'),
        ev('player_alliance', 'diplomacy', '鄰國派使者來，希望和主公結為盟友。', true),
    ]));
}

function texts(items: readonly { action: string }[]): string[] {
    return items.map((i) => i.action);
}

export function createDailyWorldNewsSuite(): TestSuite {
    const suite = new TestSuite('DailyWorldNews (PROG-2-11358 三國日報天下大勢段)');

    suite.test('和主公有關的事件排在最前，其餘保持季報順序', () => {
        const sources = worldNewsSourcesOf(report([
            ev('a', 'world', 'A'),
            ev('b', 'military', 'B', false, 'player'),
            ev('c', 'intrigue', 'C', true),
            ev('d', 'diplomacy', 'D'),
        ]));
        assert.equals('b,c,a,d', sources.map((s) => s.id).join(','));
        assert.isTrue(sources[0].involvesPlayer && sources[1].involvesPlayer && !sources[2].involvesPlayer);
    });

    suite.test('storeSeasonWorldNews 換季時游標歸零，記下季數', () => {
        const state = storeSeasonWorldNews(report([ev('a', 'world', 'A')]));
        assert.equals(0, state.cursor);
        assert.equals(2, state.season);
        assert.equals(1, state.events.length);
    });

    suite.test('每天 1～2 則：事件 ≥2 件時每天 2 則，3 件事件連續 3 天內全部報過一輪', () => {
        assert.equals(2, WORLD_NEWS_PER_DAY);
        let state: WorldNewsState | undefined = sampleState();
        const seen = new Set<string>();
        for (let day = 0; day < 3; day++) {
            const taken = takeWorldNewsForDay(state);
            assert.equals(2, taken.items.length, `第 ${day} 天應報 2 則`);
            for (const t of texts(taken.items)) seen.add(t);
            state = taken.next;
        }
        assert.equals(3, seen.size, '三天內三件事都應出現');
    });

    suite.test('只有 1 件事件時每天 1 則；沒有事件或沒有狀態時不報，游標不動', () => {
        const one = storeSeasonWorldNews(report([ev('solo', 'world', '只有這一件。')]));
        const taken = takeWorldNewsForDay(one);
        assert.equals(1, taken.items.length);
        assert.equals(0, takeWorldNewsForDay(undefined).items.length);
        const none = storeSeasonWorldNews(report([]));
        const empty = takeWorldNewsForDay(none);
        assert.equals(0, empty.items.length);
        assert.equals(none, empty.next);
    });

    suite.test('日報條目用 WORLD 類型、天下為角色、白話結果依分組；和主公有關的另有結果句', () => {
        const state = sampleState();
        const [first, second] = takeWorldNewsForDay(state).items;
        assert.equals('WORLD', first.type);
        assert.equals('天下', first.character);
        assert.equals(DAILY_NEWS_EMOTION.WORLD, first.emotion);
        assert.equals('這件事和主公有關，記得留意。', first.result);
        assert.equals('天下的交情又換了一番。', second.result);
        assert.isTrue(first.actionKey === undefined && first.templateId === undefined && first.pct === undefined);
    });

    suite.test('刺殺與陣亡只報白話標題，文字不含血腥字眼', () => {
        const state = storeSeasonWorldNews(report([
            ev('assassination_death', 'intrigue', '王將軍在宴席後再也沒回來'),
            ev('assassination_bath_mixup', 'intrigue', '刺客混進澡堂，結果走錯間，對著別人的洗澡水發了半天呆。'),
        ]));
        const items = takeWorldNewsForDay(state).items;
        for (const item of items) {
            for (const word of ['死', '殺', '血', '屍']) {
                assert.isTrue(!item.action.includes(word) && !item.result.includes(word), `${item.action} 不應含 ${word}`);
            }
        }
    });

    suite.test('refreshDailyNews：新的一天接在個人日報後面，游標推進；同一天重登不重報', () => {
        const withWorld: DailyNewsState = { ...EMPTY_DAILY_NEWS, worldNews: sampleState() };
        const day1 = refreshDailyNews(withWorld, [], ROSTER, DAY1, ZERO_RANDOM);
        const worldItems = day1.news.filter((n) => n.type === 'WORLD');
        assert.equals(2, worldItems.length);
        assert.equals(WORLD_NEWS_PER_DAY, worldItems.length);
        assert.equals(2, day1.worldNews?.cursor ?? -1);
        assert.isTrue(day1.news[day1.news.length - 2].type === 'WORLD' && day1.news[day1.news.length - 1].type === 'RUMOR', '天下段在市井傳聞之前');

        const sameDay = refreshDailyNews(day1, [], ROSTER, DAY1 + 60_000, ZERO_RANDOM);
        assert.equals(day1.news.length, sameDay.news.length, '同日重登日報不變');
        assert.equals(2, sameDay.worldNews?.cursor ?? -1, '同日重登游標不動');

        const day2 = refreshDailyNews(sameDay, [], ROSTER, DAY2, ZERO_RANDOM);
        const day2World = day2.news.filter((n) => n.type === 'WORLD');
        assert.equals(2, day2World.length);
        assert.equals(1, day2.worldNews?.cursor ?? -1, '第二天從游標 2 繞回，接著報第三件');
    });

    suite.test('GameSession 季度推進後，本季事件寫入日報的天下大勢段', async () => {
        services().initialize();
        const s = new GameSession(23);
        s.setRosterStore(new InMemoryRosterStore([]));
        s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        s.setAutoSave(false);
        s.startNewGame(31);
        const reports: SeasonWorldReport[] = [];
        s.setEventEmitter({ emit: (name, payload) => { if (name === EVENT_WORLD_SEASON_REPORT) reports.push(payload as SeasonWorldReport); } });
        await s.advanceSeason();
        assert.equals(1, reports.length, '每季一份報告');
        const world = s.dailyNews.worldNews;
        assert.isTrue(world !== undefined, '季報後日報帶上天下大勢段');
        assert.equals(reports[0].season, world?.season ?? -1);
        assert.equals(reports[0].events.length, world?.events.length ?? -1);
        assert.isTrue(world?.events[0]?.involvesPlayer === true, '和主公有關的排前面');
    });

    suite.test('沒有 worldNews 的舊存檔：日報照舊，不多出天下段', () => {
        const day1 = refreshDailyNews(EMPTY_DAILY_NEWS, [], ROSTER, DAY1, ZERO_RANDOM);
        assert.isTrue(day1.news.every((n) => n.type !== 'WORLD'));
        assert.isTrue(day1.worldNews === undefined);
    });

    suite.test('存讀檔與標記已讀都保留 worldNews；壞資料整段丟掉', () => {
        const state: DailyNewsState = { ...EMPTY_DAILY_NEWS, worldNews: sampleState() };
        const restored = normalizeDailyNewsState(JSON.parse(JSON.stringify(state)));
        assert.equals(JSON.stringify(state.worldNews), JSON.stringify(restored.worldNews));
        assert.equals(JSON.stringify(state.worldNews), JSON.stringify(markDailyNewsRead(state).worldNews));
        assert.isTrue(normalizeDailyNewsState({ news: [] }).worldNews === undefined);
        assert.isTrue(normalizeWorldNewsState({ season: 2, cursor: 0, events: [{ id: 'x' }] })?.events.length === 0);
        assert.isTrue(normalizeWorldNewsState({ season: 'two', cursor: 0, events: [] }) === undefined);
        const clamped = normalizeWorldNewsState({ season: 2, cursor: 9, events: [{ id: 'a', group: 'world', headlineKey: 'k', message: 'm', involvesPlayer: false }] });
        assert.equals(0, clamped?.cursor ?? -1, '游標超出時夾回範圍');
    });

    suite.test('四語系：署名、情緒、結果句與標題依語系取，標題佔位值填入', () => {
        const state = storeSeasonWorldNews(report([
            ev('war_declare_formal', 'military', '魏向主公下了戰書', true),
        ]));
        const first = takeWorldNewsForDay(state, 'en').items[0];
        assert.equals('The realm', first.character);
        assert.equals('Report', first.emotion);
        assert.equals('This touches the lord, so keep an eye on it.', first.result);
        const withVars = storeSeasonWorldNews(report([{
            ...ev('war_declare_formal', 'military', '魏向主公下了戰書', true), headlineVars: { actor: '魏' },
        } as unknown as WorldStageEvent]));
        assert.equals('魏 has sent a declaration of war to the lord', takeWorldNewsForDay(withVars, 'en').items[0].action);
        assert.equals('魏が主君に宣戦布告した', takeWorldNewsForDay(withVars, 'ja').items[0].action);
        assert.equals('魏向主公下了戰書', takeWorldNewsForDay(withVars, 'zh-TW').items[0].action);
        assert.equals('魏向主公下了戰書', takeWorldNewsForDay(withVars).items[0].action, '預設 zh-TW');
    });

    suite.test('四語系：沒有譯文或佔位值缺漏（舊存檔）時退回季報原文', () => {
        const legacy = storeSeasonWorldNews(report([ev('war_declare_formal', 'military', '魏向主公下了戰書')]));
        assert.equals('魏向主公下了戰書', takeWorldNewsForDay(legacy, 'en').items[0].action);
        const unknown = storeSeasonWorldNews(report([ev('trade_silk', 'diplomacy', '西域絲綢商隊路過，順便把貨賣了個好價錢。')]));
        assert.equals('西域絲綢商隊路過，順便把貨賣了個好價錢。', takeWorldNewsForDay(unknown, 'en').items[0].action);
    });

    suite.test('zh-TW 的固定句與舊版完全相同（不因改成四語系而變）', () => {
        const state = storeSeasonWorldNews(report([
            ev('a', 'diplomacy', 'A'), ev('b', 'military', 'B'), ev('c', 'intrigue', 'C'), ev('d', 'world', 'D'), ev('e', 'other', 'E'),
            ev('p', 'world', 'P', true),
        ]));
        // 排序後：p（主公相關）, a, b, c, d, e；游標依序取
        const at = (cursor: number) => takeWorldNewsForDay({ ...state, cursor }, 'zh-TW').items[0].result;
        assert.equals('這件事和主公有關，記得留意。', at(0));
        assert.equals('天下的交情又換了一番。', at(1));
        assert.equals('戰火又往外延燒了一點。', at(2));
        assert.equals('暗地裡的較量，不會寫在明面上。', at(3));
        assert.equals('市井間又多了一段閒話。', at(4));
        assert.equals('天下風向又變了。', at(5));
    });

    suite.test('headlineVars 存讀檔：只收字串值，壞的欄位丟掉、整段保留', () => {
        const restored = normalizeWorldNewsState({
            season: 2, cursor: 0,
            events: [{ id: 'a', group: 'military', headlineKey: 'world.event.war_declare_formal.headline', message: 'm', involvesPlayer: false, headlineVars: { actor: '魏', n: 3 } }],
        });
        assert.equals('魏', restored?.events[0].headlineVars?.actor ?? '');
        assert.equals(undefined, restored?.events[0].headlineVars?.n);
        const noVars = normalizeWorldNewsState({ season: 2, cursor: 0, events: [{ id: 'a', group: 'world', headlineKey: 'k', message: 'm', involvesPlayer: false }] });
        assert.isTrue(noVars?.events[0].headlineVars === undefined);
        const sources = worldNewsSourcesOf(report([{ ...ev('x', 'world', 'X'), headlineVars: { name: '張三' } } as unknown as WorldStageEvent]));
        assert.equals('張三', sources[0].headlineVars?.name ?? '');
    });

    suite.test('daily-world-news.json 四語系齊全，每個結果分組都有', () => {
        const text = textData as unknown as { character: Record<string, string>; emotion: Record<string, string>; result: Record<string, Record<string, string>> };
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            assert.isTrue(!!text.character[loc], `character.${loc}`);
            assert.isTrue(!!text.emotion[loc], `emotion.${loc}`);
            for (const key of ['player', 'diplomacy', 'military', 'intrigue', 'world', 'default']) {
                assert.isTrue(!!text.result[key]?.[loc], `result.${key}.${loc}`);
            }
        }
    });

    suite.test('refreshDailyNews 帶 en：天下段與主公小事都用英文', () => {
        const base: DailyNewsState = {
            ...EMPTY_DAILY_NEWS,
            worldNews: storeSeasonWorldNews(report([ev('trade_silk', 'diplomacy', '西域絲綢商隊路過，順便把貨賣了個好價錢。')])),
            seasonDeeds: { season: 'S-2026-4', counts: { gift: 2, prison: 0, practice: 0, trade: 0 } },
        };
        const next = refreshDailyNews(base, [], ROSTER, DAY1, ZERO_RANDOM, 'en');
        const world = next.news.find((n) => n.type === 'WORLD');
        assert.equals('The realm', world?.character);
        assert.equals('Report', world?.emotion);
        const lord = next.news.find((n) => n.type === 'LORD');
        assert.isTrue(!!lord && !/[一-鿿]/.test(lord.action + lord.result), '主公小事英文不含中文');
    });

    return suite;
}
