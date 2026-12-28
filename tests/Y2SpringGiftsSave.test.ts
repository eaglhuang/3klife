/**
 * Y2SpringGiftsSave — 第 2 年春季小事真的 GameSession 存讀往返（Y2-SP-01～03）
 *
 * 鎖住：做完一件 → 存 → 讀 → 旗標擋住不再出（本季其他件也不出）、銀兩／軍糧／親子／體力數值沒掉、沒重複給。
 * 結算走街頭小事同一條路（applyStreetEventOutcome），入帳點用 GameSession 真方法：
 * spendSilver/creditSilver（silverLedger）、creditMilitaryFood、grantChildFavor、creditVitality。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { resolveSpringGift, type SpringGiftOffer } from '../assets/scripts/core/systems/Y2SpringGifts';
import { applyStreetEventOutcome, type StreetEventApplyDeps } from '../assets/scripts/ui/life/LifeStreetEventApply';
import { LifeStreetEventModel } from '../assets/scripts/ui/life/LifeStreetEventModel';
import { springStreetEventPack } from '../assets/scripts/ui/life/LifeSpringStreetEvent';

const DAY = '2027-03-05';
const HOST_ID = 'zhao-yun';
const CHILD_ID = 'y2-child-a';
const VIT_MAX = 100;
const VIT_START = 80;

/** 趙雲（在城、體力 80／100）＋一位 7 歲的孩子（父親為趙雲，滿 6 歲走有子版） */
function rosterFixture(): GeneralConfig[] {
    const zhao = { id: HOST_ID, name: '趙雲', str: 90, lea: 80, int: 60, pol: 50, cha: 70, age: 30, gender: 'male', vitality: VIT_START, maxVitality: VIT_MAX } as unknown as GeneralConfig;
    const child = { id: CHILD_ID, name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, age: 7, fatherId: HOST_ID, gender: 'male' } as unknown as GeneralConfig;
    return [zhao, child];
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(rosterFixture()));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.99);
    session.configureFamily(familyConfig());
    return session;
}

/** 與 BloodlineGrowthSettlement.test.ts 相同的家族設定來源 */
function familyConfig(): unknown {
    return JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data/family-config.json'), 'utf8'));
}

/** 結算埠：銀兩走 silverLedger，其餘走 GameSession 真入帳方法（與 LifeProtoScene.streetEventDeps 同一組） */
function settleDeps(session: GameSession): StreetEventApplyDeps {
    return {
        hasGeneral: (id) => session.roster.some((g) => g.id === id),
        settle: async ({ silver }) => {
            if (silver < 0) return { ok: session.silverLedger.spendSilver(-silver) };
            if (silver > 0) session.silverLedger.creditSilver(silver);
            return { ok: true };
        },
        practice: () => undefined,
        save: async () => { await session.save(); },
        roll: () => 0,
        grainBalance: () => session.military.food,
        grain: (amount) => session.creditMilitaryFood(amount),
        childBond: (amount) => session.grantChildFavor(CHILD_ID, amount),
        stamina: (id, delta) => session.creditVitality(id, delta),
    };
}

/** 用真 GameSession 的 spring context 解析 SP-01 的 offer（趙雲在城、有子版） */
function sp01Offer(session: GameSession): SpringGiftOffer {
    const offer = resolveSpringGift('Y2-SP-01', session.springGiftContext([HOST_ID]));
    assert.isTrue(offer !== null, 'SP-01 應該能出');
    assert.equals(CHILD_ID, offer!.childId ?? '');
    return offer!;
}

/** 走街頭小事彈窗的同一條資料路徑選一個選項，回傳是否生效 */
async function chooseSpringOption(session: GameSession, offer: SpringGiftOffer, choiceId: string): Promise<boolean> {
    const pack = springStreetEventPack(offer, DAY);
    const model = new LifeStreetEventModel(pack.data, pack.state);
    assert.isTrue(model.drawForDay(DAY) !== null);
    const outcome = model.choose(choiceId);
    assert.isTrue(outcome !== null);
    const result = await applyStreetEventOutcome(outcome!, settleDeps(session));
    return result.applied;
}

function vitalityOf(session: GameSession): number {
    return session.roster.find((g) => g.id === HOST_ID)!.vitality ?? -1;
}

export function createY2SpringGiftsSaveSuite(): TestSuite {
    const suite = new TestSuite('Y2SpringGiftsSave（第2年春季小事存讀往返 GameSession）');

    suite.test('SP-01 選 A 做完 → 存 → 讀：旗標擋住不再出、銀兩／體力／親子照數值、不重複給', async () => {
        const adapter = new MemoryStorageAdapter();
        const s1 = makeSession(adapter);
        const silver0 = s1.silverLedger.silverBalance();
        const bond0 = s1.childFavor(CHILD_ID);
        const offer = sp01Offer(s1);
        s1.setStoryFlag(offer.flagKey, true);
        assert.isTrue(await chooseSpringOption(s1, offer, 'a'));
        // 選 A：銀兩 -50、體力 -10、親子 +3（有子版）
        assert.equals(silver0 - 50, s1.silverLedger.silverBalance());
        assert.equals(VIT_START - 10, vitalityOf(s1));
        assert.equals(bond0 + 3, s1.childFavor(CHILD_ID));

        const s2 = makeSession(adapter);
        assert.isTrue(await s2.load());
        assert.equals(silver0 - 50, s2.silverLedger.silverBalance(), '銀兩讀回');
        assert.equals(VIT_START - 10, vitalityOf(s2), '體力讀回');
        assert.equals(bond0 + 3, s2.childFavor(CHILD_ID), '親子讀回');
        // 旗標擋住：本件與本季其他春季件都不再出
        const ctx = s2.springGiftContext([HOST_ID]);
        assert.isTrue(ctx.flagSet(offer.flagKey), '旗標讀回');
        for (const id of ['Y2-SP-01', 'Y2-SP-02', 'Y2-SP-03'] as const) {
            assert.isTrue(resolveSpringGift(id, s2.springGiftContext([HOST_ID])) === null, `${id} 本季不應再出`);
        }
        // 再存、再讀一輪：數值仍不變（沒有重複給）
        await s2.save();
        const s3 = makeSession(adapter);
        assert.isTrue(await s3.load());
        assert.equals(silver0 - 50, s3.silverLedger.silverBalance(), '第二次讀回銀兩不重給');
        assert.equals(VIT_START - 10, vitalityOf(s3), '第二次讀回體力不重扣');
        assert.equals(bond0 + 3, s3.childFavor(CHILD_ID), '第二次讀回親子不重給');
    });

    suite.test('SP-01 選 C 做完 → 存 → 讀：軍糧 -20 讀回不掉、銀兩 -80 讀回、本季旗標擋住', async () => {
        const adapter = new MemoryStorageAdapter();
        const s1 = makeSession(adapter);
        s1.silverLedger.creditSilver(200);
        s1.creditMilitaryFood(50);
        const silver0 = s1.silverLedger.silverBalance();
        const grain0 = s1.military.food;
        const offer = sp01Offer(s1);
        s1.setStoryFlag(offer.flagKey, true);
        assert.isTrue(await chooseSpringOption(s1, offer, 'c'));
        assert.equals(silver0 - 80, s1.silverLedger.silverBalance());
        assert.equals(grain0 - 20, s1.military.food);

        const s2 = makeSession(adapter);
        assert.isTrue(await s2.load());
        assert.equals(silver0 - 80, s2.silverLedger.silverBalance(), '銀兩讀回');
        assert.equals(grain0 - 20, s2.military.food, '軍糧讀回（扣 20，不多不少）');
        assert.isTrue(resolveSpringGift('Y2-SP-01', s2.springGiftContext([HOST_ID])) === null, '旗標擋住');
        assert.isTrue(resolveSpringGift('Y2-SP-02', s2.springGiftContext([HOST_ID])) === null, '本季其他件不出');
    });

    suite.test('沒做過的春季件存讀後仍可出（旗標只在做完時寫入）', async () => {
        const adapter = new MemoryStorageAdapter();
        const s1 = makeSession(adapter);
        await s1.save();
        const s2 = makeSession(adapter);
        assert.isTrue(await s2.load());
        assert.isFalse(s2.springGiftContext([HOST_ID]).flagSet('flag_y2_sp_spear_mark'));
        assert.isTrue(resolveSpringGift('Y2-SP-01', s2.springGiftContext([HOST_ID])) !== null);
    });

    return suite;
}
