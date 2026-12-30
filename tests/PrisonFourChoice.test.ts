// @spec-source → ?powFour=1 監獄四選一接線：四個選項、勸降兩種去向、取消不丟俘虜、讀檔不變、開關關著照舊
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { POW_FOUR_TUNING } from '../assets/scripts/core/systems/PowFour';
import { PrisonChooseController } from '../assets/scripts/ui/core/PrisonChooseController';
import { PrisonCellPanel } from '../assets/scripts/ui/core/PrisonCellPanel';
import { PrisonerDisposalController } from '../assets/scripts/ui/core/PrisonerDisposalController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const person = (id: string, age = 30, extra: object = {}): GeneralConfig =>
    ({ id, name: `${id}名`, gender: '男', faction: 'wei', age, cha: 60, luk: 30, int: 70, pol: 50, rarityTier: 'epic', ...extra }) as unknown as GeneralConfig;

async function flagged<T>(search: string, body: () => Promise<T>): Promise<T> {
    const host = globalThis as { location?: { search?: string } };
    const old = host.location;
    host.location = { search };
    setPreviewUrlSwitches(true);
    try { return await body(); } finally { setPreviewUrlSwitches(false); host.location = old; }
}

async function open(store: MemoryStorageAdapter, fresh: boolean): Promise<GameSession> {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(store));
    session.setRandomSource(() => 0.0);
    if (fresh) session.startNewGame(20261105);
    else await session.load();
    session.setRandomSource(() => 0.0);
    return session;
}

/** 新開一局、把這些人關進牢裡 */
async function jail(store: MemoryStorageAdapter, ...targets: GeneralConfig[]): Promise<GameSession> {
    const session = await open(store, true);
    await session.addGenerals([person('me', 30, { faction: 'player' })]);
    await session.setLeadGeneral('me');
    session.creditFame(1000);
    for (const t of targets) {
        await session.capturePrisoner(t);
        assert.isTrue((await session.resolvePrisoner(t.id, 'imprison'))!.imprisoned);
    }
    return session;
}

function screen(session: GameSession, asInstructor = false): PrisonChooseController {
    const c = new PrisonChooseController({
        session,
        grantGold: () => undefined,
        wallet: { gold: () => 0 },
        askInstructor: async (uid) => asInstructor && session.makeLivingInstructor(uid),
    });
    c.open();
    return c;
}

/** 勸降擲點固定看存檔與季數；換 id 找一位這一季會答應的，避免測試靠運氣 */
async function persuadeUntilJoined(c: PrisonChooseController, session: GameSession): Promise<string> {
    const pool = session.prison.prisoners.map((p) => p.targetUid);
    for (let k = 0; k < pool.length; k++) {
        assert.isTrue(c.pickAvatar(k));
        const uid = c.targetUid!;
        // 探望到上限，機率才夠高；擲點固定，換人試一輪
        for (let v = 0; v < 6; v++) await c.visitExtra();
        assert.isTrue(c.selectSlot('visit'), '左上是勸降');
        await c.confirm();
        if (session.roster.some((g) => g.id === uid)) return uid;
    }
    throw new Error('沒有任何一位勸得動');
}

const CAPTIVES = Array.from({ length: 3 }, (_, i) => person('foe' + i));
const snapshot = (s: GameSession) => JSON.stringify({
    prisoners: s.prison.prisoners.map((p) => p.targetUid),
    pending: s.prison.pending.map((p) => p.record.targetUid),
    released: s.prison.released.map((p) => p.targetUid),
    roster: s.roster.map((g) => `${g.id}:${g.status ?? ''}`).sort(),
    tutors: s.roster.filter((g) => s.isLivingInstructor(g.id)).map((g) => g.id),
    fame: s.fame,
});

export function createPrisonFourChoiceSuite(): TestSuite {
    const suite = new TestSuite('PrisonFourChoice (監獄四選一接線)');

    suite.test('四格順序和戰後俘虜窗相同；開局預設勸降，探望與收贖金小鈕照常亮', () => flagged('?powFour=1', async () => {
        const session = await jail(new MemoryStorageAdapter(), person('foe'));
        const c = screen(session);
        const v = c.getView();
        assert.equals('勸降,關進監獄,斬首,直接放走', [v.texts.optVisitTitle, v.texts.optRecruitTitle, v.texts.optRansomTitle, v.texts.optReleaseTitle].join());
        assert.equals('recruit', v.selected);
        assert.isTrue(v.enabled.btnOptVisit && v.enabled.btnPrisonExtraVisit);
        assert.equals(session.ransomOfferOf('foe') !== null, v.enabled.btnPrisonExtraRansom, '收贖金有沒有報價決定能不能按');
    }));

    for (const asTutor of [false, true]) {
        suite.test(`勸降→${asTutor ? '活教官' : '武將'}，讀檔後不變`, () => flagged('?powFour=1', async () => {
            const store = new MemoryStorageAdapter();
            const session = await jail(store, ...CAPTIVES);
            const c = screen(session, asTutor);
            const uid = await persuadeUntilJoined(c, session);
            assert.equals(asTutor, session.isLivingInstructor(uid));
            assert.equals(asTutor, c.getView().texts.prisonSpeech.includes('教官'));
            assert.isFalse(session.prison.prisoners.some((p) => p.targetUid === uid));
            const before = snapshot(session);
            assert.equals(before, snapshot(await open(store, false)));
        }));
    }

    suite.test('關押：人留在牢裡、有回話，讀檔後不變', () => flagged('?powFour=1', async () => {
        const store = new MemoryStorageAdapter();
        const session = await jail(store, person('foe'));
        const c = screen(session);
        const before = snapshot(session);
        assert.isTrue(c.selectSlot('recruit'), '右上是關押');
        await c.confirm();
        assert.equals('foe名繼續關在牢裡。', c.getView().texts.prisonSpeech);
        assert.equals(before, snapshot(session));
        assert.equals(before, snapshot(await open(store, false)));
    }));

    for (const [slot, label] of [['ransom', '斬首'], ['release', '放走']] as const) {
        suite.test(`${label}：先問一次，取消不丟俘虜；確定後有回話，讀檔後不變`, () => flagged('?powFour=1', async () => {
            const store = new MemoryStorageAdapter();
            const session = await jail(store, person('foe'));
            const c = screen(session);
            const before = snapshot(session);
            assert.isTrue(c.selectSlot(slot));
            await c.confirm();
            assert.equals('confirm', c.phase);
            assert.isTrue(c.getView().texts.prisonConfirmText.includes('foe名'));
            c.cancelConfirm();
            assert.equals(before, snapshot(session));
            c.selectSlot(slot);
            await c.confirm();
            const fame = session.fame;
            await c.confirm();
            assert.equals(0, session.prison.prisoners.length);
            assert.isTrue(c.getView().texts.prisonSpeech.length > 0);
            if (slot === 'ransom') {
                assert.equals('dead', session.roster.find((g) => g.id === 'foe')?.status);
                assert.equals(fame - POW_FOUR_TUNING.beheadFameLoss.SR, session.fame);
            }
            assert.equals(snapshot(session), snapshot(await open(store, false)));
        }));
    }

    suite.test('未成年不能斬：格子灰掉、寫原因', () => flagged('?powFour=1', async () => {
        const c = screen(await jail(new MemoryStorageAdapter(), person('boy', 16)));
        assert.isFalse(c.selectSlot('ransom'));
        assert.equals('未滿 18 歲不能斬', c.getView().texts.optRansomSub);
    }));

    suite.test('戰後俘虜窗四選一走完，讀檔後不變', () => flagged('?powFour=1', async () => {
        for (const slot of ['persuade', 'recruit', 'imprison', 'release'] as const) {
            const store = new MemoryStorageAdapter();
            const session = await open(store, true);
            session.creditFame(1000);
            await session.capturePrisoner(person('foe'));
            const c = new PrisonerDisposalController({ session, wallet: { gold: () => 0, spendGold: () => true } });
            c.open();
            assert.isTrue(c.select(slot), slot);
            assert.isTrue((await c.confirm()) !== null, slot);
            assert.equals('result', c.phase);
            assert.equals(0, session.prison.pending.length);
            assert.equals(snapshot(session), snapshot(await open(store, false)));
        }
    }));

    for (const search of ['', '?powFour=1']) {
        suite.test(`監獄入口開哪個畫面（${search || '開關關閉'}）`, () => flagged(search, async () => {
            const session = await open(new MemoryStorageAdapter(), true);
            const mounted: string[] = [];
            const panel = new PrisonCellPanel({
                session,
                grantGold: () => undefined,
                mountHost: async (_name, screenId) => { mounted.push(screenId); return { node: { active: false } as never, binder: null }; },
                bringToFront: () => undefined,
            });
            await panel.open();
            assert.equals(search ? 'prison-choose-screen' : 'prison-cell-screen', mounted.join());
        }));
    }

    return suite;
}
