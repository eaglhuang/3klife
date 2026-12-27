// @spec-source → 第一年開局失敗要能重試（F 讀程式發現）
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { fixture } from './LobbyOpeningPanels.test';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

async function setup(failTimes: number) {
    const f = fixture();
    const session = f.session as any;
    session.isReworkSave = () => true;
    const real = session.startNewGameWithStarters.bind(session);
    const count = { starts: 0, saves: 0, prompts: 0 };
    session.startNewGameWithStarters = async (...args: unknown[]) => {
        count.starts += 1;
        if (count.starts <= failTimes) throw new Error('讀不到資料');
        return real(...args);
    };
    session.save = async () => { count.saves += 1; };
    let press: () => void = () => undefined;
    f.ports.askOpeningRetry = () => { count.prompts += 1; return new Promise<void>((resolve) => { press = resolve; }); };
    f.ports.showToast = () => undefined;
    await f.panels.mountDestiny();
    const advanced = () => f.events.filter((e) => e === 'destiny-locked').length;
    return { f, count, press: () => press(), advanced };
}

/** 一次就成功的開局存幾次檔；重試過的也只能是這個數 */
async function savesOfCleanStart(): Promise<number> {
    const t = await setup(0);
    t.f.panels.openDestiny();
    await settle();
    return t.count.saves;
}

export function createOpeningRetrySuite(): TestSuite {
    const suite = new TestSuite('OpeningRetry');

    suite.test('開局失敗：出重試鈕，按下重新開局，成功後往下走一次', async () => {
        const t = await setup(1);
        t.f.panels.openDestiny();
        await settle();
        assert.equals(1, t.count.prompts);
        assert.equals(0, t.advanced());
        t.press();
        await settle();
        assert.equals(2, t.count.starts);
        assert.equals(1, t.advanced());
        assert.equals(await savesOfCleanStart(), t.count.saves);
    });

    suite.test('等重試時又被叫開場、重試鈕連按：不重複開局、不重複出窗', async () => {
        const t = await setup(1);
        t.f.panels.openDestiny();
        t.f.panels.openDestiny();
        await settle();
        t.f.panels.openDestiny();
        await settle();
        assert.equals(1, t.count.starts);
        assert.equals(1, t.count.prompts);
        t.press();
        t.press();
        t.f.panels.openDestiny();
        await settle();
        t.f.panels.openDestiny();
        await settle();
        assert.equals(2, t.count.starts);
        assert.equals(await savesOfCleanStart(), t.count.saves);
        assert.equals(1, t.advanced());
    });

    suite.test('一直失敗：每按一次重試才再試一次', async () => {
        const t = await setup(99);
        t.f.panels.openDestiny();
        await settle();
        t.press();
        await settle();
        assert.equals(2, t.count.starts);
        assert.equals(2, t.count.prompts);
        assert.equals(0, t.count.saves);
    });

    suite.test('大廳接上共用確認窗與既有翻譯鍵', () => {
        const lobby = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(lobby.includes('askOpeningRetry: () => this._askOpeningRetry()'));
        const body = lobby.slice(lobby.indexOf('private _askOpeningRetry()'));
        assert.isTrue(body.slice(0, 900).includes("'ui.retry'"));
    });

    return suite;
}
