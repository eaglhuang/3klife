// @spec-source → 戰鬥接續：任何時點關掉，重開後不是完整結算一次就是還沒結
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_RESUME_KEY, BATTLE_RESUME_VERSION, battleResumeSaveKeyOfSession } from '../assets/scripts/core/systems/BattleResume';
import { RULE_VER } from '../assets/scripts/shared/api/RuleVersion';
import { currentBattleSaveKey, lobbyBattleResumeCore } from '../assets/scripts/battle/views/BattleResumeSession';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';

function make() {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    const disk: any[] = [];
    const state = { fail: false };
    session.setSaveService({ load: async () => null, save: async (snap: unknown) => {
        if (state.fail) throw new Error('寫檔失敗');
        disk.push(JSON.parse(JSON.stringify(snap)));
    } } as never);
    session.setRewardApi({ cmd: async () => ({ ok: true, result: {} }) } as never);
    return { session, disk, state };
}

const resumeSnapshot = (battleId: string, saveKey: string): unknown => ({ v: BATTLE_RESUME_VERSION, battleId, ruleVer: RULE_VER, savedAt: Date.now(), saveKey, entry: {}, setup: { rng: 1, rewardSeed: 9, digest: 'x' }, ops: [], digest: 'x', turn: 1 });

/** 用全域 session（大廳判斷看的那一份），結束時還原 */
async function withDisk(run: (session: any, data: Map<string, string>, disk: unknown[], state: { fail: boolean }) => Promise<void>): Promise<void> {
    setBattleResumeOverride(true);
    const g = globalThis as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(g, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
    services().initialize();
    const session = services().session as any;
    const previous = { save: session._save, api: session._rewardApi, auto: session._autoSave };
    const original = JSON.parse(JSON.stringify(session.createSnapshot()));
    const disk: unknown[] = [];
    const state = { fail: false };
    try {
        session.setSaveService({ load: async () => null, save: async (snap: unknown) => { if (state.fail) throw new Error('寫檔失敗'); disk.push(snap); } });
        session.setRewardApi({ cmd: async () => ({ ok: true, result: {} }) });
        session.setAutoSave(true);
        await run(session, data, disk, state);
    } finally {
        state.fail = false;
        session.setAutoSave(false);
        await session.applySnapshot(original);
        session._save = previous.save;
        session._rewardApi = previous.api;
        session.setAutoSave(previous.auto);
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(g, 'localStorage', had); else delete g.localStorage;
    }
}

export function createBattleClaimDurableSuite(): TestSuite {
    const suite = new TestSuite('BattleClaimDurable 入帳落盤才算結');

    suite.test('寫檔失敗：場次不算已結；同一場再叫一次只補寫、不再結算', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, disk, state } = make();
            state.fail = true;
            let failed = false;
            await session.recordBattle([], 'player-win', { battleClaimId: 'c1' }).catch(() => { failed = true; });
            assert.isTrue(failed);
            assert.equals(null, session.savedBattleClaimId);
            assert.isTrue(session.battleClaimUnsaved);
            const memory = session.createSnapshot() as any;

            let again = false;
            await session.recordBattle([], 'player-win', { battleClaimId: 'c1' }).catch(() => { again = true; });
            assert.isTrue(again, '還寫不進去：呼叫端不可清暫存');

            state.fail = false;
            await session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            assert.equals('c1', session.savedBattleClaimId);
            const last = disk[disk.length - 1];
            assert.equals(JSON.stringify([memory.military, memory.clearedStageIds]), JSON.stringify([last.military, last.clearedStageIds]), '沒有重複入帳');
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('flushBattleClaim：沒有待寫的不寫檔', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, disk } = make();
            await session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            const n = disk.length;
            await session.flushBattleClaim();
            assert.equals(n, disk.length);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('A 結算窗「返回」等落盤；寫不進去先擋一次，再按放行', async () => {
        const { ResultPopupComposite } = require('../assets/scripts/ui/components/ResultPopupComposite');
        const log: string[] = [];
        let finish: (ok: boolean) => void = () => undefined;
        const self: any = Object.create(ResultPopupComposite.prototype);
        self.node = { isValid: true, emit: (e: string) => log.push(e) };
        self.hide = () => undefined;
        self._replayWaiting = false;
        self._backRefused = false;
        self.replayGate = () => new Promise<boolean>((resolve) => { finish = resolve; });
        self._onClickBack();
        assert.equals(0, log.length, '還沒寫完不離開');
        finish(false);
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.equals(0, log.length);
        self._onClickBack();
        assert.equals('back', log.join(), '再按放行');
    });

    suite.test('B 結算逾時不落盤場次編號', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, disk } = make();
            session.setRewardApi({ cmd: () => new Promise(() => undefined) } as never);
            session.battleSaveHoldMs = 20;
            void session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            await new Promise((resolve) => setTimeout(resolve, 60));
            await session.save();
            assert.equals(0, disk.length);
            assert.equals(null, session.savedBattleClaimId);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('C 寫檔失敗回大廳：暫存不可當已入帳清掉；寫成功後才清', async () => {
        setBattleResumeOverride(true);
        const g = globalThis as { localStorage?: unknown };
        const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
        const data = new Map<string, string>();
        Object.defineProperty(g, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
        try {
            services().initialize();
            const session = services().session as any;
            const previous = session._save;
            const disk = { fail: true };
            session.setSaveService({ load: async () => null, save: async () => { if (disk.fail) throw new Error('寫檔失敗'); } });
            session.setAutoSave(true);
            try {
                session._lastBattleClaimId = 'battle-7';
                session._savedClaimId = null;
                const snapshot = { v: BATTLE_RESUME_VERSION, battleId: 'battle-7', ruleVer: RULE_VER, savedAt: Date.now(), saveKey: currentBattleSaveKey(''), entry: {}, setup: { rng: 1, rewardSeed: 7, digest: 'x' }, ops: [], digest: 'x', turn: 1 };
                data.set(BATTLE_RESUME_KEY, JSON.stringify(snapshot));
                await lobbyBattleResumeCore(() => undefined).check();
                assert.isTrue(!!data.get(BATTLE_RESUME_KEY), '寫不進去：暫存留著');
                disk.fail = false;
                await lobbyBattleResumeCore(() => undefined).check();
                assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '', '補寫成功才清');
            } finally { session.setAutoSave(false); session._save = previous; session._lastBattleClaimId = null; session._savedClaimId = null; }
        } finally {
            setBattleResumeOverride(null);
            if (had) Object.defineProperty(g, 'localStorage', had); else delete g.localStorage;
        }
    });

    suite.test('盟軍同一場結兩次：邦交只加一次、歷史一筆', () => {
        const { session } = make();
        const ref = { battleId: 'ally-1-0-shu', nationId: 'shu', generalId: 'g', generalName: '盟將' };
        const report = { deployed: true, status: 'alive' } as never;
        const s = session as any;
        s._rivals = { nations: [{ id: 'shu', relation: 10 }] };
        session.settleAllyAidFromBattle(ref, report, 'win');
        const once = s._rivals.nations[0].relation;
        assert.isTrue(once !== 10, '第一次有加');
        const again = session.settleAllyAidFromBattle(ref, report, 'win');
        assert.equals(once, s._rivals.nations[0].relation);
        assert.equals(1, s._allyAid.history.length);
        assert.equals(0, again.relationDeltas.length);
    });

    suite.test('出戰隊伍換裝備：指紋不同，不接成別的隊伍', () => {
        const gear = [{ equippedBy: 'lead', slotId: 'weapon', Gear_ID: 'sword', Inventory_ID: 'i1' }];
        const session = { clanUuid: 'c', gameTime: { totalSeasonsElapsed: 3 }, clearedStageIds: [], tallyCards: {}, inventoryRecords: gear };
        const key = (): string => battleResumeSaveKeyOfSession(session, 'lead', ['dp']);
        const before = key();
        gear.push({ equippedBy: 'other', slotId: 'weapon', Gear_ID: 'bow', Inventory_ID: 'i2' });
        assert.equals(before, key(), '隊外的裝備不影響');
        gear[1].equippedBy = 'dp';
        assert.notEquals(before, key(), '副將換裝備');
        gear.pop();
        gear[0].Gear_ID = 'spear';
        assert.notEquals(before, key(), '主將換裝備');
    });

    suite.test('重開後軍師副將歸零：接回時照暫存放回', async () => {
        setBattleResumeOverride(true);
        try {
            const { session } = make();
            assert.equals(null, session.sortieSupport.deputyUid);
            session.restoreBattleSupport({ strategistUid: 'st', deputyUid: 'dp' });
            assert.equals('dp', session.sortieSupport.deputyUid);
            await session.applySnapshot(JSON.parse(JSON.stringify(session.createSnapshot())));
            assert.equals(null, session.sortieSupport.deputyUid, '讀檔確實歸零，所以要靠暫存');
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('逾時後才回來的舊結算，不解掉下一場的壓制', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, disk } = make();
            const gates: (() => void)[] = [];
            let open = false;
            session.setRewardApi({ cmd: () => new Promise((resolve) => {
                const answer = (): void => resolve({ ok: true, result: {} });
                if (open) answer(); else gates.push(answer);
            }) } as never);
            const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
            const old = session.recordBattle([], 'player-win', { battleClaimId: 'old' }).catch(() => undefined);
            await tick();
            const oldGates = gates.splice(0);
            assert.isTrue(oldGates.length > 0, '舊的那一場卡在領獎');
            await session.applySnapshot(JSON.parse(JSON.stringify(session.createSnapshot())));
            void session.recordBattle([], 'player-win', { battleClaimId: 'new' }).catch(() => undefined);
            await tick();
            const before = disk.length;
            open = true; // 舊場之後的命令直接回；新場那一筆仍卡著
            oldGates.forEach((answer) => answer());
            await old;
            await session.save();
            assert.equals(before, disk.length, '新的那一場還沒結完，仍不落盤');
            assert.isTrue(session.battleSettling);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('開新局：上一局沒結完的結算不再壓存檔', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, disk } = make();
            session.setRewardApi({ cmd: () => new Promise(() => undefined) } as never);
            void session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            assert.isTrue(session.battleSettling);
            session.startNewGame(3);
            assert.isFalse(session.battleSettling);
            const before = disk.length;
            await session.save();
            assert.equals(before + 1, disk.length);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('結算沒回來：返回不放行、不能切場景，超過時限開擋畫面提示；回來就收掉', async () => {
        setBattleResumeOverride(true);
        try {
            const { ResultPopupComposite } = require('../assets/scripts/ui/components/ResultPopupComposite');
            const { BattleUIBridge } = require('../assets/scripts/battle/views/BattleUIBridge');
            const { watchBattleSettlement } = require('../assets/scripts/ui/components/BattleStuckNotice');
            services().initialize();
            const session = services().session as any;
            session._battlesInFlight = 1;
            try {
                const bridge: any = Object.create(BattleUIBridge.prototype);
                bridge._landing = new Promise(() => undefined);
                bridge.replayWaitMs = 10;
                bridge._openReplayNotice = () => () => undefined;
                const log: string[] = [];
                const popup: any = Object.create(ResultPopupComposite.prototype);
                popup.node = { isValid: true, emit: (e: string) => log.push(e) };
                popup.hide = () => undefined;
                popup.replayGate = () => bridge.replayGate();
                popup._onClickBack();
                await new Promise((r) => setTimeout(r, 40));
                popup._onClickBack();
                popup._onClickReplay();
                assert.equals('', log.join(), '再按也不放行');
                assert.isFalse(services().scene.canLeave!(), '直接切場景也擋');
                services().scene.switchScene('LobbyScene');
                assert.equals('', services().scene.getTargetScene().name === 'LobbyScene' ? '切了' : '');
            } finally { session._battlesInFlight = 0; }

            let finish: () => void = () => undefined;
            const events: string[] = [];
            const host = { isValid: true, getChildByName: () => ({ destroy: () => events.push('close') }) };
            watchBattleSettlement(new Promise<void>((r) => { finish = r; }), () => host, 10, (_p: unknown, o: { buttons: unknown[] }) => { events.push(`open:${o.buttons.length}`); return null; });
            await new Promise((r) => setTimeout(r, 40));
            assert.equals('open:0', events.join(), '沒有按鈕可關');
            finish();
            await new Promise((r) => setTimeout(r, 0));
            assert.equals('open:0,close', events.join());
        } finally { setBattleResumeOverride(null); }
    });

    const changes: [string, (s: any) => void][] = [
        ['打贏新關', () => undefined],
        ['拿到新虎符', (s) => { s._tallyCards = { ...s._tallyCards, 'new-card': { templateId: 'x' } }; }],
        ['虎符被收走', (s) => { s._tallyCards = {}; }],
        ['裝備掉落或換裝', (s) => { s._inventoryRecords = [{ Inventory_ID: 'n', equippedBy: '', slotId: 'weapon', Gear_ID: 'loot' }]; }],
        ['主將陣亡、主將位置換人', (s) => { s._leadGeneralId = 'other'; }],
    ];
    for (const [label, change] of changes) {
        suite.test(`${label}＋寫檔失敗：回大廳不丟暫存；關頁重開接得回，不重複入帳`, () => withDisk(async (session, data, disk, state) => {
            const before = JSON.parse(JSON.stringify(session.createSnapshot()));
            const snapshot = resumeSnapshot('battle-9', currentBattleSaveKey(''));
            data.set(BATTLE_RESUME_KEY, JSON.stringify(snapshot));
            state.fail = true;
            await session.recordBattle([], 'player-win', { battleClaimId: 'battle-9', stageId: 'stage-new' }).catch(() => undefined);
            assert.isTrue(session.clearedStageIds.includes('stage-new'), '記憶體已是打完後');
            change(session);
            assert.equals('none', (await lobbyBattleResumeCore(() => undefined).check()).kind);
            assert.isTrue(!!data.get(BATTLE_RESUME_KEY), '暫存還在');
            assert.equals(0, disk.length, '磁碟沒有半套');

            await session.applySnapshot(before); // 關頁重開：記憶體回到打之前
            state.fail = false;
            assert.equals('ready', (await lobbyBattleResumeCore(() => undefined).check()).kind);
            await session.recordBattle([], 'player-win', { battleClaimId: 'battle-9', stageId: 'stage-new' });
            assert.equals(1, session.clearedStageIds.filter((id: string) => id === 'stage-new').length);
            assert.equals('none', (await lobbyBattleResumeCore(() => undefined).check()).kind);
            assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '', '寫成功才清');
        }));
    }

    suite.test('結算窗重開時「返回被拒」歸零（阿米免費重打不經返回鈕與再戰）', () => {
        const { ResultPopupComposite } = require('../assets/scripts/ui/components/ResultPopupComposite');
        const popup: any = Object.create(ResultPopupComposite.prototype);
        popup._backRefused = true;
        void popup.showResult('player-win').catch(() => undefined);
        assert.isFalse(popup._backRefused);
    });

    return suite;
}
