// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；PROG-2-2250
/**
 * UltCutinSupport.test.ts — cut-in 周邊邏輯：資源路徑、本場重播判斷、安全區版面、戰場暫停、資料清單
 *
 * 畫面層（UltCutinOverlay）依賴引擎節點，這裡只測它用到的純邏輯與暫停機制；
 * 「新武將只要圖＋JSON、不改程式」靠清單與路徑規則保證，這裡逐條驗證。
 *
 * Unity 對照：測 Cutscene 的資源定位與 Time.timeScale 暫停，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { BURST_OUTRO_FLASH_PEAK, INTRO_FLASH_AREA_RATIO, INTRO_FLASH_PEAK, OUTRO_FLASH_AREA_RATIO, REDUCE_MOTION_FLASH_SCALE, WARM_WHITE, buildRadialFlashPixels, estimateNearWhiteRatio, flashTint, introFlashPeak, radialFlashAlpha } from '../assets/scripts/shared/cutin/cutinCore';
import {
    CUTIN_INDEX_PATH,
    CutinReplayTracker,
    collectFlashColors,
    flashColorKey,
    buildPlaceholderCutinConfig,
    computeSafeInsets,
    cutinConfigPath,
    cutinFileKey,
    cutinImagePath,
    cutinIndexHas,
    layoutCutinText,
    layoutBustSlot,
    CUTIN_BUST_TILT_DEG,
} from '../assets/scripts/shared/cutin/cutinSupport';
import { createCutinPlayer, validateConfig, type CutinConfig } from '../assets/scripts/shared/cutin/cutinCore';
import { BATTLE_PAUSE_SCALE, isBattlePaused, setBattlePaused, setBattleTimeScale, setTimeScale, type Tickable } from '../assets/scripts/battle/views/BattleTimeScale';
import { TestSuite, assert } from './TestRunner';

const DATA_DIR = path.resolve(__dirname, '../assets/resources/data/ult-cutin');

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')) as T;
}

function fakeDirector(): Tickable & { seen: number[] } {
    const seen: number[] = [];
    return { seen, tick(dt: number) { seen.push(dt); } };
}

export function createUltCutinSupportSuite(): TestSuite {
    const suite = new TestSuite('UltCutinSupport (奧義 cut-in 周邊 Issue #2139)');

    suite.test('資源路徑：武將 id 的 - 換成 _，分鏡圖放在 sprites 底下', () => {
        assert.equals('zhao_yun', cutinFileKey('zhao-yun'));
        assert.equals('data/ult-cutin/zhao_yun', cutinConfigPath('zhao-yun'));
        assert.equals('sprites/ult_cutin/zhao_yun/01_charge', cutinImagePath('ult_cutin/zhao_yun/01_charge'));
        assert.equals('sprites/ult_cutin/a/01', cutinImagePath('/ult_cutin/a/01'));
    });

    suite.test('清單比對：- 與 _ 視為同一人；沒清單、清單壞掉都當作沒有 cut-in', () => {
        const index = { generals: ['zhao-yun', 'guan_yu'] };
        assert.isTrue(cutinIndexHas(index, 'zhao_yun'));
        assert.isTrue(cutinIndexHas(index, 'guan-yu'));
        assert.isFalse(cutinIndexHas(index, 'lu-bu'));
        assert.isFalse(cutinIndexHas(null, 'zhao-yun'));
        assert.isFalse(cutinIndexHas(undefined, 'zhao-yun'));
        assert.isFalse(cutinIndexHas({}, 'zhao-yun'));
        assert.isFalse(cutinIndexHas({ generals: 'zhao-yun' as unknown as string[] }, 'zhao-yun'));
    });

    suite.test('本場重播：同一武將第一次完整版、之後縮短重播；換武將各自算；新戰鬥重置', () => {
        const tracker = new CutinReplayTracker();
        assert.equals('full', tracker.consume('zhao-yun'));
        assert.equals('replay', tracker.consume('zhao-yun'));
        assert.equals('replay', tracker.consume('zhao_yun'));
        assert.equals('full', tracker.consume('guan-yu'));
        tracker.reset();
        assert.equals('full', tracker.consume('zhao-yun'));
    });

    suite.test('安全區：換算四邊內縮；缺值或不合理時全 0', () => {
        const view = { width: 1920, height: 1080 };
        const insets = computeSafeInsets(view, { x: 80, y: 40, width: 1760, height: 980 });
        assert.equals(80, insets.left);
        assert.equals(80, insets.right);
        assert.equals(40, insets.bottom);
        assert.equals(60, insets.top);
        const none = computeSafeInsets(view, null);
        assert.equals(0, none.left + none.right + none.top + none.bottom);
        const bad = computeSafeInsets(view, { x: 0, y: 0, width: 0, height: 0 });
        assert.equals(0, bad.left + bad.right + bad.top + bad.bottom);
        const absurd = computeSafeInsets(view, { x: 1500, y: 0, width: 100, height: 1080 });
        assert.equals(0, absurd.left + absurd.right);
    });

    suite.test('文字版面：落在下方黑邊與 Home bar 之上，寬度扣掉左右瀏海', () => {
        const view = { width: 1920, height: 1080 };
        const insets = { left: 120, right: 40, top: 0, bottom: 60 };
        // 黑邊較高：文字貼著黑邊上緣再留間距
        const a = layoutCutinText({ view, insets, letterboxHeight: 150, textHeight: 200, margin: 24 });
        assert.equals(-540 + 150 + 24 + 100, a.centerY);
        // 黑邊收起、Home bar 較高：改貼安全區底部
        const b = layoutCutinText({ view, insets, letterboxHeight: 0, textHeight: 200, margin: 24 });
        assert.equals(-540 + 60 + 24 + 100, b.centerY);
        assert.equals(1920 - (120 + 24) - (40 + 24), b.width);
        assert.equals(((120 + 24) - (40 + 24)) / 2, b.centerX);
        // 文字區底邊一定不低於黑邊與安全區
        assert.isTrue(a.centerY - 100 >= -540 + 150);
        assert.isTrue(b.centerY - 100 >= -540 + 60);
    });

    suite.test('戰場暫停：dt 幾乎歸零；恢復後回到玩家原本的倍率（x2 不會丟）', () => {
        const d = fakeDirector();
        setTimeScale(d, 2);
        d.tick(0.5);
        assert.equals(1, d.seen[0]);
        // 暫停用極小倍率，不能是 0（0 會被當成不合法而還原成 1）
        assert.isTrue(BATTLE_PAUSE_SCALE > 0 && BATTLE_PAUSE_SCALE < 0.001);
        setTimeScale(d, BATTLE_PAUSE_SCALE);
        d.tick(1);
        assert.isTrue(d.seen[1] < 0.001, `暫停時 dt 應接近 0，實際 ${d.seen[1]}`);
        setTimeScale(d, 2);
        d.tick(0.5);
        assert.equals(1, d.seen[2]);
        setTimeScale(d, 1);
    });

    suite.test('戰場暫停旗標：暫停中改倍率只記下，恢復時才生效；解除訂閱的重置會清掉暫停', () => {
        setBattlePaused(false);
        setBattleTimeScale(1);
        setBattlePaused(true);
        assert.isTrue(isBattlePaused());
        setBattleTimeScale(2);
        assert.isTrue(isBattlePaused());
        setBattlePaused(false);
        assert.isFalse(isBattlePaused());
        setBattleTimeScale(1);
        setBattlePaused(false);
        assert.isFalse(isBattlePaused());
    });

    suite.test('資料：清單列了趙雲，設定檔存在、通過驗證，每一格都有對應的分鏡圖路徑', () => {
        const index = readJson<{ generals: string[] }>('index.json');
        assert.isTrue(cutinIndexHas(index, 'zhao-yun'));
        assert.equals('data/ult-cutin/index', CUTIN_INDEX_PATH);
        // 清單上每個武將都要有同名設定檔，且設定內容通過驗證
        for (const id of index.generals) {
            const file = `${cutinFileKey(id)}.json`;
            assert.isTrue(fs.existsSync(path.join(DATA_DIR, file)), `清單列了 ${id}，但缺 ${file}`);
            const config = readJson<CutinConfig>(file);
            validateConfig(config);
            assert.equals(cutinFileKey(id), cutinFileKey(config.generalId));
            for (const panel of config.panels) {
                assert.isTrue(cutinImagePath(panel.imageKey).startsWith('sprites/ult_cutin/'), `分鏡圖路徑不在 sprites/ult_cutin 底下：${panel.imageKey}`);
            }
        }
    });

    suite.test('趙雲奧義 roar 延後到衝擊點 0.25 秒，晚於蓄力 whoosh（不再與 whoosh 重疊）', () => {
        const config = readJson<CutinConfig>('zhao_yun.json');
        const sfx = config.panels.flatMap((p) => p.sfx ?? []);
        const roar = sfx.find((s) => s.key === 'roar');
        const whoosh = sfx.find((s) => s.key === 'whoosh');
        if (!roar || !whoosh) throw new Error('缺 roar 或 whoosh 音效設定');
        const roarAt = roar.offset ?? -1;
        const whooshAt = whoosh.offset ?? -1;
        assert.isTrue(Math.abs(roarAt - 0.25) < 1e-9, `roar offset ${roarAt}`);
        assert.isTrue(roarAt > whooshAt, 'roar 應晚於 whoosh');
    });

    suite.test('缺圖流程：圖都沒匯入時不可播、不丟例外，而且不會要求暫停戰場', () => {
        const config = readJson<CutinConfig>('zhao_yun.json');
        const events: string[] = [];
        const player = createCutinPlayer(config, {
            mode: 'full',
            hasImage: () => false,
            onPauseRequest: () => events.push('pause'),
            onResumeRequest: () => events.push('resume'),
            onEnd: () => events.push('end'),
        });
        assert.isFalse(player.playable);
        player.start();
        assert.equals('end', events.join(','));
    });

    suite.test('閃光色收集：暫代圖有分鏡白與收尾淡藍兩種，各一個，不重複（PROG-2-10829）', () => {
        const colors = collectFlashColors(buildPlaceholderCutinConfig('g', '某將'));
        assert.equals(colors.map(flashColorKey).sort().join('|'), ['219,240,255', '255,255,255'].join('|'));
        // 未寫顏色時用核心預設色，且與明寫的同色合併
        const cfg = buildPlaceholderCutinConfig('g', '某將');
        delete (cfg.panels[0] as { flashColor?: unknown }).flashColor;
        delete (cfg.outro as { flashColor?: unknown }).flashColor;
        assert.equals(collectFlashColors(cfg).length, 2);
        cfg.outro.flashColor = [1, 1, 1];
        assert.equals(collectFlashColors(cfg).length, 1);
    });

    suite.test('收尾取樣的閃光色必在收集清單內，且峰值 <= 0.35（收尾閃光不刺眼）', () => {
        const cfg = buildPlaceholderCutinConfig('g', '某將');
        const keys = new Set(collectFlashColors(cfg).map(flashColorKey));
        const player = createCutinPlayer(cfg, { mode: 'full' });
        let maxOutro = 0;
        for (let t = 0; t <= player.duration; t += 1 / 120) {
            const smp = player.sample(t);
            assert.isTrue(keys.has(flashColorKey(smp.flashColor)));
            if (smp.phase === 'outro') maxOutro = Math.max(maxOutro, smp.flashAlpha);
        }
        assert.isTrue(maxOutro <= 0.35 + 1e-9);
        assert.isTrue(maxOutro > 0.1, `收尾仍須有可見點綴 ${maxOutro}`);
    });

    suite.test('閃光設計值：收尾峰值 0.25、範圍 < 40% 整屏、入場分鏡閃光峰值 <= 0.5', () => {
        assert.equals(BURST_OUTRO_FLASH_PEAK, 0.25);
        assert.isTrue(OUTRO_FLASH_AREA_RATIO * OUTRO_FLASH_AREA_RATIO < 0.4);
        const cfg = buildPlaceholderCutinConfig('g', '某將');
        for (const p of cfg.panels) assert.isTrue((p.flashPeak ?? 0.9) <= INTRO_FLASH_PEAK);
        const zy = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'ult-cutin', 'zhao_yun.json'), 'utf8'));
        for (const p of zy.panels) if (p.flashFrames) assert.isTrue(p.flashPeak <= INTRO_FLASH_PEAK);
    });

    suite.test('入場分鏡閃光（PROG-2-11034）：放射漸層、峰值夾到 0.5、先漸入再漸隱、減少動態更低', () => {
        assert.equals(INTRO_FLASH_PEAK, 0.5);
        assert.isTrue(INTRO_FLASH_PEAK <= 0.55);
        assert.isTrue(INTRO_FLASH_AREA_RATIO <= 1);
        // 設定值 0.9 也會被夾到上限；減少動態再縮小
        assert.equals(introFlashPeak(0.9, false), INTRO_FLASH_PEAK);
        assert.isTrue(Math.abs(introFlashPeak(0.9, true) - INTRO_FLASH_PEAK * REDUCE_MOTION_FLASH_SCALE) < 1e-9);
        assert.isTrue(introFlashPeak(undefined, true) < introFlashPeak(undefined, false));
        // 在播放器取樣：分鏡階段閃光不超過峰值；第一刻不是最亮（漸入）；減少動態峰值更低
        const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'ult-cutin', 'zhao_yun.json'), 'utf8'));
        const peakOf = (reduceMotion: boolean): { max: number; first: number } => {
            const player = createCutinPlayer(cfg, { mode: 'full', reduceMotion });
            let max = 0;
            let first = -1;
            for (let t = 0; t <= player.duration; t += 1 / 240) {
                const smp = player.sample(t);
                if (smp.phase !== 'panel' || smp.flashAlpha <= 0) continue;
                if (first < 0) first = smp.flashAlpha;
                max = Math.max(max, smp.flashAlpha);
            }
            return { max, first };
        };
        const normal = peakOf(false);
        const reduced = peakOf(true);
        assert.isTrue(normal.max <= INTRO_FLASH_PEAK + 1e-9, `峰值 ${normal.max}`);
        assert.isTrue(normal.max > 0.25, `仍有可見閃光 ${normal.max}`);
        assert.isTrue(normal.first < normal.max * 0.5, `應漸入 first=${normal.first}`);
        assert.isTrue(reduced.max <= INTRO_FLASH_PEAK * REDUCE_MOTION_FLASH_SCALE + 1e-9);
        assert.isTrue(reduced.max < normal.max);
    });

    suite.test('放射狀閃光：中心最亮、邊緣為 0、單調遞減、近純白占比 < 15%、暖白色', () => {
        const peak = INTRO_FLASH_PEAK;
        assert.equals(radialFlashAlpha(0, peak), peak);
        assert.equals(radialFlashAlpha(1, peak), 0);
        assert.equals(radialFlashAlpha(1.5, peak), 0);
        let prev = Infinity;
        for (let d = 0; d <= 1.0001; d += 0.01) {
            const a = radialFlashAlpha(d, peak);
            assert.isTrue(a <= prev + 1e-12, `不單調 d=${d}`);
            assert.isTrue(a >= 0 && a <= peak);
            prev = a;
        }
        // 峰值 <= 0.55：連疊在黑底都達不到 240，近純白占比為 0；就算峰值開到 1 也 < 15%
        assert.equals(estimateNearWhiteRatio(peak, INTRO_FLASH_AREA_RATIO), 0);
        assert.isTrue(estimateNearWhiteRatio(1, INTRO_FLASH_AREA_RATIO) < 0.15);
        // 預烘貼圖：中心 alpha 255、四角與邊緣 0、RGB 皆白（色調由 Sprite.color 乘）
        const size = 64;
        const px = buildRadialFlashPixels(size);
        assert.equals(px.length, size * size * 4);
        assert.equals(px[(size / 2 * size + size / 2) * 4 + 3], 255);
        assert.equals(px[3], 0);
        assert.equals(px[((size - 1) * size + (size - 1)) * 4 + 3], 0);
        assert.equals(px[0], 255);
        // 近白換暖白（#FFF4D6），有色閃光不動
        assert.isTrue(flashTint([1, 1, 1]) === WARM_WHITE);
        assert.isTrue(flashTint([0.86, 0.94, 1])[0] === 0.86);
    });

    suite.test('半身像版面：入場起點在畫面右側外，定位後偏右、等比例、不超出高寬上限（PROG-2-10880）', () => {
        const view = { width: 1920, height: 1080 };
        const frame = { width: 512, height: 768 };
        const start = layoutBustSlot(view, frame, 0);
        const rest = layoutBustSlot(view, frame, 1);
        assert.isTrue(start.x > view.width / 2, '入場起點應在畫面右側外');
        assert.isTrue(rest.x > 0 && rest.x < start.x, '定位後應偏右並已從起點滑回');
        assert.isTrue(Math.abs(rest.width / rest.height - frame.width / frame.height) < 1e-9, '等比例縮放');
        assert.isTrue(rest.height <= view.height * 0.82 + 1e-9, '高度不超過 0.82 畫面高');
        assert.isTrue(rest.width <= view.width * 0.56 + 1e-9, '寬度不超過 0.56 畫面寬');
        assert.equals(CUTIN_BUST_TILT_DEG, rest.rotation);
    });

    suite.test('半身像版面：progress 超出範圍會夾住；圖尺寸無效時不產生 NaN（PROG-2-10880）', () => {
        const view = { width: 1280, height: 720 };
        const clampedHigh = layoutBustSlot(view, { width: 300, height: 400 }, 5);
        const rest = layoutBustSlot(view, { width: 300, height: 400 }, 1);
        assert.equals(rest.x, clampedHigh.x);
        const broken = layoutBustSlot(view, { width: 0, height: NaN }, 0.5);
        assert.isTrue(Number.isFinite(broken.x) && Number.isFinite(broken.y) && Number.isFinite(broken.width) && Number.isFinite(broken.height));
    });

    suite.test('玩家畫面不再畫「暫代圖 待替換」：疊層與導演只把它當開發用 log（PROG-2-10880）', () => {
        const root = path.resolve(__dirname, '../assets/scripts');
        const overlay = fs.readFileSync(path.join(root, 'ui/core/UltCutinOverlay.ts'), 'utf-8');
        assert.isFalse(overlay.includes('PLACEHOLDER_CUTIN_TEXT'), '疊層不應引用待替換字樣');
        const director = fs.readFileSync(path.join(root, 'battle/views/UltCutinDirector.ts'), 'utf-8');
        const usages = director.split('\n').filter((line) => line.includes('${PLACEHOLDER_CUTIN_TEXT}'));
        assert.equals(1, usages.length);
        assert.isTrue(usages[0].includes('this.warn('), '導演只能把它放進 warn 開發警告');
    });

    return suite;
}
