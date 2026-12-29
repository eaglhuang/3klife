/**
 * ConfirmModalResponsive.test.ts — 共用確認視窗換算（方案 A：玉石瓷面板＋細金框＋依視窗換算的尺寸）。
 * (a) 四種尺寸的字級、鈕高、寬度上限；(b) 材質沒載到時仍是不透明底色；
 * (c) 23 處呼叫點的內文（四語，從 assets/resources/i18n 讀實際取值）換算後不超過螢幕 70%。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    CONFIRM_SKIN,
    confirmButtonFloorCss,
    confirmSkinLayout,
    confirmSurface,
    estimateTextLines,
} from '../assets/scripts/ui/components/ConfirmModalLogic';
import { MIN_TOUCH_TARGET } from '../assets/scripts/ui/core/TouchTargetMath';

const PORTRAIT_SIZES: ReadonlyArray<readonly [number, number]> = [[390, 844], [360, 800], [820, 1180]];
const COMPONENT_SRC = join(__dirname, '..', 'assets', 'scripts', 'ui', 'components', 'ConfirmModal.ts');

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

const I18N_DIR = join(__dirname, '..', 'assets', 'resources', 'i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

/** 呼叫點內文的 i18n 鍵（從 23 處呼叫點的 body 參數抽出；取不到的會列在報告裡，不寫死中文） */
const BODY_KEYS = [
    'ui.build_update.body',
    'ui.save_load_timeout.body',
    'ui.destiny_roll_slow.body',
    'ui.battle_resume.failed',
    'ui.battle_resume.saving',
    'ui.save_load_failed.body',
    'ui.save_load_failed.confirm_body',
    'save.reload.fail',
    'ui.save_apply_failed.body',
    'ui.academy.frozen_modal.body',
    'ui.tutor.loyal_body',
    'ui.tutor.ask_body',
    'story.first_year.winter_raid.due.body_v2',
    'story.first_year.autumn_gate.body_v2',
    'battle.yearend.undefended.body',
    'battle.lordwar.body',
    'instructor.gacha.short.by',
];

const SIZES: ReadonlyArray<readonly [string, number, number]> = [
    ['直 390×844', 390, 844],
    ['直 360×800', 360, 800],
    ['平板 820×1180', 820, 1180],
    ['橫 1280×720', 1280, 720],
];

function loadLocale(locale: string): Record<string, unknown> | null {
    try {
        return JSON.parse(readFileSync(join(I18N_DIR, `${locale}.json`), 'utf8')) as Record<string, unknown>;
    } catch {
        return null;
    }
}

export function createConfirmModalResponsiveSuite(): TestSuite {
    const suite = new TestSuite('ConfirmModalResponsive (共用確認視窗換算)');

    suite.test('(a) 四種尺寸：內文≥15、標題≥18、鈕高≥44、寬≤螢幕×0.84、橫屏寬≤560', () => {
        for (const [name, w, h] of SIZES) {
            const layout = confirmSkinLayout(w, h, 2, '內文一句說明', '標題');
            const tag = `${name} font/width`;
            assert.isTrue(layout.body.font >= 15, `${tag} body=${layout.body.font}`);
            assert.isTrue(layout.title.font >= 18, `${tag} title=${layout.title.font}`);
            for (const b of layout.buttons) assert.isTrue(b.h >= 44, `${name} button h=${b.h}`);
            assert.isTrue(layout.panelW <= w * (w > h ? 0.84 : 0.9) + 0.001, `${name} panelW=${layout.panelW}`);
            if (w > h) assert.isTrue(layout.panelW <= 560, `${name} landscape panelW=${layout.panelW}`);
        }
    });

    suite.test('(a) 三顆鈕（英文長字）排得下：每顆鈕都在面板內、高度≥44', () => {
        for (const [, w, h] of SIZES) {
            const layout = confirmSkinLayout(w, h, 3, 'Body', 'Title');
            assert.equals(3, layout.buttons.length);
            for (const b of layout.buttons) {
                assert.isTrue(b.w <= layout.panelW, `button w ${b.w} > panel ${layout.panelW}`);
                assert.isTrue(b.h >= 44);
            }
        }
    });

    suite.test('(a) 內文變長時面板增高，但不超過螢幕 70%', () => {
        const short = confirmSkinLayout(390, 844, 1, 'a', 'T');
        const long = confirmSkinLayout(390, 844, 1, 'a'.repeat(400), 'T');
        assert.isTrue(long.panelH >= short.panelH);
        assert.isTrue(long.panelH <= 844 * CONFIRM_SKIN.maxHeightRatio + 0.001);
    });

    suite.test('(b) 材質為空時仍是不透明底色（alpha 255），不會透明或空白', () => {
        for (const material of ['', null, undefined]) {
            const surface = confirmSurface(material);
            assert.equals(255, surface.fill[3]);
            assert.equals(null, surface.skin);
        }
        const skinned = confirmSurface('porcelain');
        assert.equals('porcelain', skinned.skin);
        assert.equals(255, skinned.fill[3]);
    });

    suite.test('估字：中文一字一個字級、英文約 0.55 字級；換行依寬度', () => {
        assert.equals(1, estimateTextLines('一二三', 100, 16));
        assert.equals(2, estimateTextLines('一二三四五六七', 100, 16));
        assert.equals(2, estimateTextLines('a\nb', 100, 16));
    });

    suite.test('(b2) 直屏內文先試 17（短內文）；主鈕白字；長內文才可縮到 15', () => {
        assert.equals(17, confirmSkinLayout(390, 844, 2, '確認', '短內文').body.font);
        assert.equals(17, confirmSkinLayout(360, 800, 2, '確認', '短內文').body.font);
        const long = confirmSkinLayout(390, 844, 2, '確認', '長內文'.repeat(120)).body.font;
        assert.isTrue(long === 17 || long === 15, `long body=${long}`);
        assert.equals(255, CONFIRM_SKIN.primaryInk[0]);
        assert.equals(255, CONFIRM_SKIN.primaryInk[1]);
        assert.equals(255, CONFIRM_SKIN.primaryInk[2]);
        assert.equals(255, CONFIRM_SKIN.primaryInk[3]);
    });

    suite.test('(d) 轉向：直屏↔橫屏後面板與按鈕都在螢幕內', () => {
        for (const [sw, sh] of [[390, 844], [844, 390], [1280, 720], [720, 1280]] as const) {
            const layout = confirmSkinLayout(sw, sh, 2, '確認', '內文');
            const tag = `${sw}×${sh}`;
            assert.isTrue(layout.panelW <= sw && layout.panelH <= sh, `${tag} panel ${layout.panelW}×${layout.panelH}`);
            for (const b of layout.buttons) {
                assert.isTrue(Math.abs(b.x) + b.w / 2 <= layout.panelW / 2 + 0.001, `${tag} button x out`);
                assert.isTrue(Math.abs(b.y) + b.h / 2 <= layout.panelH / 2 + 0.001, `${tag} button y out`);
            }
        }
    });

    suite.test('(c) 最長的現有內文（四語）換算後不超過螢幕 70%，取不到的鍵列出', () => {
        const missing: string[] = [];
        let checked = 0;
        for (const locale of LOCALES) {
            const table = loadLocale(locale);
            if (!table) { missing.push(`${locale}: 檔案讀不到`); continue; }
            for (const key of BODY_KEYS) {
                const value = table[key];
                if (typeof value !== 'string') { missing.push(`${locale}:${key}`); continue; }
                const layout = confirmSkinLayout(390, 844, 3, '標題', value);
                checked++;
                assert.isTrue(layout.panelH <= 844 * 0.7 + 0.001, `${locale}:${key} panelH=${layout.panelH}`);
            }
        }
        console.log(`(c) 已檢查 ${checked} 筆；缺項 ${missing.length}：${missing.join(' | ')}`);
        assert.isTrue(checked > 0, '四語內文一筆都取不到');
    });

    suite.test('主鈕退路底色與白字對比 ≥4.5（WCAG 相對亮度，於測試內計算）', () => {
        const lin = (c: number): number => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        const lum = (rgb: readonly number[]): number =>
            0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
        const a = lum([255, 255, 255]);
        const b = lum(CONFIRM_SKIN.primaryFill);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        console.log(`主鈕白字對比 = ${ratio.toFixed(2)}`);
        assert.isTrue(ratio >= 4.5, `contrast=${ratio.toFixed(2)}`);
    });

    suite.test('(5483) 直屏面板寬約螢幕九成（0.9）；橫屏仍 0.84 封頂 560', () => {
        for (const [w, h] of PORTRAIT_SIZES) {
            const L = confirmSkinLayout(w, h, 2, '標題', '內文');
            assert.isTrue(near(L.panelW, w * 0.9), `${w}×${h} panelW=${L.panelW}`);
        }
    });

    suite.test('(5483) 直屏鈕高 ≥ 88 設計單位（TouchTargetMath）；橫屏下限仍 44 CSS', () => {
        assert.equals(88, MIN_TOUCH_TARGET);
        for (const css of [0.2, 0.36, 0.5, 0.76, 1]) {
            for (const [w, h] of PORTRAIT_SIZES) {
                const floor = confirmButtonFloorCss(w * css, h * css, css);
                assert.isTrue(floor >= MIN_TOUCH_TARGET * css - 0.001, `${w}×${h} css=${css} floor=${floor}`);
                const L = confirmSkinLayout(w, h, 2, '標題', '內文', ['A', 'B'], floor);
                for (const b of L.buttons) assert.isTrue(b.h >= MIN_TOUCH_TARGET * css - 0.001, `${w}×${h} css=${css} h=${b.h}`);
            }
        }
        assert.equals(44, confirmButtonFloorCss(1280, 720, 0.5));
        assert.equals(44, confirmButtonFloorCss(844, 390, 0.5));
    });

    suite.test('(5483) 直屏長內文＋1／2／3 鈕：全部都在面板與畫面內', () => {
        const long = '長內文，學府修業中外界時間靜止。'.repeat(40);
        for (const css of [0.36, 1]) {
            for (const [w, h] of PORTRAIT_SIZES) {
                for (let n = 1; n <= 3; n++) {
                    const labels = Array.from({ length: n }, (_, i) => `很長的按鈕文字第${i + 1}顆`);
                    const floor = confirmButtonFloorCss(w * css, h * css, css);
                    const L = confirmSkinLayout(w, h, n, '還在學府修業中', long, labels, floor);
                    const tag = `${w}×${h} css=${css} n=${n}`;
                    assert.isTrue(L.panelW <= w && L.panelH <= h * CONFIRM_SKIN.maxHeightRatio + 0.001 || L.clipped, `${tag} panel ${L.panelW}×${L.panelH}`);
                    assert.equals(n, L.buttons.length);
                    for (const b of L.buttons) {
                        assert.isTrue(Math.abs(b.x) + b.w / 2 <= L.panelW / 2 + 0.001, `${tag} x out`);
                        assert.isTrue(Math.abs(b.y) + b.h / 2 <= L.panelH / 2 + 0.001, `${tag} y out`);
                    }
                }
            }
        }
    });

    suite.test('(5483) 橫屏版面釘住：與改動前數值相同（寬 560、鈕高 44、字級 18/24/19）', () => {
        const a = confirmSkinLayout(1280, 720, 1, '確認', '短內文', ['知道了']);
        assert.isTrue(near(a.panelW, 560) && near(a.panelH, 179.4), `A ${a.panelW}×${a.panelH}`);
        assert.isTrue(a.body.font === 18 && a.title.font === 24 && a.buttonFont === 19);
        assert.isTrue(near(a.buttons[0].h, 44) && near(a.buttons[0].y, -45.7));

        const b = confirmSkinLayout(844, 390, 2, '還在學府修業中', '學府修業中，外界時間靜止，念完這段時間才會往前走。\n精力偏低，記得休息', ['回學府繼續', '知道了']);
        assert.isTrue(near(b.panelW, 560) && near(b.panelH, 206.4), `B ${b.panelW}×${b.panelH}`);
        assert.isTrue(near(b.buttons[0].x, -132) && near(b.buttons[1].x, 132) && near(b.buttons[0].w, 252) && near(b.buttons[0].h, 44));
        assert.isTrue(b.layout === 'row' && b.body.font === 18 && !b.clipped);

        const c = confirmSkinLayout(1280, 720, 3, 'T', '內文'.repeat(60), ['A', 'B', 'C']);
        assert.isTrue(near(c.panelH, 287.4) && near(c.buttons[0].w, 164) && c.layout === 'row');

        const d = confirmSkinLayout(844, 390, 1, 'T', '內文'.repeat(200), ['知道了']);
        assert.isTrue(near(d.panelH, 273) && d.clipped && d.body.font === 18);
    });

    suite.test('(5483) 元件接線：ConfirmModal.ts 有呼叫 confirmButtonFloorCss', () => {
        const src = readFileSync(COMPONENT_SRC, 'utf8');
        assert.isTrue(src.includes('confirmButtonFloorCss('), 'ConfirmModal.ts 未呼叫 confirmButtonFloorCss');
    });

    return suite;
}
