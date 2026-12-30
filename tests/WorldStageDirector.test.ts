/**
 * WorldStageDirector.test.ts — 天下大勢季度演出（PROG-2-11266）
 *
 * 涵蓋：同種子結果相同、每季 3～6 件且至少 1 件涉玩家、好戰多征戰、重信少計略刺殺、
 * 效果確實套到勢力狀態、南蠻首年保證出現、GameSession 季度推進整合（事件入佇列、發季度報告、存檔切片）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { NATION_DEFS, createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import {
    applyWorldEffects, directWorldStage, runWorldStageSeason, entryFactor, loadWorldStageData, worldEventText, normalizeCatalog, normalizePersonalities, normalizeTuning,
    type WorldStageData,
} from '../assets/scripts/core/systems/WorldStageDirector';
import { WORLD_ACTION_KINDS, EVENT_WORLD_SEASON_REPORT, EMPTY_WORLD_STAGE_SAVE, type SeasonWorldReport, type WorldStageSave } from '../assets/scripts/core/systems/WorldStageTypes';
import type { WorldEventInput } from '../assets/scripts/core/systems/RivalWorldEvents';

const nations = createRivalWorld().nations;
const SEASONS = 80;

function run(season: number, data?: WorldStageData, seed = 0) {
    return directWorldStage({ season, nations, seed, ...(data ? { data } : {}) });
}

function countKinds(data: WorldStageData | undefined, actorId: string): Record<string, number> {
    const counts: Record<string, number> = {};
    for (let s = 0; s < SEASONS; s++) {
        for (const e of run(s, data, 7).events) if (e.nationId === actorId) counts[e.kind] = (counts[e.kind] ?? 0) + 1;
    }
    return counts;
}

/** 兩位個性相反的諸侯（好戰詭詐 vs 重信謹慎），其餘預設，專供比例測試 */
/** 申請制：已提 i18n-requests、尚待翻譯管理員併入的 key（缺譯時測試容忍）。 */
function pendingI18nKeys(): Set<string> {
    const dir = path.join(__dirname, '..', 'i18n-requests');
    const out = new Set<string>();
    for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.json') || f.startsWith('_') || f === 'i18n-request.schema.json') continue;
        const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { requests?: { key: string }[] };
        for (const r of doc.requests ?? []) out.add(r.key);
    }
    return out;
}

function contrastData(): WorldStageData {
    const base = loadWorldStageData();
    const lords = normalizePersonalities({ lords: {
        wei: { axes: { aggression: 95, ambition: 80, greed: 50, honor: 10, cunning: 95, charm: 50, caution: 10 }, favoriteActions: [], dislikedActions: [] },
        shu: { axes: { aggression: 10, ambition: 40, greed: 30, honor: 98, cunning: 10, charm: 50, caution: 80 }, favoriteActions: [], dislikedActions: [] },
    } });
    return { ...base, personalities: lords, tuning: { ...base.tuning, defaultCooldownSeasons: 0 } };
}

export function createWorldStageDirectorSuite(): TestSuite {
    const suite = new TestSuite('WorldStageDirector (天下大勢季度演出 PROG-2-11266)');

    suite.test('樣本資料：每種行為至少一筆目錄、三位諸侯個性可讀', () => {
        const data = loadWorldStageData();
        for (const kind of WORLD_ACTION_KINDS) assert.isTrue(data.catalog.some((e) => e.kind === kind), `目錄缺 ${kind}`);
        assert.isTrue(Object.keys(data.personalities).length >= 3, '至少 3 位諸侯');
        assert.isTrue(data.catalog.length >= 58, '正式目錄 58 筆');
        const pending = pendingI18nKeys();
        for (const e of data.catalog) {
            if (pending.has(e.headlineKey)) continue;
            assert.isTrue(worldEventText(e.headlineKey) !== e.headlineKey, `標題缺字串 ${e.id}`);
            for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) assert.isTrue(worldEventText(e.headlineKey, locale) !== e.headlineKey, `${locale} 缺 ${e.headlineKey}`);
        }
    });

    suite.test('同一個種子結果完全相同；不同種子結果不同', () => {
        const a = JSON.stringify(run(5, undefined, 3));
        assert.equals(a, JSON.stringify(run(5, undefined, 3)), '同季同種子');
        let differs = false;
        for (let s = 0; s < 10 && !differs; s++) differs = JSON.stringify(run(s, undefined, 1).events) !== JSON.stringify(run(s, undefined, 2).events);
        assert.isTrue(differs, '換種子結果會變');
    });

    suite.test('每季 3～6 件，至少 1 件涉及玩家，id 不重複，勢力存在', () => {
        const ids = new Set(nations.map((n) => n.id));
        for (let s = 0; s < SEASONS; s++) {
            const { events } = run(s);
            assert.isTrue(events.length >= 3 && events.length <= 6, `第 ${s} 季件數 ${events.length}`);
            assert.isTrue(events.some((e) => e.involvesPlayer && e.targetNationId === 'player'), `第 ${s} 季無涉玩家事件`);
            assert.equals(events.length, new Set(events.map((e) => e.id)).size, 'id 不重複');
            assert.isTrue(events.every((e) => ids.has(e.nationId)), '發起勢力存在');
        }
    });

    suite.test('好戰諸侯征戰比例高於重信諸侯；重信諸侯少用計略與刺殺', () => {
        const data = contrastData();
        const ratio = (c: Record<string, number>, kinds: string[]) => {
            const total = Object.values(c).reduce((a, b) => a + b, 0) || 1;
            return kinds.reduce((a, k) => a + (c[k] ?? 0), 0) / total;
        };
        const wei = countKinds(data, 'wei');
        const shu = countKinds(data, 'shu');
        assert.isTrue(ratio(wei, ['war']) > ratio(shu, ['war']), `征戰比例 wei=${ratio(wei, ['war'])} shu=${ratio(shu, ['war'])}`);
        assert.isTrue(ratio(shu, ['scheme', 'assassination']) < ratio(wei, ['scheme', 'assassination']), '重信少計略刺殺');
        const scheme = data.catalog.find((e) => e.id === 'scheme_fake_letter')!;
        assert.isTrue(entryFactor(scheme, data.personalities.shu, data.tuning) < entryFactor(scheme, data.personalities.wei, data.tuning), '權重倍率也低');
    });

    suite.test('效果套到勢力狀態：兵力、邦交、資源、不低於下限；玩家效果略過', () => {
        const before = nations.find((n) => n.id === 'wei')!;
        const out = applyWorldEffects(nations, [
            { factionId: 'wei', stat: 'troops', delta: -999999 },
            { factionId: 'wei', stat: 'relation', delta: 500 },
            { factionId: 'wei', stat: 'food', delta: 120 },
            { factionId: 'player', stat: 'gold', delta: 50 },
        ]);
        const wei = out.find((n) => n.id === 'wei')!;
        assert.equals(0, wei.troops, '兵力不低於 0');
        assert.equals(100, wei.relation, '邦交上限 100');
        assert.equals((before.resources?.food ?? 300) + 120, wei.resources?.food, '糧草增加');
        assert.equals(nations.find((n) => n.id === 'shu')!.troops, out.find((n) => n.id === 'shu')!.troops, '他國不受影響');
        assert.equals(before.troops, nations.find((n) => n.id === 'wei')!.troops, '不改輸入');
    });

    suite.test('南蠻首年保證至少出現一次邊境事件', () => {
        let save = run(0).save;
        let seen = run(0).events.some((e) => e.kind === 'barbarian');
        for (let s = 1; s <= 3; s++) {
            const r = directWorldStage({ season: s, nations, save });
            save = r.save;
            if (r.events.some((e) => e.kind === 'barbarian' && e.nationId === 'nanman')) seen = true;
        }
        assert.isTrue(seen, '前 4 季看到南蠻');
    });

    suite.test('資料容錯：缺欄位的個性與目錄不會丟錯', () => {
        const t = normalizeTuning({});
        assert.equals(3, t.minEventsPerSeason, '預設最少 3');
        assert.equals(0, normalizeCatalog({ events: [{ id: 'x', kind: 'nope' }] }).length, '未知種類略過');
        assert.equals(50, normalizePersonalities({ lords: [{ nationId: 'a' }] }).a.axes.honor, '缺軸補預設');
    });

    /** 全體諸侯對玩家敵意最深，宣戰機率用 contrastData 的個性（wei 好戰野心高） */
    const hostileNations = nations.map((n) => ({ ...n, relation: -100 }));
    const declarationIds = (data: WorldStageData) => new Set(data.catalog.filter((e) => e.declaration).map((e) => e.id));

    /** 依季順序串起存檔切片跑多季（冷卻與陣亡紀錄都靠存檔延續） */
    function chain(data: WorldStageData, fromSeason: number, toSeason: number, seed: number) {
        let save: WorldStageSave | undefined;
        const out: { season: number; events: readonly WorldEventInput[]; save: WorldStageSave }[] = [];
        for (let s = fromSeason; s <= toSeason; s++) {
            const r = directWorldStage({ season: s, nations: hostileNations, seed, data, ...(save ? { save } : {}) });
            save = r.save;
            out.push({ season: s, events: r.events, save: r.save });
        }
        return out;
    }

    suite.test('首年零宣戰：前四季不出現宣戰條目，以玩家為目標的 war 只能是騷擾類', () => {
        const data = contrastData();
        const decl = declarationIds(data);
        for (let seed = 0; seed < 30; seed++) {
            for (const season of chain(data, 0, 3, seed)) {
                for (const e of season.events) {
                    assert.isFalse(e.entryId !== undefined && decl.has(e.entryId), `第 ${season.season} 季出現宣戰`);
                    if (e.kind === 'war' && e.targetNationId === 'player') {
                        const entry = data.catalog.find((c) => c.id === e.entryId)!;
                        assert.isTrue(entry.harassment, `首年只能騷擾，卻出現 ${e.entryId}`);
                    }
                }
            }
        }
    });

    suite.test('第二年起好戰諸侯會宣戰：對象為玩家、involvesPlayer、2～3 個選項', () => {
        const data = contrastData();
        const decl = declarationIds(data);
        let declared = 0;
        for (let seed = 0; seed < 20; seed++) {
            for (const season of chain(data, 4, 9, seed)) {
                for (const e of season.events) {
                    if (!e.entryId || !decl.has(e.entryId)) continue;
                    declared++;
                    assert.equals('player', e.targetNationId, '宣戰對象為玩家');
                    assert.isTrue(e.involvesPlayer === true, '涉及玩家');
                    assert.equals('war', e.kind, '種類為征戰');
                    const choices = e.playerChoices?.length ?? 0;
                    assert.isTrue(choices >= 2 && choices <= 3, `選項數 ${choices}`);
                }
            }
        }
        assert.isTrue(declared > 0, '好戰諸侯在第二年起確實宣戰過');
    });

    suite.test('宣戰後有冷卻：兩次宣戰之間超過冷卻季數', () => {
        const data = contrastData();
        const decl = declarationIds(data);
        const cooldown = data.tuning.warDeclaration.cooldownSeasons;
        const declaredSeasons: number[] = [];
        for (const season of chain(data, 4, 40, 11)) {
            if (season.events.some((e) => e.entryId !== undefined && decl.has(e.entryId))) declaredSeasons.push(season.season);
        }
        assert.isTrue(declaredSeasons.length >= 2, `至少兩次宣戰才能驗冷卻（實際 ${declaredSeasons.length}）`);
        for (let i = 1; i < declaredSeasons.length; i++) {
            assert.isTrue(declaredSeasons[i] - declaredSeasons[i - 1] > cooldown, `冷卻不足：第 ${declaredSeasons[i - 1]} 季後又於第 ${declaredSeasons[i]} 季宣戰`);
        }
    });

    suite.test('同種子結果相同（宣戰與刺殺陣亡都是）', () => {
        const base = contrastData();
        const killData: WorldStageData = { ...base, tuning: { ...base.tuning, assassinationDeathChance: 1 } };
        const a = JSON.stringify(chain(killData, 0, 12, 4));
        assert.equals(a, JSON.stringify(chain(killData, 0, 12, 4)), '同種子同結果');
    });

    suite.test('刺殺可死非主要武將，君主與主要武將永不陣亡，陣亡只記在天下層', () => {
        const base = contrastData();
        const killData: WorldStageData = {
            ...base,
            tuning: { ...base.tuning, assassinationDeathChance: 1, defaultCooldownSeasons: 0 },
            catalog: base.catalog.filter((e) => e.kind === 'assassination' && !e.involvesPlayer),
        };
        const seasons = chain(killData, 0, 15, 2);
        const last = seasons[seasons.length - 1].save;
        const deadTotal = Object.values(last.deadGenerals).reduce((n, list) => n + list.length, 0);
        assert.isTrue(deadTotal > 0, '刺殺確實造成陣亡');
        for (const [nationId, list] of Object.entries(last.deadGenerals)) {
            const roster = base.generals![nationId];
            const protectedNames = new Set([roster.lord, ...roster.main]);
            for (const name of list) {
                assert.isFalse(protectedNames.has(name), `${nationId} 的 ${name} 是君主或主要武將，不應陣亡`);
                assert.isTrue(roster.minor.includes(name), `${name} 不在非主要名單`);
            }
            assert.equals(list.length, new Set(list).size, '同一人不重複陣亡');
        }
        const deathEvents = seasons.flatMap((s) => s.events).filter((e) => (e.headlineKey ?? '').startsWith('world.event.assassination_death'));
        assert.isTrue(deathEvents.length > 0, '陣亡有白話事件');
        assert.isTrue(deathEvents.every((e) => !(e.message ?? '').includes('{name}')), '文字已插值');
    });

    suite.test('刺殺目標是玩家時只受驚不陣亡，也不動任何諸侯名冊', () => {
        const base = contrastData();
        const killData: WorldStageData = {
            ...base,
            tuning: { ...base.tuning, assassinationDeathChance: 1, defaultCooldownSeasons: 0 },
            catalog: base.catalog.filter((e) => e.kind === 'assassination' && e.involvesPlayer),
        };
        const seasons = chain(killData, 0, 15, 2);
        const evs = seasons.flatMap((s) => s.events);
        assert.isTrue(evs.length > 0, '有刺殺玩家的事件');
        assert.isTrue(evs.every((e) => !(e.headlineKey ?? '').startsWith('world.event.assassination_death')), '玩家不會陣亡');
        assert.equals(0, Object.keys(seasons[seasons.length - 1].save.deadGenerals).length, '名冊不變');
    });

    suite.test('陣亡文字輕鬆不血腥：告老還鄉或下落不明', () => {
        const base = contrastData();
        const killData: WorldStageData = {
            ...base,
            tuning: { ...base.tuning, assassinationDeathChance: 1, defaultCooldownSeasons: 0 },
            catalog: base.catalog.filter((e) => e.kind === 'assassination' && !e.involvesPlayer),
        };
        const msgs = chain(killData, 0, 15, 2).flatMap((s) => s.events).filter((e) => (e.headlineKey ?? '').startsWith('world.event.assassination_death')).map((e) => e.message ?? '');
        assert.isTrue(msgs.length > 0);
        assert.isTrue(msgs.every((m) => (m.includes('告老還鄉') || m.includes('下落不明')) && !/死|殺|血/.test(m)), '白話不血腥');
    });

    suite.test('GameSession 季度推進：事件入佇列、發季度報告', async () => {
        services().initialize();
        const s = new GameSession(23);
        s.setRosterStore(new InMemoryRosterStore([]));
        s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        s.setAutoSave(false);
        s.startNewGame(31);
        const reports: SeasonWorldReport[] = [];
        s.setEventEmitter({ emit: (name, payload) => { if (name === EVENT_WORLD_SEASON_REPORT) reports.push(payload as SeasonWorldReport); } });
        assert.equals(EVENT_WORLD_SEASON_REPORT, GAME_SESSION_EVENTS.WorldSeasonReport, '事件名一致');
        await s.advanceSeason();
        assert.equals(1, reports.length, '每季一份報告');
        const queued = s.drainWorldEvents().filter((e) => e.id?.startsWith('ws-'));
        assert.equals(reports[0].events.length, queued.length, '報告與佇列一致');
        assert.isTrue(reports[0].events.length >= 3 && reports[0].events.some((e) => e.involvesPlayer), '3 件以上且涉玩家');
        assert.isTrue(NATION_DEFS.length > 0, '勢力清單存在');
    });

    suite.test('諸侯提親只留新機制：目錄 marriage_player_offer 權重為 0，同一季不會同時出現兩種提親', () => {
        const hot = createRivalWorld().nations.map((n) => ({ ...n, relation: 100 }));
        let legacy = 0;
        let both = 0;
        let fresh = 0;
        for (let s = 0; s < SEASONS; s++) {
            const out = runWorldStageSeason({ season: s, nations: hot, nationNames: {}, mapOwners: {}, save: EMPTY_WORLD_STAGE_SAVE });
            const legacyHit = out.inputs.some((e) => e.entryId === 'marriage_player_offer');
            const freshHit = out.inputs.some((e) => e.id?.startsWith('ws-marriage-'));
            if (legacyHit) legacy++;
            if (freshHit) fresh++;
            if (legacyHit && freshHit) both++;
        }
        assert.equals(0, legacy, '停用的目錄提親不應出現');
        assert.equals(0, both, '同一季不會同時出現兩種提親');
        assert.isTrue(fresh > 0, '新提親機制確實會出現');
    });

    return suite;
}
