// @spec-source → ?powFour=1 俘虜四選一：送禮加成功率、斬首後果與結仇、不能斬的人、關著時行為不變
import { TestSuite, assert } from './TestRunner';
import { createPowRecord, resolvePowDecision } from '../assets/scripts/core/systems/PrisonerOfWar';
import { POW_FOUR_TUNING, beheadBlockOf, powFourFlagged, rateAfterCaptiveGift } from '../assets/scripts/core/systems/PowFour';
import { PrisonerDisposalController } from '../assets/scripts/ui/core/PrisonerDisposalController';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { settleSeasonPayroll } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const record = () => createPowRecord({ id: 'foe', name: '敵將', loyalty: 60, rarityTier: 'epic' }, { cha: 50 })!;
const ctx = { random: () => 0.0, gold: 0, cityTroops: 0, prisonUsed: 0 };

function disposal(powFour: boolean, age: number | undefined, blocked: 'ruler' | 'minor' | 'age_unknown' | null) {
    const pending = [{ record: record(), target: { id: 'foe', name: '敵將', ...(age === undefined ? {} : { age }) } }];
    return new PrisonerDisposalController({
        session: {
            prison: { pending, prisoners: [], slots: 3, fame: 0, intel: 0, released: [] },
            military: { cityTroops: 0 } as never,
            resolvePrisoner: async () => null,
            giftPrisoner: async () => ({ ok: false, reason: 'GOLD_SHORT' }) as never,
            beheadPreview: () => ({ name: '敵將', block: blocked, fameLoss: 300, relationLoss: 30, nationName: '魏', haters: ['甲', '乙', '丙', '丁', '戊'] }),
        },
        wallet: { gold: () => 5000, spendGold: () => true },
        powFour: () => powFour,
    });
}

const person = (id: string, age: number, extra: object = {}): GeneralConfig =>
    ({ id, name: `${id}名`, gender: '男', faction: 'wei', age, cha: 60, luk: 30, int: 70, pol: 50, rarityTier: 'epic', ...extra }) as unknown as GeneralConfig;

async function withFlag(body: (session: GameSession, store: MemoryStorageAdapter) => Promise<void>): Promise<void> {
    const host = globalThis as { location?: { search?: string } };
    const old = host.location;
    host.location = { search: '?powFour=1' };
    setPreviewUrlSwitches(true);
    try {
        const session = new GameSession();
        const store = new MemoryStorageAdapter();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(store));
        session.setRandomSource(() => 0.0);
        session.startNewGame(20261105);
        session.setRandomSource(() => 0.0);
        await body(session, store);
    } finally {
        setPreviewUrlSwitches(false);
        host.location = old;
        FriendshipService.getInstance().loadPairs({});
    }
}

export function createPowFourSuite(): TestSuite {
    const suite = new TestSuite('PowFour (俘虜四選一)');

    suite.test('旗標只認 powFour=1', () => {
        assert.isFalse(powFourFlagged(''));
        assert.isFalse(powFourFlagged('?powFour=10'));
        assert.isTrue(powFourFlagged('?a=1&powFour=1'));
    });

    suite.test('送禮只加成功率、有上限、高過上限不往下扣', () => {
        assert.equals(10 + POW_FOUR_TUNING.giftRateBonus, rateAfterCaptiveGift(10));
        assert.equals(POW_FOUR_TUNING.giftRateMax, rateAfterCaptiveGift(POW_FOUR_TUNING.giftRateMax - 1));
        assert.equals(95, rateAfterCaptiveGift(95));
    });

    suite.test('君主、未滿 18、年齡不明都不能斬', () => {
        const rulers = new Set(['lord']);
        assert.equals('ruler', beheadBlockOf({ id: 'lord', age: 40 }, rulers));
        assert.equals('minor', beheadBlockOf({ id: 'a', age: 17 }, rulers));
        assert.equals('age_unknown', beheadBlockOf({ id: 'a' }, rulers));
        assert.equals(null, beheadBlockOf({ id: 'a', age: 18 }, rulers));
        assert.isFalse(resolvePowDecision(record(), 'behead', ctx).ok, '沒說能斬就不能斬');
        assert.isTrue(resolvePowDecision(record(), 'behead', { ...ctx, canBehead: true }).executed === true);
    });

    suite.test('有仇的俘虜勸降必失敗，之後仍可關押或放走', () => {
        const out = resolvePowDecision(record(), 'persuade', { ...ctx, hostile: true });
        assert.equals('PERSUADE_GRUDGE', out.reasons.join());
        assert.isFalse(out.joined);
        assert.isTrue(resolvePowDecision(out.record, 'release', ctx).released);
    });

    suite.test('畫面四格：開著是勸降、關押、斬首、放走；關著照舊有花錢招募', () => {
        const on = disposal(true, 30, null);
        on.open();
        const texts = on.getView().texts;
        assert.equals('勸降,關進監獄,斬首,放走', [texts.optPersuadeTitle, texts.optRecruitTitle, texts.optImprisonTitle, texts.optReleaseTitle].join());
        const off = disposal(false, 30, null);
        off.open();
        assert.equals('花錢招募', off.getView().texts.optRecruitTitle);
        assert.equals(null, off.beheadConfirm());
    });

    suite.test('斬首確認窗寫出代價與結仇名單；不能斬的選不到', () => {
        const on = disposal(true, 30, null);
        on.open();
        assert.isTrue(on.select('imprison'));
        const confirm = on.beheadConfirm()!;
        assert.isTrue(confirm.body.includes('名聲 −300') && confirm.body.includes('和魏交情 −30'));
        assert.isTrue(confirm.body.includes('甲、乙、丙、丁等 5 人'), confirm.body);
        const minor = disposal(true, 16, 'minor');
        minor.open();
        assert.isFalse(minor.select('imprison'));
        assert.equals('未滿 18 歲不能斬', minor.getView().texts.optImprisonSub);
    });

    suite.test('斬首整段：陣亡入冊、名聲與邦交下降、好友結仇且勸降必失敗，讀檔後仍在', () => withFlag(async (session, store) => {
        (POW_FOUR_TUNING as { beheadGrudge: boolean }).beheadGrudge = true;
        try {
        const lead = person('me', 30, { faction: 'player' });
        await session.addGenerals([lead]);
        assert.isTrue(await session.setLeadGeneral('me'));
        session.setGeneralTemplates([person('foe', 30), person('friend', 30), person('kid', 15), person('stranger', 30)]);
        FriendshipService.getInstance().loadPairs({ 'foe|friend': 80, 'foe|kid': 90, 'foe|stranger': 70 });
        session.creditFame(1000);
        await session.capturePrisoner(person('foe', 30), undefined);
        assert.equals('friend,kid', session.grudgeHoldersIfSlain('foe').map((h) => h.id).sort().join());
        const before = session.fame;
        const out = await session.resolvePrisoner('foe', 'behead');
        assert.isTrue(out!.executed === true);
        assert.equals(0, session.prison.pending.length);
        assert.equals('dead', session.roster.find((g) => g.id === 'foe')?.status);
        assert.equals(before - POW_FOUR_TUNING.beheadFameLoss.SR, session.fame);
        assert.isTrue(session.holdsGrudgeAgainstPlayer('friend') && session.holdsGrudgeAgainstPlayer('kid'));
        assert.isFalse(session.holdsGrudgeAgainstPlayer('stranger'), '友誼剛好 70 不算');

        const again = new GameSession();
        again.setRosterStore(new InMemoryRosterStore([]));
        again.setSaveService(new PlayerSaveService(store));
        await again.load();
        again.setRandomSource(() => 0.0);
        assert.isTrue(again.holdsGrudgeAgainstPlayer('friend'), '讀檔後仇沒了');
        await again.capturePrisoner(person('friend', 30));
        const tried = await again.resolvePrisoner('friend', 'persuade');
        assert.equals('PERSUADE_GRUDGE', tried!.reasons.join());
        } finally { (POW_FOUR_TUNING as { beheadGrudge: boolean }).beheadGrudge = false; }
    }));

    suite.test('送禮扣價後寫回成功率；未成年俘虜不能斬', () => withFlag(async (session) => {
        await session.capturePrisoner(person('boy', 16));
        const rate = session.prison.pending[0].record.options.persuadeRate;
        const gift = await session.giftCaptive('boy', 99999);
        assert.equals(POW_FOUR_TUNING.giftGold.SR, gift!.goldSpent);
        assert.equals(rateAfterCaptiveGift(rate), session.prison.pending[0].record.options.persuadeRate);
        assert.equals('minor', session.beheadBlock('boy'));
        const out = await session.resolvePrisoner('boy', 'behead');
        assert.equals('BEHEAD_FORBIDDEN', out!.reasons.join());
        assert.equals(1, session.prison.pending.length);
    }));

    suite.test('斬首敵將不歸檔、不出英靈卡與虎符', () => withFlag(async (session) => {
        const archived: string[] = [];
        session.setLifecycle({ archiveFallen: async (_r: unknown, ids: string[]) => { archived.push(...ids); } } as never);
        const famed = person('foe', 30, { characterCategory: 'famed', templateId: 'foe' });
        session.setGeneralTemplates([famed]);
        await session.capturePrisoner(famed, undefined);
        const tallies = Object.keys(session.tallyCards).length;
        const rows = session.inventoryRecords.length;
        assert.isTrue((await session.resolvePrisoner('foe', 'behead'))!.executed === true);
        assert.equals(0, archived.length);
        assert.equals(tallies, Object.keys(session.tallyCards).length);
        assert.equals(rows, session.inventoryRecords.length);
        assert.equals(0, session.consumeDualCardSettlements().length);
    }));

    suite.test('仇恨預設關：斬首不結仇，名聲照降', () => withFlag(async (session) => {
        await session.addGenerals([person('me', 30, { faction: 'player' })]);
        await session.setLeadGeneral('me');
        session.setGeneralTemplates([person('foe', 30), person('friend', 30)]);
        FriendshipService.getInstance().loadPairs({ 'foe|friend': 80 });
        session.creditFame(1000);
        await session.capturePrisoner(person('foe', 30), undefined);
        assert.equals(0, session.beheadPreview('foe')!.haters.length);
        const before = session.fame;
        assert.isTrue((await session.resolvePrisoner('foe', 'behead'))!.executed === true);
        assert.equals(before - POW_FOUR_TUNING.beheadFameLoss.SR, session.fame);
        assert.isFalse(session.holdsGrudgeAgainstPlayer('friend'));
    }));

    suite.test('沒有花錢必定招募；放走名聲加給玩家且同一人一次', () => withFlag(async (session) => {
        await session.capturePrisoner(person('foe', 30));
        assert.equals(null, await session.resolvePrisoner('foe', 'recruit', { gold: 99999 }));
        const before = session.fame, prisonFame = session.prison.fame;
        const out = await session.resolvePrisoner('foe', 'release');
        assert.isTrue(out!.fameGained > 0);
        assert.equals(before + out!.fameGained, session.fame);
        assert.equals(prisonFame, session.prison.fame);
        await session.capturePrisoner(person('foe', 30));
        assert.equals(0, session.prison.pending[0].record.options.releaseFame);
    }));

    suite.test('忠於舊主只肯當教官；半俸；好感夠高每季勸一次', () => withFlag(async (session) => {
        await session.addGenerals([person('me', 30, { faction: 'player' })]);
        await session.setLeadGeneral('me');
        await session.capturePrisoner(person('loyal', 30, { loyalty: POW_FOUR_TUNING.tutorOnlyLoyalty }));
        await session.capturePrisoner(person('free', 30, { loyalty: 10 }));
        assert.isTrue((await session.resolvePrisoner('loyal', 'persuade'))!.joined);
        assert.isTrue((await session.resolvePrisoner('free', 'persuade'))!.joined);
        assert.isTrue(session.isLivingInstructor('loyal'));
        assert.isFalse(session.isLivingInstructor('free'));
        assert.isFalse(session.canRecallInstructor('loyal'), '好感不夠');
        FriendshipService.getInstance().loadSnapshot();
        const friends = FriendshipService.getInstance();
        const real = friends.get.bind(friends);
        friends.get = () => POW_FOUR_TUNING.recallFriendship;
        try {
            let won = await session.recallInstructor('loyal');
            if (!won) assert.equals(null, await session.recallInstructor('loyal'), '同季只一次');
            for (let i = 0; i < 40 && !won; i += 1) {
                await session.advanceSeason();
                won = await session.recallInstructor('loyal');
            }
            assert.equals(true, won);
            assert.isFalse(session.isLivingInstructor('loyal'));
        } finally { friends.get = real; }
    }));

    suite.test('勸活教官：讀檔重來同季同人結果相同，換亂數不重骰', () => withFlag(async (session, store) => {
        const friends = FriendshipService.getInstance();
        const real = friends.get.bind(friends);
        const ids = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
        await session.addGenerals(ids.map((id) => person(id, 30)));
        for (const id of ids) assert.isTrue(await session.makeLivingInstructor(id));
        await session.save();
        friends.get = () => POW_FOUR_TUNING.recallFriendship;
        try {
            const attempt = async (roll: number): Promise<string> => {
                const loaded = new GameSession();
                loaded.setRosterStore(new InMemoryRosterStore([]));
                const copy = new MemoryStorageAdapter();
                for (const [key, value] of (store as unknown as { _store: Map<string, unknown> })._store) await copy.set(key, value);
                loaded.setSaveService(new PlayerSaveService(copy));
                assert.isTrue(await loaded.load());
                loaded.setRandomSource(() => roll);
                const out: string[] = [];
                for (const id of ids) out.push(`${id}:${await loaded.recallInstructor(id)}`);
                return out.join();
            };
            const first = await attempt(0.0);
            assert.equals(first, await attempt(0.99));
        } finally { friends.get = real; }
    }));

    suite.test('活教官半俸：府庫實付減半', () => {
        const base = { name: 'x', canDesert: false, isGacha: false, loyalty: 50, arrears: 0, warned: false, rank: 4 };
        const config = { commerceTaxPercent: 0, grainPerRank: 2, unpaidLoyaltyPenalty: 15, reliefGiftLoyalty: 5, departLoyaltyThreshold: 0, departChancePercent: 0, startingSeasons: 1 } as never;
        const pay = (payRate?: number): number[] => {
            const out = settleSeasonPayroll({ eventId: 'p', season: 1, timestamp: 0, economy: { treasury: { gold: 1000, grain: 0 }, personalGold: {} }, food: 100, people: [{ ...base, id: 'a', ...(payRate === undefined ? {} : { payRate }) }], config, rollOf: () => 0 });
            return [1000 - out.economy.treasury.gold, 100 - out.food];
        };
        assert.equals('200,8', pay().join());
        assert.equals('100,4', pay(POW_FOUR_TUNING.instructorPayRate).join());
    });

    return suite;
}
