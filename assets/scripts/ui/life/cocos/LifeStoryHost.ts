/**
 * LifeStoryHost — 武將自己過日子：把排程器、規則引擎、事件簿接到大街畫面（LifeProtoScene 只做少量接線）。
 *
 * 流程：每幀 tickStory → 看著才計時 → 排程器給 weight → planLifeStory 選事 → 演出：
 *   頭上想做什麼的圖示 → （需要就）走過去 → 台詞泡泡（有對象則對象回一句）→ emit 事件、套好感、套心情。
 * 事件只存記憶體；中途換時段、被抓、進劇情、離場都取消（不 emit、不扣好感、不留圖示與泡泡）。
 * 純邏輯在 ../LifeStoryFlow.ts；中文後備在 LifeStoryLinesZh.ts、LifeWhyFallbackZh.ts。
 */
import { Graphics, Label, Node, UITransform } from 'cc';
import { LifeHappeningLog } from '../../../core/life/LifeHappening';
import type { LifeHappening, LifeHappeningInput, LifeHappeningWeight } from '../../../core/life/LifeHappening';
import { LifeStoryDirector } from '../../../core/life/LifeStoryDirector';
import { normalizeLifeStoryRules, planLifeStoryWithCarried } from '../../../core/life/LifeStoryPlanner';
import type { StoryPlan } from '../../../core/life/LifeStoryPlanner';
import { emptyLifeStory, lastPairEvents } from '../../../core/life/LifeStorySave';
import type { LifeStoryPairEvent, LifeStoryState } from '../../../core/life/LifeStorySave';
import { whyOf } from '../../../core/life/LifeWhy';
import rulesJson from '../../../../resources/data/life-story-rules.json';
import {
    buildStoryActors, buildStoryContext, carriedMemoriesOf, commitStory, emoteOfWhyIcon, StoryClock, StoryPerformance, storyRealId, whyVariant,
} from '../LifeStoryFlow';
import type { StoryCue } from '../LifeStoryFlow';
import { LIFE_STORY_LINES_ZH } from './LifeStoryLinesZh';
import { LIFE_WHY_FALLBACK_ZH } from './LifeWhyFallbackZh';
import { paintCityEmote } from './LifeCityEmoteArt';
import { fitLabel, hexToColor, makeLabel, newUiNode } from './LifeUiKit';

const ICON_NODE = 'LifeStoryIcon';
const BUBBLE_NODE = 'LifeStoryBubble';
const RECENT_MAX = 10;
const RECALL_CHANCE = 0.4;
const BUBBLE_FILL = hexToColor('FFF8E7');
const BUBBLE_EDGE = hexToColor('C8B48A');
const BUBBLE_TEXT = hexToColor('3A2E1F');
const FONT_SIZE = 18;
const PAD_X = 12;
const BOX_H = 34;
const MIN_W = 80;
const MAX_W = 280;

/** 場景提供的一位武將（生活 id 與正式 id 分開） */
export interface StoryHostActor {
    lifeId: string;
    realId: string;
    sceneId: string;
    root: Node | null;
    /** 場景端的忙碌：沒全身圖、沒走到位、被抓、帶路中 */
    busy: boolean;
    arrived: boolean;
    rawPersonality: unknown;
    mood: number;
    needs: { hunger: number; sleep: number; fun: number; social: number };
}

export interface LifeStoryHostOpts {
    tr(key: string, fallback: string): string;
    actors(): StoryHostActor[];
    /** 目前開著的場景（大街上的店；街道自己永遠開） */
    openScenes(): string[];
    /** 玩家正看著大街或店內且沒有疊層等（＝能跳過時段的條件） */
    watching(): boolean;
    /** 劇情、對話開著，或演出中的人被抓走：要取消 */
    interrupted(involvedLifeIds: readonly string[]): boolean;
    season(): number;
    slotSeq(): number;
    affinityOf(realA: string, realB: string): number;
    applyFriendship(actionId: string, realActor: string, realTarget: string): void;
    addMood(lifeId: string, delta: number): void;
    /** 走去某場景的站位；沒有這個場景回 false */
    walkTo(lifeId: string, sceneId: string): boolean;
    bodyH(lifeId: string): number;
    headH(): number;
    rnd?: () => number;
    /** 選填：讀存檔的事件紀錄（session.lifeStory 複本）；進場與每個時段開始時讀一次，不每幀呼叫 */
    readStory?(): LifeStoryState;
    /** 選填：每件事結算後呼叫一次（接 session.recordLifeStory）；收到的 id 已換成正式 id */
    recordStory?(h: LifeHappening): void;
}

export interface StoryDebugView {
    phase: string;
    recent: Array<{ id: string; kind: string; weight: string; actorId: string; targetId: string | null; outcome: string; sceneId: string; reason: string; causeId: string | null; atSec: number }>;
}

export class LifeStoryHost {
    private readonly rules = normalizeLifeStoryRules(rulesJson);
    private readonly rnd: () => number;
    private readonly log = new LifeHappeningLog();
    private readonly director: LifeStoryDirector;
    private readonly clock = new StoryClock();
    private recent: LifeHappening[] = [];
    private unsub: (() => void) | null = null;
    private perf: StoryPerformance | null = null;
    private perfLife: { actor: string; target: string | null } | null = null;
    private perfReported = false;
    private realToLife: Record<string, string> = {};
    private whyCount = 0;
    private disposed = false;
    /** 存檔事件紀錄的快照（複本）；換時段時才重讀，record 之後標記為過期 */
    private saved: LifeStoryState = emptyLifeStory();
    private savedSlot = -1;

    public constructor(private readonly o: LifeStoryHostOpts) {
        this.rnd = o.rnd ?? Math.random;
        this.director = new LifeStoryDirector(null, this.rnd);
        this.unsub = this.log.subscribe((e) => {
            this.recent.push(e);
            if (this.recent.length > RECENT_MAX) this.recent.splice(0, this.recent.length - RECENT_MAX);
        });
    }

    // ───────────────────────────── 每幀 ─────────────────────────────

    public tickStory(dt: number): void {
        if (this.disposed) return;
        const watching = this.o.watching();
        this.clock.advance(dt, watching);
        const perf = this.perf;
        if (perf) {
            if (perf.slotSeq !== this.o.slotSeq() || (this.perfLife && this.o.interrupted([this.perfLife.actor, this.perfLife.target ?? '']))) {
                this.cancelStory();
                return;
            }
            if (!watching) return; // 疊層開著：暫停，不取消
            this.runCues(perf, perf.tick(dt, this.moversArrived(perf)));
            return;
        }
        const weight = this.director.tick(dt, watching);
        if (weight) this.begin(weight);
    }

    /** 換時段（recompute 呼叫）：還在演的事一律取消 */
    public onSlotChanged(): void {
        if (this.perf) this.cancelStory();
    }

    /** 開發測試用：立即排一件事；沒有合適的事回 false */
    public fireNow(weight: LifeHappeningWeight): boolean {
        if (this.disposed) return false;
        if (this.perf) this.cancelStory();
        return this.begin(weight);
    }

    private begin(weight: LifeHappeningWeight): boolean {
        const atSec = this.clock.atSec;
        const list = this.o.actors();
        this.realToLife = {};
        const sources = list.map((a) => {
            const dup = Object.prototype.hasOwnProperty.call(this.realToLife, a.realId);
            if (!dup) this.realToLife[a.realId] = a.lifeId;
            return { realId: a.realId, rawPersonality: a.rawPersonality, mood: a.mood, needs: a.needs, sceneId: a.sceneId, busy: a.busy || dup || !a.root || !a.root.isValid };
        });
        const ctx = buildStoryContext({
            actors: buildStoryActors(sources),
            affinityOf: (a, b) => this.o.affinityOf(a, b),
            openScenes: this.o.openScenes(),
            season: this.o.season(),
            slotSeq: this.o.slotSeq(),
            atSec,
            pairBlocked: (a, b, t) => this.director.pairBlocked(a, b, t),
            actorBlocked: (id, t) => this.director.actorBlocked(id, t),
        });
        const plan = planLifeStoryWithCarried(weight, ctx, this.log, this.rules, this.rnd, this.carriedFor(sources.map((s) => s.realId)));
        const actorLife = plan ? this.realToLife[plan.input.actorId] : undefined;
        const targetLife = plan && plan.input.targetId !== null ? this.realToLife[plan.input.targetId] : null;
        if (!plan || !actorLife || targetLife === undefined) {
            this.director.done(weight, null, atSec);
            return false;
        }
        this.perf = new StoryPerformance(weight, plan, this.o.slotSeq());
        this.perfLife = { actor: actorLife, target: targetLife };
        this.perfReported = false;
        return true;
    }

    private moversArrived(perf: StoryPerformance): boolean {
        const life = this.perfLife;
        if (!life) return true;
        const want: string[] = [];
        if (perf.plan.moveTo !== null) want.push(life.actor);
        if (perf.plan.targetMoveTo !== null && life.target) want.push(life.target);
        const list = this.o.actors();
        for (let i = 0; i < want.length; i++) {
            const a = list.find((x) => x.lifeId === want[i]);
            if (!a || !a.arrived) return false;
        }
        return true;
    }

    private runCues(perf: StoryPerformance, cues: StoryCue[]): void {
        const life = this.perfLife;
        if (!life) return;
        for (let i = 0; i < cues.length; i++) {
            const cue = cues[i];
            if (cue === 'start') this.showIcon(life.actor, perf.plan);
            else if (cue === 'walk') { if (!this.startWalk(perf, life)) { this.cancelStory(); return; } }
            else if (cue === 'say') { this.clearIcon(); this.say(life.actor, perf.plan.lineKeys.actor); }
            else if (cue === 'reply') { if (life.target && perf.plan.lineKeys.target) this.say(life.target, perf.plan.lineKeys.target); }
            else if (cue === 'commit') this.commit(perf);
            else if (cue === 'end') { this.clearVisuals(); this.perf = null; this.perfLife = null; }
        }
    }

    private startWalk(perf: StoryPerformance, life: { actor: string; target: string | null }): boolean {
        const open = this.o.openScenes();
        const plan = perf.plan;
        const dest = plan.moveTo ?? plan.targetMoveTo;
        if (dest !== null && open.indexOf(dest) < 0) return false; // 目的店這時打烊了：不去
        if (plan.moveTo !== null && !this.o.walkTo(life.actor, plan.moveTo)) return false;
        if (plan.targetMoveTo !== null && life.target && !this.o.walkTo(life.target, plan.targetMoveTo)) return false;
        return true;
    }

    private commit(perf: StoryPerformance): void {
        const plan = perf.plan;
        const res = commitStory(plan, {
            emit: (input) => this.log.emit({ ...input, extra: { ...(input.extra ?? {}), rule: plan.ruleId } }),
            applyFriendship: (id, a, b) => this.o.applyFriendship(id, a, b),
            addMood: (real, d) => { const life = this.realToLife[real]; if (life) this.o.addMood(life, d); },
        });
        this.perfReported = true;
        this.director.done(perf.weight, res.event ?? { actorId: plan.input.actorId, targetId: plan.input.targetId }, this.clock.atSec);
        // 結算後只記一次；好感、心情已在 commitStory 套完，record 本身不再動它們
        if (res.event) this.record(res.event);
    }

    // ───────────────────────────── 存檔接續 ─────────────────────────────

    /** 生活層 id → 正式 id 對照（與畫面 actors() 同步；寫入與讀取都用這一份） */
    private idMap(): Record<string, string> {
        const m: Record<string, string> = {};
        const list = this.o.actors();
        for (let i = 0; i < list.length; i++) {
            if (!Object.prototype.hasOwnProperty.call(m, list[i].lifeId)) m[list[i].lifeId] = list[i].realId;
        }
        return m;
    }

    /** 每個時段開始時讀一次存檔快照；同一時段內不重讀 */
    private ensureSaved(): void {
        const slot = this.o.slotSeq();
        if (this.savedSlot === slot) return;
        this.saved = this.o.readStory ? this.o.readStory() : emptyLifeStory();
        this.savedSlot = slot;
    }

    /** 已在別處結算好的事（例：打工工錢已入帳）：只記進事件簿與存檔，不再動好感、心情，也不再發錢 */
    public emitSettled(input: LifeHappeningInput): LifeHappening {
        const ev = this.log.emit(input);
        this.record(ev);
        return ev;
    }

    /** 記一件已結算的事（接 session.recordLifeStory；沒接就不做）。id 先換成正式 id；之後快照標為過期 */
    public record(h: LifeHappening): void {
        if (this.disposed || !this.o.recordStory) return;
        const map = this.idMap();
        this.o.recordStory({
            ...h,
            actorId: storyRealId(map, h.actorId),
            targetId: h.targetId === null ? null : storyRealId(map, h.targetId),
        });
        this.savedSlot = -1;
    }

    /** 兩人在存檔裡最近的事（新的在前，最多 3 件）；輸入可以是生活層或正式 id */
    public savedPair(a: string, b: string): LifeStoryPairEvent[] {
        this.ensureSaved();
        const map = this.idMap();
        return lastPairEvents(this.saved, storyRealId(map, a), storyRealId(map, b));
    }

    /** 規則引擎用：目前在場的人兩兩之間，存檔裡各對最近一件事 */
    private carriedFor(realIds: readonly string[]): ReturnType<typeof carriedMemoriesOf> {
        this.ensureSaved();
        return carriedMemoriesOf((a, b) => lastPairEvents(this.saved, a, b), realIds);
    }

    /** 取消：不 emit、不扣好感；圖示與泡泡清掉；通知排程器沒演成 */
    public cancelStory(): void {
        const perf = this.perf;
        if (!perf) return;
        perf.cancel();
        this.clearVisuals();
        this.perf = null;
        this.perfLife = null;
        if (!this.perfReported) {
            this.perfReported = true;
            this.director.done(perf.weight, null, this.clock.atSec);
        }
    }

    // ───────────────────────────── 畫面：圖示與泡泡 ─────────────────────────────

    private rootOf(lifeId: string): Node | null {
        const a = this.o.actors().find((x) => x.lifeId === lifeId);
        return a && a.root && a.root.isValid ? a.root : null;
    }

    private showIcon(lifeId: string, plan: StoryPlan): void {
        const root = this.rootOf(lifeId);
        const info = whyOf(plan.input.reason);
        if (!root || !info) return;
        this.clearIcon();
        const h = this.o.headH();
        const r = Math.max(10, h * 0.35);
        const n = newUiNode(ICON_NODE, root);
        n.setPosition(0, this.o.bodyH(lifeId) + r * 1.2, 0);
        n.addComponent(Graphics);
        paintCityEmote(n.getComponent(Graphics)!, emoteOfWhyIcon(info.icon), r);
    }

    private clearIcon(): void {
        const life = this.perfLife;
        if (!life) return;
        this.removeChild(life.actor, ICON_NODE);
        if (life.target) this.removeChild(life.target, ICON_NODE);
    }

    private removeChild(lifeId: string, name: string): void {
        const root = this.rootOf(lifeId);
        const n = root ? root.getChildByName(name) : null;
        if (n && n.isValid) n.destroy();
    }

    private lineText(key: string): string {
        return this.o.tr(key, LIFE_STORY_LINES_ZH[key] ?? '');
    }

    private say(lifeId: string, key: string): void {
        const text = this.lineText(key);
        if (text) this.showBubble(lifeId, text);
    }

    private showBubble(lifeId: string, text: string): void {
        const root = this.rootOf(lifeId);
        if (!root || !text) return;
        this.removeChild(lifeId, BUBBLE_NODE);
        const w = Math.min(MAX_W, Math.max(MIN_W, Array.from(text).length * FONT_SIZE + PAD_X * 2));
        const box = newUiNode(BUBBLE_NODE, root);
        box.setPosition(-w / 2, this.o.bodyH(lifeId) + 4, 0);
        box.getComponent(UITransform)?.setContentSize(w, BOX_H);
        const g = box.addComponent(Graphics);
        g.fillColor = BUBBLE_FILL;
        g.strokeColor = BUBBLE_EDGE;
        g.lineWidth = 2;
        g.roundRect(0, 0, w, BOX_H, 10);
        g.fill();
        g.stroke();
        const lb: Label = makeLabel(box, 'Text', FONT_SIZE, BUBBLE_TEXT);
        lb.string = text;
        fitLabel(lb, w, BOX_H, PAD_X);
    }

    private clearVisuals(): void {
        const life = this.perfLife;
        if (!life) return;
        const ids = [life.actor, life.target];
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            if (!id) continue;
            this.removeChild(id, ICON_NODE);
            this.removeChild(id, BUBBLE_NODE);
        }
    }

    // ───────────────────────────── 對外查詢 ─────────────────────────────

    /** 這個人現在正在演（算忙） */
    public isBusy(lifeId: string): boolean {
        const life = this.perfLife;
        return !!this.perf && !!life && (life.actor === lifeId || life.target === lifeId);
    }

    /** 點小人時的「為什麼」一句；沒有 reason 回 null */
    public whyLineFor(lifeId: string, realId: string): string | null {
        let reason: string | null = null;
        let seed = this.whyCount;
        if (this.perf && this.perf.live && this.perf.involves(realId)) reason = this.perf.plan.input.reason;
        else {
            const last = this.log.recentOf(realId, 1)[0];
            if (last) { reason = last.reason; seed = Number(last.id.replace(/\D/g, '')) || seed; }
        }
        const info = reason ? whyOf(reason) : null;
        if (!info) return null;
        this.whyCount++;
        const key = `${info.key}.${whyVariant(seed)}`;
        const text = this.o.tr(key, LIFE_WHY_FALLBACK_ZH[key] ?? '');
        return text || null;
    }

    /** 日常聊天提起往事：這個人最近和誰有事，有機會用那件事的台詞；沒有回 null */
    public recallLineFor(realId: string): string | null {
        const events = this.log.recentOf(realId, 3);
        const ev = events.find((e) => e.targetId !== null && typeof e.extra.rule === 'string');
        if (!ev || this.rnd() >= RECALL_CHANCE) return null;
        const side = ev.actorId === realId ? 'actor' : (LIFE_STORY_LINES_ZH[`life.story.${ev.extra.rule}.target.0`] ? 'target' : 'actor');
        const key = `life.story.${ev.extra.rule}.${side}.${this.rnd() < 0.5 ? 0 : 1}`;
        return this.lineText(key) || null;
    }

    public debugView(): StoryDebugView {
        return {
            phase: this.perf ? this.perf.phase : 'idle',
            recent: this.recent.map((e) => ({
                id: e.id, kind: e.kind, weight: e.weight, actorId: e.actorId, targetId: e.targetId, outcome: e.outcome,
                sceneId: e.sceneId, reason: e.reason, causeId: e.causeId, atSec: e.atSec,
            })),
        };
    }

    // ───────────────────────────── 收尾 ─────────────────────────────

    public dispose(): void {
        if (this.disposed) return;
        try { this.cancelStory(); } catch (e) { console.error('[LifeStoryHost.dispose] cancel 失敗', e); }
        this.disposed = true;
        this.unsub?.();
        this.unsub = null;
        this.log.clear();
        this.recent = [];
    }
}
