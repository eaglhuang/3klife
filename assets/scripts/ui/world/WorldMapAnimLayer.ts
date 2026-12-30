/**
 * WorldMapAnimLayer — 天下大地圖事件動畫的排程與節點池（army／duel／flag）。
 *
 * - play(job)：加入佇列，能開始就立刻開始。
 * - 同時上限：事件動畫 ≤4；duel ≤1（它會佔 Q 頭）。超出的排隊，佇列最多 8 件，滿了丟最舊的。
 * - 30 FPS：update(dt) 累積時間，每 1/30 秒才推進一次。
 * - 節點全部事先建好放在池裡（小兵 16、旗 8、粒子點 40、Q 頭 14），動畫期間不新建節點。
 * - 整層 hidden 時由面板把 host.active 設為 false；clear() 會還回所有節點。
 *
 * 座標：host 必須是地圖內容節點的子節點（錨點置中，單位＝地圖像素 mapW×mapH）。
 */
import { Color, Label, Node } from 'cc';
import { QActorPool } from '../../shared/presentation/anim/QActorPool';
import { createQHeadPool, type QHeadView } from '../../shared/presentation/anim/cocos/QAnimCocosView';
import { ArmyPlayback, DuelPlayback, FlagPlayback, makeGfxItem, type AnimCtx, type GfxItem, type Playback } from './anim/WorldMapAnimPlayback';
import { FrontierPlayback } from './anim/FrontierPlayback';
import type { AnimJob } from './anim/WorldMapContracts';
import { WorldMapFaces } from './anim/WorldMapQFaces';
import { DISASTER_AREA_CONCURRENT, DisasterPlayback, isDisasterKind, type DisasterJob } from './anim/WorldDisasterPlayback';

const MAX_EVENTS = 4;
const MAX_DUEL = 1;
const MAX_QUEUE = 8;
const FRAME_SEC = 1 / 30;
const POOL_FLAGS = 8;
const POOL_DOTS = 40;
/** 一組行軍＝3 顆 Q 頭（主將＋2 隨從），交戰＝2 顆；同時組數 ≤4（含 duel ≤1）→ 最多 3×3＋2＝11，留 14 */
const POOL_HEADS = 14;

interface Running {
    readonly pb: Playback;
    elapsed: number;
}

export class WorldMapAnimLayer {
    private readonly _host: Node;
    private readonly _ctx: AnimCtx;
    private readonly _running: Running[] = [];
    private readonly _queue: (AnimJob | DisasterJob)[] = [];
    private _acc = 0;

    constructor(host: Node) {
        this._host = host;
        const flags = new QActorPool<GfxItem>(() => makeGfxItem(host, 'flag'), POOL_FLAGS, (it) => { it.node.active = false; });
        const dots = new QActorPool<GfxItem>(() => makeGfxItem(host, 'dot'), POOL_DOTS, (it) => { it.node.active = false; });
        const heads: QActorPool<QHeadView> = createQHeadPool(POOL_HEADS);
        const sealNode = new Node('world_seal');
        sealNode.layer = host.layer;
        const label = sealNode.addComponent(Label);
        label.fontSize = 22;
        label.lineHeight = 24;
        label.isBold = true;
        label.color = new Color(200, 40, 30, 255);
        sealNode.active = false;
        host.addChild(sealNode);
        this._ctx = {
            host,
            mapW: 1280,
            mapH: 960,
            lowEnd: false,
            flags,
            dots,
            heads,
            faces: new WorldMapFaces(),
            seal: { node: sealNode, label },
        };
        // 面板第一次建立時就預載兩顆 Q 頭，第一組行軍才不會先露出方塊頭
        this._ctx.faces.ensureLoaded();
    }

    /** 地圖內容尺寸（0..1 座標換算用）。 */
    public setMapSize(w: number, h: number): void {
        this._ctx.mapW = w;
        this._ctx.mapH = h;
    }

    /** 低階機降級：小兵數減半、交戰頭縮小。 */
    public setLowEnd(on: boolean): void {
        this._ctx.lowEnd = on;
    }

    /** 送入一件動畫；能開始就開始，否則排隊。回傳 false 表示佇列已丟棄最舊的一件（仍會加入）。 */
    public play(job: AnimJob | DisasterJob): boolean {
        let dropped = false;
        if (this._queue.length >= MAX_QUEUE) {
            this._queue.shift();
            dropped = true;
        }
        this._queue.push(job);
        const j = job as { rulerId?: string; rulerA?: string; rulerB?: string };
        this._ctx.faces.prefetch([j.rulerId, j.rulerA, j.rulerB]);
        this._pump();
        return !dropped;
    }

    /** 每幀呼叫；內部 30 FPS 節流。 */
    public update(dt: number): void {
        this._acc += dt;
        if (this._acc < FRAME_SEC) return;
        const step = this._acc;
        this._acc = 0;
        for (let i = this._running.length - 1; i >= 0; i--) {
            const r = this._running[i];
            r.elapsed += step;
            if (r.pb.update(r.elapsed)) {
                r.pb.dispose();
                this._running.splice(i, 1);
            }
        }
        this._pump();
    }

    /** 全部停止並還回池（面板隱藏時呼叫）。 */
    public clear(): void {
        for (const r of this._running) r.pb.dispose();
        this._running.length = 0;
        this._queue.length = 0;
        this._acc = 0;
        this._ctx.seal.node.active = false;
    }

    public get runningCount(): number {
        return this._running.length;
    }

    public get queuedCount(): number {
        return this._queue.length;
    }

    public get hostNode(): Node {
        return this._host;
    }

    private _duelRunning(): boolean {
        return this._running.some((r) => r.pb.kind === 'duel');
    }

    private _areaRunning(): number {
        return this._running.filter((r) => isDisasterKind(r.pb.kind)).length;
    }

    private _pump(): void {
        let i = 0;
        while (i < this._queue.length && this._running.length < MAX_EVENTS) {
            const job = this._queue[i];
            const isDuel = job.kind === 'duel';
            if ((isDuel && this._duelRunning()) || (isDisasterKind(job.kind) && this._areaRunning() >= DISASTER_AREA_CONCURRENT)) {
                i++;
                continue;
            }
            this._queue.splice(i, 1);
            const pb = this._start(job);
            if (pb) this._running.push({ pb, elapsed: 0 });
        }
    }

    private _start(job: AnimJob | DisasterJob): Playback | null {
        if (isDisasterKind(job.kind)) return new DisasterPlayback(job as DisasterJob, this._ctx);
        switch (job.kind) {
            case 'army':
                return new ArmyPlayback(job, this._ctx);
            case 'duel':
                return new DuelPlayback(job, this._ctx);
            case 'flag':
                return new FlagPlayback(job, this._ctx);
            case 'frontier':
                return new FrontierPlayback(job, this._ctx);
            default:
                return null;
        }
    }
}

export const WORLD_MAP_ANIM_LIMITS = { MAX_EVENTS, MAX_DUEL, MAX_QUEUE, FRAME_SEC, POOL_FLAGS, POOL_DOTS, POOL_HEADS } as const;
