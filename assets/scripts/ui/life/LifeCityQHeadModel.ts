/**
 * LifeCityQHeadModel — 城市地圖上的 Q 頭小人行為（純邏輯，不依賴 cc）
 *
 * 小人沿地圖道路逛店（全城圖用 data/life-city-qhead-roads.json，市井區街區圖用 data/life-market-map.json）：
 * 挑一家、走最短路、在店前停 4～9 秒、偶爾說一句（節奏沿用 prototypes/life-proto）。
 * 玩家可以戳、連戳、抓起、晃動、丟放。
 *  - 座標：地圖左下為原點、向右向上為正，單位是畫面像素；資料裡的座標是地圖寬高的 0~1。
 *  - 距離與速度都以「頭寬」為單位，換橫式直式或螢幕大小時手感相同。
 *  - 只算狀態，不存檔、不給獎勵；畫面由 cocos/LifeCityQHeadLayer 依 views() 畫。
 *  - 亂數由呼叫端傳入，方便測試重現。
 */
import { isAdultId, isLineBlockedFor } from '../../core/systems/AdultGate';
import { stableHash } from './StreetVisitorPool';

const MINOR_BARRED_BUILDINGS: readonly string[] = ['wine', 'tavern'];

export type CityEmote = 'heart' | 'anger' | 'sweat' | 'exclaim' | 'question' | 'music' | 'sleep' | 'tear' | 'starry' | 'dizzy' | 'hungry' | 'coin' | 'fire' | 'snicker' | 'scroll';

export interface CityLine { readonly key: string; readonly zh: string }
export type CityPoint = readonly [number, number];
export interface CityBuilding { readonly id: string; readonly rect: readonly [number, number, number, number]; readonly door: CityPoint }
/** headW＝頭寬占地圖寬的比例；count＝同時上街幾人；nodes＝路口；edges＝哪兩個路口相通；buildings 的 rect＝左、下、右、上 */
export interface CityRoads {
    readonly headW: number;
    readonly count: number;
    readonly nodes: Readonly<Record<string, CityPoint>>;
    readonly edges: readonly (readonly [string, string])[];
    readonly buildings: readonly CityBuilding[];
    /** 招牌：左、下、右、上。有給才會互相讓位並避開招牌（街區圖）；沒給就貼著路走（全城圖） */
    readonly signs?: readonly (readonly [number, number, number, number])[];
}
/** 兩人互動或撞上後的一種結局：a＝主動方，b＝另一方 */
export interface CityPairScene { readonly emoteA: CityEmote; readonly emoteB: CityEmote; readonly a: CityLine; readonly b: CityLine }
/** 指定兩人相遇時的對話：ids[0] 說 a，ids[1] 接 b；rival＝鬥嘴，玩家可以勸和 */
export interface CityPairTalk extends CityPairScene { readonly ids: readonly [string, string]; readonly rival: boolean }
export interface CityReaction { readonly emote: CityEmote; readonly line: CityLine }
export interface CityQHeadFile {
    /** 沒有自己台詞的人用這些 */
    readonly poke: readonly CityReaction[];
    readonly angry: readonly CityLine[];
    readonly dizzy: readonly CityLine[];
    readonly grabbed: readonly CityLine[];
    readonly meet: readonly CityPairScene[];
    readonly bump: readonly CityPairScene[];
    /** 在店前停下時說的話 */
    readonly stroll: readonly CityReaction[];
    readonly pairs: readonly CityPairTalk[];
    /** 勸和後兩人說的話 */
    readonly mediate: CityPairScene;
    /** 每人的步調：speed＝每秒走幾個頭寬，pause＝每走 PAUSE_SPAN 個頭寬停一下的機率；poke＝自己的台詞 */
    readonly cast: readonly { readonly id: string; readonly speed: number; readonly pause: number; readonly poke: readonly CityReaction[] }[];
    /** 沒有專屬反應的建築用這些 */
    readonly visitAny: readonly CityReaction[];
    /** 從建築出來的反應；鍵＝建築 id */
    readonly visit: Readonly<Record<string, readonly CityReaction[]>>;
}

export type CityQState = 'walk' | 'idle' | 'poked' | 'chase' | 'held' | 'fly' | 'dizzy' | 'inside' | 'talk' | 'bump';

export interface CityQView {
    readonly id: string;
    readonly state: CityQState;
    /** 腳底位置（像素） */
    readonly x: number;
    readonly y: number;
    /** 離地高度（像素） */
    readonly hop: number;
    /** 傾斜角度，逆時針為正 */
    readonly rot: number;
    /** 垂直壓扁拉長倍數，1＝原樣 */
    readonly squash: number;
    /** 面向：1 右、-1 左 */
    readonly dir: 1 | -1;
    readonly visible: boolean;
    readonly emote: CityEmote | null;
    readonly line: CityLine | null;
    /** 正在跟誰鬥嘴、可以勸和；沒有就是 null */
    readonly quarrel: string | null;
}

const PAUSE_SPAN = 4;
const TALK_SEC = 2.8;
const PAIR_TALK_SEC = 5;
/** 對方接話前等多久 */
const REPLY_SEC = 1.5;
const CHASE_SPEED = 3.4;
/** 每走一個頭寬彈幾下 */
const HOPS_PER_HEAD = 3.4;
const STROLL_LINE_CHANCE = 0.6;
const POKE_WINDOW = 1.6;
const POKES_TO_ANGER = 5;
const CHASE_SEC = 4;
const BUMP_DIST = 0.95;
const BUMP_COOLDOWN = 6;
const DROP_NEAR = 1.25;
const SHAKE_STEP = 0.35;
const SHAKE_TURNS = 5;
const SHAKE_WINDOW = 2;
const LINE_SEC = 2.2;
/** 閒話（看路那組撞人台詞）同一句隔這麼久才能再說；同時間最多一組撞人台詞冒泡 */
const BUMP_LINE_REPEAT_SEC = 60;
/** 錯身讓位（都以頭寬計）：左右比 LANE_FULL 近就要上下錯開 LANE_GAP（一顆頭加名牌）；比 LANE_START 近就開始讓 */
const LANE_FULL = 1.08;
const LANE_START = 2;
const LANE_GAP = 1.42;
/** 面對面的兩人左右至少隔多遠 */
const FACE_GAP = 1.08;
const LANE_MAX = 2.5;
/** 讓位與回到路上的速度（頭寬／秒） */
const LANE_SPEED = 2.2;
const LANE_BACK = 0.8;
/** 點在小人中心多遠以內算戳他（頭寬） */
const TAP_REACH = 1.1;
/** 剛戳過人的這段時間不進店 */
const POKE_GUARD_SEC = 0.5;

interface Agent {
    id: string;
    state: CityQState;
    x: number; y: number;
    /** 讓位的偏移；畫面位置＝x+ox、y+oy */
    ox: number; oy: number;
    from: string; to: string; t: number;
    /** 要去哪個路口（通常是某家店前） */
    goal: string;
    speed: number; pause: number;
    clock: number;
    left: number;
    dir: 1 | -1;
    pokes: number; pokeLeft: number;
    cooldown: number;
    emote: CityEmote | null; emoteLeft: number;
    line: CityLine | null; lineLeft: number;
    fly: { sx: number; sy: number; ex: number; ey: number; dur: number; height: number; then: () => void } | null;
    /** 撞開方向 */
    push: 1 | -1;
    building: string;
    partner: string | null;
    quarrel: boolean;
    /** 等一下才說的話 */
    next: { sec: number; emote: CityEmote; line: CityLine } | null;
    shake: { lastX: number; way: number; turns: number; left: number; dizzy: boolean };
}

export class LifeCityQHeadModel {
    private readonly agents: Agent[] = [];
    private readonly head: number;
    private readonly neighbours = new Map<string, string[]>();
    /** 店前的路口 */
    private readonly stops: string[] = [];
    private pointer = { x: 0, y: 0 };
    private sincePoke = Infinity;
    /** 模擬時鐘（秒）；撞人台詞的不重複、同時只一組都靠它 */
    private clock = 0;
    /** 目前這組撞人台詞還在冒泡的剩餘秒數 */
    private bumpBusy = 0;
    /** 每句撞人台詞上次說的時間（模擬時鐘） */
    private readonly bumpLineAt = new Map<string, number>();

    constructor(
        private readonly file: CityQHeadFile,
        private readonly roads: CityRoads,
        private readonly mapW: number,
        private readonly mapH: number,
        ids: readonly string[],
        private readonly rng: () => number = Math.random,
    ) {
        this.head = roads.headW * mapW;
        for (const [a, b] of roads.edges) {
            this.neighbours.set(a, [...(this.neighbours.get(a) ?? []), b]);
            this.neighbours.set(b, [...(this.neighbours.get(b) ?? []), a]);
        }
        for (const b of roads.buildings) {
            const d = (n: string): number => Math.hypot(this.px(n).x - b.door[0] * mapW, this.px(n).y - b.door[1] * mapH);
            const near = Object.keys(roads.nodes).reduce((best, n) => (d(n) < d(best) ? n : best));
            if (!this.stops.includes(near)) this.stops.push(near);
        }
        // 開場站位：每個人都挑離已站好的人最遠的路面，不會擠在一起
        const spots: { e: readonly [string, string]; at: number; x: number; y: number }[] = [];
        for (const e of roads.edges) {
            const p = this.px(e[0]);
            const q = this.px(e[1]);
            for (const at of [0.1, 0.3, 0.5, 0.7, 0.9]) spots.push({ e, at, x: p.x + (q.x - p.x) * at, y: p.y + (q.y - p.y) * at });
        }
        ids.forEach((id, i) => {
            const room = (s: { x: number; y: number }): number => Math.min(Infinity, ...this.agents.map((a) => Math.hypot(a.x - s.x, a.y - s.y)));
            const { e, at } = spots.reduce((best, s) => (room(s) > room(best) ? s : best));
            const flip = i % 2 === 1;
            const pace = file.cast.find((c) => c.id === id);
            const a: Agent = {
                id, state: 'walk', x: 0, y: 0, ox: 0, oy: 0, from: flip ? e[1] : e[0], to: flip ? e[0] : e[1], t: flip ? 1 - at : at, goal: '', speed: pace?.speed ?? 0.6, pause: pace?.pause ?? 0.3, clock: rng() * 2, left: 0, dir: 1,
                pokes: 0, pokeLeft: 0, cooldown: 2, emote: null, emoteLeft: 0, line: null, lineLeft: 0, fly: null, push: 1, building: '', partner: null, quarrel: false, next: null,
                shake: { lastX: 0, way: 0, turns: 0, left: 0, dizzy: false },
            };
            this.agents.push(a);
            this.newGoal(a);
            this.follow(a);
        });
        this.makeRoom(Infinity); // 開場就站開
    }

    public get headSize(): number { return this.head; }

    /** 剛戳過小人：這時候點到店不進去，免得連戳時誤進店 */
    public get justPoked(): boolean { return this.sincePoke < POKE_GUARD_SEC; }

    /** 點在誰身上或旁邊（取最近的）；minReach＝至少要多寬容（地圖單位） */
    public headNear(x: number, y: number, minReach = 0): string | null {
        let best: string | null = null;
        let min = Math.max(TAP_REACH * this.head, minReach);
        for (const v of this.views()) {
            if (!v.visible) continue;
            const low = v.y + this.head * 0.5;
            const dy = y - Math.max(low, Math.min(low + v.hop, y)); // 跳起來時，腳下和空中都算
            const d = Math.hypot(x - v.x, dy);
            if (d <= min) { min = d; best = v.id; }
        }
        return best;
    }

    /** 遠的在前、近的在後（照這個順序畫，近的會蓋住遠的）；被抓著的永遠最後 */
    public views(): CityQView[] {
        const depth = (a: Agent): number => (a.state === 'held' ? -1 : a.y + a.oy);
        return this.agents.slice().sort((p, q) => depth(q) - depth(p)).map((a) => this.viewOf(a));
    }

    public update(dtRaw: number): void {
        const dt = Math.min(dtRaw, 0.1); // 切回分頁時不要一次跳太遠
        this.clock += dt;
        this.bumpBusy = Math.max(0, this.bumpBusy - dt);
        for (const a of this.agents) this.step(a, dt);
        this.checkBumps();
        this.sincePoke += dt;
        this.makeRoom(dt);
    }

    /** 靠太近的人互相讓開、也避開招牌，頭和名牌都不疊；只改畫面位置，走路路線不變 */
    private makeRoom(dt: number): void {
        if (!this.roads.signs) return;
        const h = this.head;
        const list = this.agents.filter((a) => a.state !== 'held' && a.state !== 'fly' && a.state !== 'chase' && a.state !== 'inside');
        const back = Math.min(1, dt) * LANE_BACK * h;
        const ease = (v: number): number => Math.sign(v) * Math.max(0, Math.abs(v) - back);
        const want = list.map((a) => ({ a, x: ease(a.ox), y: ease(a.oy) }));
        for (let pass = 0; pass < 16; pass++) {
            for (let i = 0; i < want.length; i++) {
                for (let j = i + 1; j < want.length; j++) {
                    const p = want[i];
                    const q = want[j];
                    const dx = q.a.x + q.x - p.a.x - p.x;
                    const dy = q.a.y + q.y - p.a.y - p.y;
                    if (p.a.partner === q.a.id) {
                        const lack = FACE_GAP * h - Math.abs(dx);
                        if (lack <= 0) continue;
                        const side = dx < 0 ? -1 : 1;
                        p.x -= (side * lack) / 2;
                        q.x += (side * lack) / 2;
                        continue;
                    }
                    const near = Math.min(1, (LANE_START - Math.abs(dx) / h) / (LANE_START - LANE_FULL));
                    const lack = near * LANE_GAP * h - Math.abs(dy);
                    if (near <= 0 || lack <= 0) continue;
                    const side = dy < 0 ? -1 : 1;
                    p.y -= (side * lack) / 2;
                    q.y += (side * lack) / 2;
                }
            }
            for (const w of want) {
                this.dodgeSigns(w);
                w.x = this.keepIn(w.x, w.a.x, h * 0.55, this.mapW - h * 0.55);
                w.y = this.keepIn(w.y, w.a.y, h * 0.42, this.mapH - h * 1.05);
            }
        }
        const step = LANE_SPEED * h * dt;
        for (const { a, x, y } of want) {
            a.ox += Math.max(-step, Math.min(step, x - a.ox));
            a.oy += Math.max(-step, Math.min(step, y - a.oy));
        }
    }

    /** 壓到招牌就往最近的一邊挪開（人的範圍＝頭加腳下的名牌） */
    private dodgeSigns(w: { a: Agent; x: number; y: number }): void {
        const h = this.head;
        for (const [l, b, r, t] of this.roads.signs ?? []) {
            const x = w.a.x + w.x;
            const y = w.a.y + w.y;
            const left = x + h * 0.52 - l * this.mapW;
            const right = r * this.mapW - x + h * 0.52;
            const down = y + h * 1.02 - b * this.mapH;
            const up = t * this.mapH - y + h * 0.42;
            const min = Math.min(left, right, down, up);
            if (min <= 0) continue;
            if (min === left) w.x -= left;
            else if (min === right) w.x += right;
            else if (min === down) w.y -= down;
            else w.y += up;
        }
    }

    /** 讓位不超過上限，也不出地圖 */
    private keepIn(off: number, base: number, lo: number, hi: number): number {
        const max = LANE_MAX * this.head;
        return Math.max(Math.min(0, Math.max(-max, lo - base)), Math.min(Math.max(0, Math.min(max, hi - base)), off));
    }

    /** 讓位偏移併進實際位置（要離開路面時） */
    private settle(a: Agent): void {
        a.x += a.ox;
        a.y += a.oy;
        a.ox = 0;
        a.oy = 0;
    }

    /** 手指位置（追手指與抓起時用） */
    public movePointer(x: number, y: number): void {
        this.pointer = { x, y };
    }

    /** 戳一下。連戳五下會生氣追手指 */
    public poke(id: string): void {
        const a = this.find(id);
        if (!a || a.state === 'held' || a.state === 'fly' || a.state === 'inside' || a.state === 'chase') return;
        this.release(a);
        this.sincePoke = 0;
        a.pokes = a.pokeLeft > 0 ? a.pokes + 1 : 1;
        a.pokeLeft = POKE_WINDOW;
        if (a.pokes >= POKES_TO_ANGER) {
            a.pokes = 0;
            this.settle(a);
            this.enter(a, 'chase', CHASE_SEC);
            this.show(a, 'anger', this.pick(this.file.angry), CHASE_SEC);
            return;
        }
        const own = this.file.cast.find((c) => c.id === id)?.poke ?? [];
        const r = this.pick(own.length > 0 ? own : this.file.poke);
        this.enter(a, 'poked', 0.7);
        this.show(a, r.emote, r.line);
    }

    /** 站住（圓形選單開著時）；屋裡、飛行中、被抓著不動 */
    public stand(id: string, sec: number): void {
        const a = this.find(id);
        if (!a || a.state === 'held' || a.state === 'fly' || a.state === 'inside') return;
        this.release(a);
        this.enter(a, 'idle', sec);
    }

    /** 勸和：鬥嘴中的兩人各退一步。不影響好感 */
    public mediate(id: string): boolean {
        const a = this.find(id);
        const b = a?.partner ? this.find(a.partner) : null;
        if (!a || !b || !a.quarrel || a.state !== 'talk' || b.state !== 'talk') return false;
        const s = this.file.mediate;
        this.talk(a, b, s, TALK_SEC, false);
        return true;
    }

    /** 抓起；在屋裡或飛行中抓不到 */
    public grab(id: string): boolean {
        const a = this.find(id);
        if (!a || a.state === 'inside' || a.state === 'fly') return false;
        this.release(a);
        this.settle(a);
        this.enter(a, 'held', 0);
        a.shake = { lastX: this.pointer.x, way: 0, turns: 0, left: 0, dizzy: false };
        this.show(a, 'exclaim', this.pick(this.file.grabbed));
        return true;
    }

    /** 放手：旁邊有人就互動，在建築上就彈進門，否則落回最近的路 */
    public drop(id: string): 'meet' | 'visit' | 'road' | null {
        const a = this.find(id);
        if (!a || a.state !== 'held') return null;
        const dizzy = a.shake.dizzy;
        const other = this.nearestFree(a);
        if (other) {
            this.settle(other);
            const side = a.x < other.x ? -1 : 1;
            const spot = this.snap(other.x + side * this.head * FACE_GAP, other.y);
            // 路太窄時貼著對方站，仍保持左右分開
            const ex = Math.abs(spot.x - other.x) < this.head * FACE_GAP ? other.x + side * this.head * FACE_GAP : spot.x;
            other.partner = a.id;
            a.partner = other.id;
            this.enter(other, 'talk', 9);
            this.flyTo(a, ex, spot.y, 0.3, 0.5, () => this.beginTalk(a, other));
            return 'meet';
        }
        const px = a.x / this.mapW;
        const py = (a.y + this.head * 0.5) / this.mapH;
        const b = this.roads.buildings.find((v) => px >= v.rect[0] && px <= v.rect[2] && py >= v.rect[1] && py <= v.rect[3]);
        const s = this.snap(a.x, a.y);
        const onRoad = Math.hypot(a.x - s.x, a.y - s.y) < this.head * 0.3; // 店前的路貼著店，腳在路上就算放回路上
        // 未成年拖到酒鋪不進門，落回路上（名單 id 用底線）
        const barred = !!b && MINOR_BARRED_BUILDINGS.includes(b.id) && !isAdultId(a.id.replace(/_/g, '-'));
        if (b && !onRoad && !barred) {
            this.flyTo(a, b.door[0] * this.mapW, b.door[1] * this.mapH, 0.55, 1.2, () => {
                a.building = b.id;
                a.emote = null;
                a.line = null;
                this.enter(a, 'inside', 2 + this.rng() * 2);
            });
            return 'visit';
        }
        this.flyTo(a, s.x, s.y, 0.4, 0.8, () => {
            if (!dizzy) { this.toRoad(a); return; }
            this.enter(a, 'dizzy', 2.6);
            this.show(a, 'dizzy', this.pick(this.file.dizzy), 2.6);
        });
        return 'road';
    }

    private step(a: Agent, dt: number): void {
        a.clock += dt;
        a.cooldown = Math.max(0, a.cooldown - dt);
        a.pokeLeft = Math.max(0, a.pokeLeft - dt);
        a.emoteLeft -= dt;
        if (a.emoteLeft <= 0) a.emote = null;
        a.lineLeft -= dt;
        if (a.lineLeft <= 0) a.line = null;
        if (a.next) {
            a.next.sec -= dt;
            if (a.next.sec <= 0) this.show(a, a.next.emote, a.next.line, a.left); // 說到散場
        }
        switch (a.state) {
            case 'walk': this.walk(a, dt); return;
            case 'chase': this.chase(a, dt); return;
            case 'held': this.hold(a, dt); return;
            case 'fly': this.flyStep(a, dt); return;
            default: break;
        }
        a.left -= dt;
        if (a.left > 0) return;
        if (a.state === 'inside') this.leaveBuilding(a);
        else if (a.state === 'bump') {
            a.partner = null;
            this.newGoal(a); // 撞完各走各的
            this.enter(a, 'idle', 1.5);
        } else {
            this.release(a);
            this.toRoad(a);
        }
    }

    private walk(a: Agent, dt: number): void {
        const p = this.px(a.from);
        const q = this.px(a.to);
        const len = Math.max(1, Math.hypot(q.x - p.x, q.y - p.y));
        a.t += (a.speed * this.head * dt) / len;
        if (a.t >= 1) {
            const here = a.to;
            if (here === a.goal) {
                // 到店前：停一陣子，有時說一句
                a.from = here;
                a.to = (this.neighbours.get(here) ?? [a.from])[0];
                a.t = 0;
                this.enter(a, 'idle', 4 + this.rng() * 5);
                if (this.rng() < STROLL_LINE_CHANCE) {
                    const r = this.pick(this.file.stroll);
                    this.show(a, r.emote, r.line, 2.6);
                }
                this.newGoal(a);
            } else {
                const dist = this.distances(a.goal);
                const cost = (n: string): number => this.span(here, n) + (dist.get(n) ?? Infinity);
                a.to = (this.neighbours.get(here) ?? [a.from]).reduce((best, n) => (cost(n) < cost(best) ? n : best));
                a.from = here;
                a.t = 0;
                if (this.rng() < a.pause * Math.min(1, len / (PAUSE_SPAN * this.head))) this.enter(a, 'idle', 1.2 + this.rng() * 2.2); // 半路看看四周
            }
        }
        this.follow(a);
    }

    private chase(a: Agent, dt: number): void {
        const dx = this.pointer.x - a.x;
        const dy = this.pointer.y - this.head * 0.5 - a.y;
        const d = Math.hypot(dx, dy);
        const move = CHASE_SPEED * this.head * dt;
        a.left -= dt;
        if (d > move) {
            a.x += (dx / d) * move;
            a.y += (dy / d) * move;
            if (Math.abs(dx) > 1) a.dir = dx > 0 ? 1 : -1;
        }
        if (a.left <= 0) this.goHome(a);
    }

    private hold(a: Agent, dt: number): void {
        const s = a.shake;
        const dx = this.pointer.x - s.lastX;
        s.left -= dt;
        if (s.left <= 0) s.turns = 0;
        if (Math.abs(dx) >= SHAKE_STEP * this.head) {
            const way = dx > 0 ? 1 : -1;
            if (s.way !== 0 && way !== s.way) {
                s.turns++;
                s.left = SHAKE_WINDOW;
            }
            s.way = way;
            s.lastX = this.pointer.x;
        }
        if (s.turns >= SHAKE_TURNS && !s.dizzy) {
            s.dizzy = true;
            this.show(a, 'dizzy', this.pick(this.file.dizzy), 60);
            a.lineLeft = LINE_SEC;
        }
        a.x = this.pointer.x;
        a.y = this.pointer.y - this.head * 0.6;
    }

    private flyStep(a: Agent, dt: number): void {
        const f = a.fly!;
        a.left += dt;
        const k = Math.min(1, a.left / f.dur);
        a.x = f.sx + (f.ex - f.sx) * k;
        a.y = f.sy + (f.ey - f.sy) * k;
        if (k < 1) return;
        a.fly = null;
        f.then();
    }

    private checkBumps(): void {
        for (let i = 0; i < this.agents.length; i++) {
            const a = this.agents[i];
            if (a.state !== 'walk' || a.cooldown > 0) continue;
            for (let j = i + 1; j < this.agents.length; j++) {
                const b = this.agents[j];
                if (b.state !== 'walk' || b.cooldown > 0) continue;
                if (Math.hypot(a.x - b.x, a.y - b.y) > BUMP_DIST * this.head) continue;
                const pair = this.pairOf(a, b);
                if (pair) { this.talk(pair.first, pair.second, pair.scene, PAIR_TALK_SEC, pair.scene.rival, REPLY_SEC); break; }
                // 撞還是要撞（讓位、分開）；只有台詞受限：同時只一組、同一句 60 秒內不重複
                const scene = this.bumpBusy > 0 ? null : this.pickFreshBump();
                a.push = a.x <= b.x ? -1 : 1;
                b.push = a.push === 1 ? -1 : 1;
                a.partner = b.id;
                b.partner = a.id;
                for (const v of [a, b]) {
                    this.enter(v, 'bump', 1.6);
                    v.dir = v.push === 1 ? -1 : 1; // 面對面
                    v.cooldown = BUMP_COOLDOWN;
                }
                if (scene) {
                    this.show(a, scene.emoteA, scene.a);
                    this.show(b, scene.emoteB, scene.b);
                    this.bumpBusy = LINE_SEC;
                    this.bumpLineAt.set(scene.a.key, this.clock);
                    this.bumpLineAt.set(scene.b.key, this.clock);
                }
                break;
            }
        }
    }

    /** 挑一組兩句都能說（超過不重複時間）的撞人台詞；沒有就回 null，這次撞了但不說話 */
    private pickFreshBump(): CityPairScene | null {
        const fresh = this.file.bump.filter((s) => this.bumpFresh(s));
        return fresh.length > 0 ? this.pick(fresh) : null;
    }

    /** 這組撞人台詞的兩句都超過不重複時間，才能說 */
    private bumpFresh(s: CityPairScene): boolean {
        return [s.a.key, s.b.key].every((k) => {
            const at = this.bumpLineAt.get(k);
            return at === undefined || this.clock - at >= BUMP_LINE_REPEAT_SEC;
        });
    }

    private beginTalk(a: Agent, b: Agent): void {
        if (b.state !== 'talk' || b.partner !== a.id) { this.toRoad(a); return; }
        const pair = this.pairOf(a, b);
        if (pair) this.talk(pair.first, pair.second, pair.scene, PAIR_TALK_SEC, pair.scene.rival, REPLY_SEC);
        else this.talk(a, b, this.pick(this.file.meet), TALK_SEC, false);
    }

    /** 這兩人有沒有專屬對話；first 先開口 */
    private pairOf(a: Agent, b: Agent): { first: Agent; second: Agent; scene: CityPairTalk } | null {
        const has = this.file.pairs.filter((p) => p.ids.includes(a.id) && p.ids.includes(b.id));
        if (has.length === 0) return null;
        const scene = this.pick(has);
        return scene.ids[0] === a.id ? { first: a, second: b, scene } : { first: b, second: a, scene };
    }

    /** 兩人面對面說話；reply＞0 時 b 晚一點才接話 */
    private talk(a: Agent, b: Agent, s: CityPairScene, sec: number, quarrel: boolean, reply = 0): void {
        for (const [v, o] of [[a, b], [b, a]]) {
            this.enter(v, 'talk', sec);
            v.partner = o.id;
            v.dir = v.x < o.x || (v.x === o.x && v === a) ? 1 : -1;
            v.cooldown = sec + BUMP_COOLDOWN;
            v.quarrel = quarrel;
        }
        this.show(a, s.emoteA, s.a, sec);
        if (reply > 0) {
            this.show(b, null, null);
            b.next = { sec: reply, emote: s.emoteB, line: s.b };
        } else this.show(b, s.emoteB, s.b, sec);
    }

    private leaveBuilding(a: Agent): void {
        const list = this.file.visit[a.building] ?? this.file.visitAny;
        // 名單 id 用底線（zhao_yun），名冊用連字號
        const allowed = list.filter((x) => !isLineBlockedFor(a.id.replace(/_/g, '-'), x.line.zh));
        const r = this.pick(allowed.length > 0 ? allowed : this.file.visitAny);
        this.goHome(a);
        this.show(a, r.emote, r.line, 2.8);
    }

    /** 跳回最近的路上接著走 */
    private goHome(a: Agent): void {
        const s = this.snap(a.x, a.y);
        this.flyTo(a, s.x, s.y, 0.45, 0.7, () => this.toRoad(a));
    }

    private toRoad(a: Agent): void {
        const s = this.snap(a.x, a.y);
        // 從落點走向目標較近的那一頭
        const dist = this.distances(a.goal);
        const len = this.span(s.from, s.to);
        const back = s.t * len + (dist.get(s.from) ?? 0) < (1 - s.t) * len + (dist.get(s.to) ?? 0);
        a.from = back ? s.to : s.from;
        a.to = back ? s.from : s.to;
        a.t = back ? 1 - s.t : s.t;
        a.cooldown = Math.max(a.cooldown, 2);
        this.enter(a, 'walk', 0);
        this.follow(a);
    }

    /** 挑下一家店；盡量挑沒有人要去的，免得擠在同一個門口 */
    private newGoal(a: Agent): void {
        const free = (n: string): boolean => n !== a.goal && this.agents.every((b) => b === a || b.goal !== n);
        const shops = this.stops.filter(free);
        const anywhere = Object.keys(this.roads.nodes).filter(free);
        a.goal = this.pick(shops.length > 0 ? shops : anywhere.length > 0 ? anywhere : this.stops);
    }

    /** 每個路口到目標的最短路長（路口很少，直接反覆放寬） */
    private distances(goal: string): Map<string, number> {
        const dist = new Map<string, number>([[goal, 0]]);
        for (let changed = true; changed;) {
            changed = false;
            for (const [p, q] of this.roads.edges) {
                const len = this.span(p, q);
                for (const [u, v] of [[p, q], [q, p]]) {
                    const d = (dist.get(u) ?? Infinity) + len;
                    if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); changed = true; }
                }
            }
        }
        return dist;
    }

    private span(p: string, q: string): number {
        return Math.hypot(this.px(p).x - this.px(q).x, this.px(p).y - this.px(q).y);
    }

    /** 中斷互動時，讓還在等的另一方回去走路 */
    private release(a: Agent): void {
        const b = a.partner ? this.find(a.partner) : null;
        a.partner = null;
        if (!b || b.partner !== a.id) return;
        b.partner = null;
        if (b.state === 'talk') this.toRoad(b);
    }

    private flyTo(a: Agent, ex: number, ey: number, dur: number, height: number, then: () => void): void {
        this.settle(a);
        a.fly = { sx: a.x, sy: a.y, ex, ey, dur, height: height * this.head, then };
        if (Math.abs(ex - a.x) > 1) a.dir = ex > a.x ? 1 : -1;
        this.enter(a, 'fly', 0);
    }

    private enter(a: Agent, state: CityQState, left: number): void {
        a.state = state;
        a.left = left;
        a.clock = 0;
        a.quarrel = false;
        a.next = null;
    }

    private show(a: Agent, emote: CityEmote | null, line: CityLine | null, sec = LINE_SEC): void {
        a.emote = emote;
        a.emoteLeft = sec;
        a.line = line;
        a.lineLeft = sec;
        a.next = null;
    }

    private nearestFree(a: Agent): Agent | null {
        let best: Agent | null = null;
        let min = DROP_NEAR * this.head;
        for (const b of this.agents) {
            if (b === a || (b.state !== 'walk' && b.state !== 'idle')) continue;
            const d = Math.hypot(a.x - b.x - b.ox, a.y - b.y - b.oy);
            if (d < min) { min = d; best = b; }
        }
        return best;
    }

    /** 離某點最近的道路位置 */
    private snap(x: number, y: number): { x: number; y: number; from: string; to: string; t: number } {
        let best = { x, y, from: this.roads.edges[0][0], to: this.roads.edges[0][1], t: 0 };
        let min = Infinity;
        for (const [from, to] of this.roads.edges) {
            const p = this.px(from);
            const q = this.px(to);
            const vx = q.x - p.x;
            const vy = q.y - p.y;
            const t = Math.max(0, Math.min(1, ((x - p.x) * vx + (y - p.y) * vy) / Math.max(1, vx * vx + vy * vy)));
            const sx = p.x + vx * t;
            const sy = p.y + vy * t;
            const d = Math.hypot(x - sx, y - sy);
            if (d < min) { min = d; best = { x: sx, y: sy, from, to, t }; }
        }
        return best;
    }

    private follow(a: Agent): void {
        const p = this.px(a.from);
        const q = this.px(a.to);
        a.x = p.x + (q.x - p.x) * a.t;
        a.y = p.y + (q.y - p.y) * a.t;
        if (Math.abs(q.x - p.x) > 1) a.dir = q.x > p.x ? 1 : -1;
    }

    private px(node: string): { x: number; y: number } {
        const n = this.roads.nodes[node];
        return { x: n[0] * this.mapW, y: n[1] * this.mapH };
    }

    private find(id: string): Agent | null { return this.agents.find((a) => a.id === id) ?? null; }
    private pick<T>(list: readonly T[]): T { return list[Math.min(list.length - 1, Math.floor(this.rng() * list.length))]; }

    private viewOf(a: Agent): CityQView {
        const h = this.head;
        let x = a.x + a.ox;
        let hop = 0;
        let rot = 0;
        let squash = 1;
        const c = a.clock;
        if (a.state === 'walk' || a.state === 'chase') {
            const chase = a.state === 'chase';
            const swing = Math.sin(c * (chase ? 4 : a.speed * HOPS_PER_HEAD) * Math.PI);
            hop = Math.abs(swing) * h * (chase ? 0.3 : 0.15);
            squash = 0.96 + Math.abs(swing) * 0.06;
            rot = swing * (chase ? 10 : 6);
        } else if (a.state === 'idle' || a.state === 'talk') {
            squash = 1 + Math.sin(c * 5) * 0.025;
            rot = Math.sin(c * 4) * 4;
        } else if (a.state === 'poked') {
            const k = Math.min(1, c / 0.7);
            hop = Math.sin(k * Math.PI) * h * 0.7;
            squash = k < 0.15 ? 0.8 : 1.05;
        } else if (a.state === 'held') {
            rot = a.shake.dizzy ? Math.sin(c * 14) * 22 : Math.sin(c * 8) * 10;
            squash = 1.06;
        } else if (a.state === 'dizzy') {
            rot = Math.sin(c * 5) * 18;
            x += Math.sin(c * 2.5) * h * 0.12;
        } else if (a.state === 'fly' && a.fly) {
            const k = Math.min(1, a.left / a.fly.dur);
            hop = Math.sin(k * Math.PI) * a.fly.height;
            rot = -a.dir * 360 * k;
        } else if (a.state === 'bump') {
            const k = Math.min(1, c / 0.45);
            hop = Math.sin(k * Math.PI) * h * 0.4;
            x += a.push * h * 0.45 * Math.sin((k * Math.PI) / 2) * Math.min(1, (1.6 - c) / 0.4);
            rot = -a.push * 20 * (1 - k);
        }
        return { id: a.id, state: a.state, x, y: a.y + a.oy, hop, rot, squash, dir: a.dir, visible: a.state !== 'inside', emote: a.emote, line: a.line, quarrel: a.quarrel ? a.partner : null };
    }
}

/** 街上補位的排序：只看種子（季｜時段｜區）與人物 id，同樣的時候進同一區是同一批人 */
export function cityFillerOrder<T extends { readonly id: string }>(pool: readonly T[], seed: string): T[] {
    return pool.map((c) => ({ c, k: stableHash(`${seed}|${c.id}`) }))
        .sort((a, b) => a.k - b.k || (a.c.id < b.c.id ? -1 : 1))
        .map((v) => v.c);
}
