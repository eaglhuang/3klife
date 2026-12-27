// @spec-source → 效能觀察 HUD（派工 perf-hud-v65，觀察用，非正式功能）
/**
 * PerfHud — 畫面左下角的效能小字（網頁 DOM 疊層，不用 Cocos Label，不增加繪製次數）。
 *
 * 數值來源（Cocos 3.8.8 typings，@cocos/creator-types/engine/cc.d.ts）：
 * - 繪製次數：director.root.device.numDrawCalls（typings 只寫 "Number of draw calls currently recorded"）
 * - 記憶體：director.root.device.memoryStatus.textureSize / bufferSize（MemoryStatus 欄位，單位位元組）
 * - JS 堆積：performance.memory.usedJSHeapSize（只有 Chromium 系有；iPhone Safari 沒有，就不顯示）
 * - fps：director.getTotalFrames() 在 0.5 秒區間內的差值
 *
 * 開關：預設值見 PERF_HUD_DEFAULT_ON；網址 ?perf=0 關、?perf=1 開。非網頁環境直接不啟動。
 * 失敗：取值全部包在 try，取不到顯示「—」，不丟例外、不影響遊戲。
 */
import { director, Director } from 'cc';
import { SceneName } from '../../shared/CommonEnums';
import {
    PERF_HUD_LOAD_KEY,
    PERF_HUD_REFRESH_SECONDS,
    PerfPeak,
    deltaSinceEntryMb,
    formatBattleCountLine,
    formatDrawLine,
    formatMemLine,
    formatReloadLine,
    nextLoadCount,
    perfHudEnabled,
    totalMemBytes,
} from './PerfHudFormat';

/** 一鍵改預設：true 預設開、false 預設關（網址 ?perf=1 仍可開） */
export const PERF_HUD_DEFAULT_ON = true;

let started = false;

interface MemSample { texture: number; buffer: number; }

function readDevice(): any {
    try {
        return director.root?.device ?? null;
    } catch {
        return null;
    }
}

function readDrawCalls(): number {
    try {
        return Number(readDevice()?.numDrawCalls);
    } catch {
        return NaN;
    }
}

function readMem(): MemSample {
    try {
        const ms = readDevice()?.memoryStatus;
        return { texture: Number(ms?.textureSize), buffer: Number(ms?.bufferSize) };
    } catch {
        return { texture: NaN, buffer: NaN };
    }
}

function readJsHeap(): number | null {
    try {
        const v = Number((performance as any)?.memory?.usedJSHeapSize);
        return Number.isFinite(v) && v > 0 ? v : null;
    } catch {
        return null;
    }
}

function readLoadCount(): number {
    try {
        const store = (globalThis as any).sessionStorage;
        const next = nextLoadCount(store?.getItem(PERF_HUD_LOAD_KEY));
        store?.setItem(PERF_HUD_LOAD_KEY, String(next));
        return next;
    } catch {
        return 1;
    }
}

/**
 * 啟動效能 HUD。放在遊戲最早且只執行一次的入口（ServiceLoader.initialize 的首次初始化）。
 * 重複呼叫無效。
 */
export function startPerfHud(): void {
    if (started) return;
    started = true;
    try {
        if (typeof document === 'undefined' || !document.body) return;
        const search = typeof location !== 'undefined' ? location.search : null;
        if (!perfHudEnabled(search, PERF_HUD_DEFAULT_ON)) return;

        const el = document.createElement('div');
        el.setAttribute('data-perf-hud', '1');
        el.style.cssText = [
            'position:fixed',
            'left:calc(4px + env(safe-area-inset-left, 0px))',
            'bottom:calc(4px + env(safe-area-inset-bottom, 0px))',
            'z-index:2147483647',
            'pointer-events:none',
            'font:11px/1.35 monospace',
            'color:#fff',
            'background:rgba(0,0,0,0.55)',
            'padding:2px 5px',
            'border-radius:3px',
            'white-space:pre',
        ].join(';');
        document.body.appendChild(el);

        const loads = readLoadCount();
        const peak = new PerfPeak();
        let battles = 0;
        let baseline = NaN;
        let lastFrames = NaN;
        let lastTime = 0;

        const onSceneLaunch = () => {
            try {
                peak.reset();
                baseline = NaN; // 下一次更新時取這個場景的基準
                let name = '';
                try { name = director.getScene()?.name ?? ''; } catch { name = ''; }
                if (name === SceneName.Battle) battles += 1;
            } catch { /* 吃掉 */ }
        };
        director.on(Director.EVENT_AFTER_SCENE_LAUNCH, onSceneLaunch);

        const update = () => {
            try {
                const draw = readDrawCalls();
                const peakDraw = peak.feed(draw);

                const now = Date.now();
                const frames = Number(director.getTotalFrames());
                let fps = NaN;
                if (Number.isFinite(lastFrames) && now > lastTime) {
                    fps = Math.round(((frames - lastFrames) * 1000) / (now - lastTime));
                }
                lastFrames = frames;
                lastTime = now;

                const mem = readMem();
                const total = totalMemBytes(mem.texture, mem.buffer);
                if (!Number.isFinite(baseline) && Number.isFinite(total)) baseline = total;
                const delta = deltaSinceEntryMb(baseline, total);

                const line1 = formatDrawLine(draw, peakDraw, fps);
                const line2 = formatMemLine(mem.texture, mem.buffer, delta, readJsHeap());
                const reload = formatReloadLine(loads);
                const line3 = reload ? `${formatBattleCountLine(battles)} ｜ ${reload}` : formatBattleCountLine(battles);
                el.textContent = `${line1}\n${line2}\n${line3}`;
            } catch { /* 取值失敗不影響遊戲 */ }
        };
        setInterval(update, PERF_HUD_REFRESH_SECONDS * 1000);
        update();
    } catch {
        /* 整個 HUD 失敗就算了 */
    }
}
