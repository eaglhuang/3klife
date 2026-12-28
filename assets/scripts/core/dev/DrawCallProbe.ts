/**
 * DrawCallProbe — 繪製次數量測工具（預設關；網址 ?qaDrawProbe=1 才啟用，正式包行為不變）。
 *
 * 行為：戰場場景開著時，每秒讀一次 director.root.device.numDrawCalls。
 * - 每秒的值存進記憶體序列（環狀上限，見 DrawCallProbeFormat.DRAW_PROBE_MAX_SERIES）。
 * - 超過門檻（DRAW_PROBE_THRESHOLD，預設 500）時，才走一次場景節點樹，記下各頂層圖層的
 *   已啟用可渲染元件數與貼圖名分布（各佔幾次為推估）。
 * - 離開戰場場景就停止取樣；資料留在記憶體，直到 clear()。
 *
 * console 掛鉤（啟用後在 DevTools console 使用）：
 *   __qaDrawProbe.exportJson()  → JSON 字串（可 copy(__qaDrawProbe.exportJson()) 複製）
 *   __qaDrawProbe.data()        → 目前的物件（series／records）
 *   __qaDrawProbe.clear()       → 清空
 *
 * 失敗：取值全包在 try，取不到就跳過該秒；不丟例外、不改任何遊戲狀態、不新增節點或元件。
 */
import { director, Director, MeshRenderer, Node, UIRenderer } from 'cc';
import { SceneName } from '../../shared/CommonEnums';
import {
    DRAW_PROBE_SAMPLE_MS,
    DRAW_PROBE_THRESHOLD,
    DrawCallProbeStore,
    ProbeNodeLike,
    ProbeRenderable,
    collectRows,
    drawProbeEnabled,
} from './DrawCallProbeFormat';

let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
let store: DrawCallProbeStore | null = null;

function readDrawCalls(): number {
    try {
        return Number(director.root?.device?.numDrawCalls);
    } catch {
        return NaN;
    }
}

/** 把真正的 cc.Node 轉成走訪用的最小形狀（只讀，不改節點） */
function adaptNode(node: Node): ProbeNodeLike {
    const renderables: ProbeRenderable[] = [];
    try {
        const parts: Array<{ kind: 'ui' | 'mesh'; comps: any[] }> = [
            { kind: 'ui', comps: node.getComponents(UIRenderer) },
            { kind: 'mesh', comps: node.getComponents(MeshRenderer) },
        ];
        for (const part of parts) {
            for (const c of part.comps) {
                let texture = '';
                try {
                    const sf = (c as any).spriteFrame;
                    texture = String(sf?.texture?.name || sf?.name || '');
                } catch { /* 取不到貼圖名就留空 */ }
                if (!texture) {
                    try { texture = String((c as any).constructor?.name || ''); } catch { /* 留空 */ }
                }
                renderables.push({
                    kind: part.kind,
                    enabled: (c as any).enabledInHierarchy !== false,
                    texture,
                });
            }
        }
    } catch { /* 單一節點失敗就當沒有元件 */ }
    const children: ProbeNodeLike[] = [];
    try {
        for (const ch of node.children) children.push(adaptNode(ch));
    } catch { /* 子節點讀取失敗就略過 */ }
    return { name: node.name, children, renderables };
}

function collectSceneRows() {
    try {
        const scene = director.getScene();
        if (!scene) return [];
        const tops: ProbeNodeLike[] = [];
        for (const ch of scene.children) tops.push(adaptNode(ch));
        return collectRows(tops);
    } catch {
        return [];
    }
}

function stopTimer(): void {
    if (timer !== null) {
        clearInterval(timer);
        timer = null;
    }
}

function tick(): void {
    try {
        if (!store) return;
        const draw = readDrawCalls();
        store.sample(Date.now(), draw, collectSceneRows);
    } catch { /* 吃掉，不影響遊戲 */ }
}

function exposeConsoleHook(): void {
    const g = globalThis as any;
    g.__qaDrawProbe = {
        threshold: DRAW_PROBE_THRESHOLD,
        exportJson: (): string => (store ? store.toJson(Date.now()) : '{}'),
        data: () => (store ? { series: store.series, records: store.records, samples: store.samples, overCount: store.overCount } : null),
        clear: () => { store?.clear(); },
    };
}

/**
 * 啟動量測工具。放在遊戲最早且只執行一次的入口（ServiceLoader.initialize 的首次初始化）。
 * 網址沒帶 ?qaDrawProbe=1 就什麼都不做。重複呼叫無效。
 */
export function startDrawCallProbe(): void {
    if (started) return;
    started = true;
    try {
        if (typeof location === 'undefined') return;
        if (!drawProbeEnabled(location.search)) return;

        store = new DrawCallProbeStore(DRAW_PROBE_THRESHOLD);
        exposeConsoleHook();

        director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => {
            try {
                let name = '';
                try { name = director.getScene()?.name ?? ''; } catch { name = ''; }
                stopTimer();
                if (name === SceneName.Battle) {
                    timer = setInterval(tick, DRAW_PROBE_SAMPLE_MS);
                }
            } catch { /* 吃掉 */ }
        });
        // 若啟動時戰場已經開著（極少見），直接開始取樣
        let cur = '';
        try { cur = director.getScene()?.name ?? ''; } catch { cur = ''; }
        if (cur === SceneName.Battle) timer = setInterval(tick, DRAW_PROBE_SAMPLE_MS);
    } catch {
        /* 整個工具失敗就算了 */
    }
}
