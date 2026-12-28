/**
 * WorldWarShowLayer — 大地圖上的戰事演出（PROG 天下戰事演出；分鏡 v2）。
 *
 * - 全程在大地圖上：地盤色塊、行軍、煙霧刀光、墨水換色、勝利／失敗、圍城、小字清單。
 * - 挑哪一場、走哪些步驟都在 core/world/WorldWarShow（純邏輯）；這裡只管畫。
 * - 地盤底色是面板常駐的那張貼圖；演出只改它的像素，格網也用面板快取的那份。
 * - 由 WorldMapPanel 持有：點擊轉給 tap()、每幀 update()、關地圖 dispose()（自己載的貼圖全部釋放）。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform, Vec3 } from 'cc';
import hallEvents from '../../../resources/data/hall-map/hall-map-events.json';
import {
    WAR_TEXT, WarTimeline, buildWarPlan, listRows, ownersBefore, planScenes, planSteps,
    type WarPlan, type WarScene, type WarSource, type WarStep,
} from '../../core/world/WorldWarShow';
import {
    NO_CITY, TERR_H, TERR_W, goldCities, inkPixels, paintTerritory, spreadInk, type CityCaptureRecord, type InkPixels, type Pt, type Rgb,
} from '../../core/world/WorldTerritory';
import { createWorldGeo } from '../../core/world/WorldGeo';
import { loadWarShowSeen, markWarShowSeen, type SeenStorage } from '../../core/world/WarShowSeen';
import { defaultKeyValueStore } from '../../core/api/remote/ServerLink';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { MaterialPlate } from '../components/MaterialPlate';
import { borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { mountUiButton } from '../kit/UiButton';
import { nationName } from './anim/WorldMapNationNames';
import { cityName } from './anim/WorldMapCityNames';
import { tr } from './anim/WorldMapI18n';
import { isKnownLord, seasonLordName } from './SeasonLordNames';
import { fitSpriteToSize } from './WorldMapSpriteFit';
import type { CityOwnerMark } from './WorldMapCityLayer';

export interface WorldWarHost {
    readonly content: Node;
    readonly root: Node;
    readonly mapW: number;
    readonly mapH: number;
    /** 面板快取的地盤格網（ids[格值]＝城 id）；還沒備好回 null */
    territory(): { cells: Uint8Array; ids: readonly string[] } | null;
    /** 目前地盤底色用的每城勢力 id */
    owners(): Record<string, string>;
    /** 本季剛換手的城（金邊） */
    fresh(): readonly CityCaptureRecord[];
    /** 把演出中的像素畫到地盤底色上 */
    showTerritory(pixels: Uint8Array): void;
    setOwnerOverride(marks: Record<string, CityOwnerMark> | null): void;
    /** 鏡頭：地圖內容座標置中與倍率 */
    camera(x: number, y: number, zoom: number): void;
    cameraState(): { x: number; y: number; zoom: number };
    view(): { W: number; H: number; upp: number; bottom: number; top: number };
}

const COLORS = (hallEvents as unknown as { worldMapColors: Record<string, string> }).worldMapColors;
const SMOKE_PATH = 'textures/smoke/mep_smoke_puff/texture';
const SLASH_PATH = 'textures/trails/tex_trail_slash_curved/texture';
const PUFFS = 14;
const FOCUS_ZOOM = 2;
/** 等素材超過這麼久還沒開演，點一下就能離開 */
const START_GIVE_UP_SEC = 3;

const memorySeen = new Map<string, string>();
/** 演過的記在本機（不是存檔欄位）；取不到本機儲存就只記這次開遊戲 */
const seenStore = (): SeenStorage => defaultKeyValueStore()
    ?? { getItem: (k) => memorySeen.get(k) ?? null, setItem: (k, v) => { memorySeen.set(k, v); } };
const clanId = (): string => { try { return services().session.clanUuid; } catch { return ''; } };
const seasonOf = (season: number): number => (Number.isFinite(season) ? season : 0);

export function seenWarKeys(season: number): Set<string> {
    return loadWarShowSeen(seenStore(), clanId(), seasonOf(season));
}

const rgb = (hex: string): Rgb => {
    const n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};
const color = (hex: string, a = 255): Color => new Color((rgb(hex)).r, rgb(hex).g, rgb(hex).b, a);
const ease = (u: number): number => u * u * (3 - 2 * u);
const fill = (text: string, ...args: (string | number)[]): string => args.reduce<string>((s, a, i) => s.split(`{${i}}`).join(String(a)), text);
const say = (t: { key: string; zhTW: string }, ...args: (string | number)[]): string => fill(tr(t.key, t.zhTW), ...args);

function node(parent: Node, name: string, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = parent.layer;
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    return n;
}

function label(parent: Node, size: number, hex: string, outline = '#2A1C10'): Label {
    const l = node(parent, 'text').addComponent(Label);
    l.fontSize = size;
    l.lineHeight = size * 1.25;
    l.color = color(hex);
    l.enableOutline = true;
    l.outlineColor = color(outline);
    l.outlineWidth = Math.max(2, size * 0.1);
    return l;
}

interface Geo { point(id: string): Pt | null; name(id: string): string | undefined; ids: string[] }

function readGeo(json: unknown): Geo {
    const geo = createWorldGeo(json);
    return {
        point: (id) => geo.cityPoint(id),
        name: (id) => { const c = geo.cityById(id); return c ? cityName(c) : undefined; },
        ids: geo.cities.map((c) => c.id),
    };
}

export class WorldWarShowLayer {
    private _geo: Geo | null = null;
    private _plan: WarPlan | null = null;
    private _timeline: WarTimeline | null = null;
    private _owners: Record<string, string> = {};
    private _cells: Uint8Array | null = null;
    private _cellIds: readonly string[] = [];
    private _pixels: Uint8Array | null = null;
    private _ink: InkPixels | null = null;
    private _actors: Node | null = null;
    private _army: Node | null = null;
    private _head: Sprite | null = null;
    private _smoke: Node[] = [];
    private _slash: Node[] = [];
    private _hud: Node | null = null;
    private _stamp: Node | null = null;
    private _assets: { lease: Lease<Texture2D>; frame: SpriteFrame }[] = [];
    private readonly _res: ResourceScope;
    private _stepIndex = -1;
    private _scene: WarScene | null = null;
    private _cam = { x: 0, y: 0, zoom: 1 };
    private _clock = 0;
    /** 還沒開演就一直等的秒數（素材沒到時給玩家脫身） */
    private _waited = 0;
    private _finished = false;
    private _expanded = false;
    private _disposed = false;

    constructor(
        private readonly _host: WorldWarHost, private readonly _source: WarSource, private readonly _season: number,
        private readonly _onClose: () => void,
    ) {
        this._res = services().resource.scope('WorldWarShowLayer');
        this._res.load<unknown>('data/world-geo.v1', 'json').then((lease) => {
            if (this._disposed) return;
            if (!lease) { this._onClose(); return; }
            try { this._geo = readGeo(lease.asset); } catch { this._onClose(); }
        }, () => { if (!this._disposed) this._onClose(); });
        this._loadVfx();
    }

    update(dt: number): void {
        if (this._disposed) return;
        if (!this._plan) { this._waited += dt; this._tryStart(); return; }
        this._clock += dt;
        const timeline = this._timeline!;
        if (!this._finished) {
            const step = timeline.step;
            if (step && timeline.index !== this._stepIndex) this._enter(step);
            if (step) this._draw(step, timeline.progress);
            const ended = timeline.update(dt);
            for (const s of ended) this._leave(s);
            if (timeline.done) this._finish();
        }
        this._drawSmoke();
        if (this._stamp?.active) {
            const s = this._stamp.scale.x;
            if (s > 1) { const n = Math.max(1, s - dt * 6); this._stamp.setScale(n, n, 1); }
        }
    }

    /** 點一下加速、再點全部跳過、看完再點關閉 */
    tap(): void {
        // 素材讀不到時演出永遠開不了、按鈕又都收起來了：等夠久之後點一下就離開
        if (!this._timeline) {
            if (this._waited >= START_GIVE_UP_SEC) this._onClose();
            return;
        }
        const r = this._timeline.tap();
        if (r === 'skip') this._finish();
        else if (r === 'close') this._onClose();
    }

    dispose(): void {
        if (this._disposed) return;
        this._disposed = true;
        this._host.setOwnerOverride(null);
        for (const n of [this._actors, this._hud]) if (n?.isValid) n.destroy();
        for (const a of this._assets) { a.frame.destroy(); a.lease.release(); }
        this._assets = [];
        this._res.dispose();
        this._cells = this._pixels = null;
        this._ink = null;
        this._actors = this._hud = this._stamp = this._army = null;
        this._smoke = [];
        this._slash = [];
        this._head = null;
    }

    private _loadVfx(): void {
        [SMOKE_PATH, SLASH_PATH].forEach((path, i) => {
            this._res.load<Texture2D>(path, 'texture', { bundle: 'vfx_core' }).then((lease) => {
                if (!lease || this._disposed) return;
                const frame = new SpriteFrame();
                frame.texture = lease.asset;
                this._assets.push({ lease, frame });
                for (const n of i === 0 ? this._smoke : this._slash) {
                    const sp = n.getComponent(Sprite)!;
                    const size = n.getComponent(UITransform)!.width;
                    sp.spriteFrame = frame;
                    fitSpriteToSize(sp, size, size);
                }
            }, () => undefined);
        });
    }

    private _tryStart(): void {
        const geo = this._geo;
        const terr = geo && this._host.territory();
        if (!geo || !terr) return;
        const current = this._host.owners();
        const plan = buildWarPlan(this._source, {
            lordName: (id) => (id === 'player' ? nationName(id) : isKnownLord(id) ? seasonLordName(id, false) : undefined),
            cityName: (id) => geo.name(id),
        }, geo.ids, this._season, seenWarKeys(this._season));
        if (!plan) { this._onClose(); return; }
        this._plan = plan;
        markWarShowSeen(seenStore(), clanId(), seasonOf(this._season), planScenes(plan).map((s) => s.key));
        this._owners = ownersBefore(current, plan);
        this._cells = terr.cells;
        this._cellIds = terr.ids;
        this._build();
        this._timeline = new WarTimeline(planSteps(plan, loadReduceMotionPref()));
        this._syncOwners();
        this._repaint();
        if (this._timeline.done) this._finish();
    }

    private _build(): void {
        const { content, root, mapW, mapH } = this._host;
        this._pixels = new Uint8Array(TERR_W * TERR_H * 4);

        this._actors = node(content, 'war_actors', mapW, mapH);
        const sprites = (name: string, count: number, size: number): Node[] => Array.from({ length: count }, (_, i) => {
            const n = node(this._actors!, `${name}${i}`, size, size);
            n.addComponent(Sprite);
            n.addComponent(UIOpacity);
            n.active = false;
            return n;
        });
        this._army = node(this._actors, 'army');
        this._army.active = false;
        this._smoke = sprites('smoke', PUFFS, 40);
        this._slash = sprites('slash', 3, 34);
        this._hud = node(root, 'war_hud');
        const s = this._host.cameraState();
        this._cam = { x: s.x, y: s.y, zoom: s.zoom };
        this._buildSummary();
    }

    /** 快轉跨季：畫面上方一行總結 */
    private _buildSummary(): void {
        const summary = this._plan!.summary;
        if (!summary) return;
        const { W, H, upp, top } = this._host.view();
        const w = Math.min(W - 24 * upp, 300 * upp), h = 40 * upp;
        const plate = node(this._hud!, 'summary', w, h);
        plate.setPosition(0, H / 2 - top - 96 * upp, 0);
        MaterialPlate.attach(plate, { kind: 'sub' });
        label(plate, 16 * upp, '#FFF8E8').string = summary.captured > 0 ? say(WAR_TEXT.summary, summary.captured) : say(WAR_TEXT.summaryNone);
    }

    private _local(p: Pt): { x: number; y: number } {
        return { x: (p.x - 0.5) * this._host.mapW, y: (0.5 - p.y) * this._host.mapH };
    }

    private _origin(s: WarScene): string | null {
        return s.fromCityId && this._geo!.point(s.fromCityId) ? s.fromCityId : null;
    }

    private _syncOwners(): void {
        const marks: Record<string, CityOwnerMark> = {};
        for (const [city, id] of Object.entries(this._owners)) {
            if (COLORS[id]) marks[city] = { colorHex: COLORS[id], name: nationName(id), nationId: id };
        }
        this._host.setOwnerOverride(marks);
    }

    private _cityColors(): (Rgb | null)[] {
        return this._cellIds.map((id) => {
            const hex = COLORS[this._owners[id]];
            return hex ? rgb(hex) : null;
        });
    }

    private _repaint(highlight = NO_CITY): void {
        if (!this._cells || !this._pixels) return;
        paintTerritory(this._cells, this._cityColors(), this._pixels, highlight, goldCities(this._cellIds, this._owners, this._host.fresh()));
        this._host.showTerritory(this._pixels);
    }

    private _apply(s: WarScene): void {
        if (s.result !== 'captured' || this._owners[s.cityId] === s.attackerId) return;
        this._owners[s.cityId] = s.attackerId;
        this._syncOwners();
    }

    private _enter(step: WarStep): void {
        this._stepIndex = this._timeline!.index;
        const s = step.scene;
        const geo = this._geo!;
        if (this._scene !== s) {
            if (this._scene) { this._apply(this._scene); this._repaint(); }
            this._scene = s;
            this._hideStamp();
            this._army!.active = false;
            const origin = this._origin(s);
            if (s.march && origin) this._buildArmy(s);
        }
        const idx = this._cellIds.indexOf(s.cityId);
        if (step.phase === 'camera') {
            const c = this._host.cameraState();
            this._cam = { x: c.x, y: c.y, zoom: c.zoom };
        } else if (step.phase === 'flash') this._repaint(idx);
        else if (step.phase === 'ink' && this._cells) {
            this._repaint();
            const from = this._origin(s);
            this._ink = inkPixels(this._cells, idx, (from && geo.point(from)) || geo.point(s.cityId)!);
        } else if (step.phase === 'stamp') this._showStamp(s);
        else if (step.phase === 'siege') this._siegeMark(s);
    }

    private _leave(step: WarStep): void {
        if (step.phase === 'ink') {
            this._ink = null;
            this._apply(step.scene);
            this._repaint();
            this._flag(step.scene);
        } else if (step.phase === 'flash') this._repaint();
        else if (step.phase === 'retreat' || step.phase === 'arrive') this._army!.active = false;
    }

    private _draw(step: WarStep, u: number): void {
        const s = step.scene;
        const geo = this._geo!;
        const to = this._local(geo.point(s.cityId)!);
        const originId = this._origin(s);
        const from = originId ? this._local(geo.point(originId)!) : null;
        if (step.phase === 'summary') return;
        if (step.phase === 'camera') {
            const focus = s.march && from ? from : to;
            const e = ease(u);
            this._host.camera(this._cam.x + (focus.x - this._cam.x) * e, this._cam.y + (focus.y - this._cam.y) * e,
                this._cam.zoom + (FOCUS_ZOOM - this._cam.zoom) * e);
            if (this._army!.active && from) this._placeArmy(from, to, 0, Math.min(1, u * 1.6));
        } else if (step.phase === 'march' && from) {
            const e = ease(u);
            this._placeArmy(from, to, e * 0.86, 1);
            const p = this._path(from, to, e);
            this._host.camera(p.x, p.y, FOCUS_ZOOM);
        } else {
            this._host.camera(to.x, to.y, FOCUS_ZOOM);
            if (step.phase === 'retreat' && from && this._army!.active) {
                this._placeArmy(from, to, 0.86 * (1 - ease(u)), 1);
                this._army!.getComponent(UIOpacity)!.opacity = Math.round(255 * (1 - u * 0.7));
            }
            if (step.phase === 'ink' && this._ink && this._pixels) {
                spreadInk(this._pixels, this._ink, rgb(COLORS[s.attackerId] ?? '#777777'), u);
                this._host.showTerritory(this._pixels);
            }
        }
    }

    /** 直線加一點弧 */
    private _path(a: { x: number; y: number }, b: { x: number; y: number }, t: number): { x: number; y: number } {
        const mx = (a.x + b.x) / 2 - (b.y - a.y) * 0.12;
        const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.12;
        const k = 1 - t;
        return { x: k * k * a.x + 2 * k * t * mx + t * t * b.x, y: k * k * a.y + 2 * k * t * my + t * t * b.y };
    }

    private _placeArmy(a: { x: number; y: number }, b: { x: number; y: number }, t: number, rise: number): void {
        const p = this._path(a, b, t);
        this._army!.setPosition(p.x, p.y, 0);
        this._army!.setScale(1, rise, 1);
    }

    /** 步騎一隊＋攻方旗；有主將才放頭像 */
    private _buildArmy(s: WarScene): void {
        const army = this._army!;
        // removeAllChildren 不會銷毀節點：上一位主將的頭像要在這裡還
        const oldHead = this._head?.node;
        if (oldHead?.isValid) { this._head!.spriteFrame = null; dropBorrow(oldHead); }
        army.removeAllChildren();
        army.active = true;
        (army.getComponent(UIOpacity) ?? army.addComponent(UIOpacity)).opacity = 255;
        const g = node(army, 'troop').addComponent(Graphics);
        const main = color(COLORS[s.attackerId] ?? '#777777');
        const ink = color('#2A1C10');
        g.lineWidth = 1.2;
        g.strokeColor = ink;
        for (let i = 0; i < 8; i++) {
            const x = (i % 4) * 9 - 13.5, y = i < 4 ? -4 : -14;
            const horse = i >= 6;
            if (horse) {
                g.fillColor = color('#7A5A3A');
                g.ellipse(x, y - 2, 6, 3.2);
                g.fill();
                g.stroke();
            }
            g.fillColor = main;
            g.moveTo(x - 3, y - 2); g.lineTo(x + 3, y - 2); g.lineTo(x + 2, y + 5); g.lineTo(x - 2, y + 5);
            g.close();
            g.fill();
            g.stroke();
            g.fillColor = color('#E8C8A0');
            g.circle(x, y + 8, 2.6);
            g.fill();
            g.stroke();
            g.moveTo(x + 4, y - 3); g.lineTo(x + 4, y + 13);
            g.stroke();
        }
        g.moveTo(0, 0); g.lineTo(0, 34);
        g.stroke();
        g.fillColor = main;
        g.moveTo(0, 34); g.lineTo(20, 31); g.lineTo(17, 26); g.lineTo(20, 21); g.lineTo(0, 22);
        g.close();
        g.fill();
        g.stroke();
        this._head = null;
        if (!s.officerId) return;
        const head = node(army, 'head', 22, 22);
        head.setPosition(-13, 30, 0);
        const sp = head.addComponent(Sprite);
        this._head = sp;
        const officerId = s.officerId;
        void borrowInto(head, () => borrowGeneralAvatar(officerId, false)).then((frame) => {
            if (!frame || this._disposed || this._head !== sp || !sp.isValid) return;
            sp.spriteFrame = frame;
            fitSpriteToSize(sp, 22, 22);
        });
    }

    private _flag(s: WarScene): void {
        const at = this._local(this._geo!.point(s.cityId)!);
        const n = node(this._actors!, `flag_${s.cityId}`);
        n.setPosition(at.x + 10, at.y + 4, 0);
        const g = n.addComponent(Graphics);
        g.lineWidth = 1.2;
        g.strokeColor = color('#2A1C10');
        g.moveTo(0, 0); g.lineTo(0, 30);
        g.stroke();
        g.fillColor = color(COLORS[s.attackerId] ?? '#777777');
        g.moveTo(0, 30); g.lineTo(18, 25); g.lineTo(0, 19);
        g.close();
        g.fill();
        g.stroke();
    }

    private _siegeMark(s: WarScene): void {
        if (this._actors!.getChildByName(`siege_${s.cityId}`)) return;
        const at = this._local(this._geo!.point(s.cityId)!);
        const n = node(this._actors!, `siege_${s.cityId}`);
        n.setPosition(at.x, at.y + 26, 0);
        label(n, 13, '#FFF3E4', '#6E1423').string = say(WAR_TEXT.siegeMark);
    }

    /** 交戰：大團煙塵加刀光；圍城：城上一小團 */
    private _drawSmoke(): void {
        const timeline = this._timeline;
        if (!timeline || !this._geo || !this._plan) return;
        const step = timeline.step;
        const clash = step?.phase === 'clash';
        const big = step && (clash || step.phase === 'flash' || step.phase === 'ink') ? step.scene : null;
        const sieges = planScenes(this._plan).filter((s) => s.result === 'siege' && (this._finished || (step?.phase === 'siege' && step.scene === s)));
        const still = loadReduceMotionPref();
        this._smoke.forEach((n, i) => {
            const target = big ?? (sieges.length > 0 ? sieges[i % sieges.length] : null);
            n.active = !!target && !!n.getComponent(Sprite)!.spriteFrame;
            if (!target) return;
            const at = this._local(this._geo!.point(target.cityId)!);
            const ph = still ? 0.5 : (this._clock * 0.7 + i / PUFFS) % 1;
            const spread = big && clash ? 36 : big ? 26 : 9;
            const scale = (big && clash ? 1.3 : big ? 0.9 : 0.5) * (0.7 + ph * 0.7);
            n.setPosition(at.x + Math.sin(i * 12.9) * spread, at.y + Math.cos(i * 7.7) * spread * 0.55 + ph * 16, 0);
            n.setScale(scale, scale, 1);
            n.getComponent(Sprite)!.color = color(i % 3 === 0 && clash ? '#C9A968' : '#55504A');
            n.getComponent(UIOpacity)!.opacity = Math.round(Math.sin(Math.PI * ph) * (big ? 235 : 170));
        });
        this._slash.forEach((n, i) => {
            const ph = (this._clock * 2.4 + i / 3) % 1;
            n.active = clash && !still && ph < 0.55 && !!n.getComponent(Sprite)!.spriteFrame;
            if (!n.active) return;
            const at = this._local(this._geo!.point(step!.scene.cityId)!);
            n.setPosition(at.x + (i - 1) * 18, at.y + (i % 2) * 12, 0);
            n.angle = i * 115 + Math.floor(this._clock * 2.4) * 47;
            n.getComponent(Sprite)!.color = color('#FFD98A');
            n.getComponent(UIOpacity)!.opacity = Math.round(255 * (1 - ph / 0.55));
        });
    }

    private _hideStamp(): void {
        if (this._stamp?.isValid) this._stamp.destroy();
        this._stamp = null;
    }

    private _showStamp(s: WarScene): void {
        this._hideStamp();
        const { H, upp } = this._host.view();
        const win = s.result === 'captured';
        const stamp = node(this._hud!, 'stamp');
        stamp.setPosition(0, H * 0.24, 0);
        stamp.angle = 8;
        const w = 140 * upp, h = 72 * upp;
        const g = stamp.addComponent(Graphics);
        g.fillColor = color('#F8F1DC');
        g.strokeColor = color(win ? '#A3201B' : '#222222');
        g.lineWidth = 5 * upp;
        g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2); g.lineTo(w / 2, h / 2); g.lineTo(-w / 2, h / 2);
        g.close();
        g.fill();
        g.stroke();
        const l = label(stamp, 44 * upp, win ? '#A3201B' : '#222222', '#F8F1DC');
        l.string = win ? say(WAR_TEXT.win) : say(WAR_TEXT.lose);
        stamp.setScale(1.8, 1.8, 1);
        this._stamp = stamp;
    }

    /** 全部結果就位：換色、圍城標記、蓋章、小字清單、「知道了」 */
    private _finish(): void {
        if (this._finished || !this._plan) return;
        this._finished = true;
        const plan = this._plan;
        this._ink = null;
        this._army!.active = false;
        for (const s of planScenes(plan)) {
            const flip = s.result === 'captured' && !this._actors!.getChildByName(`flag_${s.cityId}`);
            this._apply(s);
            if (flip) this._flag(s);
            if (s.result === 'siege') this._siegeMark(s);
        }
        this._repaint();
        const main = plan.main;
        if (main) {
            const at = this._local(this._geo!.point(main.cityId)!);
            this._host.camera(at.x, at.y, FOCUS_ZOOM);
            if ((main.result === 'captured' || main.result === 'failed') && !this._stamp) this._showStamp(main);
            this._stamp?.setScale(1, 1, 1);
        }
        this._buildList();
    }

    private _buildList(): void {
        const hud = this._hud!;
        hud.getChildByName('list')?.destroy();
        const { W, H, upp, bottom } = this._host.view();
        const okW = 104 * upp, btnH = 48 * upp, pad = 12 * upp;
        const list = node(hud, 'list');
        const baseY = -H / 2 + bottom + pad + btnH / 2;
        const ok = mountUiButton(list, { id: 'worldwar.ok', role: 'primary', text: { key: WAR_TEXT.ok.key, zhTW: WAR_TEXT.ok.zhTW } },
            (e) => { if (e.type === 'press') this._onClose(); });
        ok.place(W / 2 - pad - okW / 2, baseY, okW, btnH);
        const others = this._plan!.others;
        const { rows, hidden } = listRows(others, this._expanded);
        const lineH = 22 * upp;
        if (others.length === 0) return;
        const maxRows = Math.max(1, Math.floor((H * 0.5) / lineH));
        const shown = rows.slice(0, maxRows);
        const plateW = Math.min(W - pad * 2, 340 * upp), plateH = shown.length * lineH + pad * 2;
        const plateY = baseY + btnH / 2 + pad + plateH / 2;
        const plate = node(list, 'plate', plateW, plateH);
        plate.setPosition(-W / 2 + pad + plateW / 2, plateY, 0);
        MaterialPlate.attach(plate, { kind: 'sub' });
        shown.forEach((s, i) => {
            const l = label(plate, 14 * upp, '#FFF8E8');
            l.string = say(WAR_TEXT[s.result], s.attackerName, s.cityName);
            l.node.setPosition(new Vec3(0, plateH / 2 - pad - lineH * (i + 0.5), 0));
        });
        if (hidden > 0 || (this._expanded && others.length > shown.length)) {
            const rest = others.length - shown.length;
            const more = mountUiButton(list, { id: 'worldwar.more', role: 'tertiary', text: { key: WAR_TEXT.more.key, zhTW: WAR_TEXT.more.zhTW, args: [String(rest)] } },
                (e) => {
                    if (e.type !== 'press' || this._expanded) return;
                    this._expanded = true;
                    this._buildList();
                });
            const moreW = 150 * upp;
            more.place(-W / 2 + pad + moreW / 2, baseY, moreW, btnH);
        }
    }
}
