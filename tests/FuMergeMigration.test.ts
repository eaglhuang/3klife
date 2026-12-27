/**
 * FuMergeMigration.test.ts — 傅肜併傅彤：開關預設關；兩個都有時東西不可掉。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { FU_MERGE_BLOCKERS, FU_MERGE_ENABLED, migrateFuMerge, setFuMergeForTest } from '../assets/scripts/core/storage/FuMergeMigration';

const gen = (id: string, extra: Record<string, unknown> = {}) => {
    const all = JSON.parse(fs.readFileSync('assets/resources/data/generals.json', 'utf8'));
    const list = Array.isArray(all) ? all : all.generals ?? all.data;
    return { ...JSON.parse(JSON.stringify(list.find((g: any) => g.id === id))), ...extra };
};

function both(): Record<string, any> {
    return {
        roster: [gen('fu-tong', { level: 5, learnedTactics: ['t-tong'] }), gen('fu-shou', { level: 9, merit: 30, learnedTactics: ['t-shou'] })],
        leadGeneralId: 'fu-shou',
        favoriteGeneralIds: ['fu-tong', 'fu-shou'],
        soulFragments: { 'fu-tong': { tp: 2 }, 'fu-shou': { tp: 3 } },
        tallyLoyalty: { 'fu-tong': { loyalty: 40 }, 'fu-shou': { loyalty: 70 } },
        tallyCards: { 'tally-death-fu-shou-4': { uid: 'tally-death-fu-shou-4', templateId: 'GEN_SHU_FU_SHOU', sourceGeneralUid: 'fu-shou' } },
        inventoryRecords: [
            { Inventory_ID: 'a', Item_Type: 'OTHER', slotId: 'weapon', equippedBy: 'fu-tong' },
            { Inventory_ID: 'b', Item_Type: 'OTHER', slotId: 'weapon', equippedBy: 'fu-shou' },
            { Inventory_ID: 'c', Item_Type: 'OTHER', slotId: 'armor', equippedBy: 'fu-shou' },
        ],
        friendships: { 'fu-shou': 12 },
        friendshipPairs: { 'fu-shou|guan-yu': 3 },
        lordDict: 'x|y|fu-shou',
    };
}

const on = <T>(fn: () => T): T => {
    setFuMergeForTest(true);
    try { return fn(); } finally { setFuMergeForTest(false); }
};

export function createFuMergeMigrationSuite(): TestSuite {
    const suite = new TestSuite('FuMergeMigration 傅肜併傅彤');

    suite.test('開關預設關：原物件原樣回傳；還有未處理的儲存', () => {
        assert.isFalse(FU_MERGE_ENABLED);
        const save = both();
        assert.isTrue(migrateFuMerge(save) === save);
        assert.isTrue(FU_MERGE_BLOCKERS.length > 0);
    });

    suite.test('兩個都有：留一筆傅彤，等級取高、功勳帶走、戰法一個不少、出戰格照傅彤', () => on(() => {
        const out = migrateFuMerge(both()) as any;
        assert.equals(1, out.roster.length);
        const g = out.roster[0];
        assert.equals('fu-tong', g.id);
        assert.equals(9, g.level);
        assert.equals(30, g.merit);
        assert.equals('tactic-insp-lance-thrust', g.tacticSlots[0].tacticId);
        for (const id of ['t-tong', 't-shou', 'tactic-tpl-tally-hundred-steps', 'tactic-tpl-you-qi-counter']) assert.isTrue(g.learnedTactics.includes(id), id);
    }));

    suite.test('兩個都有：碎片相加、忠誠取高、虎符兩張身分改到傅彤而代號不變、裝備只卸不刪', () => on(() => {
        const out = migrateFuMerge(both()) as any;
        assert.equals(5, out.soulFragments['fu-tong'].tp);
        assert.equals(70, out.tallyLoyalty['fu-tong'].loyalty);
        const tally = out.tallyCards['tally-death-fu-shou-4'];
        assert.equals('fu-tong', tally.sourceGeneralUid);
        assert.equals('GEN_SHU_FU_TONG', tally.templateId);
        assert.equals('tally-death-fu-shou-4', tally.uid);
        assert.equals(3, out.inventoryRecords.length);
        assert.equals('fu-tong', out.inventoryRecords[0].equippedBy);
        assert.isTrue(out.inventoryRecords[1].equippedBy === null);
        assert.equals('fu-tong', out.inventoryRecords[2].equippedBy);
        assert.equals(1, out.favoriteGeneralIds.length);
        assert.equals(12, out.friendships['fu-tong']);
        assert.equals(3, out.friendshipPairs['fu-tong|guan-yu']);
        assert.equals('fu-tong', out.leadGeneralId);
        assert.equals('x|y|fu-shou', out.lordDict, '編碼欄位不亂改');
    }));

    suite.test('只有傅肜：改成傅彤、成長量保留；血緣欄位改指向；再跑一次不變', () => on(() => {
        const shou = gen('fu-shou', { str: 80 });
        const out = migrateFuMerge({ roster: [shou, { id: 'child-fu-shou-x-1', fatherId: 'fu-shou' }] }) as any;
        assert.equals('fu-tong', out.roster.find((g: any) => g.templateId)?.id);
        const g = out.roster.find((x: any) => x.id === 'fu-tong');
        assert.equals('傅彤', g.name);
        assert.equals(82, g.str);
        assert.equals(1368, g.hp);
        const child = out.roster.find((x: any) => x.id === 'child-fu-shou-x-1');
        assert.equals('fu-tong', child.fatherId);
        assert.equals(JSON.stringify(out), JSON.stringify(migrateFuMerge(out)));
    }));

    return suite;
}
