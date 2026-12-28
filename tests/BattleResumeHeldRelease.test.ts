// 開機續戰的旗標：真的進戰場才留著；留在大廳就要放行，否則領獎、季事件、開場信一直排隊
import { TestSuite, assert } from './TestRunner';

type Gate = 'free' | 'entered' | 'held';

async function run(gate: Gate): Promise<{ pending: boolean; letters: number }> {
    let letters = 0;
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const lobby = Object.create(LobbyScene.prototype) as Record<string, unknown>;
    Object.defineProperty(lobby, 'node', { value: { isValid: true } });
    lobby._battleResumePending = true;
    lobby._openingPanels = { refreshOpeningLetter: () => { letters += 1; } };
    lobby._unfinishedGate = async () => gate;
    await (lobby._askBattleResume as () => Promise<void>).call(lobby);
    return { pending: lobby._battleResumePending as boolean, letters };
}

export function createBattleResumeHeldReleaseSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeHeldRelease');
    suite.test('接不起來而留在大廳：放行其他窗', async () => {
        assert.equals(JSON.stringify({ pending: false, letters: 1 }), JSON.stringify(await run('held')));
    });
    suite.test('沒有要接的場：照常放行', async () => {
        assert.equals(JSON.stringify({ pending: false, letters: 1 }), JSON.stringify(await run('free')));
    });
    suite.test('已進戰場：其他窗不跳', async () => {
        assert.equals(JSON.stringify({ pending: true, letters: 0 }), JSON.stringify(await run('entered')));
    });
    return suite;
}
