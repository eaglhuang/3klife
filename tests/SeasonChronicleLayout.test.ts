/**
 * SeasonChronicleLayout 單元測試：三國季報直屏修正（阻斷性）。
 * 驗證：直屏卡片寬度不超過設計寬、關閉鈕中心在 375×812 與 1280×720 的可視範圍內、
 * backdrop／Esc 共用的關閉閘門只觸發一次關閉。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    CHRONICLE_CARD_HEIGHT,
    CHRONICLE_CLOSE_SIZE,
    CHRONICLE_PORTRAIT_CARD_HEIGHT,
    chronicleCardHeightFor,
    CHRONICLE_PORTRAIT_DESIGN,
    chronicleCardWidth,
    containScale,
    closeButtonDesignCenter,
    designToScreen,
    isInsideVisible,
    makeChronicleDismiss,
} from '../assets/scripts/ui/core/SeasonChronicleLayout';

const PHONE = { width: 375, height: 812 };
const LANDSCAPE_720 = { width: 1280, height: 720 };

/** 關閉鈕尺寸換成螢幕 px（與中心點同一倍率） */
function scaledSize(screen: { width: number; height: number }) {
    const s = containScale(CHRONICLE_PORTRAIT_DESIGN, screen);
    return { width: CHRONICLE_CLOSE_SIZE.width * s, height: CHRONICLE_CLOSE_SIZE.height * s };
}

export function createSeasonChronicleLayoutSuite(): TestSuite {
    const suite = new TestSuite('SeasonChronicleLayout');

    suite.test('直屏卡片寬度不超過設計寬減左右邊距', () => {
        const w = chronicleCardWidth(CHRONICLE_PORTRAIT_DESIGN.width);
        assert.isTrue(w <= CHRONICLE_PORTRAIT_DESIGN.width - 2 * 48, '寬度 ≤ 設計寬 − 邊距');
        assert.isTrue(w > 0, '寬度為正');
        const narrow = chronicleCardWidth(600);
        assert.equals<number>(600 - 2 * 48, narrow, '窄設計寬時依設計寬收縮');
    });

    suite.test('直屏卡片置中後左右完整落在畫布內', () => {
        const w = chronicleCardWidth(CHRONICLE_PORTRAIT_DESIGN.width);
        const left = (CHRONICLE_PORTRAIT_DESIGN.width - w) / 2;
        assert.isTrue(left >= 0, '左緣不為負');
        assert.isTrue(left + w <= CHRONICLE_PORTRAIT_DESIGN.width, '右緣不超出畫布（不被裁）');
    });

    suite.test('關閉鈕中心在 375×812 可視範圍內', () => {
        const w = chronicleCardWidth(CHRONICLE_PORTRAIT_DESIGN.width);
        const design = closeButtonDesignCenter(CHRONICLE_PORTRAIT_DESIGN, w, CHRONICLE_CARD_HEIGHT);
        const screen = designToScreen(design, CHRONICLE_PORTRAIT_DESIGN, PHONE);
        assert.isTrue(isInsideVisible(screen, scaledSize(PHONE), PHONE.width, PHONE.height),
            '關閉鈕整顆在 375×812 內');
    });

    suite.test('關閉鈕中心在 1280×720 可視範圍內', () => {
        const w = chronicleCardWidth(CHRONICLE_PORTRAIT_DESIGN.width);
        const design = closeButtonDesignCenter(CHRONICLE_PORTRAIT_DESIGN, w, CHRONICLE_CARD_HEIGHT);
        const screen = designToScreen(design, CHRONICLE_PORTRAIT_DESIGN, LANDSCAPE_720);
        assert.isTrue(isInsideVisible(screen, scaledSize(LANDSCAPE_720), LANDSCAPE_720.width, LANDSCAPE_720.height),
            '關閉鈕整顆在 1280×720 內');
    });

    suite.test('關閉鈕錨在卡片框內（右上內縮）', () => {
        const w = chronicleCardWidth(CHRONICLE_PORTRAIT_DESIGN.width);
        const c = closeButtonDesignCenter(CHRONICLE_PORTRAIT_DESIGN, w, CHRONICLE_CARD_HEIGHT);
        const cardLeft = (CHRONICLE_PORTRAIT_DESIGN.width - w) / 2;
        const cardTop = (CHRONICLE_PORTRAIT_DESIGN.height - CHRONICLE_CARD_HEIGHT) / 2;
        assert.isTrue(c.x + CHRONICLE_CLOSE_SIZE.width / 2 <= cardLeft + w, '按鈕右緣不超出卡片右緣');
        assert.isTrue(c.y - CHRONICLE_CLOSE_SIZE.height / 2 >= cardTop, '按鈕上緣不超出卡片上緣');
    });

    suite.test('關閉鈕在 375 寬直屏下觸控高度 ≥ 44 螢幕 px', () => {
        const s = containScale(CHRONICLE_PORTRAIT_DESIGN, PHONE);
        const hPx = CHRONICLE_CLOSE_SIZE.height * s;
        const wPx = CHRONICLE_CLOSE_SIZE.width * s;
        assert.isTrue(hPx >= 44, `高度 ${hPx.toFixed(1)}px ≥ 44`);
        assert.isTrue(wPx >= 44, `寬度 ${wPx.toFixed(1)}px ≥ 44`);
    });

    suite.test('backdrop 關閉函式在開啟中被呼叫一次', () => {
        let open = true;
        let calls = 0;
        const dismiss = makeChronicleDismiss(() => open, () => { calls++; open = false; });
        assert.isTrue(dismiss(), '開啟中應觸發關閉');
        assert.equals<number>(1, calls, 'close 只呼叫一次');
        assert.isFalse(dismiss(), '已關閉後再觸發不重複關閉');
        assert.equals<number>(1, calls, '重複觸發不增加呼叫次數');
    });

    suite.test('未開啟時 backdrop／Esc 不觸發關閉', () => {
        let calls = 0;
        const dismiss = makeChronicleDismiss(() => false, () => { calls++; });
        assert.isFalse(dismiss(), '未開啟不觸發');
        assert.equals<number>(0, calls, 'close 不被呼叫');
    });

    suite.test('直屏版面：卡片內各列互不相疊、都在卡片裡，字在 375 寬至少約 10 點（v55 收起季報被蓋一半）', () => {
        type N = { name: string; type: string; widget: Record<string, number>; width?: number; height: number; styleSlot?: string; children?: N[] };
        const read = (f: string) => JSON.parse(fs.readFileSync(path.resolve('assets/resources/ui-spec', f), 'utf8'));
        const card = (read('layouts/season-chronicle-main.portrait.json').root.children as N[]).find((n) => n.name === 'SeasonChronicleCard')!;
        assert.equals<number>(CHRONICLE_PORTRAIT_CARD_HEIGHT.full, card.height);
        const boxes = card.children!.map((n) => {
            const w = n.width ?? card.width! - n.widget.left - n.widget.right;
            const x = n.widget.left ?? card.width! - n.widget.right - w;
            const y = n.widget.top ?? card.height - n.widget.bottom - n.height;
            return { name: n.name, x0: x, y0: y, x1: x + w, y1: y + n.height };
        });
        boxes.forEach((a, i) => {
            assert.isTrue(a.x0 >= 0 && a.y0 >= 0 && a.x1 <= card.width! && a.y1 <= card.height, `${a.name} 超出卡片`);
            for (const b of boxes.slice(i + 1)) {
                assert.isFalse(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, `${a.name} 與 ${b.name} 相疊`);
            }
        });
        const gossip = boxes.find((b) => b.name === 'SeasonChronicleGossipBox')!;
        assert.isTrue(gossip.y1 <= CHRONICLE_PORTRAIT_CARD_HEIGHT.noEncounter, '沒有奇遇時世家風雲仍在卡片內');
        const slots = read('skins/season-chronicle-default.json').slots as Record<string, { fontSize: number }>;
        const walk = (n: N): void => {
            if (n.styleSlot) assert.isTrue((slots[n.styleSlot].fontSize * 375) / 1080 >= 10, `${n.name} 字太小`);
            n.children?.forEach(walk);
        };
        walk(card);
    });

    suite.test('卡片高度依方向：橫屏照舊，直屏用放大版', () => {
        assert.equals<number>(354, chronicleCardHeightFor(false, false, 354));
        assert.equals<number>(CHRONICLE_PORTRAIT_CARD_HEIGHT.full, chronicleCardHeightFor(true, true, 720));
        assert.equals<number>(CHRONICLE_PORTRAIT_CARD_HEIGHT.noEncounter, chronicleCardHeightFor(true, false, 354));
    });

    return suite;
}

if (require.main === module) {
    void createSeasonChronicleLayoutSuite().run().then((results) => {
        const failed = results.filter((r) => !r.passed);
        for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.caseName}`);
        console.log(`${results.length - failed.length}/${results.length} passed`);
        if (failed.length > 0) process.exitCode = 1;
    });
}
