/** 打贏後頓悟小卡：露出前離開不算問過；延遲中不能先換季（1227-a）。替身節點，不是真 Cocos。 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';

type Loose = Record<string, unknown>;

export function createEpiphanyVictoryLeave1227Suite(): TestSuite {
    const suite = new TestSuite('打贏後頓悟小卡 1227');
    const asked = (): { session: GameSession; raw: Loose } => {
        const session = new GameSession(4);
        const raw = session as unknown as Loose;
        raw.releaseEpiphanyAvailable = () => true;
        raw._victoryEpiphanyClan = session.clanUuid;
        return { session, raw };
    };

    suite.test('取走後放回：同一季還問得到；放回只算一次', () => {
        const { session } = asked();
        assert.isTrue(session.takeVictoryEpiphany(9999) !== null);
        assert.isFalse(session.victoryEpiphanyDue);
        session.returnVictoryEpiphany();
        assert.isTrue(session.victoryEpiphanyDue);
        assert.isTrue(session.takeVictoryEpiphany(9999) !== null);
    });

    suite.test('沒取過就放回：不會憑空多一次提議', () => {
        const { session, raw } = asked();
        raw._victoryEpiphanyClan = null;
        session.returnVictoryEpiphany();
        assert.isFalse(session.victoryEpiphanyDue);
    });

    suite.test('小卡：露出前收掉 answered 為 false，回答是不學', async () => {
        const { EpiphanyCardPage } = require('../assets/scripts/ui/coreux/EpiphanyCardPage');
        const page = Object.create(EpiphanyCardPage.prototype) as Loose & { ask(v: unknown): Promise<boolean>; cancel(): void; asking: boolean; answered: boolean };
        Object.assign(page, { _page: { node: { isValid: false }, hide: () => {} }, _resolve: null, _timer: null, _shownAt: null, _answered: false });
        // 測試替身的 director 沒有 off
        const director = require('cc').director as { off?: unknown };
        const off = director.off;
        director.off = () => {};
        let answer: Promise<boolean>;
        try {
            answer = page.ask({ cost: 1, gold: 1 });
            assert.isTrue(page.asking);
            page.cancel();
        } finally { director.off = off; }
        assert.isFalse(await answer);
        assert.isFalse(page.answered);
        assert.isFalse(page.asking);
    });

    suite.test('延遲露出中按推進一季：不動作', async () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype) as Loose;
        let reached = false;
        Object.assign(scene, { _advancingSeason: false, _fastForwarding: false, _epiphanyCard: { asking: true }, _blockedByAcademy: () => { reached = true; return true; } });
        await (scene._onClickAdvanceSeason as () => Promise<void>).call(scene);
        await (scene._onClickFastForward as () => Promise<void>).call(scene);
        assert.isFalse(reached);
    });

    suite.test('卡已露出但沒回答就離開：仍算沒回答，提議放回', async () => {
        const { EpiphanyCardPage } = require('../assets/scripts/ui/coreux/EpiphanyCardPage');
        const page = Object.create(EpiphanyCardPage.prototype) as Loose & { act(a: string): void; cancel(): void; answered: boolean };
        const director = require('cc').director as { off?: unknown };
        const off = director.off;
        director.off = () => {};
        try {
            Object.assign(page, { _page: { node: { isValid: false } }, _resolve: () => {}, _timer: null, _shownAt: 1, _answered: false });
            page.cancel();
            assert.isFalse(page.answered);
            Object.assign(page, { _resolve: () => {} });
            page.act('no');
            assert.isTrue(page.answered);
        } finally { director.off = off; }
    });

    suite.test('小卡還在排隊：推進一季與快轉都不動作', async () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype) as Loose;
        let reached = false;
        Object.assign(scene, { _advancingSeason: false, _fastForwarding: false, _epiphanyCard: null, _windows: { isWaiting: (id: string) => id === 'epiphany' }, _blockedByAcademy: () => { reached = true; return true; } });
        await (scene._onClickAdvanceSeason as () => Promise<void>).call(scene);
        await (scene._onClickFastForward as () => Promise<void>).call(scene);
        assert.isFalse(reached);
    });

    return suite;
}
