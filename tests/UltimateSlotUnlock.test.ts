/**
 * UltimateSlotUnlock.test.ts — 依轉生次數解鎖奧義欄位（ULT-03，PROG-2-1059）headless 測試
 *
 * 鎖住：1 轉只開奧義 1、5 轉全開；缺轉數的舊武將視為 1 轉；超出範圍的轉數夾回 1~5；
 * 寫入的解鎖旗標不修改輸入清單。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GeneralUnit, type GeneralConfig, type GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import { resolveUltimateChoices } from '../assets/scripts/core/systems/UltimateChoice';
import { exclusiveUltimateGranter, ultimateLevelHasEffect, type UltimateLevelDef } from '../assets/scripts/core/systems/UltimateLevelEffect';
import { sortieSkillHintOf } from '../assets/scripts/ui/core/SortieSkillHint';
import {
    grantNextExclusiveUltimate,
    isUltimateSlotUnlocked,
    withInheritedUltimates,
    withUltimateUnlockState,
} from '../assets/scripts/core/systems/UltimateSlotUnlock';

function slotsOneToFive(): GeneralUltimateSlotConfig[] {
    return [1, 2, 3, 4, 5].map((n) => ({ slot: n, ultimateId: `ult-x-${n}`, unlockReincarnation: n }));
}

export function createUltimateSlotUnlockSuite(): TestSuite {
    const suite = new TestSuite('UltimateSlotUnlock (奧義欄位依轉數解鎖 ULT-03 PROG-2-1059)');

    suite.test('1 轉只解鎖奧義 1，5 轉全部解鎖', () => {
        const at1 = withUltimateUnlockState(slotsOneToFive(), 1).map((s) => s.isUnlocked);
        assert.equals('true,false,false,false,false', at1.join(','));
        const at5 = withUltimateUnlockState(slotsOneToFive(), 5).map((s) => s.isUnlocked);
        assert.equals('true,true,true,true,true', at5.join(','));
    });

    suite.test('缺轉數的舊武將視為 1 轉；超出範圍夾回 1~5', () => {
        assert.isTrue(isUltimateSlotUnlocked({ unlockReincarnation: 1 }, undefined));
        assert.isTrue(!isUltimateSlotUnlocked({ unlockReincarnation: 2 }, undefined));
        assert.isTrue(isUltimateSlotUnlocked({ unlockReincarnation: 5 }, 99));
        assert.isTrue(!isUltimateSlotUnlocked({ unlockReincarnation: 2 }, 0));
    });

    suite.test('不修改輸入清單', () => {
        const input = slotsOneToFive();
        withUltimateUnlockState(input, 3);
        assert.isTrue(input.every((s) => s.isUnlocked === undefined));
    });

    suite.test('學府送下一招：1 轉送第 2 招，馬上算解鎖，重複抽卡後仍保留', () => {
        const slots = slotsOneToFive().map((s) => ({ ...s, isExclusive: true }));
        const grant = grantNextExclusiveUltimate(slots, 1);
        assert.equals('unlock:ult-x-2:1', `${grant.kind}:${grant.ultimateId}:${grant.level}`);
        assert.isTrue(isUltimateSlotUnlocked(grant.slots[1], 1));
        assert.isTrue(slots[1].isUnlocked === undefined, '不修改輸入');
        const after = withUltimateUnlockState(grant.slots, 1).map((s) => s.isUnlocked);
        assert.equals('true,true,false,false,false', after.join(','));
        assert.equals('ult-x-3', grantNextExclusiveUltimate(grant.slots, 1).ultimateId);
    });

    suite.test('全開或只有一招時升 1 級，先升等級最低的；沒有專屬奧義回 none', () => {
        const slots = slotsOneToFive().map((s) => ({ ...s, isExclusive: true, ultLevel: s.slot === 1 ? 2 : 1 }));
        const all = grantNextExclusiveUltimate(slots, 5);
        assert.equals('level:ult-x-2:2', `${all.kind}:${all.ultimateId}:${all.level}`);
        const single = grantNextExclusiveUltimate([{ slot: 1, ultimateId: 'u', unlockReincarnation: 1, isExclusive: true }], 1);
        assert.equals('level:u:2', `${single.kind}:${single.ultimateId}:${single.level}`);
        assert.equals('none', grantNextExclusiveUltimate(slotsOneToFive(), 1).kind);
    });

    suite.test('全開時只升有效果的招；一招都沒有就不升，回 none 但帶奧義 id', () => {
        const slots = [1, 2, 3].map((n) => ({ slot: n, ultimateId: `u${n}`, unlockReincarnation: n, isExclusive: true, ultLevel: n === 3 ? 4 : 1 }));
        const grant = grantNextExclusiveUltimate(slots, 5, (id) => id === 'u3');
        assert.equals('level:u3:5', `${grant.kind}:${grant.ultimateId}:${grant.level}`);
        const none = grantNextExclusiveUltimate(slots, 5, () => false);
        assert.equals('none:u1', `${none.kind}:${none.ultimateId}`);
        assert.equals('unlock:u2', ((g) => `${g.kind}:${g.ultimateId}`)(grantNextExclusiveUltimate(slots, 1, () => false)), '還沒開的照送');
    });

    suite.test('升級有沒有效果：武力／智力的直接傷害招才有；劉備、孫權、張郃都沒有', () => {
        const read = (p: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', p), 'utf8'));
        const defs = new Map<string, UltimateLevelDef>((read('master/ultimate-definitions.json').data as Array<UltimateLevelDef & { id: string }>).map((d) => [d.id, d]));
        const generals = read('generals.json') as Array<{ id: string; skillId?: string; ultimateSlots?: GeneralUltimateSlotConfig[] }>;
        const grantOf = (id: string) => { const g = generals.find((x) => x.id === id)!; return exclusiveUltimateGranter(defs, g.skillId)(g.ultimateSlots, 5); };
        for (const id of ['liu-bei', 'sun-quan', 'zhang-he']) assert.equals('none', grantOf(id).kind, id);
        assert.equals('level:ult-zhao-yun-1', `${grantOf('zhao-yun').kind}:${grantOf('zhao-yun').ultimateId}`);
        assert.isFalse(ultimateLevelHasEffect(undefined));
        if (process.env.LISTNONE) console.log('NONE', generals.filter((g) => g.ultimateSlots?.some((s) => s.isExclusive) && grantOf(g.id).kind === 'none').map((g) => (g as any).name).join('、'));
    });

    suite.test('孩子傳承的奧義：接在後面、直接能放、不重複、不改原清單，戰場與出征提示都讀得到', () => {
        const own = [{ slot: 1, ultimateId: 'a', unlockReincarnation: 3 }];
        const merged = withInheritedUltimates(own, [{ ultimateId: 'b', level: 1 }, { ultimateId: 'a', level: 1 }]);
        assert.equals('1:a:true,2:b:true', merged.map((s) => `${s.slot}:${s.ultimateId}:${s.isUnlocked}`).join(','));
        assert.equals(1, own.length);
        assert.equals(undefined, (own[0] as { isUnlocked?: boolean }).isUnlocked);
        const child = { id: 'kid', name: '孩子', faction: Faction.Player, hp: 100, maxSp: 100, skillId: 'p', inheritedUltimates: [{ ultimateId: 'b', level: 1, isInherited: true, sourceParentUid: 'dad' }] } as unknown as GeneralConfig;
        const unit = new GeneralUnit(child);
        const choices = resolveUltimateChoices(unit, new Map([['b', { battleSkillId: 'sb' }]]), 'generic');
        assert.equals('sb:b', `${choices[0].skillId}:${choices[0].ultimateId}`);
        assert.equals('b', sortieSkillHintOf(child).ultimateIds.join(','));
        assert.equals(undefined, child.ultimateSlots, '不寫回存檔');
    });

    return suite;
}
