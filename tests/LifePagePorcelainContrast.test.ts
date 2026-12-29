/**
 * LifePagePorcelainContrast — 生活圈子頁（LifePageBase 底）改成大廳藍白玉石後，每個字色對底色 WCAG 對比 ≥ 4.5（issue 5476）
 * 做法：用 WCAG 相對亮度公式算 LifePageBase 匯出的色常數；字色 × 底色（頁面實際會疊的組合）全部要 ≥ 4.5。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    C_BG, C_CARD, C_PAPER, C_PICK, C_EDGE, C_TEXT, C_SUB, C_TITLE, C_INK, C_MAIN_BTN, C_MAIN_INK, C_MAIN_RIM, C_MAIN_FACE_MID, C_SUB_BTN,
} from '../assets/scripts/ui/life/cocos/LifePageBase';

type Rgb = { r: number; g: number; b: number };

function channel(v: number): number {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG 2.x 相對亮度 */
export function relLuminance(c: Rgb): number {
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** WCAG 對比比值 (L1+0.05)/(L2+0.05)，L1 為較亮者 */
export function contrastRatio(a: Rgb, b: Rgb): number {
    const la = relLuminance(a);
    const lb = relLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const MIN_CONTRAST = 4.5;

export function createLifePagePorcelainContrastSuite(): TestSuite {
    const suite = new TestSuite('LifePagePorcelainContrast (生活圈子頁白瓷底字色對比 ≥ 4.5，issue 5476)');

    suite.test('底色是淺色（相對亮度 > 0.7），不再是深褐', () => {
        assert.isTrue(relLuminance(C_BG) > 0.7, `C_BG 相對亮度 ${relLuminance(C_BG).toFixed(3)} 太暗`);
    });

    const texts: Array<[string, Rgb]> = [['C_INK', C_INK], ['C_TEXT', C_TEXT], ['C_SUB', C_SUB], ['C_TITLE', C_TITLE]];
    const surfaces: Array<[string, Rgb]> = [['C_BG', C_BG], ['C_CARD', C_CARD], ['C_PAPER', C_PAPER], ['C_PICK', C_PICK]];
    for (const [tn, tc] of texts) {
        for (const [sn, sc] of surfaces) {
            suite.test(`${tn} 疊在 ${sn} 上 ≥ 4.5`, () => {
                const ratio = contrastRatio(tc, sc);
                assert.isTrue(ratio >= MIN_CONTRAST, `${tn} on ${sn} = ${ratio.toFixed(2)}`);
            });
        }
    }

    suite.test('C_EDGE 當字（回覆、對話框註記）疊在 C_BG、C_PAPER 上 ≥ 4.5', () => {
        assert.isTrue(contrastRatio(C_EDGE, C_BG) >= MIN_CONTRAST, `C_EDGE on C_BG = ${contrastRatio(C_EDGE, C_BG).toFixed(2)}`);
        assert.isTrue(contrastRatio(C_EDGE, C_PAPER) >= MIN_CONTRAST, `C_EDGE on C_PAPER = ${contrastRatio(C_EDGE, C_PAPER).toFixed(2)}`);
    });

    suite.test('主按鈕字（大廳主按鈕同色）疊在主按鈕底 ≥ 4.5', () => {
        const ratio = contrastRatio(C_MAIN_INK, C_MAIN_BTN);
        assert.isTrue(ratio >= MIN_CONTRAST, `C_MAIN_INK on C_MAIN_BTN = ${ratio.toFixed(2)}`);
    });

    suite.test('次按鈕字疊在次按鈕底 ≥ 4.5', () => {
        const ratio = contrastRatio(C_INK, C_SUB_BTN);
        assert.isTrue(ratio >= MIN_CONTRAST, `C_INK on C_SUB_BTN = ${ratio.toFixed(2)}`);
    });

    suite.test('LifePageBase 底板用 MaterialPlate porcelain（kind panel），材質 id 取 LOBBY_MATERIAL', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifePageBase.ts'), 'utf8');
        assert.isTrue(/MaterialPlate\.attach\(bg,\s*\{\s*kind:\s*'panel'/.test(src), '底板缺 MaterialPlate.attach(bg, { kind: \'panel\' ... })');
        assert.isTrue(/import \{[^}]*LOBBY_MATERIAL[^}]*\} from '\.\.\/\.\.\/core\/LobbyMaterialSkin'/.test(src), '缺 LOBBY_MATERIAL 匯入');
    });

    suite.test('LifePageBase 主鈕照搬大廳：MaterialPlate kind main（porcelain 釉面＋描邊），缺圖時退回 C_MAIN_BTN 純色', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifePageBase.ts'), 'utf8');
        assert.isTrue(/MaterialPlate\.attach\(btn,\s*\{\s*kind:\s*'main',\s*material:\s*LOBBY_MATERIAL/.test(src), '主鈕缺 MaterialPlate.attach(btn, { kind: \'main\', material: LOBBY_MATERIAL })');
    });

    suite.test('LifeProfilePage 底板不再 setBoxColor(lifeMist)（貼圖載入後蓋住，無作用）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProfilePage.ts'), 'utf8');
        assert.isTrue(!/setBoxColor\(this\.root\.getChildByName\('Bg'\)!,\s*color\('lifeMist'\)\)/.test(src), 'LifeProfilePage 仍在畫 lifeMist 淺霧底');
    });

    suite.test('LifeProfilePage 字不用 lifeGrayDeep（白瓷底對比 < 4.5）與彩色 accent 當字', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProfilePage.ts'), 'utf8');
        assert.isTrue(!/'lifeGrayDeep'/.test(src), '仍有 lifeGrayDeep 當字色');
        assert.isTrue(!/Title`, this\.zh\(titleKey\)[^;]*color\(accent\)\)/.test(src), '區塊標題仍用 accent 彩色當字');
    });

    suite.test('人物檔案深字 C_INK 對白卡 #ffffff ≥ 4.5、對淺底 C_BG ≥ 4.5', () => {
        assert.isTrue(contrastRatio(C_INK, { r: 255, g: 255, b: 255 }) >= MIN_CONTRAST, 'C_INK on white');
        assert.isTrue(contrastRatio(C_INK, C_BG) >= MIN_CONTRAST, 'C_INK on C_BG');
    });

    suite.test('主鈕照搬大廳後：字對描邊 #0F4256 ≥ 3、字對面中段 #3e91ac ≥ 3（採用）', () => {
        const rim = contrastRatio(C_MAIN_INK, C_MAIN_RIM);
        const mid = contrastRatio(C_MAIN_INK, C_MAIN_FACE_MID);
        assert.isTrue(rim >= 3 && mid >= 3, `rim ${rim.toFixed(2)} mid ${mid.toFixed(2)}`);
    });

    suite.test('LifeProfilePage 主膠囊鈕（primary）不再用青綠 lifeTeal 底，底色取 C_MAIN_BTN（缺圖退路）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProfilePage.ts'), 'utf8');
        const block = src.slice(src.indexOf('private pill('), src.indexOf('private whyArrow('));
        assert.isTrue(/color\(primary \? 'lifeTeal'/.test(block) === false, 'primary 膠囊仍用 lifeTeal 底');
        assert.isTrue(/primary \? C_MAIN_BTN : /.test(block), 'primary 膠囊底色未取 C_MAIN_BTN');
    });

    suite.test('LifeProfilePage 主膠囊字色 C_MAIN_INK，字照大廳主鈕加描邊／陰影（共用 LifePageBase 同一段）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProfilePage.ts'), 'utf8');
        const block = src.slice(src.indexOf('private pill('), src.indexOf('private whyArrow('));
        assert.isTrue(/primary \? C_MAIN_INK : /.test(block), 'primary 膠囊字色未取 C_MAIN_INK');
        assert.isTrue(/if \(primary\) engraveMainLabel\(lb\);/.test(block), 'primary 膠囊字未呼叫共用的 engraveMainLabel');
        assert.isTrue(/import \{[^}]*engraveMainLabel[^}]*\} from '\.\/LifePageBase'/.test(src), 'LifeProfilePage 缺 engraveMainLabel 匯入');
    });

    suite.test('LifeProfilePage 主膠囊套 MaterialPlate kind main（LOBBY_MATERIAL），且在掛觸控之後換皮', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProfilePage.ts'), 'utf8');
        const block = src.slice(src.indexOf('private pill('), src.indexOf('private whyArrow('));
        assert.isTrue(/import \{[^}]*LOBBY_MATERIAL[^}]*\} from '\.\.\/\.\.\/core\/LobbyMaterialSkin'/.test(src), 'LifeProfilePage 缺 LOBBY_MATERIAL 匯入');
        const touch = block.indexOf('btn.on(Node.EventType.TOUCH_END, onTap)');
        const plate = block.indexOf("MaterialPlate.attach(btn, { kind: 'main', material: LOBBY_MATERIAL })");
        assert.isTrue(touch >= 0 && plate > touch, 'pill 缺 MaterialPlate kind main，或換皮早於掛觸控');
    });

    suite.test('LifePageBase 主鈕字描邊／陰影抽成 engraveMainLabel，主鈕照用；次鈕不加', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifePageBase.ts'), 'utf8');
        const helper = src.slice(src.indexOf('export function engraveMainLabel('), src.indexOf('export abstract class LifePageBase'));
        assert.isTrue(/lb\.enableOutline = true[^}]*lb\.outlineColor = C_MAIN_RIM[^}]*lb\.outlineWidth = 3[^}]*lb\.enableShadow = true[^}]*lb\.shadowColor = C_MAIN_RIM[^}]*lb\.shadowOffset = new Vec2\(0, 2\)/.test(helper), 'engraveMainLabel 缺大廳描邊／陰影設定');
        const block = src.slice(src.indexOf('protected button('), src.indexOf('/** 最小字級'));
        assert.isTrue(/if \(primary\) engraveMainLabel\(lb\);/.test(block), 'button 主鈕未呼叫 engraveMainLabel');
    });

    return suite;
}
