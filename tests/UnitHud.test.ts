/**
 * UnitHud.test.ts — 部隊頭頂 HUD 單行版（PROG-2-10266）
 * 鎖住：① 畫面比例（橫式 1 倍、直式等比縮、夾範圍）；② 兵種剪影都在同一張徽章底圖且與單字表一一對應；
 * ③ 底圖尺寸與格位一致；④ HUD 掛在最底的 UnitHudRoot（特效在上），舊雙排徽章與實驗開關已移除。
 * Unity 對照：Canvas Scaler 以較短邊比例縮放，HUD 為獨立 Sub-Canvas 排在特效之下。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { hudScaleFor, terrainTagBoostFor, terrainTagCenterX, UNIT_HUD_BASE_SCALE, UNIT_HUD_W, UNIT_HUD_ROW_H, UNIT_HP_BAR_Y, UNIT_TERRAIN_TAG_FONT, UNIT_TERRAIN_TAG_MIN_PX, UNIT_TERRAIN_TAG_W } from '../assets/scripts/battle/shared/UnitHudLayout';
import { compensateIvory } from '../assets/scripts/battle/views/UnitHpBarSprites';
import { BADGE_ATLAS_ICON_CELLS, BADGE_ATLAS_SOLID_RECT } from '../assets/scripts/ui/shared/TroopTypeBadge';
import { TROOP_TYPE_GLYPH } from '../assets/scripts/shared/TallyCardContract';

const root = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createUnitHudSuite(): TestSuite {
    const suite = new TestSuite('UnitHud (部隊頭頂 HUD 單行版 PROG-2-10266)');

    suite.test('敵方地形小標（PROG-2-10839）：1920 級視窗不放大；812x375（縮放約 0.347）字高補到 ≥9.5px，左緣貼數字列不蓋名牌', () => {
        // 1920x1080 原尺寸：字高 18×0.7×1 = 12.6px，不放大
        assert.equals(1, terrainTagBoostFor(1));
        assert.equals(1, terrainTagBoostFor(0.9));
        // 812x375：縮放 0.347，原字高約 4.4px；補到下限
        const boost = terrainTagBoostFor(375 / 1080);
        assert.isTrue(boost > 1 && boost <= 3, `boost=${boost}`);
        const px = UNIT_TERRAIN_TAG_FONT * boost * UNIT_HUD_BASE_SCALE * (375 / 1080);
        assert.isTrue(px >= UNIT_TERRAIN_TAG_MIN_PX - 1e-6, `px=${px}`);
        // 左緣仍在數字列（x 最大 52）右側，放大只往右長
        const leftEdge = terrainTagCenterX(boost) - (UNIT_TERRAIN_TAG_W * boost) / 2;
        assert.isTrue(leftEdge >= UNIT_HUD_W / 2 + 4 - 1e-6, `leftEdge=${leftEdge}`);
        // 極端小視窗夾上限
        assert.equals(3, terrainTagBoostFor(0.01));
        // 無效縮放回到 1 倍
        assert.equals(1, terrainTagBoostFor(0));
    });

    suite.test('畫面比例：1920x1080 為基準 0.7；直式 1080x1920 等比縮但不低於 0.7 倍；超大畫面夾 1.2 倍', () => {
        assert.equals(UNIT_HUD_BASE_SCALE, hudScaleFor(1920, 1080));
        assert.equals(UNIT_HUD_BASE_SCALE * 0.7, hudScaleFor(1080, 1920));
        assert.equals(UNIT_HUD_BASE_SCALE * 1.2, hudScaleFor(3840, 2160));
        assert.equals(UNIT_HUD_BASE_SCALE, hudScaleFor(0, 0));
    });

    suite.test('HUD 面積約為舊雙排徽章（180x88 名牌座標）的 40% 以下', () => {
        const oldArea = 180 * 88;
        assert.isTrue(UNIT_HUD_W * UNIT_HUD_ROW_H <= oldArea * 0.4, `新面積 ${UNIT_HUD_W * UNIT_HUD_ROW_H}`);
        assert.isTrue(UNIT_HP_BAR_Y < 0, '血條在數字列下方');
    });

    suite.test('兵種剪影格位涵蓋所有單字兵種，格位不重複且不佔底框／圓章格', () => {
        const keys = Object.keys(TROOP_TYPE_GLYPH).sort();
        assert.equals(keys.join(','), Object.keys(BADGE_ATLAS_ICON_CELLS).sort().join(','));
        const seen = new Set<string>(['0,0', '1,0']);
        for (const [k, [c, r]] of Object.entries(BADGE_ATLAS_ICON_CELLS)) {
            assert.isTrue(c >= 0 && c < 5 && r >= 0 && r < 3, `${k} 超出 5x3 格`);
            assert.isFalse(seen.has(`${c},${r}`), `${k} 格位重複`);
            seen.add(`${c},${r}`);
        }
    });

    suite.test('徽章底圖為 400x240（5x3 格，每格 80）', () => {
        const buf = fs.readFileSync(path.join(root, 'assets/resources/sprites/battle/battle_badge_atlas.png'));
        assert.equals(400, buf.readUInt32BE(16));
        assert.equals(240, buf.readUInt32BE(20));
    });

    suite.test('UnitRenderer：HUD 掛在 UnitHudRoot（索引 0），舊雙排徽章與實驗開關已移除', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(src.includes('UnitHudRoot') && src.includes('setSiblingIndex(0)'), '缺 UnitHudRoot');
        assert.isTrue(src.includes('buildUnitHud(') && src.includes('hudScaleFor('), '缺單行 HUD 或畫面比例');
        assert.isFalse(src.includes('__hudMode'), '實驗開關未移除');
        assert.isFalse(src.includes('addBadgeBgSprite'), '舊雙排底框未移除');
    });

    suite.test('血條改精靈（PROG-2-10274）：掛在 bg 代理下與圓章同圖合批，UnitRenderer 不再用 Graphics 畫單位血條', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(src.includes('new UnitHpBarSprites(labelNode, badge.bgParent)'));
        assert.isFalse(src.includes('buildUnitHpBar') || src.includes('hpBarDrawn'), '舊 Graphics 血條已移除');
        const bar = read('assets/scripts/battle/views/UnitHpBarSprites.ts');
        assert.isFalse(bar.includes('addComponent(Graphics)') || /import {[^}]*Graphics/.test(bar), '血條不可再用 Graphics（會斷合批）');
    });

    suite.test('實心色塊在象牙色剪影內（醫兵十字）且周圍留 2 像素；象牙補償不超 255 並保留 alpha', () => {
        const [x, y, w, h] = BADGE_ATLAS_SOLID_RECT;
        const [mx, my] = BADGE_ATLAS_ICON_CELLS.medic;
        assert.isTrue(x - 2 >= mx * 80 && x + w + 2 <= (mx + 1) * 80 && y - 2 >= my * 80 && y + h + 2 <= (my + 1) * 80, '色塊含 2 像素邊距在醫兵格內');
        const c = compensateIvory({ r: 70, g: 150, b: 255, a: 200 } as never);
        assert.equals(255, c.b);
        assert.equals(200, c.a);
        assert.isTrue(c.r > 70 && c.g > 150, '補償後比原色亮');
    });

    suite.test('狀態圖示合批（PROG-2-10274）：圓底走圖集圓章在 bg 層、字走 BITMAP 在 text 層；UnitRenderer 傳入兩個圖層', () => {
        const bar = read('assets/scripts/battle/views/UnitStatusIconBar.ts');
        assert.isTrue(bar.includes('frames.disc') && bar.includes('Label.CacheMode.BITMAP'));
        assert.isTrue(bar.includes('this.layers.bg') && bar.includes('this.layers.text'));
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(src.includes('{ bg: badge.bgParent, text: badge.textParent }'));
    });

    return suite;
}
