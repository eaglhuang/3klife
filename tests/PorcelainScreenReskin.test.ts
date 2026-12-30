/**
 * PorcelainScreenReskin — 深色 skin 頁（白名單 screenId）在節點建好後統一換白瓷皮（issue 5484）
 * 鎖住：白名單只比 screenId、榮譽牆共用的其他 screen 不受影響、顏色分類、黃字換大廳深字色、對比 ≥ 4.5、掛點在 UIScreenPreviewHost。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    PORCELAIN_RESKIN_SCREENS, RESKIN_MATERIAL, isPorcelainReskinScreen, reskinButtonKind, reskinColorRole, isReskinBackdropName, reskinLabelInk, MaterialSpec,
} from '../assets/scripts/ui/core/MaterialPlateLogic';

type Rgb = { r: number; g: number; b: number };

function hex(h: string): Rgb {
    const n = parseInt(h.replace('#', ''), 16);
    return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

function channel(v: number): number {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relLuminance(c: Rgb): number {
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
    const la = relLuminance(a);
    const lb = relLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const WHITELIST = [
    'job-change-screen', 'spirit-codex-screen', 'mercenary-panel-screen', 'oath-hall-screen',
    'relation-graph-screen', 'wish-altar-screen', 'honor-wall-panel-screen',
];
/** 與榮譽牆共用 nurture-flow-default 的其他 screen：不可受影響 */
const NURTURE_SHARED_OTHERS = ['academy-enroll-screen', 'general-version-gallery-screen', 'mentor-card-detail-screen', 'nurture-flow-screen'];

function readKitPorcelainInk(): string {
    const file = path.join(process.cwd(), 'assets/resources/ui-spec/skins/premium-kit-default.json');
    const kit = JSON.parse(fs.readFileSync(file, 'utf8'));
    return kit.kit.materials.porcelain.inks.panel.color as string;
}

export function createPorcelainScreenReskinSuite(): TestSuite {
    const suite = new TestSuite('PorcelainScreenReskin (深色 skin 頁白瓷換皮，issue 5484)');

    suite.test('白名單恰為七個 screenId（通行證不在內）', () => {
        assert.equals(PORCELAIN_RESKIN_SCREENS.size, WHITELIST.length, `白名單數量 ${PORCELAIN_RESKIN_SCREENS.size}`);
        for (const id of WHITELIST) assert.isTrue(isPorcelainReskinScreen(id), `${id} 應在白名單`);
        assert.isFalse(isPorcelainReskinScreen('season-pass-screen'), '通行證不做');
    });

    for (const id of NURTURE_SHARED_OTHERS) {
        suite.test(`榮譽牆共用的 ${id} 不在白名單（只比 screenId，不動共用 skin）`, () => {
            assert.isFalse(isPorcelainReskinScreen(id), `${id} 不可受影響`);
        });
    }

    suite.test('比對是 screenId 全字相等，不做子字串或前綴比對', () => {
        assert.isFalse(isPorcelainReskinScreen('honor-wall'), '不可前綴比對');
        assert.isFalse(isPorcelainReskinScreen('job-change-screen-2'), '不可子字串比對');
        assert.isFalse(isPorcelainReskinScreen(''), '空字串');
    });

    suite.test('換皮材質一律明確指定 porcelain（傭兵頁 scope 是 titan）', () => {
        assert.equals(RESKIN_MATERIAL, 'porcelain');
    });

    suite.test('顏色分類：黑底、紅鈕、黃字；白與深字不屬於任一類', () => {
        assert.equals(reskinColorRole(hex('#0A0A0A')), 'dark');
        assert.equals(reskinColorRole(hex('#B22222')), 'red');
        assert.equals(reskinColorRole(hex('#FFE088')), 'gold');
        assert.equals(reskinColorRole(hex('#FFFFFF')), null);
        assert.equals(reskinColorRole(hex('#17445A')), null);
    });

    suite.test('紅鈕依節點名分：關閉／取消／返回為 sub，其餘為 main', () => {
        assert.equals(reskinButtonKind('btn-close'), 'sub');
        assert.equals(reskinButtonKind('CancelButton'), 'sub');
        assert.equals(reskinButtonKind('back'), 'sub');
        assert.equals(reskinButtonKind('confirm'), 'main');
        assert.equals(reskinButtonKind('job-change-submit'), 'main');
    });

    suite.test('黃字換成 porcelain panel 的現成深字色（kit token，不自訂色）', () => {
        const ink = readKitPorcelainInk();
        assert.equals(ink.toUpperCase(), '#17445A');
    });

    suite.test('深字色疊在白瓷底（#FFFFFF 與 #FFFAF0）對比 ≥ 4.5', () => {
        const ink = hex(readKitPorcelainInk());
        for (const surface of ['#FFFFFF', '#FFFAF0']) {
            const ratio = contrastRatio(ink, hex(surface));
            assert.isTrue(ratio >= 4.5, `ink on ${surface} = ${ratio.toFixed(2)}`);
        }
    });

    suite.test('掛點：UIScreenPreviewHost.showScreen 在 buildScreen 之後以 screenId 呼叫換皮', () => {
        const src = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/components/UIScreenPreviewHost.ts'), 'utf8');
        const build = src.indexOf('await this.buildScreen(layout, skin, i18n, tokens);');
        const dress = src.indexOf('dressPorcelainReskin(screenId');
        assert.isTrue(build >= 0, '找不到 buildScreen 呼叫');
        assert.isTrue(dress > build, `換皮呼叫應在 buildScreen 之後（build=${build}, dress=${dress}）`);
    });

    suite.test('動態列表項：子節點加入時補掛（CHILD_ADDED），同一容器只掛一次監聽', () => {
        const src = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/core/LobbyMaterialSkin.ts'), 'utf8');
        assert.isTrue(src.includes('Node.EventType.CHILD_ADDED'), '缺少 CHILD_ADDED 監聽');
        assert.isTrue(src.includes('if (reskinWatched.has(node)) return;'), '同一節點重複掛監聽');
        assert.isTrue(src.includes('!node.getComponent(MaterialPlate)'), '已掛底板不重掛');
    });

    suite.test('全螢幕遮罩（CodexBackdrop 等）不換白瓷；卡片與按鈕仍換', () => {
        assert.isTrue(isReskinBackdropName('CodexBackdrop'), 'backdrop 應排除');
        assert.isTrue(isReskinBackdropName('OverlayMask'), 'mask/overlay 應排除');
        assert.isFalse(isReskinBackdropName('CodexCard'), '卡片要換');
        assert.isFalse(isReskinBackdropName('BtnSpiritDetail0'), '按鈕要換');
    });

    suite.test('紅色底在按鈕子節點時換到父按鈕；列表重繪每 0.5 秒重掛（寫回黃字會被蓋回）', () => {
        const logic = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/core/LobbyMaterialSkin.ts'), 'utf8');
        assert.isTrue(logic.includes('node.parent?.getComponent(Button)'), '子節點紅底要換到父按鈕');
        const host = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/components/UIScreenPreviewHost.ts'), 'utf8');
        assert.isTrue(host.includes('protected update(dt: number)'), '缺少 update 週期重掛');
        assert.isTrue(host.includes('reskinTickStep('), '重掛節流應走 reskinTickStep（間隔 0.5 秒見 PorcelainReskinTick）');
    });

    suite.test('黃字依最近底板換字色：按鈕板用該 kind 的 ink，panel 板用 panel ink，暗幕（無板）保留原色', () => {
        const kit = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/ui-spec/skins/premium-kit-default.json'), 'utf8'));
        const spec = kit.kit.materials.porcelain as MaterialSpec;
        assert.equals(reskinLabelInk('panel', spec), '#17445A', 'panel 板字色');
        assert.equals(reskinLabelInk('main', spec), '#FFFAF0', 'main 板字色');
        assert.equals(reskinLabelInk('sub', spec), '#17445A', 'sub 板字色');
        assert.equals(reskinLabelInk(null, spec), null, '暗幕上保留原色');
    });

    suite.test('main 板上的字（#FFFAF0）對深色面對比 ≥ 4.5（面色以 shadow 色近似）', () => {
        const ratio = contrastRatio(hex('#FFFAF0'), hex('#0F4256'));
        assert.isTrue(ratio >= 4.5, `main ink on main face(shadow proxy) = ${ratio.toFixed(2)}`);
    });

    return suite;
}
