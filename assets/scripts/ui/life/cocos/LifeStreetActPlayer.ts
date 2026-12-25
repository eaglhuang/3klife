/** Node driver of the street acts: moves the two figures and draws emotes and props. Rules live in LifeStreetActStage. */
import { Node } from 'cc';
import actsJson from '../../../../resources/data/street-acts.json';
import duoJson from '../../../../resources/data/street-duo-skits-24.json';
import { compileActs, compileDuoSkits } from '../LifeStreetAct';
import type { ActData, ActFacing, ActScript, DuoData } from '../LifeStreetAct';
import { LifeStreetActStage } from '../LifeStreetActStage';
import type { ActPerson, ActWorld } from '../LifeStreetActStage';
import type { CityEmote } from '../LifeCityQHeadModel';
import { LifeDailyActIcons } from './LifeDailyActIcons';

export interface StreetActHost {
    /** parent of the figures; emotes and props go here so they never flip or tilt with a figure */
    layer(): Node;
    /** figure root, anchored at the feet; null = gone */
    node(id: string): Node | null;
    person(id: string): ActPerson | null;
    setFacing(id: string, facing: ActFacing): void;
    /** 0 = normal, 1 = darkened */
    setShade?(id: string, shade: number): void;
    /** the pair ended or was cut: keep the person here (write it back to the walker) */
    release(id: string, x: number, y: number, facing: ActFacing, done: boolean): void;
    world(): ActWorld;
    /** later effect art plugs in here */
    fx?(id: string, name: string): void;
}

export class LifeStreetActPlayer {
    private readonly scripts: ActScript[];
    private readonly stage: LifeStreetActStage;
    private readonly icons = new LifeDailyActIcons();
    private drawn = new Set<string>();

    public constructor(private readonly host: StreetActHost) {
        const data = actsJson as unknown as ActData;
        this.scripts = [...compileActs(data), ...compileDuoSkits(duoJson as unknown as DuoData, data)];
        this.stage = new LifeStreetActStage(data.unitBodies, data.leadInSec);
    }

    /** playable script ids; relation is filled for the duo skits only */
    public list(): { id: string; relation: string }[] {
        return this.scripts.map((s) => ({ id: s.id, relation: s.relation }));
    }

    public isActing(id: string): boolean {
        return this.stage.isActing(id);
    }

    public play(scriptId: string, aId: string, bId: string): boolean {
        const script = this.scripts.find((s) => s.id === scriptId);
        const a = this.host.person(aId);
        const b = this.host.person(bId);
        if (!script || !a || !b) return false;
        const [left, right] = a.x <= b.x ? [a, b] : [b, a];
        return this.stage.start(script, left, right, this.host.world());
    }

    public update(dt: number): void {
        if (this.stage.count === 0 && this.drawn.size === 0) return;
        const views = this.stage.tick(dt, this.host.world());
        this.settle();
        const seen = new Set<string>();
        const layer = this.host.layer();
        for (const pair of views) {
            for (const v of pair.actors) {
                const node = this.host.node(v.id);
                if (!node || !node.isValid) { this.stage.stopActor(v.id); continue; }
                node.setPosition(v.x, v.y + v.hop, 0);
                node.setScale(v.sx, v.sy, 1);
                node.setRotationFromEuler(0, 0, -v.tilt * v.face);
                this.host.setFacing(v.id, v.face);
                this.host.setShade?.(v.id, v.shade);
                if (v.fx) this.host.fx?.(v.id, v.fx);
                const e = v.emote;
                if (!e) continue;
                const key = `${pair.key}:${v.id}`;
                this.icons.syncThought(key, layer, e.name as CityEmote, e.x, e.y, e.r);
                seen.add(key);
            }
            for (const item of pair.items) {
                const key = `${pair.key}:${item.key}`;
                // the icon helper anchors at the bottom left corner
                this.icons.sync(key, layer, item.icon, item.x - item.size / 2, item.y - item.size / 2, item.size);
                seen.add(key);
            }
        }
        for (const key of this.drawn) if (!seen.has(key)) this.erase(key);
        this.drawn = seen;
    }

    /** click, drag, skit or work shift on this person */
    public stopActor(id: string): void {
        this.stage.stopActor(id);
        this.settle();
    }

    /** also call before leaving the street */
    public stopAll(): void {
        this.stage.stopAll();
        this.settle();
        this.icons.clear();
        this.drawn.clear();
    }

    private erase(key: string): void {
        this.icons.remove(key);
        this.icons.syncThought(key, this.host.layer(), null, 0, 0, 0);
    }

    private settle(): void {
        for (const r of this.stage.takeReleased()) {
            const node = this.host.node(r.id);
            if (node && node.isValid) {
                node.setPosition(r.x, r.y, 0);
                node.setScale(1, 1, 1);
                node.setRotationFromEuler(0, 0, 0);
            }
            this.host.setShade?.(r.id, 0);
            this.host.release(r.id, r.x, r.y, r.face, r.done);
        }
    }
}
