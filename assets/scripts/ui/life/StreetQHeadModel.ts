// @spec-source → 武將生活系統 QLIFE-01／QSOC-01 第 4 章；PROG-2-10258（市井大街 Q 頭生活雛形）
/**
 * StreetQHeadModel — 市井大街 Q 頭雛形的純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 職責：
 *  1. 行走遮罩（mkt_walkmask.png）預先轉成「橫向走道＋縱向連通巷」放進 JSON；這裡只做走道上的路徑規劃與前進；
 *  2. 兩人相遇判斷、對話劇本挑選（指定搭檔優先，其餘輪流，不連續重複）；
 *  3. 對話泡泡排版：互不重疊、不超出畫面（依優先序逐個找空位）。
 * 座標：街道座標＝全景圖像素（原點左上、x 向右、y 向下，4096×1536）；泡泡排版用螢幕座標（原點中心、y 向上）。
 */

export interface StreetPoint { x: number; y: number }

export interface StreetLane { id: string; y: number }

export interface StreetVenuePoint { lane: number; x: number }

export interface StreetCastEntry {
    id: string;
    avatar: string;
    nameKey: string;
    /** 頭像放大倍率與垂直位移（比例，讓臉填滿圓框） */
    crop: { scale: number; dy: number };
    /** 性別（M／F）：決定頭框色（男淺藍、女粉紅） */
    gender: 'M' | 'F';
    /** 展示劇本：硬指定場景（讓影片一定看得到喝酒、跳躍）；沒寫就用作息引擎挑的場景 */
    forceVenue?: string;
    /** 展示劇本：開場先走去的店面（讓兩位散步者一開始就會碰面） */
    firstGoto?: string;
    /** 展示劇本：站定後的行為 */
    role?: 'drinker' | 'jumper' | 'stroller';
}

export interface StreetDialogue {
    id: string;
    /** 指定搭檔（順序＝第 0 位、第 1 位發言者）；沒寫＝通用，誰都能用 */
    pair?: [string, string];
    lines: Array<{ who: 0 | 1; key: string }>;
}

/** 生活技能同道中人（QLIFE-03）：泡泡短暫、同一對有冷卻、靠攏間距 */
export interface StreetSkillCfg {
    peerBubbleSec: number;
    peerCooldownSec: number;
    /** 靠攏時兩人頭心距離＝頭徑 × 此倍數（不得小於 box.minGapD，否則會被推開） */
    gatherGapD: number;
    /** 說明泡泡（點同道中人看相性）顯示秒數 */
    detailSec: number;
}

export interface StreetQHeadConfig {
    schema: string;
    world: { width: number; height: number; maskScale: number; leftTex: string; rightTex: string };
    head: { sizePx: number; lift: number; bodyScale: number };
    box: {
        liftD: number; scaleFar: number; topMarginPct: number; minGapD: number; separateSpeed: number;
        frameColor: Record<'M' | 'F', string>; outline: string; ringPx: number; outlinePx: number;
    };
    headSource: { qheadDir: string; qheadSuffix: string; textureSub: string; order: Array<'qhead' | 'avatar'> };
    /** 進出店面：散步者到店面門口後依機率進店（隱身）停留一段時間再出來；沒寫＝不進店 */
    enter?: { chance: number; insideMinSec: number; insideMaxSec: number };
    lanes: StreetLane[];
    connectorsX: number[];
    xMin: number;
    xMax: number;
    venues: Record<string, StreetVenuePoint>;
    plazaVenue: string;
    speed: { stroll: number; transit: number };
    stroll: { idleMinSec: number; idleMaxSec: number; spreadPx: number };
    drink: { sipEverySec: number; symbolActivity: string };
    jump: { everySecMin: number; everySecMax: number; clip: string };
    skill: StreetSkillCfg;
    talk: { meetDistPx: number; lineSec: number; cooldownSec: number; startDelaySec: number };
    bubble: { maxShown: number; widthPx: number; fontPx: number; padPx: number; gapPx: number; tailPx: number; maxLinesCjk: number };
    camera: { startVenue: string; autoNudgePx: number };
    cast: StreetCastEntry[];
    dialogues: StreetDialogue[];
}

// ───────────────────────────── 座標與路徑 ─────────────────────────────

/** 遮罩座標（1024×384）→ 街道座標（全景像素） */
export function maskToStreet(cfg: StreetQHeadConfig, mx: number, my: number): StreetPoint {
    return { x: mx * cfg.world.maskScale, y: my * cfg.world.maskScale };
}

export function laneYpx(cfg: StreetQHeadConfig, lane: number): number {
    const l = cfg.lanes[Math.max(0, Math.min(cfg.lanes.length - 1, lane))];
    return l.y * cfg.world.maskScale;
}

/** 場景（venue）→ 站位點（街道座標）。找不到場景就退回廣場 */
export function venuePoint(cfg: StreetQHeadConfig, sceneId: string): { lane: number; x: number; y: number } {
    const v = cfg.venues[sceneId] ?? cfg.venues[cfg.plazaVenue];
    return { lane: v.lane, x: v.x * cfg.world.maskScale, y: laneYpx(cfg, v.lane) };
}

/** 把 x 夾回走道可走範圍 */
export function clampWalkX(cfg: StreetQHeadConfig, x: number): number {
    const s = cfg.world.maskScale;
    return Math.max(cfg.xMin * s, Math.min(cfg.xMax * s, x));
}

/** 找出離 (x) 最近的所在走道（依 y） */
export function nearestLane(cfg: StreetQHeadConfig, y: number): number {
    let best = 0;
    let bd = Infinity;
    cfg.lanes.forEach((l, i) => {
        const d = Math.abs(l.y * cfg.world.maskScale - y);
        if (d < bd) { bd = d; best = i; }
    });
    return best;
}

/**
 * 路徑規劃：同一走道直走；不同走道就沿走道走到最順路的連通巷，穿巷到目標走道，再走到目標 x。
 * 回傳的點序列不含起點。
 */
export function planPath(cfg: StreetQHeadConfig, from: StreetPoint, toLane: number, toX: number): StreetPoint[] {
    const s = cfg.world.maskScale;
    const fromLane = nearestLane(cfg, from.y);
    const ty = laneYpx(cfg, toLane);
    const tx = clampWalkX(cfg, toX);
    if (fromLane === toLane) return [{ x: tx, y: ty }];
    let bestX = cfg.connectorsX[0] * s;
    let bd = Infinity;
    for (const c of cfg.connectorsX) {
        const cx = c * s;
        const d = Math.abs(from.x - cx) + Math.abs(cx - tx);
        if (d < bd) { bd = d; bestX = cx; }
    }
    const fy = laneYpx(cfg, fromLane);
    const path: StreetPoint[] = [];
    if (Math.abs(from.y - fy) > 1) path.push({ x: from.x, y: fy });
    path.push({ x: bestX, y: fy });
    path.push({ x: bestX, y: ty });
    path.push({ x: tx, y: ty });
    return path;
}

export interface Walker {
    x: number;
    y: number;
    path: StreetPoint[];
    /** 水平面向：1＝右、-1＝左 */
    dir: 1 | -1;
}

export function createWalker(x: number, y: number): Walker {
    return { x, y, path: [], dir: 1 };
}

/** 沿路徑前進；回傳 true＝這一步走完整條路徑 */
export function stepWalker(w: Walker, dt: number, speed: number): boolean {
    let remain = speed * dt;
    while (remain > 0 && w.path.length > 0) {
        const t = w.path[0];
        const dx = t.x - w.x;
        const dy = t.y - w.y;
        const d = Math.hypot(dx, dy);
        if (Math.abs(dx) > 0.5) w.dir = dx > 0 ? 1 : -1;
        if (d <= remain) {
            w.x = t.x;
            w.y = t.y;
            w.path.shift();
            remain -= d;
        } else {
            w.x += (dx / d) * remain;
            w.y += (dy / d) * remain;
            remain = 0;
        }
    }
    return w.path.length === 0;
}

// ───────────────────────────── 相遇與劇本 ─────────────────────────────

/** 兩人是否近到可以停下來聊天（同一走道、水平距離夠近） */
export function canMeet(cfg: StreetQHeadConfig, a: StreetPoint, b: StreetPoint): boolean {
    return Math.abs(a.y - b.y) < 40 && Math.abs(a.x - b.x) <= cfg.talk.meetDistPx;
}

/** 挑對話：指定搭檔優先；其餘通用劇本依 seed 輪流，避開最近用過的那一組 */
export function pickDialogue(
    cfg: StreetQHeadConfig,
    idA: string,
    idB: string,
    seed: number,
    lastId: string | null,
): { dialogue: StreetDialogue; swap: boolean } {
    for (const d of cfg.dialogues) {
        if (!d.pair) continue;
        if (d.pair[0] === idA && d.pair[1] === idB) return { dialogue: d, swap: false };
        if (d.pair[0] === idB && d.pair[1] === idA) return { dialogue: d, swap: true };
    }
    const generic = cfg.dialogues.filter((d) => !d.pair);
    const pool = generic.length > 1 ? generic.filter((d) => d.id !== lastId) : generic;
    return { dialogue: pool[Math.abs(Math.floor(seed)) % pool.length], swap: false };
}

// ───────────────────────────── 泡泡排版 ─────────────────────────────

/** 泡泡來源：同道中人說明、對話台詞、路人讚嘆（PROG-2-10373）、點名字 */
export type BubbleKind = 'peer' | 'line' | 'praise' | 'name';

/** 泡泡優先序（由先到後）：同道中人 > 對話台詞 > 路人讚嘆 > 點名字；超過 bubble.maxShown 時後面的先讓位 */
export const BUBBLE_PRIORITY: readonly BubbleKind[] = ['peer', 'line', 'praise', 'name'];

/** 依 BUBBLE_PRIORITY 穩定排序（同來源保留原順序） */
export function orderByBubblePriority<T extends { kind: BubbleKind }>(items: readonly T[]): T[] {
    const rank = (k: BubbleKind): number => BUBBLE_PRIORITY.indexOf(k);
    return items
        .map((it, i) => ({ it, i }))
        .sort((a, b) => (rank(a.it.kind) - rank(b.it.kind)) || (a.i - b.i))
        .map((x) => x.it);
}

export interface BubbleRequest {
    id: string;
    /** 來源（省略＝不分來源，依陣列順序） */
    kind?: BubbleKind;
    /** 指向的頭頂座標（螢幕座標，y 向上） */
    ax: number;
    ay: number;
    /** 腳下座標：頭頂上方放不下時，泡泡改放腳下 */
    fx: number;
    fy: number;
    w: number;
    h: number;
}

export interface BubblePlacement { id: string; cx: number; cy: number; w: number; h: number }

export interface ViewBounds { minX: number; maxX: number; minY: number; maxY: number }

/** 不准蓋住的區塊（武將本體、按鈕）：中心＋寬高 */
export type BubbleObstacle = Omit<BubblePlacement, 'id'>;

function overlaps(a: BubbleObstacle, b: BubbleObstacle, gap: number): boolean {
    return Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + gap && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + gap;
}

function clampInto(p: BubblePlacement, b: ViewBounds): void {
    p.cx = Math.max(b.minX + p.w / 2, Math.min(b.maxX - p.w / 2, p.cx));
    p.cy = Math.max(b.minY + p.h / 2, Math.min(b.maxY - p.h / 2, p.cy));
}

/**
 * 依優先序（陣列順序＝先排的先佔位）逐個找空位：先試頭頂正上方，再往上疊、往左右錯開，
 * 再試腳下；每個候選都夾進畫面，並避開 obstacles（人物本體、按鈕）與已排好的泡泡。
 * 都衝突就掃整個畫面網格取離原位最近的空位；再不行才取重疊最少的（極端擁擠才會發生）。
 */
export function layoutBubbles(
    reqs: readonly BubbleRequest[],
    bounds: ViewBounds,
    gap: number,
    obstacles: readonly BubbleObstacle[] = [],
): BubblePlacement[] {
    const placed: BubblePlacement[] = [];
    const hits = (p: BubblePlacement): number => {
        let n = 0;
        for (const q of placed) if (overlaps(p, q, gap)) n++;
        for (const o of obstacles) if (overlaps(p, o, 2)) n++;
        return n;
    };
    for (const r of reqs) {
        const stepY = r.h + gap;
        const stepX = r.w + gap;
        const cands: Array<[number, number]> = [];
        const dxs = [0, stepX * 0.55, -stepX * 0.55, stepX * 1.1, -stepX * 1.1];
        for (let ky = 0; ky <= 2; ky++) for (const dx of dxs) cands.push([r.ax + dx, r.ay + r.h / 2 + ky * stepY]);
        for (let ky = 0; ky <= 1; ky++) for (const dx of dxs) cands.push([r.fx + dx, r.fy - r.h / 2 - ky * stepY]);
        let best: BubblePlacement | null = null;
        let bestScore = Infinity;
        for (const [cx, cy] of cands) {
            const p: BubblePlacement = { id: r.id, cx, cy, w: r.w, h: r.h };
            clampInto(p, bounds);
            const score = hits(p) * 1000 + Math.abs(p.cx - r.ax) * 0.001 + Math.abs(p.cy - r.ay) * 0.001;
            if (score < bestScore) {
                bestScore = score;
                best = p;
                if (score < 1000) break;
            }
        }
        if (bestScore >= 1000) {
            for (let cy = bounds.minY + r.h / 2; cy <= bounds.maxY - r.h / 2 + 0.01; cy += 16) {
                for (let cx = bounds.minX + r.w / 2; cx <= bounds.maxX - r.w / 2 + 0.01; cx += 24) {
                    const p: BubblePlacement = { id: r.id, cx, cy, w: r.w, h: r.h };
                    if (hits(p) > 0) continue;
                    const dist = Math.hypot(cx - r.ax, (cy - r.ay) * 1.5);
                    if (bestScore >= 1000 || dist < bestScore) { best = p; bestScore = dist; }
                }
            }
        }
        placed.push(best!);
    }
    return placed;
}

/** 估算泡泡高度（CJK 字寬≈字級；固定泡泡寬度，依字數折行） */
export function estimateBubbleSize(text: string, cfg: StreetQHeadConfig): { w: number; h: number } {
    const b = cfg.bubble;
    const inner = b.widthPx - b.padPx * 2;
    const perLine = Math.max(1, Math.floor(inner / b.fontPx));
    const lines = Math.min(b.maxLinesCjk, Math.max(1, Math.ceil(text.length / perLine)));
    return { w: b.widthPx, h: Math.round(lines * b.fontPx * 1.25 + b.padPx * 2) };
}

// ───────────────────────────── 頭像來源（B 款 Q 大頭） ─────────────────────────────

export interface HeadSourceChoice { path: string; kind: 'qhead' | 'avatar'; circular: boolean }

/** 依資料表列出某武將的頭像候選（優先序＝headSource.order）；Q 頭本身已是圓形透明邊，立繪頭像要另用圓形遮罩 */
export function headSourceCandidates(cfg: StreetQHeadConfig, cast: StreetCastEntry): HeadSourceChoice[] {
    const hs = cfg.headSource;
    return hs.order.map((kind) => (kind === 'qhead'
        ? { path: `${hs.qheadDir}/${cast.id}${hs.qheadSuffix}/${hs.textureSub}`, kind, circular: true }
        : { path: cast.avatar, kind, circular: false }));
}

/** 取第一個存在的候選；全都沒有回 null */
export function resolveHeadSource(cfg: StreetQHeadConfig, cast: StreetQHeadConfig['cast'][number], exists: (path: string) => boolean): HeadSourceChoice | null {
    for (const c of headSourceCandidates(cfg, cast)) if (exists(c.path)) return c;
    return null;
}

// ───────────────────────────── 透視、站位、不疊 ─────────────────────────────

/** 依腳底 y（街道像素）線性插值的近大遠小倍率：最遠走道＝scaleFar，最近走道＝1 */
export function perspectiveScale(cfg: StreetQHeadConfig, y: number): number {
    const ys = cfg.lanes.map((l) => l.y * cfg.world.maskScale);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const t = hi > lo ? Math.max(0, Math.min(1, (y - lo) / (hi - lo))) : 1;
    return cfg.box.scaleFar + (1 - cfg.box.scaleFar) * t;
}

/** 某腳底 y 的整組高度（陰影到頭頂，街道像素） */
export function groupHeight(cfg: StreetQHeadConfig, y: number): number {
    return (cfg.box.liftD + 1 + (cfg.box.ringPx + cfg.box.outlinePx) * 2 / cfg.head.sizePx) * cfg.head.sizePx * perspectiveScale(cfg, y);
}

/** 上緣禁區：頭頂不得進入畫面上緣 topMarginPct，所以腳底 y 有下限；回傳實際用來畫的腳底 y */
export function renderFootY(cfg: StreetQHeadConfig, y: number): number {
    const minTop = cfg.box.topMarginPct * cfg.world.height;
    let fy = y;
    for (let i = 0; i < 4; i++) fy = Math.max(y, minTop + groupHeight(cfg, fy));
    return fy;
}

export interface SepItem { x: number; y: number }

/** 兩兩推開：頭徑 minGapD 倍內且垂直距離小於整組高度就沿 x 互推（每步最多 maxStep 像素）；回傳是否有動 */
export function separateActors(cfg: StreetQHeadConfig, items: SepItem[], maxStep: number): boolean {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
            const a = items[i];
            const b = items[j];
            const s = perspectiveScale(cfg, (a.y + b.y) / 2);
            const D = cfg.head.sizePx * s;
            if (Math.abs(a.y - b.y) >= groupHeight(cfg, (a.y + b.y) / 2) * 0.6) continue;
            const need = D * cfg.box.minGapD;
            const dx = b.x - a.x;
            if (Math.abs(dx) >= need) continue;
            const dir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const push = Math.min(maxStep, (need - Math.abs(dx)) / 2);
            a.x = clampWalkX(cfg, a.x - dir * push);
            b.x = clampWalkX(cfg, b.x + dir * push);
            moved = true;
        }
    }
    return moved;
}

// ───────────────────────────── 精力條（預留介面） ─────────────────────────────

/** 精力值來源：回傳 0～1；null＝這個武將沒有資料，用假資料 */
export type EnergySource = (generalId: string) => number | null;

/** 沒接真實精力值前的假資料：依 id 與時間在 0.3～1 之間緩慢起伏，讓三種顏色都看得到 */
export function fakeEnergy(id: string, seconds: number): number {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
    const phase = h / 997 * Math.PI * 2;
    return 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(phase + seconds * 0.05));
}

export function energyOf(id: string, seconds: number, source: EnergySource | null): number {
    const v = source ? source(id) : null;
    return v === null ? fakeEnergy(id, seconds) : Math.max(0, Math.min(1, v));
}

/**
 * 同一個場景擠很多人時，替第 k 位（0 起算）分配落腳點：
 * 先站店門口所在走道，滿了換到相鄰走道，再滿才往左右錯開；步距＝頭徑×最小間距，所以不會疊在一起。
 * 回傳走道序號與相對場景中心的 x 位移（像素）。
 */
export function crowdSlot(cfg: StreetQHeadConfig, venueLane: number, k: number): { lane: number; dx: number } {
    const laneCount = cfg.lanes.length;
    const order: number[] = [venueLane];
    for (let d = 1; d < laneCount; d++) {
        if (venueLane + d < laneCount) order.push(venueLane + d);
        if (venueLane - d >= 0) order.push(venueLane - d);
    }
    // 每條走道同一時間最多 2 人擠在同一場景：k 輪流分到各走道，輪數決定左右錯開幾格
    const perLane = 2;
    const lanesUsed = Math.min(order.length, 3);
    const lane = order[Math.floor(k / perLane) % lanesUsed];
    const round = Math.floor(k / (perLane * lanesUsed));
    const within = k % perLane;
    const idx = round * perLane + within; // 該走道上的第幾位
    const step = cfg.head.sizePx * cfg.box.minGapD * 1.1;
    const sign = idx % 2 === 0 ? -1 : 1;
    return { lane, dx: sign * step * Math.ceil(idx / 2) };
}
