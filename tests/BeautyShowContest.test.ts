/**
 * BeautyShowContest.test.ts — 美女大會（每年一季，各國女將比才藝）
 *
 * 涵蓋：同種子結果相同、沒有女將的國家跳過（且少於兩位不辦賽）、玩家參加與不參加兩種情況、
 * 結緣只給旗標、天下大勢季度演出的 beauty_show 事件帶出效果（只在美女大會季）。
 */
import { TestSuite, assert } from './TestRunner';
import { drawBeautyShow, loadBeautyShowData, pickBeautyEntrant, type BeautyCandidate, type BeautyRivalEntry } from '../assets/scripts/core/systems/BeautyShowContest';
import { directWorldStage } from '../assets/scripts/core/systems/WorldStageDirector';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EVENT_WORLD_SEASON_REPORT, type SeasonWorldReport } from '../assets/scripts/core/systems/WorldStageTypes';
import { buildRivalOfficerSetup } from '../assets/scripts/core/systems/RivalOfficerSetup';

const SHOW_SEASON = 2; // autumn（季序 % 4 === 2）
const SKILLS = ['music_tea', 'chess_art', 'calligraphy', 'painting', 'sword_dance'];

function woman(id: string, level: number): BeautyCandidate {
    return { generalId: id, female: true, skills: Object.fromEntries(SKILLS.map((s) => [s, level])) };
}
function man(id: string, level: number): BeautyCandidate {
    return { generalId: id, female: false, skills: Object.fromEntries(SKILLS.map((s) => [s, level])) };
}

const RIVALS: BeautyRivalEntry[] = [
    { nationId: 'wei', candidates: [man('m_wei', 90), woman('w_wei_a', 40), woman('w_wei_b', 55)] },
    { nationId: 'shu', candidates: [woman('w_shu', 50)] },
    { nationId: 'wu', candidates: [woman('w_wu', 45)] },
];

export function createBeautyShowContestSuite(): TestSuite {
    const suite = new TestSuite('BeautyShowContest (美女大會)');

    suite.test('同一季同種子結果完全相同；換種子結果會變', () => {
        const a = drawBeautyShow({ season: SHOW_SEASON, seed: 3, rivals: RIVALS, player: woman('w_me', 50) });
        const b = drawBeautyShow({ season: SHOW_SEASON, seed: 3, rivals: RIVALS, player: woman('w_me', 50) });
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同種子同結果');
        let differs = false;
        for (let s = 0; s < 10 && !differs; s++) {
            const c = drawBeautyShow({ season: SHOW_SEASON, seed: s + 100, rivals: RIVALS, player: woman('w_me', 50) });
            differs = JSON.stringify(c?.ranking.map((r) => r.total)) !== JSON.stringify(a?.ranking.map((r) => r.total));
        }
        assert.isTrue(differs, '不同種子會有不同分數');
    });

    suite.test('挑女將：只取女性、取生活技能總和最高者；沒有女將回 undefined', () => {
        const pick = pickBeautyEntrant([man('m', 99), woman('low', 10), woman('high', 60)]);
        assert.equals('high', pick?.generalId, '女將中技能總和最高者');
        assert.equals(undefined, pickBeautyEntrant([man('m1', 80), man('m2', 90)]), '沒有女將');
    });

    suite.test('沒有女將的國家跳過；只剩一位參賽者或全無他國參賽時整場略過', () => {
        const withEmpty: BeautyRivalEntry[] = [...RIVALS, { nationId: 'yuan', candidates: [man('m_yuan', 70)] }];
        const r = drawBeautyShow({ season: SHOW_SEASON, seed: 1, rivals: withEmpty });
        assert.isTrue(!!r, '其餘國家仍辦賽');
        assert.isFalse(r!.ranking.some((x) => x.nationId === 'yuan'), '無女將的國家不上場');
        assert.isTrue(r!.ranking.length === 3, '有女將的三國上場');

        const onlyOne = drawBeautyShow({ season: SHOW_SEASON, seed: 1, rivals: [{ nationId: 'wei', candidates: [woman('solo', 50)] }] });
        assert.equals(null, onlyOne, '只有一位參賽者不辦賽');

        const onlyPlayer = drawBeautyShow({ season: SHOW_SEASON, seed: 1, rivals: [{ nationId: 'wei', candidates: [man('m', 50)] }], player: woman('w_me', 50) });
        assert.equals(null, onlyPlayer, '他國都沒有女將，玩家一人不辦賽');
    });

    suite.test('玩家不參加：沒有玩家名次、沒有玩家效果、沒有結緣旗標', () => {
        const r = drawBeautyShow({ season: SHOW_SEASON, seed: 5, rivals: RIVALS });
        assert.isTrue(!!r, '他國可單獨辦賽');
        assert.isFalse(r!.playerEntered, '未參加');
        assert.isFalse(r!.ranking.some((x) => x.side === 'player'), '名次表無玩家');
        assert.isFalse(r!.effects.some((e) => e.factionId === 'player'), '無玩家效果');
        assert.isTrue(r!.bondOpportunity === undefined, '無結緣旗標');
    });

    suite.test('玩家參加：名次內含玩家；名望與邦交效果依名次算出；強的玩家女將進前二給結緣旗標', () => {
        const strong = drawBeautyShow({ season: SHOW_SEASON, seed: 5, rivals: RIVALS, player: woman('w_strong', 95) });
        assert.isTrue(!!strong && strong.playerEntered, '玩家參加');
        const me = strong!.ranking.find((x) => x.side === 'player');
        assert.equals(1, me?.rank, '高技能玩家拿第一');
        assert.isTrue(strong!.effects.some((e) => e.factionId === 'player' && e.stat === 'fame' && e.delta > 0), '玩家名望效果');
        assert.isTrue(strong!.effects.some((e) => e.stat === 'relation' && e.delta > 0), '參賽國對玩家邦交增加');
        assert.isTrue(!!strong!.bondOpportunity, '前二名給結緣旗標');
        assert.equals('w_strong', strong!.bondOpportunity!.playerGeneralId, '旗標記玩家女將');

        const weak = drawBeautyShow({ season: SHOW_SEASON, seed: 5, rivals: RIVALS, player: woman('w_weak', 0) });
        assert.isTrue(weak!.ranking.find((x) => x.side === 'player')!.rank > 2, '低技能玩家不進前二');
        assert.isTrue(weak!.bondOpportunity === undefined, '不進前二沒有結緣旗標');
        assert.isTrue(weak!.effects.some((e) => e.stat === 'relation' && e.delta < 0), '名次外邦交下降');
    });

    suite.test('非女性玩家候選不參賽（視同不參加）', () => {
        const r = drawBeautyShow({ season: SHOW_SEASON, seed: 5, rivals: RIVALS, player: man('m_me', 99) });
        assert.isFalse(r!.playerEntered, '男性不參加');
    });

    suite.test('天下大勢：只在美女大會季帶出 beauty_show 事件，效果寫在事件上；沒給名冊就不辦', () => {
        const nations = createRivalWorld().nations;
        const withBeauty = directWorldStage({ season: SHOW_SEASON, nations, seed: 2, beauty: { rivals: RIVALS, player: woman('w_me', 90) } });
        const show = withBeauty.events.find((e) => e.entryId === 'beauty_show_annual');
        assert.isTrue(!!show, '美女大會季有事件');
        assert.equals('beauty_show', show!.kind, '事件種類');
        const direct = drawBeautyShow({ season: SHOW_SEASON, seed: 2, rivals: RIVALS, player: woman('w_me', 90) });
        assert.equals(JSON.stringify(direct!.effects), JSON.stringify(show!.effects), '事件效果與直接結算一致');
        assert.isTrue(show!.involvesPlayer === true, '玩家參加時事件涉玩家');
        assert.equals(loadBeautyShowData().headlineKey, show!.headlineKey, '標題 key 來自 JSON');
        assert.isTrue(withBeauty.events.length >= 3 && withBeauty.events.length <= 6, '仍在每季 3～6 件');

        const otherSeason = directWorldStage({ season: 0, nations, seed: 2, beauty: { rivals: RIVALS } });
        assert.isFalse(otherSeason.events.some((e) => e.entryId === 'beauty_show_annual'), '非美女大會季不辦');

        const noRoster = directWorldStage({ season: SHOW_SEASON, nations, seed: 2 });
        assert.isFalse(noRoster.events.some((e) => e.entryId === 'beauty_show_annual'), '沒給名冊不辦');
    });

    suite.test('GameSession 接線：跑四季內會辦一次美女大會，玩家女將參賽時季報有玩家名望效果', async () => {
        services().initialize();
        const generals = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];
        // 玩家名冊的女將要選「不在他國名冊」的：他國名冊目前只有貂蟬一位女將，玩家若持有她，
        // 她會被略過、他國就沒有女將參賽，美女大會辦不成（與數值或新增武將無關）。
        const rivalRosterIds = new Set(Object.values((JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/rival-rosters.json'), 'utf8')) as { nations: Record<string, { generals: string[] }> }).nations).flatMap((n) => n.generals));
        const female = generals.find((g) => g.gender === '女' && !rivalRosterIds.has(g.id))!;
        const s = new GameSession(23);
        s.setRosterStore(new InMemoryRosterStore([{ ...female }]));
        s.setGeneralTemplates(generals);
        s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        s.setAutoSave(false);
        s.startNewGame(31);
        // 與大廳同一條掛名冊流程（LobbyScene._setupRivalOfficers）
        const dataDir = join(__dirname, '../assets/resources/data');
        const readData = (name: string): unknown => JSON.parse(readFileSync(join(dataDir, name), 'utf8'));
        const setup = buildRivalOfficerSetup({
            rosters: readData('rival-rosters.json') as Parameters<typeof buildRivalOfficerSetup>[0]['rosters'],
            generals: generals as unknown as Parameters<typeof buildRivalOfficerSetup>[0]['generals'],
            troops: readData('troops.json') as Parameters<typeof buildRivalOfficerSetup>[0]['troops'],
            difficultyTable: readData('ai-difficulty.json'),
        });
        s.setRivalOfficerContext(setup.rosters, setup.context);
        const reports: SeasonWorldReport[] = [];
        s.setEventEmitter({ emit: (name, payload) => { if (name === EVENT_WORLD_SEASON_REPORT) reports.push(payload as SeasonWorldReport); } });
        for (let i = 0; i < 4; i++) await s.advanceSeason();
        const show = reports.flatMap((r) => r.events).find((e) => e.entryId === 'beauty_show_annual');
        assert.isTrue(!!show, '四季內有美女大會事件');
        assert.equals('player', show!.targetNationId, '有玩家女將就參賽');
        assert.isTrue(show!.effects.some((e) => e.factionId === 'player' && e.stat === 'fame'), '玩家名望效果在事件上');
    });

    return suite;
}
