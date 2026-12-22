/**
 * AcademyOugiGrant.test.ts — 結業專屬奧義送法（12/22 裁定，PROG-2-12508）
 *
 * 送法規則是戰場組的正式函式 grantNextExclusiveUltimate（不用替身）。
 * 鎖住：送第一個還沒開的專屬奧義（馬上可用）、全開或一招則升級、沒有專屬不送、A 級以下不送、
 * 同一次結業只送一次（重入與存檔讀回都擋得住）、預演與結算文字一致。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig, GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    ACADEMY_OUGI_GRANT_REF,
    ACADEMY_OUGI_TEXT_I18N_KEYS,
    applyFinalAllocToGeneral,
    applyOugiFallback,
    ACADEMY_OUGI_POINTS,
    finalAllocStateFor,
    ougiGrantLine,
    ougiGrantTextOf,
    previewExclusiveGrant,
    withOugiPoints,
} from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { INHERITED_OUGI_TEXT_KEY } from '../assets/scripts/core/systems/nurture/AcademyInheritedOugi';
import { createKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { grantNextExclusiveUltimate, isUltimateSlotUnlocked } from '../assets/scripts/core/systems/UltimateSlotUnlock';
import { ultimateLevelHelps, usefulUltimateGrant } from '../assets/scripts/core/systems/UltimateLevelEffect';
import ultimateDefs from '../assets/resources/data/master/ultimate-definitions.json';
import reqOugi from '../i18n-requests/PROG-2-12508-ougi.json';
import transOugi from '../i18n-requests/PROG-2-12508-ougi.translations.json';

function exclusive(n: number, unlockReincarnation: number): GeneralUltimateSlotConfig {
    return { slot: n, ultimateId: `ex_${n}`, unlockReincarnation, isExclusive: true };
}

function kidWith(rebirthCount: number, slots: GeneralUltimateSlotConfig[], extra: Partial<GeneralConfig> = {}): GeneralConfig {
    return {
        id: 'kid', name: 'kid', str: 50, lea: 40, int: 30, pol: 20, cha: 10,
        rebirthCount, ultimateSlots: slots, academyKnowledgeLedger: createKnowledgeLedger(),
        ...extra,
    } as unknown as GeneralConfig;
}

function five(): GeneralUltimateSlotConfig[] {
    return [1, 2, 3, 4, 5].map((n) => exclusive(n, n));
}

function grantS(g: GeneralConfig): GeneralConfig {
    return applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate).general;
}

export function createAcademyOugiGrantSuite(): TestSuite {
    const suite = new TestSuite('AcademyOugiGrant (結業專屬奧義送法 12/22)');

    suite.test('1 轉有 5 招：送第 2 招（第一個還沒開的），馬上能用 Lv 1，第 1 招不動', () => {
        const out = applyFinalAllocToGeneral(kidWith(1, five()), finalAllocStateFor(kidWith(1, five())), 'S', grantNextExclusiveUltimate);
        assert.equals(true, out.ougiApplied);
        assert.equals('unlock', out.exclusiveGrant!.kind);
        assert.equals('ex_2', out.exclusiveGrant!.ultimateId);
        const slots = out.general.ultimateSlots!;
        assert.equals(true, slots[1].isUnlocked);
        assert.equals(1, slots[1].ultLevel);
        assert.isTrue(slots[0].isUnlocked === undefined && slots[0].ultLevel === undefined);
    });

    suite.test('3 轉：送第 4 招', () => {
        const g = kidWith(3, five());
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate);
        assert.equals('ex_4', out.exclusiveGrant!.ultimateId);
        assert.equals(true, out.general.ultimateSlots![3].isUnlocked);
        assert.equals(1, out.general.ultimateSlots![3].ultLevel);
        assert.isTrue(out.general.ultimateSlots![4].isUnlocked === undefined);
    });

    suite.test('5 轉（全開）：升級第一招專屬奧義，寫在第一招的 ultLevel（Lv 1 → Lv 2）', () => {
        const g = kidWith(5, five());
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate);
        assert.equals('level', out.exclusiveGrant!.kind);
        assert.equals('ex_1', out.exclusiveGrant!.ultimateId);
        assert.equals(2, out.exclusiveGrant!.level);
        assert.equals(2, out.general.ultimateSlots![0].ultLevel);
        assert.isTrue(out.general.ultimateSlots![1].ultLevel === undefined, '其他招不動');
    });

    suite.test('只有一招：升級那一招（Lv 1 → Lv 2）', () => {
        const g = kidWith(1, [exclusive(1, 1)]);
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate);
        assert.equals('level', out.exclusiveGrant!.kind);
        assert.equals(2, out.general.ultimateSlots![0].ultLevel);
    });

    suite.test('沒有專屬奧義：不送、不寫標記、奧義欄不動', () => {
        const plain: GeneralUltimateSlotConfig[] = [{ slot: 1, ultimateId: 'normal_1', unlockReincarnation: 1 }];
        const g = kidWith(1, plain, { skillId: undefined });
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate);
        assert.equals(false, out.ougiApplied);
        assert.equals(null, out.exclusiveGrant);
        assert.equals(JSON.stringify(plain), JSON.stringify(out.general.ultimateSlots));
        assert.equals(false, out.general.academyKnowledgeLedger!.entries.some((e) => e.refId === ACADEMY_OUGI_GRANT_REF));
    });

    suite.test('第 2 招先前已送過（沒有標記，格子已開）：再送時送第 3 招', () => {
        const slots = five();
        slots[1] = { ...slots[1], isUnlocked: true, ultLevel: 1 };
        const g = kidWith(1, slots);
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate);
        assert.equals('ex_3', out.exclusiveGrant!.ultimateId);
        assert.equals(true, out.general.ultimateSlots![2].isUnlocked);
    });

    suite.test('重入不重送：同一次結業再跑一次（重複按確定）不多送一招、不多升一級', () => {
        const once = grantS(kidWith(1, five()));
        const before = JSON.stringify(once.ultimateSlots);
        const again = applyFinalAllocToGeneral(once, finalAllocStateFor(once), 'S', grantNextExclusiveUltimate);
        assert.equals(false, again.ougiApplied);
        assert.equals(true, again.exclusiveGrant!.alreadyGranted);
        assert.equals(before, JSON.stringify(again.general.ultimateSlots));
    });

    suite.test('重入不重送（5 轉升級）：跑兩次只升一級', () => {
        const once = grantS(kidWith(5, five()));
        const twice = applyFinalAllocToGeneral(once, finalAllocStateFor(once), 'S', grantNextExclusiveUltimate);
        assert.equals(2, twice.general.ultimateSlots![0].ultLevel);
    });

    suite.test('日後再結業一次（季別不同）可以再送，同一季重跑不送', () => {
        const first = grantS(kidWith(1, five(), { graduatedSeason: 12 } as unknown as Partial<GeneralConfig>));
        assert.equals(true, previewExclusiveGrant(first, grantNextExclusiveUltimate).alreadyGranted);
        const later = { ...first, graduatedSeason: 40 } as unknown as GeneralConfig;
        const second = applyFinalAllocToGeneral(later, finalAllocStateFor(later), 'S', grantNextExclusiveUltimate);
        assert.equals('ex_3', second.exclusiveGrant!.ultimateId);
    });

    suite.test('送出的招戰場判定為已解鎖；其他高轉數的招仍鎖著', () => {
        const slots = grantS(kidWith(1, five())).ultimateSlots!;
        assert.equals('true,true,false,false,false', slots.map((x) => String(isUltimateSlotUnlocked(x, 1))).join(','));
    });

    suite.test('奧義一句話：語系缺鍵用繁中後備，不露出鍵名；已送過回空字串', () => {
        const line = ougiGrantLine({ kind: 'level', ultimateId: 'ex_1', level: 2, alreadyGranted: false }, () => '青龍斬', (k) => k);
        assert.equals('奧義 青龍斬 升到 2 級', line);
        assert.equals('', ougiGrantLine({ kind: 'none', ultimateId: null, level: 0, alreadyGranted: true }, (i) => i, (k) => k));
    });

    suite.test('存檔讀回保留：JSON 往返後再跑仍不重送（標記在學識點帳本裡）', () => {
        const once = grantS(kidWith(1, five()));
        const restored = JSON.parse(JSON.stringify(once)) as GeneralConfig;
        const again = applyFinalAllocToGeneral(restored, finalAllocStateFor(restored), 'S', grantNextExclusiveUltimate);
        assert.equals(false, again.ougiApplied);
        assert.equals(JSON.stringify(once.ultimateSlots), JSON.stringify(again.general.ultimateSlots));
    });

    suite.test('A 級以下不送：B 級不解鎖、不寫標記', () => {
        const g = kidWith(1, five());
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'B', grantNextExclusiveUltimate);
        assert.equals('grade_too_low', out.ougi.reason);
        assert.equals(false, out.ougiApplied);
        assert.equals(JSON.stringify(five()), JSON.stringify(out.general.ultimateSlots));
        assert.equals(false, out.general.academyKnowledgeLedger!.entries.some((e) => e.refId === ACADEMY_OUGI_GRANT_REF));
    });

    suite.test('固有升不了的備案也走同一個送法，且同一次結業只送一次', () => {
        const g = kidWith(1, five(), { skillId: 'innate_x' });
        const fb = applyOugiFallback(g, grantNextExclusiveUltimate);
        assert.equals(true, fb.applied);
        assert.equals('ex_2', fb.skillId);
        const again = applyOugiFallback(fb.general, grantNextExclusiveUltimate);
        assert.equals(false, again.applied);
        assert.equals(JSON.stringify(fb.general.ultimateSlots), JSON.stringify(again.general.ultimateSlots));
    });

    suite.test('預設不注入送法（正式接線前）：S 級不送，也不寫標記', () => {
        const g = kidWith(1, five());
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S');
        assert.equals(false, out.ougiApplied);
        assert.equals('none', out.exclusiveGrant!.kind);
    });

    suite.test('預演與實際送出一致，且預演不改武將', () => {
        const g = kidWith(3, five());
        const before = JSON.stringify(g);
        const preview = previewExclusiveGrant(g, grantNextExclusiveUltimate);
        assert.equals(before, JSON.stringify(g));
        const real = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate).exclusiveGrant!;
        assert.equals(preview.kind, real.kind);
        assert.equals(preview.ultimateId, real.ultimateId);
        assert.equals(false, preview.alreadyGranted);
        assert.equals(true, previewExclusiveGrant(grantS(g), grantNextExclusiveUltimate).alreadyGranted);
    });

    suite.test('結算文字分得出「新奧義」「升到 N 級」「已滿級」「沒有專屬奧義」', () => {
        const name = (id: string): string => `名${id}`;
        assert.equals('ui.academy.finalalloc.ougi.new', ougiGrantTextOf({ kind: 'unlock', ultimateId: 'ex_2', level: 1, alreadyGranted: false }, name)!.key);
        const lv = ougiGrantTextOf({ kind: 'level', ultimateId: 'ex_1', level: 2, alreadyGranted: false }, name)!;
        assert.equals('ui.academy.finalalloc.ougi.level_up', lv.key);
        assert.equals(2, lv.params.level);
        assert.equals('名ex_1', lv.params.name);
        assert.equals('ui.academy.finalalloc.ougi.max_level', ougiGrantTextOf({ kind: 'none', ultimateId: 'ex_1', level: 0, alreadyGranted: false }, name)!.key);
        assert.equals('ui.academy.finalalloc.ougi.no_exclusive', ougiGrantTextOf({ kind: 'none', ultimateId: null, level: 0, alreadyGranted: false }, name)!.key);
        assert.equals(null, ougiGrantTextOf({ kind: 'none', ultimateId: null, level: 0, alreadyGranted: true }, name));
    });

    const useful = usefulUltimateGrant((id) => id === 'ex_3' || id === 'ex_4');

    suite.test('有固有技能也有專屬奧義：直接送專屬，不走固有升級', () => {
        const g = kidWith(1, five(), { skillId: 'innate_x' });
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'A', useful);
        assert.equals('exclusive_skill', out.ougi.kind);
        assert.equals('ex_2', out.exclusiveGrant!.ultimateId, '沒開的招不管升級有沒有用都照送');
        assert.equals(null, out.innateUpgradeSkillId);
    });

    suite.test('全開：只在升了有用的招裡挑，升 ex_3，其他招與順序不動', () => {
        const g = kidWith(5, five());
        const slots = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', useful).general.ultimateSlots!;
        assert.equals('ex_1,ex_2,ex_3,ex_4,ex_5', slots.map((s) => s.ultimateId).join(','));
        assert.equals(',,2,,', slots.map((s) => s.ultLevel ?? '').join(','));
    });

    suite.test('全開而且升哪一招都沒用：改送學識點 30，奧義欄不動，同一次結業只給一次', () => {
        const none = usefulUltimateGrant(() => false);
        const g = kidWith(5, five());
        assert.equals('points', previewExclusiveGrant(g, none).kind);
        assert.equals('奧義已練到頂，獲得學識點 30', ougiGrantLine(previewExclusiveGrant(g, none), (i) => i, (k) => k));
        const paid = withOugiPoints(g, 'A', none);
        assert.equals(ACADEMY_OUGI_POINTS, finalAllocStateFor(paid).totalPoints);
        assert.equals(0, finalAllocStateFor(g).totalPoints, '不改輸入');
        const out = applyFinalAllocToGeneral(paid, finalAllocStateFor(paid), 'A', none);
        assert.equals(false, out.ougiApplied);
        assert.equals(JSON.stringify(five()), JSON.stringify(out.general.ultimateSlots));
        assert.equals(ACADEMY_OUGI_POINTS, withOugiPoints(out.general, 'A', none).academyKnowledgeLedger!.balance);
        assert.equals(0, withOugiPoints(g, 'B', none).academyKnowledgeLedger!.balance, 'B 級不給');
        const fresh = kidWith(1, five());
        assert.equals(0, withOugiPoints(fresh, 'S', none).academyKnowledgeLedger!.balance, '還有沒開的招就送招，不給點');
    });

    suite.test('正式資料：武力／智力的傷害招升級有用；統率、控制招沒用；查不到定義照原規則', () => {
        const defs = new Map((ultimateDefs.data as Array<{ id: string; scalingStat?: string; battleSkillId?: string }>).map((d) => [d.id, d]));
        assert.equals(true, ultimateLevelHelps(defs.get('ult-guan-yu-1')));
        assert.equals(true, ultimateLevelHelps(defs.get('ult-gan-ning-1')));
        assert.equals(false, ultimateLevelHelps(defs.get('ult-zhang-fei-1')), '控制招');
        assert.equals(false, ultimateLevelHelps({ scalingStat: 'lea', battleSkillId: defs.get('ult-guan-yu-1')!.battleSkillId }));
        assert.equals(true, ultimateLevelHelps(undefined));
    });

    suite.test('新字串四語齊全：request 檔的鍵與 translations 的 zh-CN／en／ja 都對得上', () => {
        const reqKeys = (reqOugi.requests as Array<{ key: string }>).map((r) => r.key).sort();
        assert.equals(JSON.stringify([...ACADEMY_OUGI_TEXT_I18N_KEYS, INHERITED_OUGI_TEXT_KEY].sort()), JSON.stringify(reqKeys));
        const tr = transOugi.translations as Record<string, Record<string, string>>;
        for (const lang of ['zh-CN', 'en', 'ja']) {
            for (const key of ACADEMY_OUGI_TEXT_I18N_KEYS) assert.isTrue(!!tr[lang][key], `${lang} 缺 ${key}`);
        }
    });

    return suite;
}
