// @spec-source → ?powFour=1 俘虜四選一：送禮加成功率、斬首後果與結仇、不能斬的人、關著時行為不變
import { TestSuite, assert } from './TestRunner';
import { createPowRecord, resolvePowDecision } from '../assets/scripts/core/systems/PrisonerOfWar';
import { POW_FOUR_TUNING, beheadBlockOf, powFourFlagged, rateAfterCaptiveGift } from '../assets/scripts/core/systems/PowFour';
import { PrisonerDisposalController } from '../assets/scripts/ui/core/PrisonerDisposalController';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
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

    return suite;
}
