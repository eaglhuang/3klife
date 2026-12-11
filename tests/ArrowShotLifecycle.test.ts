/**
 * ArrowShotLifecycle.test.ts — 弓兵箭釘入殘留的純邏輯（1207）：飛行→釘入→淡出→回收、節點上限、待射佇列、
 * 以及 AttackVfxPlayer 的設定讀取重試與減少動態關閉震顫。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  ARROW_FADE_SEC, ARROW_MAX_NODES, ARROW_QUEUE_MAX, ARROW_QUEUE_TTL_SEC, ARROW_STICK_SEC,
  PendingArrowQueue, arrowPosition, chooseArrowSlot, launchArrow, newArrowRuntime, tickArrow,
} from '../assets/scripts/battle/shared/ArrowShotLifecycle';
import { TestSuite, assert } from './TestRunner';

const FLIGHT = 0.35;
const playerSource = readFileSync(join(__dirname, '../assets/scripts/battle/views/AttackVfxPlayer.ts'), 'utf8');
const viewSource = readFileSync(join(__dirname, '../assets/scripts/battle/views/ArrowShotView.ts'), 'utf8');
const vfxCfg = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/attack-vfx.json'), 'utf8'));

/** 把節點選擇結果壓成字串，避免物件比較（assert.equals 為 === 比對） */
const choiceKey = (c: { kind: string; index?: number }): string => c.index === undefined ? c.kind : `${c.kind}:${c.index}`;

export function createArrowShotLifecycleSuite(): TestSuite {
  const suite = new TestSuite('ArrowShotLifecycle');

  suite.test('箭飛到終點後轉為釘入殘留，停在終點並保持不透明', () => {
    const s = newArrowRuntime();
    launchArrow(s, { fromX: 0, fromY: 0, toX: 100, toY: 0 });
    tickArrow(s, FLIGHT / 2, FLIGHT);
    assert.equals('fly', s.phase);
    assert.inRange(arrowPosition(s).x, 49.9, 50.1, '飛行中在路上');
    tickArrow(s, FLIGHT, FLIGHT);
    assert.equals('stick', s.phase, '飛完應釘入');
    assert.equals(100, arrowPosition(s).x, '釘入位置在目標點');
    assert.equals(1, s.alpha);
  });

  suite.test('釘入殘留約 0.6 秒後淡出回收為 idle；尾段 alpha 遞減', () => {
    const s = newArrowRuntime();
    launchArrow(s, { fromX: 0, fromY: 0, toX: 10, toY: 0 });
    tickArrow(s, FLIGHT, FLIGHT);
    tickArrow(s, ARROW_STICK_SEC - ARROW_FADE_SEC, FLIGHT);
    assert.equals('stick', s.phase);
    assert.equals(1, s.alpha, '淡出前仍全不透明');
    tickArrow(s, ARROW_FADE_SEC / 2, FLIGHT);
    assert.inRange(s.alpha, 0.45, 0.55, '淡出中段約一半');
    tickArrow(s, ARROW_FADE_SEC, FLIGHT);
    assert.equals('idle', s.phase, '停留時間到就回收');
    assert.equals(0, s.alpha);
  });

  suite.test('ARROW_STICK_SEC 約 0.6 秒，淡出短於停留', () => {
    assert.inRange(ARROW_STICK_SEC, 0.55, 0.65, '殘留約 0.6 秒');
    assert.isTrue(ARROW_FADE_SEC < ARROW_STICK_SEC);
  });

  suite.test('節點選擇：優先重用 idle；未達上限新建；達上限回收最舊的釘入殘留；全在飛行則放棄', () => {
    const mk = (phase: 'idle' | 'fly' | 'stick', stickLeft = 0) => ({ ...newArrowRuntime(), phase, stickLeft });
    assert.equals('reuse:1', choiceKey(chooseArrowSlot([mk('fly'), mk('idle')], 4)));
    assert.equals('create', choiceKey(chooseArrowSlot([mk('fly')], 4)));
    const full = [mk('stick', 0.5), mk('fly'), mk('stick', 0.1)];
    assert.equals('reuse:2', choiceKey(chooseArrowSlot(full, 3)), '殘留剩餘最短者先回收');
    assert.equals('none', choiceKey(chooseArrowSlot([mk('fly'), mk('fly')], 2)));
  });

  suite.test('節點上限足以容納連弩三連發＋多組同時射擊；上限有限', () => {
    assert.isTrue(ARROW_MAX_NODES >= 12, '至少要能同時容納四組三連發');
    assert.isTrue(ARROW_MAX_NODES <= 32, '上限有限，手機記憶體優先');
  });

  suite.test('待射佇列：超過上限丟最舊；超過存活時間丟掉；drain 後清空', () => {
    const q = new PendingArrowQueue();
    for (let i = 0; i < ARROW_QUEUE_MAX + 2; i++) q.push({ fromX: i, fromY: 0, toX: 0, toY: 0 });
    assert.equals(ARROW_QUEUE_MAX, q.size);
    const drained = q.drain();
    assert.equals(ARROW_QUEUE_MAX, drained.length);
    assert.equals(2, drained[0].fromX, '最舊的 0、1 被丟掉');
    assert.equals(0, q.size);

    q.push({ fromX: 1, fromY: 1, toX: 2, toY: 2 });
    q.age(ARROW_QUEUE_TTL_SEC / 2);
    assert.equals(1, q.size, '未過期保留');
    q.age(ARROW_QUEUE_TTL_SEC);
    assert.equals(0, q.size, '過期即丟，不會貼圖好了才噴出舊箭');
  });

  suite.test('弓兵震顫：JSON 加大到看得出來（9px／0.2 秒，原 5px／0.14 秒）', () => {
    const bow = vfxCfg.troops.bow;
    assert.isTrue(bow.impactShakePx >= 8, `震幅 ${bow.impactShakePx}px 太小`);
    assert.isTrue(bow.impactShakeSec >= 0.18, '震顫時間要夠長');
  });

  suite.test('AttackVfxPlayer：設定讀取失敗會重試（有上限），不再永久 null', () => {
    assert.isTrue(/CONFIG_LOAD_MAX_ATTEMPTS/.test(playerSource), '需有重試上限');
    assert.isTrue(/loadAttempts\+\+/.test(playerSource), '每次讀取要計數');
    assert.isTrue(/loading = false;\s*\n\s*if \(err \|\| !asset\)/.test(playerSource), '失敗時要解除 loading 才能重試');
  });

  suite.test('AttackVfxPlayer：減少動態時箭釘入震顫歸零（每次出招即時讀偏好）', () => {
    assert.isTrue(/loadReduceMotionPref\(\)/.test(playerSource), '需讀取減少動態偏好');
    assert.isTrue(/impactShakePx: 0/.test(playerSource), '開啟時震幅歸零');
  });

  suite.test('ArrowShotView：貼圖未就緒先排隊、不靜默丟箭；釘入殘留不再一飛到就隱藏', () => {
    assert.isTrue(/this\.queue\.push\(path\)/.test(viewSource), '未就緒要排隊');
    assert.isTrue(/tickArrow\(s, dt/.test(viewSource), '需推進釘入殘留');
    assert.isFalse(/s\.t >= 1 \|\| !s\.node\.isValid\) \{ s\.active = false/.test(viewSource), '舊的飛到即隱藏寫法應已移除');
  });

  return suite;
}
