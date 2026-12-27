// @spec-source → cloud/D-quality battle-resume-gate-1228b
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { BATTLE_RESUME_DEFAULT_ON, battleResumeEnabled, setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { BattleResumeRecorder, lobbyBattleResumeCore } from '../assets/scripts/battle/views/BattleResumeSession';
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');
const { BattleFeatsDirector } = require('../assets/scripts/battle/views/BattleFeatsDirector');

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };
const OWNER = `${BATTLE_RESUME_KEY}.owner`;

async function withStorage(run: (data: Map<string, string>) => unknown, override: boolean | null = true): Promise<void> {
    const g = globalThis as { localStorage?: unknown };
    const before = g.localStorage;
    const data = new Map<string, string>();
    g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
    setBattleResumeOverride(override);
    try { await run(data); } finally { setBattleResumeOverride(null); g.localStorage = before; }
}

function flowHarness(duelOpensAt: number[] = []) {
    const log: string[] = [];
    const later: Array<() => void> = [];
    const ctx: any = {
        isAdvancingTurn: false, isDuelPanelActive: false, combatVisualQueue: [],
        ctrl: { pendingDuelChoice: () => null, resolveEnemyTurn: () => log.push('enemy'), finalizeEnemyTurn: () => log.push('finalize'), state: undefined },
    };
    const scene = { isValid: true, scheduleOnce: (fn: () => void) => { later.push(fn); }, unschedule() {} };
    const flow = new TurnFlowManager(ctx, scene as any, { refreshBattleViews() {} } as any);
    let asked = 0;
    flow.checkDuelChallenge = () => { log.push('duel'); if (duelOpensAt.includes(++asked)) ctx.isDuelPanelActive = true; };
    flow._syncEndTurnLock = () => undefined;
    const tick = (): void => { later.splice(0).forEach((fn) => fn()); };
    return { flow, ctx, log, tick };
}

export function createBattleResumeFixSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeFix');

    suite.test('教學戰不受分頁鎖影響：別場留下的鎖不擋入帳', () => withStorage((data) => {
        services().initialize();
        data.set(OWNER, 'other-tab');
        const recorder = new BattleResumeRecorder({ ...ENTRY, tutorial: true }, false);
        assert.isFalse(recorder.takenOver);
        assert.isTrue(recorder.settle());
    }));

    suite.test('敵方回合前重載：先問單挑，窗關了才結算敵方回合', () => {
        const { flow, ctx, log, tick } = flowHarness([1]);
        flow.resumeAfterReplay('enemy-turn', false);
        assert.equals('duel', log.join());
        assert.isTrue(ctx.isAdvancingTurn, '等單挑時不可再按結束回合');
        tick();
        assert.equals('duel', log.join());
        ctx.isDuelPanelActive = false;
        tick();
        assert.equals('duel,enemy,duel,finalize', log.join());
        assert.isFalse(ctx.isAdvancingTurn);
    });

    suite.test('敵方回合後重載：補問單挑再收尾；已問過不重問', () => {
        const a = flowHarness();
        a.flow.resumeAfterReplay('enemy-finalize', false);
        assert.equals('duel,finalize', a.log.join());
        const b = flowHarness();
        b.flow.resumeAfterReplay('enemy-finalize', true);
        assert.equals('finalize', b.log.join());
        const c = flowHarness();
        c.flow.resumeAfterReplay('enemy-turn', true);
        assert.equals('enemy,duel,finalize', c.log.join());
    });

    suite.test('戰功目標表載完才重播', async () => {
        services().initialize();
        const resource = services().resource as any;
        const original = resource.loadJson;
        let release: (raw: unknown) => void = () => undefined;
        resource.loadJson = () => new Promise((resolve) => { release = resolve; });
        try {
            const director = new BattleFeatsDirector({ ctrl: null }, {});
            let done = false;
            const ready = director.whenReady().then(() => { done = true; });
            await Promise.resolve();
            assert.isFalse(done);
            release(JSON.parse(readFileSync('assets/resources/data/battle-feats.json', 'utf8')));
            await ready;
            assert.isTrue(done);
        } finally { resource.loadJson = original; }
        const scene = readFileSync('assets/scripts/battle/views/BattleScene.ts', 'utf8');
        assert.isTrue(scene.indexOf('await this.battleUIBridge!.featsReady()') > 0);
        assert.isTrue(scene.indexOf('await this.battleUIBridge!.featsReady()') < scene.indexOf('resume.ready('));
    });

    suite.test('總開關關著：不寫、不讀、不鎖', () => withStorage(async (data) => {
        assert.isFalse(battleResumeEnabled());
        services().initialize();
        data.set(BATTLE_RESUME_KEY, '舊資料');
        const recorder = new BattleResumeRecorder(ENTRY, false);
        recorder.settle();
        assert.equals('舊資料', data.get(BATTLE_RESUME_KEY));
        assert.isTrue(!data.has(OWNER));
        assert.equals('none', (await lobbyBattleResumeCore(() => undefined).check()).kind);
        assert.equals('舊資料', data.get(BATTLE_RESUME_KEY));
    }, false));

    suite.test('網址參數 battleResume=1 開預覽', () => withStorage(() => {
        const g = globalThis as { location?: unknown };
        const before = g.location;
        try {
            setPreviewUrlSwitches(true);
            g.location = { search: '?battleResume=1' };
            assert.isTrue(battleResumeEnabled());
            g.location = { search: '?x=1' };
            assert.equals(BATTLE_RESUME_DEFAULT_ON, battleResumeEnabled());
        } finally { setPreviewUrlSwitches(false); g.location = before; }
    }, null));

    return suite;
}
