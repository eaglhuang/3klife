import {
    evaluateMentorPairBonus,
    resolveBirthFamilyArt,
} from '../assets/scripts/core/systems/LineageCompatAndArtModel';
import { TestSuite, assert } from './TestRunner';

export function createLineageCompatAndArtModelSuite(): TestSuite {
    const suite = new TestSuite('LineageCompatAndArtModel');

    suite.test('夫妻名將傳承師（非生父母）享繼承率 +0.10、保底 3、稀有 +0.10 與家傳解鎖', () => {
        const nonParentSpouse = evaluateMentorPairBonus({
            compat: '◎',
            areMentorsMarried: true,
            eitherMentorIsBioParent: false,
        });
        assert.equals(nonParentSpouse.inheritRateBonus, 0.22);
        assert.equals(nonParentSpouse.pityMinCount, 3);
        assert.equals(nonParentSpouse.rareAwakenBonus, 0.1);
        assert.isTrue(nonParentSpouse.heirloomUnlocked);

        const bioParentSpouse = evaluateMentorPairBonus({
            compat: '◎',
            areMentorsMarried: true,
            eitherMentorIsBioParent: true,
        });
        assert.equals(bioParentSpouse.inheritRateBonus, 0.12);
        assert.equals(bioParentSpouse.pityMinCount, 2);
        assert.equals(bioParentSpouse.rareAwakenBonus, 0);
        assert.isFalse(bioParentSpouse.heirloomUnlocked);
    });

    /** 固定序列亂數：依序回傳 values，用完後回傳 0 */
    function seqRng(values: number[]): () => number {
        let i = 0;
        return () => (i < values.length ? values[i++] : 0);
    }

    suite.test('親生子只從父母池抽 1 個、品階一律 1 階；孤兒與再育體無家學奧義', () => {
        const single = resolveBirthFamilyArt({
            origin: 'biological',
            fatherId: 'zhao_yun',
            fatherPool: ['art_dragon_spear', 'art_retreat_guard'],
            motherId: 'ma_yunlu',
            motherPool: [],
            rng: seqRng([0]),
        });
        assert.equals(JSON.stringify(single), JSON.stringify({ artId: 'art_dragon_spear', tier: 1, fromParentIds: ['zhao_yun'] }));

        const second = resolveBirthFamilyArt({
            origin: 'biological',
            fatherId: 'zhao_yun',
            fatherPool: ['art_dragon_spear', 'art_retreat_guard'],
            rng: seqRng([0.99]),
        });
        assert.equals(second?.artId, 'art_retreat_guard');

        assert.equals(
            resolveBirthFamilyArt({ origin: 'orphan', fatherId: 'zhao_yun', fatherPool: ['art_dragon_spear'], rng: seqRng([0]) }),
            null,
        );
        assert.equals(
            resolveBirthFamilyArt({ origin: 'reborn', fatherId: 'zhao_yun', fatherPool: ['art_dragon_spear'], rng: seqRng([0]) }),
            null,
        );
    });

    suite.test('雙方皆有的同一奧義權重 ×2.0，合併為單一候選並記錄兩位父母', () => {
        // 候選：x（雙方，權重 2）、y（父，1）、z（母，1），總權重 4
        const params = {
            origin: 'biological' as const,
            fatherId: 'zhao_yun',
            fatherPool: ['art_x', 'art_y'],
            motherId: 'ma_yunlu',
            motherPool: ['art_x', 'art_z'],
        };
        assert.equals(resolveBirthFamilyArt({ ...params, rng: seqRng([0.49]) })?.artId, 'art_x');
        assert.equals(resolveBirthFamilyArt({ ...params, rng: seqRng([0.5]) })?.artId, 'art_y');
        assert.equals(resolveBirthFamilyArt({ ...params, rng: seqRng([0.99]) })?.artId, 'art_z');

        const shared = resolveBirthFamilyArt({ ...params, rng: seqRng([0]) });
        assert.equals(JSON.stringify(shared?.fromParentIds), JSON.stringify(['zhao_yun', 'ma_yunlu']));

        const customMul = resolveBirthFamilyArt({ ...params, sharedMul: 1, rng: seqRng([0.6]) });
        // 權重全為 1，總 3，roll 1.8 落在第 2 個（art_y）
        assert.equals(customMul?.artId, 'art_y');
    });

    suite.test('空池以 defaultArtOf 補一個確定性基礎奧義；雙方皆空且無補位則為 null', () => {
        const filled = resolveBirthFamilyArt({
            origin: 'biological',
            fatherId: 'zhao_yun',
            fatherPool: [],
            motherId: 'ma_yunlu',
            motherPool: ['art_cavalry_charge'],
            defaultArtOf: (id) => `default_of_${id}`,
            rng: seqRng([0]),
        });
        assert.equals('default_of_zhao_yun', filled?.artId);

        const onlyDefault = resolveBirthFamilyArt({
            origin: 'biological',
            fatherId: 'zhao_yun',
            fatherPool: [],
            motherId: null,
            motherPool: [],
            defaultArtOf: (id) => `default_of_${id}`,
            rng: seqRng([0.9]),
        });
        assert.equals(onlyDefault?.artId, 'default_of_zhao_yun');
        assert.equals(JSON.stringify(onlyDefault?.fromParentIds), JSON.stringify(['zhao_yun']));

        assert.equals(
            resolveBirthFamilyArt({ origin: 'biological', fatherId: 'a', fatherPool: [], motherPool: [], rng: seqRng([0]) }),
            null,
        );
    });

    suite.run();
    return suite;
}
