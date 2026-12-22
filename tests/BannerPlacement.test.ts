/**
 * BannerPlacement — 戰場橫幅不蓋 HUD 保留區（PROG-2-10025）
 * 橫幅尺寸取實測值：提示條 800x112、招式名橫幅 760x96（設計解析度 1920x1080）。
 */
import { assert, TestSuite } from './TestRunner';
import { BATTLE_BANNER_LAYOUT } from '../assets/scripts/core/data/BattleBannerLayoutData';
import { bannerCenterOffset, bannerRatioRect, ratioRectsOverlap, reservedHits } from '../assets/scripts/core/systems/BannerPlacement';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^﻿/, ''));

/** 設計高度固定 1080、寬度隨螢幕比例變（fit-height）：1920＝16:9、1937＝1691x943、2339＝812x375 */
const DESIGN_H = 1080;
const VISIBLE_WIDTHS = [1920, 1937, 2339];
interface Box { l: number; t: number; r: number; b: number }
const boxesOverlap = (a: Box, b: Box): boolean => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

export function createBannerPlacementSuite(): TestSuite {
    const suite = new TestSuite('BannerPlacement (戰場橫幅避開 HUD 保留區)');

    const cases: Array<[string, number, number]> = [['1920x1080 橫向', 1920, 1080], ['480x270 橫向', 480, 270]];
    for (const [label, w, h] of cases) {
        // 480x270 是等比縮放：橫幅尺寸同比例縮小
        const k = w / 1920;
        suite.test(`${label}：提示條不壓任何保留區`, () => {
            const r = bannerRatioRect(BATTLE_BANNER_LAYOUT.toast, w, h, 800 * k, 112 * k);
            assert.equals(0, reservedHits(r, BATTLE_BANNER_LAYOUT.reserved).length);
        });
        suite.test(`${label}：招式名橫幅不壓任何保留區`, () => {
            const r = bannerRatioRect(BATTLE_BANNER_LAYOUT.skillBanner, w, h, 560 * k, 96 * k);
            assert.equals(0, reservedHits(r, BATTLE_BANNER_LAYOUT.reserved).length);
        });
        suite.test(`${label}：招式名中央橫幅的中心落在畫面正中（PROG-2-10459）`, () => {
            const c = bannerCenterOffset(BATTLE_BANNER_LAYOUT.skillBanner, w, h, 96 * k);
            assert.equals(0, c.x);
            assert.equals(0, c.y);
        });
    }

    for (const [label, w, h] of cases) {
        const k = w / 1920;
        suite.test(`${label}：敵軍行動中細帶不壓任何保留區（PROG-2-10564）`, () => {
            const r = bannerRatioRect(BATTLE_BANNER_LAYOUT.enemyThinking, w, h, 560 * k, 52 * k);
            assert.equals(0, reservedHits(r, BATTLE_BANNER_LAYOUT.reserved).length);
        });
        suite.test(`${label}：細帶與提示條上下錯開，不互蓋（PROG-2-10564）`, () => {
            const strip = bannerRatioRect(BATTLE_BANNER_LAYOUT.enemyThinking, w, h, 560 * k, 52 * k);
            const toast = bannerRatioRect(BATTLE_BANNER_LAYOUT.toast, w, h, 800 * k, 112 * k);
            assert.isFalse(ratioRectsOverlap(strip, toast));
        });
    }

    suite.test('保留區涵蓋季節・天氣標籤與軍勢／糧草列（PROG-2-10564）', () => {
        assert.isTrue('envChip' in BATTLE_BANNER_LAYOUT.reserved);
        assert.isTrue('resourceRow' in BATTLE_BANNER_LAYOUT.reserved);
    });

    suite.test('enemy-thinking-main.json 的 widget 與資料規則同值（單一出處，PROG-2-10564）', () => {
        const root = readJson('assets/resources/ui-spec/layouts/enemy-thinking-main.json').root;
        const rule = BATTLE_BANNER_LAYOUT.enemyThinking;
        assert.isTrue(Math.abs(root.widget.top - rule.insetRatio * DESIGN_H) <= 1);
        assert.equals(rule.xOffsetRatio * 1920, root.widget.hCenter);
    });

    // 以實際版面資料換算成設計像素，逐一比對：不同寬度下細帶、提示條都不蓋天氣標籤、頂列、軍勢／糧草列
    for (const vw of VISIBLE_WIDTHS) {
        const chip = readJson('assets/resources/data/battle-env-chip.json');
        const strip = readJson('assets/resources/ui-spec/layouts/enemy-thinking-main.json').root;
        const topBar = BATTLE_BANNER_LAYOUT.reserved.topBar;
        const row = BATTLE_BANNER_LAYOUT.reserved.resourceRow;
        const chipBox: Box = { l: vw - chip.right - chip.width, t: chip.top, r: vw - chip.right, b: chip.top + chip.height };
        const topBarBox: Box = { l: 0, t: 0, r: vw, b: topBar.height * DESIGN_H };
        const rowBox: Box = { l: vw / 2 - row.width * 1920 / 2, t: row.y * DESIGN_H, r: vw / 2 + row.width * 1920 / 2, b: (row.y + row.height) * DESIGN_H };
        const stripBox: Box = { l: vw / 2 + strip.widget.hCenter - strip.width / 2, t: strip.widget.top, r: vw / 2 + strip.widget.hCenter + strip.width / 2, b: strip.widget.top + strip.height };
        const tc = bannerCenterOffset(BATTLE_BANNER_LAYOUT.toast, vw, DESIGN_H, 112);
        const toastBox: Box = { l: vw / 2 + tc.x - 400, t: DESIGN_H / 2 - tc.y - 56, r: vw / 2 + tc.x + 400, b: DESIGN_H / 2 - tc.y + 56 };
        suite.test(`可視寬 ${vw}：細帶不蓋天氣標籤、頂列、軍勢／糧草列（PROG-2-10564）`, () => {
            assert.isFalse(boxesOverlap(stripBox, chipBox));
            assert.isFalse(boxesOverlap(stripBox, topBarBox));
            assert.isFalse(boxesOverlap(stripBox, rowBox));
        });
        suite.test(`可視寬 ${vw}：提示條不蓋天氣標籤、頂列、軍勢／糧草列、細帶（PROG-2-10564）`, () => {
            assert.isFalse(boxesOverlap(toastBox, chipBox));
            assert.isFalse(boxesOverlap(toastBox, topBarBox));
            assert.isFalse(boxesOverlap(toastBox, rowBox));
            assert.isFalse(boxesOverlap(toastBox, stripBox));
        });
        suite.test(`可視寬 ${vw}：重要提示貼在標題列與軍勢列下方，比一般提示條高（PROG-2-12691）`, () => {
            const ic = bannerCenterOffset(BATTLE_BANNER_LAYOUT.importantToast, vw, DESIGN_H, 112);
            const box: Box = { l: vw / 2 + ic.x - 400, t: DESIGN_H / 2 - ic.y - 56, r: vw / 2 + ic.x + 400, b: DESIGN_H / 2 - ic.y + 56 };
            assert.isFalse(boxesOverlap(box, topBarBox));
            assert.isFalse(boxesOverlap(box, rowBox));
            assert.isTrue(ic.y > tc.y);
        });
    }

    suite.test('錨點換算：貼頂時中心在容器上半，貼底時在下半', () => {
        assert.isTrue(bannerCenterOffset({ anchor: 'top', insetRatio: 0.1, xOffsetRatio: 0 }, 1000, 500, 50).y > 0);
        assert.isTrue(bannerCenterOffset({ anchor: 'bottom', insetRatio: 0.1, xOffsetRatio: 0 }, 1000, 500, 50).y < 0);
    });

    suite.test('壓到保留區時會回報名稱（檢查本身有效）', () => {
        const r = bannerRatioRect({ anchor: 'top', insetRatio: 0.17, xOffsetRatio: 0 }, 1920, 1080, 800, 112);
        assert.isTrue(reservedHits(r, BATTLE_BANNER_LAYOUT.reserved).includes('coachTab'));
    });

    return suite;
}
