/**
 * SortieConfirmNoDeck.test.ts — 空 deck（沒有虎符卡組）時出戰鈕灰、提示出現、按下也不進戰場（無畫面）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { SortieLoadoutGate } from '../assets/scripts/shared/BattleEntryParams';
import { confirmSortieSetup, type LobbySortieSetupContext } from '../assets/scripts/ui/scenes/lobby/LobbySortieSetup';
import { zhTwLookup } from './SortieZhTwLookup';

const ROOT = path.resolve(__dirname, '..');
const TALLY_HINT = '還沒有虎符，先去培育院抽幾張吧';
const LEAD = 'zhang-fei';

function readGenerals(): GeneralConfig[] {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'generals.json'), 'utf8')) as GeneralConfig[];
}

async function sessionWithLead(): Promise<GameSession> {
    const generals = readGenerals().filter((g) => g.id === LEAD);
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore(generals));
    assert.isTrue(await session.setLeadGeneral(LEAD), '測試前提：主將可設定');
    assert.equals(0, session.deck.length, '測試前提：deck 為空');
    return session;
}

export function createSortieConfirmNoDeckSuite(): TestSuite {
    const suite = new TestSuite('SortieConfirmNoDeck');

    suite.test('空 deck 有主將：出戰鈕灰、通知列出現虎符提示', async () => {
        const session = await sessionWithLead();
        const ctrl = new SortieSetupController({ session, lookup: zhTwLookup() } as unknown as ConstructorParameters<typeof SortieSetupController>[0]);
        const view = ctrl.getView();
        assert.isTrue(view.commanderId === LEAD, `主將應為 ${LEAD}`);
        assert.isFalse(view.enabled.btnConfirmSortie === true, '空 deck 時出戰鈕應灰掉');
        assert.isFalse(ctrl.canConfirmSortie(), '閘門判斷應為不可出');
        assert.equals(TALLY_HINT, view.texts.sortieNotice, '通知列應顯示虎符提示');
        assert.isTrue(view.actives.sortieNotice === true, '通知列應可見');
    });

    suite.test('空 deck 按出戰：不關窗、不進戰場，旗標保留', async () => {
        const session = await sessionWithLead();
        const ctrl = new SortieSetupController({ session, lookup: zhTwLookup() } as unknown as ConstructorParameters<typeof SortieSetupController>[0]);
        let enters = 0;
        const ctx = {
            sessionEventUnsubscribers: [],
            deckSelect: null,
            leadSelect: null,
            comboRoster: null,
            sortieHost: null,
            sortie: ctrl,
            loadoutGate: new SortieLoadoutGate(),
            currentEncounter: () => undefined,
            enterBattle: async () => { enters += 1; },
            onClickEnterBattle: () => { enters += 1; },
            sortieFromBattleEntry: true,
            onSortieCancelled: () => undefined,
        } as unknown as LobbySortieSetupContext;
        confirmSortieSetup(ctx);
        assert.equals(0, enters, '空 deck 不應進戰場');
        assert.isTrue(ctx.sortieFromBattleEntry, '被擋下時旗標應保留，補卡後可再按');
        assert.equals(TALLY_HINT, ctrl.getView().texts.sortieNotice);
    });

    return suite;
}
