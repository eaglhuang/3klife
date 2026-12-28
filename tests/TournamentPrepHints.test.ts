/**
 * TournamentPrepHints.test.ts — 名將挑戰賽培育期推薦（PROG-2-10096）：算例、資料驅動、壞檔降級、卡片兩態與去培育鈕。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createTournamentState, tournamentStatus, tournamentVenueOf, TOURNAMENT_DAY_MS } from '../assets/scripts/core/systems/TournamentLocal';
import {
    buildTournamentPrepHints, parseTournamentPrepTable, tournamentPrepCardLine, tournamentPrepRecommendText, TOURNAMENT_PREP_TABLE, type TournamentPrepTable,
} from '../assets/scripts/core/systems/TournamentPrepHints';
import { TournamentPanelController, tournamentSeasonCardLines } from '../assets/scripts/ui/core/TournamentPanelController';

const D = TOURNAMENT_DAY_MS;

function hero(id: string, name: string, str: number): GeneralConfig {
    return { id, name, faction: 'shu', hp: 1000, str, int: 60, lea: 60, pol: 60, cha: 60 } as unknown as GeneralConfig;
}

function cloneTable(): TournamentPrepTable {
    if (!TOURNAMENT_PREP_TABLE) throw new Error('prep table missing');
    return JSON.parse(JSON.stringify(TOURNAMENT_PREP_TABLE)) as TournamentPrepTable;
}

export function createTournamentPrepHintsSuite(): TestSuite {
    const suite = new TestSuite('TournamentPrepHints');

    suite.test('資料檔可解析，且有 5 種武將類型與 7 種兵種', () => {
        assert.isTrue(TOURNAMENT_PREP_TABLE !== null, '資料檔應解析成功');
        assert.equals(2, TOURNAMENT_PREP_TABLE?.maxTroops ?? -1);
        assert.equals(1, TOURNAMENT_PREP_TABLE?.maxGeneralTypes ?? -1);
        assert.equals(5, Object.keys(TOURNAMENT_PREP_TABLE?.generalTypes ?? {}).length);
        assert.equals(7, TOURNAMENT_PREP_TABLE?.troopCodes.length ?? -1);
    });

    suite.test('算例：赤壁盃（水域＋大風＋火攻×2）→ 弓兵 4、水軍 3；火攻謀士 4', () => {
        const hints = buildTournamentPrepHints(tournamentVenueOf(1));
        assert.equals('ARCHER,NAVY', hints.troops.map((p) => p.id).join(','));
        assert.equals('4,3', hints.troops.map((p) => p.score).join(','));
        assert.equals('fire_strategist', hints.generalTypes[0]?.id ?? '');
        assert.equals(4, hints.generalTypes[0]?.score ?? -1);
    });

    suite.test('算例：官渡盃（平原＋晴＋騎兵規則×1.8）→ 騎兵、長槍兵；火攻謀士', () => {
        const hints = buildTournamentPrepHints(tournamentVenueOf(3));
        assert.equals('CAVALRY,PIKE', hints.troops.map((p) => p.id).join(','));
        assert.equals('fire_strategist', hints.generalTypes[0]?.id ?? '');
    });

    suite.test('夷陵盃弓兵射程減半（×0.5）→ 弓兵扣分、不推薦', () => {
        const hints = buildTournamentPrepHints(tournamentVenueOf(7));
        assert.isFalse(hints.troops.some((p) => p.id === 'ARCHER'), '弓兵不應被推薦');
    });

    suite.test('資料驅動：改 JSON 權重即改推薦結果（河道海軍權重歸零後水軍不再推薦）', () => {
        const table = cloneTable();
        (table.terrain as Record<string, Record<string, number>>).river = { ARCHER: 2 };
        const hints = buildTournamentPrepHints(tournamentVenueOf(1), table);
        assert.isFalse(hints.troops.some((p) => p.id === 'NAVY'), '水軍不應被推薦');
        assert.equals('ARCHER', hints.troops[0]?.id ?? '');
    });

    suite.test('壞檔降級：格式錯回 null，推薦區為空字串，不丟例外', () => {
        assert.equals(null, parseTournamentPrepTable({ version: 1 }));
        assert.equals(null, parseTournamentPrepTable(null));
        const empty = buildTournamentPrepHints(tournamentVenueOf(1), null);
        assert.equals(0, empty.troops.length + empty.generalTypes.length);
        assert.equals('', tournamentPrepRecommendText(empty, null));
        assert.equals('', tournamentPrepCardLine(tournamentStatus(createTournamentState(0), 0), null));
    });

    suite.test('培育期推薦一句：兵種（理由）、類型（理由），用全形分號分段', () => {
        const table = TOURNAMENT_PREP_TABLE;
        const text = tournamentPrepRecommendText(buildTournamentPrepHints(tournamentVenueOf(1), table), table);
        assert.equals('先練這些：弓兵（水域地形）、水軍（水域地形）；火攻謀士（BOSS 弱點火攻）', text);
    });

    suite.test('卡片兩態：培育期推薦區展開、競賽期收合成一行、結束後不顯示', () => {
        const state = createTournamentState(0);
        const prep = tournamentStatus(state, 0);
        assert.equals('先練這些：弓兵（水域地形）、水軍（水域地形）；火攻謀士（BOSS 弱點火攻）', tournamentPrepCardLine(prep));
        const comp = tournamentStatus(state, 8 * D);
        assert.equals('這屆主打：弓兵、水軍', tournamentPrepCardLine(comp));
        const ended = tournamentStatus(state, 14 * D);
        assert.equals('', tournamentPrepCardLine(ended));
    });

    suite.test('賽季卡文字：培育期說還有幾天進入競賽期、競賽期說還剩幾天（不再用整季剩餘）', () => {
        const state = createTournamentState(0);
        const prep = tournamentSeasonCardLines(tournamentStatus(state, 2 * D), () => undefined);
        assert.equals('第 1 屆【赤壁盃】｜培育期｜快開打了！還有 5 天進入競賽期', prep.season);
        const comp = tournamentSeasonCardLines(tournamentStatus(state, 8 * D), () => undefined);
        assert.equals('第 1 屆【赤壁盃】｜競賽期｜開打啦！還剩 6 天', comp.season);
        assert.equals('這屆主打：弓兵、水軍', comp.prep);
    });

    suite.test('彈窗按鈕：培育期顯示去培育、隱藏參戰；競賽期反過來', () => {
        const session = new GameSession(1);
        session.enrollGenerals([hero('x', '甲', 90)]);
        const panel = new TournamentPanelController({
            now: () => 0,
            status: (nowMs) => session.tournamentStatus(nowMs),
            register: (nowMs) => session.registerTournament(nowMs),
            play: (nowMs) => session.playTournament(nowMs, () => false),
            generalName: () => '甲',
            pendingRewards: () => [],
            claimRewards: () => [],
        });
        const prep = panel.getFlowView();
        assert.equals('去培育', prep.texts.btnPrepareLabel);
        assert.isTrue(prep.actives.btnPrepare);
        assert.isFalse(prep.actives.btnPlay);
        assert.isTrue(prep.enabled.btnPrepare);
        assert.isTrue(prep.actives.trnPrepLabel);
        assert.contains(prep.texts.trnPrepLabel, '先練這些');
    });

    return suite;
}
