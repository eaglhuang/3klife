// @spec-source → 戰鬥接續：再戰不等上一場存檔寫完就清暫存，寫入卡住時關頁整場遺失
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
const { ResultPopupComposite } = require('../assets/scripts/ui/components/ResultPopupComposite');

const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 真的結算函式；recordBattle 用可手動放行的假貨 */
async function withBridge(resumeOn: boolean, body: (t: any) => Promise<void>) {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const ctx = createBattleSceneContext();
    ctx.ctrl = ctrl;
    ctx.pg = ctrl.state.playerGeneral;
    ctx.resultPopup = { node: null };
    const bridge = new BattleUIBridge(ctx, {});
    // 視窗本身是共用確認窗（假引擎畫不出來），這裡只記開關
    const open = new Set<string>();
    bridge['_openReplayNotice'] = (kind: string) => { open.add(kind); return () => { open.delete(kind); }; };
    const session = services().session as any;
    const original = { record: session.recordBattle, ally: session.settleAllyAidFromBattle };
    const order: string[] = [];
    let land: () => void = () => undefined;
    session.recordBattle = () => {
        order.push('record');
        return new Promise((resolve) => { land = () => resolve({ entries: [], awakenings: [], captureNotices: [], aftermathLines: [] }); });
    };
    session.settleAllyAidFromBattle = () => { order.push('ally'); return { relationDeltas: [] }; };
    const modals = () => [...open].join(',');
    setBattleResumeOverride(resumeOn);
    try {
        await body({ bridge, ctrl, order, modals, land: () => land() });
    } finally {
        setBattleResumeOverride(null);
        session.recordBattle = original.record;
        session.settleAllyAidFromBattle = original.ally;
    }
}

function popup(gate: (() => Promise<boolean> | null) | null) {
    const p = Object.create(ResultPopupComposite.prototype) as any;
    const log: string[] = [];
    p.replayGate = gate;
    p.hide = () => { log.push('hide'); };
    p.node = { isValid: true, emit: (name: string, done?: (ok: boolean) => void) => { log.push(name); done?.(true); } };
    return { p, log };
}

export function createBattleReplayWaitsSaveSuite(): TestSuite {
    const suite = new TestSuite('BattleReplayWaitsSave 再戰等上一場存完');

    suite.test('上一場還沒存完：再戰要等，畫面有等待窗；存完才放行', async () => {
        await withBridge(true, async (t) => {
            t.bridge['_settleRosterBattle']('player-win');
            const wait = t.bridge.replayGate() as Promise<boolean>;
            assert.isTrue(wait !== null);
            let answer: boolean | null = null;
            void wait.then((ok) => { answer = ok; });
            await flush();
            assert.equals(null, answer);
            assert.equals('waiting', t.modals());
            t.land();
            await flush();
            assert.equals(true, answer);
            assert.equals('', t.modals());
            assert.equals(null, t.bridge.replayGate(), '存完之後不再等');
        });
    });

    suite.test('等超過上限：回 false 並告知，不放行', async () => {
        await withBridge(true, async (t) => {
            t.bridge.replayWaitMs = 10;
            t.bridge['_settleRosterBattle']('player-win');
            const ok = await t.bridge.replayGate();
            assert.equals(false, ok);
            assert.equals('timeout', t.modals(), '只留說明窗');
            assert.isTrue(t.bridge.replayGate() !== null, '還沒存完，下次照樣要等');
            await sleep(15);
        });
    });

    suite.test('總開關關著：不等', async () => {
        await withBridge(false, async (t) => {
            t.bridge['_settleRosterBattle']('player-win');
            assert.equals(null, t.bridge.replayGate());
            assert.equals('', t.modals());
        });
    });

    suite.test('結算窗：等待中再按再戰或阿米重打都沒反應，放行後只送一次', async () => {
        let open: (ok: boolean) => void = () => undefined;
        const { p, log } = popup(() => new Promise<boolean>((r) => { open = r; }));
        p._onClickReplay(); p._onClickReplay(); p._onClickAmiRetry();
        assert.equals('', log.join(','), '等待中不關窗、不送事件');
        open(true); await flush();
        assert.equals('hide,replay', log.join(','));
    });

    suite.test('結算窗：沒放行就留著；沒有要等的照舊立刻送', async () => {
        const blocked = popup(() => Promise.resolve(false));
        blocked.p._onClickReplay(); await flush();
        assert.equals('', blocked.log.join(','));
        const ami = popup(null);
        ami.p._onClickAmiRetry();
        assert.equals('amiRetry,hide', ami.log.join(','));
        const plain = popup(() => null);
        plain.p._onClickReplay();
        assert.equals('hide,replay', plain.log.join(','));
    });

    suite.test('盟軍結算：開關開著時排在入帳開始之後（併進同一次落盤），關著照舊', async () => {
        for (const on of [true, false]) {
            await withBridge(on, async (t) => {
                t.ctrl.getAllyAidRef = () => ({ battleId: 'b', nationId: 'n', generalId: 'g', generalName: '盟將' });
                t.ctrl.getAllyAidReport = () => ({ deployed: false, status: 'none' });
                t.bridge['_settleRosterBattle']('player-win');
                assert.equals(on ? 'record,ally' : 'ally,record', t.order.join(','));
                t.land(); await flush();
            });
        }
    });

    return suite;
}
