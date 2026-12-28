import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
  BIGHEAD_VIEW_PREF_KEY,
  BIGHEAD_VIEW_BUTTON,
  BIGHEAD_VIEW_SWITCH,
  bigHeadViewEnabled,
  isQaBattleSearch,
  initialBattleViewMode,
  loadBigHeadViewPref,
  parseBattleViewPref,
  saveBigHeadViewPref,
  toggleBattleViewMode,
  zoomAfterViewSwitch,
} from '../assets/scripts/battle/shared/BigHeadViewMode';

const ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');

/** 暫時換掉 globalThis.localStorage，跑完還原（測試不碰真的裝置儲存） */
function withLocalStorage<T>(stub: unknown, run: () => T): T {
  const g = globalThis as any;
  const had = Object.prototype.hasOwnProperty.call(g, 'localStorage');
  const prev = g.localStorage;
  Object.defineProperty(g, 'localStorage', { value: stub, configurable: true, writable: true });
  try {
    return run();
  } finally {
    if (had) Object.defineProperty(g, 'localStorage', { value: prev, configurable: true, writable: true });
    else delete g.localStorage;
  }
}

function memoryStorage(): { store: Map<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
}

export function createBigHeadViewModeSuite(): TestSuite {
  const suite = new TestSuite('BigHeadViewMode');

  suite.test('開關預設關；關閉時按視角一律斜角（與現行戰場相同）', () => {
    assert.isFalse(BIGHEAD_VIEW_SWITCH.enabled);
    assert.equals('angled', toggleBattleViewMode('angled'));
    assert.equals('angled', toggleBattleViewMode('front'));
  });

  suite.test('開關開：斜角與正面來回切，按兩次回原模式', () => {
    const on = { enabled: true };
    const once = toggleBattleViewMode('angled', on);
    assert.equals('front', once);
    assert.equals('angled', toggleBattleViewMode(once, on));
  });

  suite.test('演出中（busy）不切，維持原模式', () => {
    assert.equals('angled', toggleBattleViewMode('angled', { enabled: true, busy: true }));
    assert.equals('front', toggleBattleViewMode('front', { enabled: true, busy: true }));
  });

  suite.test('開場預設：直屏無偏好→正面大頭；橫屏→斜角（現狀）', () => {
    assert.equals('front', initialBattleViewMode(true, null));
    assert.equals('angled', initialBattleViewMode(false, null));
  });

  suite.test('開場預設：直屏有玩家上次選的就用它；橫屏不論偏好一律斜角', () => {
    assert.equals('angled', initialBattleViewMode(true, 'angled'));
    assert.equals('front', initialBattleViewMode(true, 'front'));
    assert.equals('angled', initialBattleViewMode(false, 'front'));
  });

  suite.test('偏好字串：只認 angled／front，其他一律當沒存過', () => {
    assert.equals('front', parseBattleViewPref('front')!);
    assert.equals('angled', parseBattleViewPref('angled')!);
    assert.isTrue(parseBattleViewPref(null) === null);
    assert.isTrue(parseBattleViewPref('') === null);
    assert.isTrue(parseBattleViewPref('{"x":1}') === null);
  });

  suite.test('切換後偏好被記住（裝置 localStorage，鍵名固定）', () => {
    const storage = memoryStorage();
    withLocalStorage(storage, () => {
      assert.isTrue(loadBigHeadViewPref() === null);
      assert.isTrue(saveBigHeadViewPref('front'));
      assert.equals('front', loadBigHeadViewPref()!);
      assert.isTrue(saveBigHeadViewPref('angled'));
      assert.equals('angled', loadBigHeadViewPref()!);
    });
    assert.equals('angled', storage.store.get(BIGHEAD_VIEW_PREF_KEY)!);
    assert.equals('3klife.bigheadViewMode', BIGHEAD_VIEW_PREF_KEY);
  });

  suite.test('無 localStorage 或寫入失敗：不拋錯，讀回 null，存檔回 false', () => {
    withLocalStorage(undefined, () => {
      assert.isTrue(loadBigHeadViewPref() === null);
      assert.isFalse(saveBigHeadViewPref('front'));
    });
    const broken = { getItem: () => { throw new Error('private mode'); }, setItem: () => { throw new Error('quota'); } };
    withLocalStorage(broken, () => {
      assert.isTrue(loadBigHeadViewPref() === null);
      assert.isFalse(saveBigHeadViewPref('front'));
    });
  });

  suite.test('切換時縮放重設為 1（PM f-3）；棋盤端走 PhonePortraitBoard.resetZoom 用 NO_ZOOM', () => {
    assert.equals(1, zoomAfterViewSwitch());
    const board = read('assets/scripts/battle/views/PhonePortraitBoard.ts');
    assert.isTrue(/public resetZoom\(\): void \{\s*this\.zoom = NO_ZOOM;/.test(board), 'resetZoom 應把縮放設回 NO_ZOOM');
    const scene = read('assets/scripts/battle/views/BattleScene.ts');
    assert.isTrue(/_onBigHeadViewToggle[\s\S]*?this\._phoneBoard\?\.resetZoom\(\)/.test(scene), '切換視角時應呼叫 resetZoom');
  });

  suite.test('視角鈕：程式建立、尺寸 ≥ 44、位置在右下且不壓回我方鈕', () => {
    assert.isTrue(BIGHEAD_VIEW_BUTTON.width >= 44 && BIGHEAD_VIEW_BUTTON.height >= 44);
    assert.isTrue(BIGHEAD_VIEW_BUTTON.rightInset > 0 && BIGHEAD_VIEW_BUTTON.bottomInset > 0);
    // 「回到我方」鈕中心 455、高 56，上緣 = 483（PortraitBattlePan.ts）；視角鈕下緣要在它上方
    assert.isTrue(BIGHEAD_VIEW_BUTTON.bottomInset - BIGHEAD_VIEW_BUTTON.height / 2 >= 483);
    const scene = read('assets/scripts/battle/views/BattleScene.ts');
    assert.isTrue(scene.includes('if (this._bigHeadViewGateOn()) this._attachBigHeadView();'), '開關或 QA 條件成立時才接');
    assert.isTrue(scene.includes('enabled: this._bigHeadViewOn,'), '切換判斷要用實際接上的旗標（QA 啟用時也要能切）');
    assert.isTrue(read('assets/scripts/battle/views/BigHeadViewButton.ts').includes("new Node('BigHeadViewBtn')"));
  });

  suite.test('視角鈕啟用條件：預設關；正式遊玩即使有偏好也不接；QA 要 ?qaBattle=1 且已存偏好', () => {
    assert.isFalse(bigHeadViewEnabled());
    assert.isFalse(bigHeadViewEnabled({ savedPref: 'front' }));
    assert.isFalse(bigHeadViewEnabled({ qaBattle: true, savedPref: null }));
    assert.isTrue(bigHeadViewEnabled({ qaBattle: true, savedPref: 'front' }));
    assert.isTrue(bigHeadViewEnabled({ switchOn: true }));
    assert.isTrue(isQaBattleSearch('?qaBattle=1'));
    assert.isTrue(isQaBattleSearch('?x=1&qaBattle=true'));
    assert.isFalse(isQaBattleSearch('?qaBattle=0'));
    assert.isFalse(isQaBattleSearch(''));
    assert.isFalse(isQaBattleSearch(null));
  });

  suite.test('偏好不進遊戲存檔：視角模組與按鈕檔不碰存檔服務', () => {
    for (const rel of ['assets/scripts/battle/shared/BigHeadViewMode.ts', 'assets/scripts/battle/views/BigHeadViewButton.ts']) {
      const src = read(rel);
      assert.isFalse(/PlayerSave|SAVE_VERSION|saveService|services\(\)/.test(src), rel + ' 不應碰存檔');
    }
  });

  suite.test('計謀點與出陣相關程式未被移除（不少於基準關鍵字數）', () => {
    const pat = /計謀|出陣|tactic|sortie/g;
    const count = (rel: string): number => (read(rel).match(pat) ?? []).length;
    assert.isTrue(count('assets/scripts/battle/views/BattleScene.ts') >= 17, 'BattleScene 計謀／出陣關鍵字少於基準 17');
    assert.isTrue(count('assets/scripts/battle/views/BattleUIBridge.ts') >= 63, 'BattleUIBridge 計謀／出陣關鍵字少於基準 63');
  });

  suite.test('視角模組不 import 戰鬥結算、狀態或數值模組：切換只改看的角度', () => {
    const src = read('assets/scripts/battle/shared/BigHeadViewMode.ts');
    assert.isFalse(/\bimport\b[^;]*from\s+['"]/.test(src), '純狀態模組不應有任何 import');
  });

  return suite;
}
