/**
 * Retire60FlowE2E.test.ts — 60 歲主動退役走得到因子媒介與傳家裝備（從開局走到尾）
 *
 * 開局 → 結緣生子 → 父親穿裝備 → 換季滿 60（未到 65 強制線）→ 退役畫面的 model 選媒介、接收者、確認兩次
 * → 子嗣拿到因子與裝備 → 存讀檔仍在。Unity 對照：一支 PlayMode 冒煙測試。
 */
import { assert, TestSuite } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { deriveGeneralBackpack } from '../assets/scripts/core/systems/GeneralBackpackView';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { DEFAULT_SEASON_MODIFIERS, setActiveSeasonModifiers } from '../assets/scripts/core/systems/SeasonModifiers';
import { RetirementFlowController } from '../assets/scripts/ui/core/RetirementFlowController';
import { buildWorld, person } from './MvpMainFlowE2E.test';

export function createRetire60FlowE2ESuite(): TestSuite {
    const suite = new TestSuite('Retire60FlowE2E (60 歲主動退役→因子媒介＋傳家裝備)');

    suite.test('開局生子後父親滿 60：畫面列得出、選得到媒介與接收者，退役後存讀檔仍在', async () => {
        setActiveSeasonModifiers(DEFAULT_SEASON_MODIFIERS);
        const adapter = new MemoryStorageAdapter();
        const w = buildWorld(adapter, [person('hero', '男', 58), person('lady', '女', 28)]);
        w.session.startNewGame(61);
        const bred = w.breeding.breed('hero', 'lady');
        assert.equals('conceived', bred.outcome);
        const childId = bred.child!.id;
        // 父親生子後才得到的因子（子嗣身上沒有，媒介才有東西可注入）
        w.store.replaceAll(w.store.getAll().map((g) => g.id === 'hero' ? { ...g, genes: [...(g.genes ?? []), { id: 'gene_e2e_new', level: 3 }] } as GeneralConfig : g));

        const def = GEAR_DEFINITIONS.find((d) => d.slot === 'WEAPON')!;
        (w.session as unknown as { _inventoryRecords: InventoryRecord[] })._inventoryRecords = [{
            Inventory_ID: 'W1', Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1, Quality: 'R',
            Source_Type: 'TEST', Display_Bucket: 'GEAR', Is_Displayed: true, Attributes: {}, Gear_ID: def.id,
            equippedBy: null, slotId: null,
        } as InventoryRecord];
        assert.isTrue(w.session.equipGear('W1', 'hero', 'WEAPON').ok);

        let clock = 0;
        const flow = new RetirementFlowController({
            now: () => (clock += 1000),
            roster: () => [...w.session.roster],
            retireGeneral: (id, options) => w.session.retireGeneral(id, options),
        });
        const ageOf = () => w.session.roster.find((g) => g.id === 'hero')!.age ?? 0;
        let guard = 0;
        while (ageOf() < 60 && guard++ < 20) {
            assert.equals(0, flow.candidates().length, '未滿 60 不列入');
            await w.session.advanceSeason();
        }
        assert.isTrue(ageOf() >= 60 && ageOf() < 65, `父親 ${ageOf()} 歲`);

        assert.equals('hero', flow.selected?.id ?? '');
        flow.selectNextCatalystChild();
        flow.selectNextHeirChild();
        assert.equals(childId, flow.catalystChild?.id ?? '', '媒介選得到');
        assert.equals(childId, flow.heirChild?.id ?? '', '接收者選得到');
        w.session.setRandomSource(() => 0); // 媒介一定命中
        assert.equals('confirmation-required', await flow.retire());
        assert.equals('retired', await flow.retire());

        await w.session.save();
        const next = buildWorld(adapter, []);
        assert.isTrue(await next.session.load());
        const hero = next.session.roster.find((g) => g.id === 'hero') as GeneralConfig & { isMentorCard?: boolean; catalystUsed?: boolean };
        assert.isTrue(hero.isMentorCard === true);
        assert.isTrue(hero.catalystUsed === true, '媒介已注入');
        const child = next.session.roster.find((g) => g.id === childId) as GeneralConfig & { genes?: Array<{ id: string }> };
        assert.isTrue((child.genes ?? []).some((gene) => gene.id === 'gene_e2e_new'), '子嗣取得因子');
        assert.equals('W1', deriveGeneralBackpack(next.session.inventoryRecords, childId).equipped.WEAPON ?? '');
        assert.equals(1, (await next.legacy.getMentorCards()).length);
    });

    return suite;
}
