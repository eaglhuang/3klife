/**
 * LifeStreetEventLayout — 街頭小事彈窗：直式與橫式都不超出畫布，寬度受畫布限制
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { streetPanelSize, STREET_PANEL_PAD } from '../assets/scripts/ui/life/LifeStreetEventLayout';

const PANEL_SRC = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos/LifeStreetEventPanel.ts'), 'utf-8');

export function createLifeStreetEventLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetEventLayout（街頭小事彈窗尺寸）');
    const canvases = [
        { w: 390, h: 844 },
        { w: 1080, h: 1920 },
        { w: 844, h: 390 },
        { w: 1920, h: 1080 },
    ];

    suite.test('彈窗寬高不超出畫布（扣掉留白），直式與橫式皆然', () => {
        for (const c of canvases) {
            const s = streetPanelSize(c.w, c.h);
            assert.isTrue(s.w <= c.w - STREET_PANEL_PAD * 2 + 1e-6, `${c.w}x${c.h} 寬超出`);
            assert.isTrue(s.h <= c.h - STREET_PANEL_PAD * 2 + 1e-6, `${c.w}x${c.h} 高超出`);
            assert.isTrue(s.w > 0 && s.h > 0, `${c.w}x${c.h} 寬高需為正`);
        }
    });

    suite.test('寬畫布維持設計上限 720×580；窄直式縮到畫布內', () => {
        assert.equals(720, streetPanelSize(1920, 1080).w);
        assert.equals(580, streetPanelSize(1920, 1080).h);
        assert.equals(390 - STREET_PANEL_PAD * 2, streetPanelSize(390, 844).w);
    });

    suite.test('接線守衛：彈窗依父節點尺寸定寬，說明與選項文字換行', () => {
        assert.isTrue(PANEL_SRC.indexOf('streetPanelSize(pui?.width ?? PANEL_W, pui?.height ?? PANEL_H)') >= 0, '依父節點尺寸');
        assert.isTrue(PANEL_SRC.indexOf('for (const lb of [this.lineLb, this.replyLb, this.hintLb]) lb.enableWrapText = true;') >= 0, '說明文字換行');
        assert.isTrue(PANEL_SRC.indexOf('lb.enableWrapText = true;\n            this.choiceLbs.push(lb);') >= 0, '選項文字換行');
    });

    return suite;
}
