/**
 * UnitStatusSymbolLegible — 頭頂狀態圖示螢幕可讀性（PROG-2-12500）
 * 遠排只畫色塊符號 ≥12 CSS px；近排（世界縮放 ≥0.5）畫文字 ≥24 CSS px；控場優先序暈＞定＞緩。
 */
import {
  STATUS_DISC_DESIGN_PX,
  STATUS_GLYPH_MIN_SCREEN_PX,
  STATUS_NEAR_WORLD_SCALE,
  STATUS_SYMBOL_MIN_SCREEN_PX,
  compareStatusIcons,
  computeUnitStatusIcons,
  emptyStatusContext,
  isNearStatusRow,
  statusCompensation,
  STATUS_ICON_GAP,
  statusBadgeLocalRect,
  statusDiscLayers,
  statusDiscScreenPx,
  statusGlyphFontSize,
  statusGlyphLocalRect,
  statusRectsOverlap,
  statusSlotCenterX,
  type StatusIconEntry,
  type StatusLocalRect,
} from '../assets/scripts/battle/shared/UnitStatusIcons';
import { StatusEffect } from '../assets/scripts/shared/CommonEnums';
import { TestSuite, assert } from './TestRunner';

const UNIT = { attackBonus: 0, maxHpBonus: 0, shield: 0, morale: 0, moraleTurns: 0 };
/** 螢幕倍率掃描：遠（縮小）到近（放大） */
const SCREEN_SCALES = [0.05, 0.1, 0.2, 0.27, 0.4, 0.6, 0.9, 1.4];

export function createUnitStatusSymbolLegibleSuite(): TestSuite {
  const suite = new TestSuite('UnitStatusSymbolLegible (頭頂圖示螢幕可讀性)');

  suite.test('遠排（世界縮放 <0.5）只畫符號，符號螢幕寬 ≥12 px', () => {
    for (const s of SCREEN_SCALES) {
      if (isNearStatusRow(s)) continue;
      const px = statusDiscScreenPx(s, false);
      assert.isTrue(px >= STATUS_SYMBOL_MIN_SCREEN_PX - 1e-9, `scale=${s} px=${px}`);
    }
  });

  suite.test('近排（世界縮放 ≥0.5）文字字級螢幕 ≥24 px', () => {
    for (const s of SCREEN_SCALES) {
      if (!isNearStatusRow(s)) continue;
      const glyphPx = statusGlyphFontSize() * s * statusCompensation(s, true);
      assert.isTrue(glyphPx >= STATUS_GLYPH_MIN_SCREEN_PX - 1e-9, `scale=${s} glyph=${glyphPx}`);
    }
  });

  suite.test('近排門檻以世界縮放 0.5 切分', () => {
    assert.isTrue(isNearStatusRow(STATUS_NEAR_WORLD_SCALE));
    assert.isTrue(!isNearStatusRow(STATUS_NEAR_WORLD_SCALE - 0.01));
  });

  suite.test('補償只放大不縮小（最小 1）；畫面夠大時維持 1', () => {
    assert.equals(statusCompensation(100, false), 1);
    assert.equals(statusCompensation(100, true), 1);
    assert.isTrue(statusCompensation(0.05, false) > 1);
  });

  suite.test('符號盤直徑設計值為 48（與 ICON_SIZE 一致）', () => {
    assert.equals(STATUS_DISC_DESIGN_PX, 48);
  });

  suite.test('控場優先序：暈 > 定 > 緩 > 其他減益 > 增益', () => {
    const e = (kind: StatusIconEntry['kind'], isDebuff: boolean): StatusIconEntry => ({ kind, glyph: '', isDebuff, turns: 1, stacks: null });
    const list = [e('attack-up', false), e('poison', true), e('slow', true), e('rooted', true), e('stun', true)];
    list.sort(compareStatusIcons);
    assert.equals(list.map((i) => i.kind).join(','), 'stun,rooted,slow,poison,attack-up');
  });

  suite.test('超過 3 個只顯示 3 個，其餘為 +N（控場先留）', () => {
    const ctx = emptyStatusContext();
    ctx.effects = [
      { effect: StatusEffect.Fear, remainingTurns: 2 },
      { effect: StatusEffect.Slow, remainingTurns: 2 },
      { effect: StatusEffect.Stun, remainingTurns: 2 },
      { effect: StatusEffect.Rooted, remainingTurns: 2 },
    ];
    const list = computeUnitStatusIcons(UNIT, ctx);
    assert.equals(list.icons.length, 3);
    assert.equals(list.icons.map((i) => i.kind).join(','), 'stun,rooted,slow');
    assert.equals(list.overflowText, '+1');
  });

  /** 把圖示中心相對座標的矩形平移到第 index 格（名牌座標，startX=0） */
  const onSlot = (r: StatusLocalRect, index: number): StatusLocalRect => ({ ...r, x: r.x + statusSlotCenterX(index) });

  suite.test('相鄰字外框不重疊，且間距 ≥18（字不黏成一串）', () => {
    assert.isTrue(STATUS_ICON_GAP >= 18, `gap=${STATUS_ICON_GAP}`);
    for (let i = 0; i < 2; i++) {
      const a = onSlot(statusGlyphLocalRect(), i);
      const b = onSlot(statusGlyphLocalRect(), i + 1);
      assert.isTrue(!statusRectsOverlap(a, b), `slot ${i} / ${i + 1} overlap`);
      assert.isTrue(b.x - (a.x + a.w) >= 18 - 1e-9, `slot ${i} gap=${b.x - (a.x + a.w)}`);
    }
  });

  suite.test('回合數與層數的框不與任何字的框重疊（含相鄰格）', () => {
    for (const which of ['turns', 'stack'] as const) {
      const badge = statusBadgeLocalRect(which);
      for (let i = 0; i < 3; i++) {
        const own = onSlot(badge, i);
        for (let j = 0; j < 3; j++) {
          assert.isTrue(!statusRectsOverlap(own, onSlot(statusGlyphLocalRect(), j)), `${which} on ${i} overlaps glyph ${j}`);
        }
      }
    }
  });

  suite.test('缺圖集 disc 時有 Graphics 底盤；載到後只留圖集那層（恰好一層）', () => {
    const missing = statusDiscLayers(false);
    assert.isTrue(missing.fallback, 'fallback should show when atlas disc missing');
    assert.isTrue(!missing.atlas);
    const ready = statusDiscLayers(true);
    assert.isTrue(ready.atlas, 'atlas should show when loaded');
    assert.isTrue(!ready.fallback, 'no double layer once atlas loaded');
  });

  return suite;
}
