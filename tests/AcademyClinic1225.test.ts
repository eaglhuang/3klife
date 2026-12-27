/**
 * 學府扭傷看診頁：資料（只用引擎真值）、選卡判定（資源不足／不能選不可選）、版面（390x844）。
 * 返回不改狀態：控制器的返回只清看診旗標與所選卡，這裡驗證「沒有選卡 → 確定鈕不亮、選卡不改引擎狀態」。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_INJURY_RULES, readAcademyInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import {
    academyClinicCanConfirm, academyClinicModel, pickAcademyClinicCard, type AcademyClinicExtra,
} from '../assets/scripts/ui/coreux/AcademyClinicModel';
import { academyClinicScreen, ACADEMY_CLINIC_ACTIONS } from '../assets/scripts/ui/coreux/AcademyClinicLayout';
import type { MobileArt } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import type { AcademyMobileData } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import type { UxButton, UxImage, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';

const NO_I18N = () => undefined;
const ART = {
    sceneOf: () => [], courseIconOf: () => [], studentHeroOf: () => ['hero/s1'], studentShadowOf: () => 'shadow/s1',
    studentHeadOf: () => [], mentorHeadOf: () => [],
} as unknown as MobileArt;
const MOBILE = { studentId: 's1', studentGender: '女', studentAge: 12 } as unknown as AcademyMobileData;
const NONE = { left: 0, right: 0, top: 0, bottom: 0 };

const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const texts = (items: UxItem[]): UxText[] => items.filter((i): i is UxText => i.k === 'text');

function sprained(turnsLeft = 2) {
    return { kind: 'sprain' as const, turnsLeft };
}

function extraOf(restEnabled: boolean, pick: 'rest' | 'skip' | null, turnsLeft = 2): AcademyClinicExtra {
    const model = academyClinicModel(sprained(turnsLeft), restEnabled, restEnabled ? null : '現在不能療養');
    assert.isTrue(model !== undefined, '有傷才會有看診資料');
    return { model: model!, pick };
}

export function createAcademyClinicSuite(): TestSuite {
    const suite = new TestSuite('AcademyClinic (學府扭傷看診)');

    suite.test('沒有傷勢就沒有看診資料（入口不會打開）', () => {
        assert.isTrue(academyClinicModel(undefined, true, null) === undefined);
        assert.isTrue(academyClinicModel({ kind: 'none', turnsLeft: 0 }, true, null) === undefined);
        assert.isFalse(readAcademyInjury(undefined).kind === 'sprain');
    });

    suite.test('兩張卡的花費與數值都來自引擎真值；療養立即好且不算失敗，不處理照常倒數', () => {
        const m = academyClinicModel(sprained(2), true, null)!;
        const [rest, skip] = m.cards;
        assert.equals('rest', rest.id);
        assert.equals('skip', skip.id);
        assert.equals(0, rest.cost);
        assert.equals(0, skip.cost);
        assert.equals(0, rest.turnsToHeal);
        assert.isTrue(rest.skipsTraining);
        assert.equals(0, rest.failBonusPct);
        assert.equals(2, skip.turnsToHeal);
        assert.equals(ACADEMY_INJURY_RULES.sprain.failBonusPct, skip.failBonusPct);
        assert.equals(ACADEMY_INJURY_RULES.sprain.growthMulPct, m.growthMulPct);
        assert.isFalse(skip.skipsTraining);
    });

    suite.test('資源不足（休息不可用）的卡不能選、帶原因；不處理永遠可選', () => {
        const m = academyClinicModel(sprained(), false, '現在不能療養')!;
        assert.isFalse(m.cards[0].enabled);
        assert.equals('現在不能療養', m.cards[0].reason);
        assert.isTrue(m.cards[1].enabled);
        // 點不能選的卡：選擇不變（仍是空）
        assert.isTrue(pickAcademyClinicCard(m, 'rest', null) === null);
        assert.isTrue(pickAcademyClinicCard(m, 'rest', 'skip') === 'skip');
        assert.isTrue(pickAcademyClinicCard(m, 'skip', null) === 'skip');
    });

    suite.test('預設不選：沒選卡時確定不亮；選了可選的卡才亮', () => {
        const m = academyClinicModel(sprained(), true, null)!;
        assert.isFalse(academyClinicCanConfirm(m, null));
        assert.isTrue(academyClinicCanConfirm(m, 'rest'));
        assert.isTrue(academyClinicCanConfirm(m, 'skip'));
        const blocked = academyClinicModel(sprained(), false, null)!;
        assert.isFalse(academyClinicCanConfirm(blocked, 'rest'));
    });

    suite.test('版面 390x844：沒選卡時確定鈕停用、文字寫請先選；選了療養後寫出所選', () => {
        const idle = academyClinicScreen(390, 844, extraOf(true, null), MOBILE, NONE, ART, NO_I18N);
        const confirm0 = buttons(idle.items).find((b) => b.name === 'ClinicConfirm')!;
        assert.isTrue(confirm0.disabled === true);
        assert.equals('請先選一張卡', confirm0.label);
        const picked = academyClinicScreen(390, 844, extraOf(true, 'rest'), MOBILE, NONE, ART, NO_I18N);
        const confirm1 = buttons(picked.items).find((b) => b.name === 'ClinicConfirm')!;
        assert.isFalse(confirm1.disabled === true);
        assert.equals('確定看診：療養', confirm1.label);
        assert.equals(ACADEMY_CLINIC_ACTIONS.confirm, confirm1.action);
    });

    suite.test('版面：不能選的療養卡停用；返回鈕只帶返回動作；可按區 ≥44、內文 ≥16', () => {
        const s = academyClinicScreen(390, 844, extraOf(false, null), MOBILE, NONE, ART, NO_I18N);
        const rest = buttons(s.items).find((b) => b.name === 'ClinicCardRest')!;
        assert.isTrue(rest.disabled === true);
        const back = buttons(s.items).find((b) => b.name === 'ClinicBack')!;
        assert.equals(ACADEMY_CLINIC_ACTIONS.back, back.action);
        for (const b of buttons(s.items)) {
            assert.isTrue(b.h >= 44 && b.w >= 44, `${b.name} 太小 ${b.w}x${b.h}`);
        }
        for (const t of texts(s.items)) {
            assert.isTrue(t.size >= 16, `字太小：${t.text}`);
        }
    });

    suite.test('版面：學生半身像在上方左側，白話傷情不蓋住臉', () => {
        const s = academyClinicScreen(390, 844, extraOf(true, null), MOBILE, NONE, ART, NO_I18N);
        const img = s.items.find((i): i is UxImage => i.k === 'image')!;
        assert.isTrue(img.path === 'hero/s1');
        const faceRight = img.x + img.w;
        for (const t of texts(s.items)) {
            const overlapsX = t.x < faceRight;
            const overlapsY = t.y < img.y + img.h && t.y + t.h > img.y;
            assert.isFalse(overlapsX && overlapsY && t.text !== '看診', `文字蓋到學生圖：${t.text}`);
        }
    });

    suite.test('返回不改狀態：只有選卡與確定會動引擎；這裡只驗證選卡不會改傷勢資料', () => {
        const injury = sprained(2);
        const before = JSON.stringify(injury);
        const m = academyClinicModel(injury, true, null)!;
        pickAcademyClinicCard(m, 'skip', null);
        academyClinicCanConfirm(m, 'skip');
        assert.equals(before, JSON.stringify(injury));
    });

    return suite;
}
