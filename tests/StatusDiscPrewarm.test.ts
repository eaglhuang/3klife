/**
 * StatusDiscPrewarm.test.ts — 狀態圓盤圖集戰前預熱開關（STATUS_DISC_PREWARM，預設關）。
 * 鎖住：開關預設 false；關時 prewarmTroopSpines 不載圖集（行為同改前）；開時才把圖集載入併入戰前預載。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const root = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createStatusDiscPrewarmSuite(): TestSuite {
    const suite = new TestSuite('StatusDiscPrewarm (狀態圓盤圖集戰前預熱)');
    const BAR = 'assets/scripts/battle/views/UnitStatusIconBar.ts';
    const RENDERER = 'assets/scripts/battle/views/UnitRenderer.ts';

    suite.test('STATUS_DISC_PREWARM 預設為 false', () => {
        const src = read(BAR);
        assert.isTrue(/export const STATUS_DISC_PREWARM = false;/.test(src), '開關要預設 false');
        assert.isTrue(!/export const STATUS_DISC_PREWARM = true;/.test(src), '不可預設開');
    });

    suite.test('UnitRenderer 讀取開關，且關閉時不加入圖集載入', () => {
        const src = read(RENDERER);
        assert.isTrue(src.includes('STATUS_DISC_PREWARM } from "./UnitStatusIconBar"'), '要 import 開關');
        assert.isTrue(src.includes('loadBadgeAtlasFrames } from "../../ui/shared/TroopTypeBadge"'), '要 import 圖集載入');
        assert.isTrue(src.includes('if (STATUS_DISC_PREWARM) warm.push(loadBadgeAtlasFrames());'), '開關開時才併入預載');
    });

    suite.test('prewarmTroopSpines 仍保留原本的 Spine／placeholder 預載（開關關時行為不變）', () => {
        const src = read(RENDERER);
        const start = src.indexOf('public prewarmTroopSpines(');
        assert.isTrue(start >= 0, '要找到 prewarmTroopSpines');
        const body = src.slice(start, start + 800);
        assert.isTrue(body.includes('this.placeholders.preload()'), 'placeholder 預載保留');
        assert.isTrue(body.includes('this.spineUnits.preload('), 'Spine 預載保留');
        assert.isTrue(body.includes('return Promise.all(warm).then(() => undefined);'), '回傳型別與逾時行為不變');
    });

    suite.test('圖集退路（Graphics 圓盤）未被移除', () => {
        const src = read(BAR);
        assert.isTrue(src.includes('fallbackNode.active = false;'), '圖集載到才隱藏退路');
    });

    return suite;
}
