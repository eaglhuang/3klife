/**
 * 入學前支援編組直式遊戲畫面（AcademyFormationMobileLayout）：以 1080x1920 畫布換算手機螢幕實際像素。
 * 檢查：返回／確定鈕 ≥56 螢幕像素、按鈕不出界不重疊、動作字串沿用按鈕 id、空位放「＋」、沒資料不畫圖示與羈絆條。
 */
import { assert, TestSuite } from './TestRunner';
import { PHONES, phoneCanvas } from './helpers/PortraitPhoneScale';
import { academyFormationMobileScreen, type FormationPageData } from '../assets/scripts/ui/coreux/AcademyFormationMobileLayout';
import type { UxButton } from '../assets/scripts/ui/coreux/UxDraw';

function data(ownCount: number, borrowCount: number): FormationPageData {
    const texts: Record<string, string> = { supportSlotName0: '甲', supportSlotName1: '空位', supportSlotBorrowName: '未借用' };
    const person = (i: number): { generalId: string } => ({ generalId: `g${i}` });
    return {
        view: { texts, actives: {}, enabled: { supportSlot0: true, supportFormationConfirm: true } },
        slots: [{ generalId: 'g0' }, null, null, null, null, null],
        own: Array.from({ length: ownCount }, (_, i) => person(i)),
        borrow: Array.from({ length: borrowCount }, (_, i) => person(i)),
    };
}

export function createAcademyFormationMobileLayoutSuite(): TestSuite {
    const suite = new TestSuite('AcademyFormationMobileLayout');

    suite.test('各手機尺寸：返回／確定 ≥56 螢幕像素，按鈕不出界、不重疊', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            for (const [own, borrow] of [[1, 0], [8, 6]]) {
                const s = academyFormationMobileScreen(c.width, c.height, data(own, borrow), { own: 0, borrow: 0 });
                const k = s.frame.scale * c.scale;
                const buttons = s.items.filter((i): i is UxButton => i.k === 'button');
                for (const action of ['supportFormationClose', 'supportFormationConfirm']) {
                    const b = buttons.find((i) => i.action === action)!;
                    assert.isTrue(b.h * k >= 60 && b.w * k >= 60, `${dw}x${dh} ${action} ${b.w * k}x${b.h * k}`);
                }
                for (const b of buttons) {
                    if (b.name.startsWith('Formation_') && (b.name.endsWith('Prev') || b.name.endsWith('Next'))) {
                        assert.isTrue(b.w * k >= 60 && b.h * k >= 60, `${dw}x${dh} 翻頁鈕 ${b.name} ${b.w * k}x${b.h * k}`);
                    }
                }
                const texts = s.items.filter((i) => i.k === 'text').concat(s.badges.filter((i) => i.k === 'text'));
                for (const t of texts) {
                    assert.isTrue(t.k === 'text' && t.size * k >= 14, `${dw}x${dh} 字級過小 ${t.k === 'text' ? t.text : ''} ${t.k === 'text' ? t.size * k : 0}`);
                }
                for (let i = 0; i < buttons.length; i++) {
                    const a = buttons[i];
                    assert.isTrue(a.x >= 0 && a.y >= 0 && a.x + a.w <= s.frame.w + 0.01 && a.y + a.h <= s.frame.h + 0.01, `${dw}x${dh} 出界 ${a.name}`);
                    for (const b of buttons.slice(i + 1)) {
                        const hit = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
                        assert.isTrue(!hit, `${dw}x${dh} 重疊 ${a.name}/${b.name}`);
                    }
                }
            }
        }
    });

    suite.test('動作沿用按鈕 id；放不下的自有卡翻頁後可點到後面的卡', () => {
        const first = academyFormationMobileScreen(1080, 1920, data(8, 0), { own: 0, borrow: 0 });
        const actions = first.items.flatMap((i) => (i.k === 'button' ? [i.action] : []));
        assert.isTrue(actions.includes('supportSlot0') && actions.includes('supportPickOwn0') && actions.includes('ownPage:1'), actions.join());
        assert.isTrue(!actions.includes('supportSlot1'), '空位不可點');
        const last = academyFormationMobileScreen(1080, 1920, data(8, 0), { own: 9, borrow: 0 });
        assert.isTrue(last.items.some((i) => i.k === 'button' && i.action === 'supportPickOwn7'), '最後一張');
    });

    suite.test('空位畫「＋」；沒有專長與羈絆資料就不畫圖示和條', () => {
        const s = academyFormationMobileScreen(1080, 1920, data(1, 0), { own: 0, borrow: 0 });
        assert.equals(5, s.items.filter((i) => i.k === 'text' && i.text === '＋').length);
        assert.equals(0, s.badges.filter((i) => i.k === 'icon').length);
        assert.equals(0, s.items.filter((i) => i.k === 'box' && i.style === 'barFill').length);
        assert.equals(2, s.avatars.length);
    });

    return suite;
}
