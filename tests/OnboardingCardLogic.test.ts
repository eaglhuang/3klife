/**
 * OnboardingCardLogic.test.ts — 引導框字級、按鈕觸控高與排列（純函式，不跑 cc）。
 */
import { assert, TestSuite } from './TestRunner';
import { OnboardingFlowController } from '../assets/scripts/ui/core/OnboardingFlowController';
import { onboardingCardMetrics, onboardingCardPosition, onboardingCardRows, onboardingCardShift } from '../assets/scripts/ui/core/OnboardingCardLogic';

export function createOnboardingCardLogicSuite(): TestSuite {
    const suite = new TestSuite('OnboardingCardLogic（新手引導框）');

    suite.test('直版手機：內文至少 16 css px，按鈕觸控高至少 44 且外觀較薄，框不超出畫面', () => {
        for (const cssWidth of [360, 375, 412]) {
            const scale = cssWidth / 1080;
            const m = onboardingCardMetrics(1080, 1920, scale);
            assert.isTrue(m.font * scale >= 16, `字級 ${m.font * scale}`);
            assert.isTrue(m.buttonTouchHeight * scale >= 44);
            assert.isTrue(m.buttonArtHeight < m.buttonTouchHeight);
            assert.isTrue(m.width <= 1080 && m.textWidth < m.width && m.buttonWidth <= m.textWidth);
        }
    });

    suite.test('框高跟著內容長，各列由上往下不重疊', () => {
        const heights = [70, 140, 560, 130];
        const r = onboardingCardRows(heights);
        assert.isTrue(r.height > 900);
        heights.forEach((h, i) => {
            assert.isTrue(r.centers[i] + h / 2 <= r.height / 2 && r.centers[i] - h / 2 >= -r.height / 2);
            if (i > 0) assert.isTrue(r.centers[i] + h / 2 < r.centers[i - 1] - heights[i - 1] / 2);
        });
    });

    suite.test('橫版手機：卡片讓開紅框與提示字，仍在畫面內；沒蓋到就不動', () => {
        const host = { w: 2338, h: 1080 };
        const card = { w: 1400, h: 700 };
        const targets = {
            資源列: { x: -920, y: 345, w: 490, h: 90 },
            出征: { x: -415, y: -470, w: 210, h: 130 },
            右下: { x: 1050, y: -470, w: 200, h: 130 },
        };
        for (const [name, t] of Object.entries(targets)) {
            const s = onboardingCardShift(host, card, t);
            const apart = Math.abs(s.x - t.x) >= (card.w + t.w) / 2 || Math.abs(s.y - t.y) >= (card.h + t.h) / 2 + 44;
            assert.isTrue(apart, name + ' 仍被蓋住 ' + JSON.stringify(s));
            assert.isTrue(Math.abs(s.x) + card.w / 2 <= host.w / 2 && Math.abs(s.y) + card.h / 2 <= host.h / 2, name + ' 出界');
        }
        assert.equals('0,0', Object.values(onboardingCardShift(host, card, null)).join(','));
        assert.equals('0,0', Object.values(onboardingCardShift({ w: 1080, h: 2338 }, { w: 1000, h: 900 }, { x: 0, y: 950, w: 1000, h: 90 })).join(','));
    });

    suite.test('橫拿貼上緣，下半部（大廳武將的臉）完全不蓋；直拿照舊置中', () => {
        const target = { x: -400, y: -380, w: 200, h: 120 };
        for (const [w, h, scale] of [[2338, 1080, 0.361], [1920, 1080, 0.347], [2400, 1080, 0.333]]) {
            const m = onboardingCardMetrics(w, h, scale);
            const card = onboardingCardRows([m.lineHeight, m.lineHeight, m.buttonTouchHeight], m.pad, m.gap);
            const at = onboardingCardPosition({ w, h }, { w: m.width, h: card.height }, target);
            assert.equals(0, at.x);
            assert.isTrue(at.y - card.height / 2 >= 0, `${w}x${h} 卡片下緣 ${at.y - card.height / 2}`);
            assert.isTrue(at.y + card.height / 2 <= h / 2, `${w}x${h} 出上緣`);
        }
        const p = onboardingCardPosition({ w: 1080, h: 2338 }, { w: 1000, h: 500 }, { x: 0, y: -900, w: 200, h: 120 });
        assert.equals('0,0', `${p.x},${p.y}`);
    });

    suite.test('引導框按鈕寫「知道了」，不沿用開場信的字', () => {
        const flow = new OnboardingFlowController({ state: () => ({ completed: [], nextIndex: 0 }) as never, acknowledge: async () => ({ ok: false }) as never, t: (k) => k });
        assert.equals('知道了', flow.getFlowView().texts?.btnNextTutorialLabel);
    });

    return suite;
}
