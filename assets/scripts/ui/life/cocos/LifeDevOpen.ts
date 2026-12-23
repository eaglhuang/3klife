// @spec-source → 生活圈開發旗標；PROG-2-12013
/**
 * LifeDevOpen — 開發用網址旗標：直接打開生活層的面板（只有網址帶 ?lifeProto 才會啟動，正式玩家看不到）
 *
 * - ?lifeProto=open&skillPlay=<skillId>：進大廳後直接打開該技能的練習面板並開始專屬玩法。
 * - ?lifeProto=street&open=<面板>：直接打開街上的面板。內建 open 值：
 *   tea（泡茶）、skill_art（技能插圖／技能選項頁）、grocery（糧倉＝雜貨鋪）、market（市集收購行情）、
 *   listing／notice（告示板＝掛單看板）、event（小事件＝地點偶遇）。
 *   送禮 gift、結拜 sworn、名駒 horse、茶館開場 teahouse、招牌 sign、美女大會 beauty 等尚未合併的面板，
 *   由各自的分支呼叫 registerLifeDevPanel(名稱, 開啟函式) 登錄後即可用同一個旗標打開。
 * - 再加 &resetQuota=1（只在預覽模式且帶 ?lifeProto 時有效，正式／公開版無效）：開面板前把本季練習次數補滿，不會被「次數用盡」擋住。
 * - 帶這兩種旗標時，日報、季報、提示一律不顯示，練習面板與開發面板蓋在最上層。
 * 每一幀重試，最多等 10 秒（名冊、生活層還沒準備好就等）。
 */
import { _decorator, Component, JsonAsset, Node, resources } from 'cc';
import { PREVIEW } from 'cc/env';
import { devResetQuotaAllowed } from '../../../core/life/skillplay/DevQuotaGuard';
import { services } from '../../../core/managers/ServiceLoader';
import { findSkillPlay } from '../../../core/life/skillplay/SkillPlayRegistry';
import { LifeSkillPracticePanel } from './LifeSkillPracticePanel';
import { LifeProtoScene, lifeHintStorage } from './LifeProtoScene';
import { openBondDevPanel } from './LifeBondsDevOpen';
import { installBigImageProbe } from '../../../core/bigimage/BigImageProbe';

const LAYER_NODE = 'LifeProtoLayer';
const WAIT_SECONDS = 10;
/** 日報、季報、提示類節點：帶旗標時每幀壓掉 */
const QUIET_NAME = /Report|^Daily|Season(Event|Chronicle|Pass)Host|Ami[A-Z_]|^Ami|Guide|Tip|Hint|Toast|Bubble|OpeningLetter|OfferPopup/;
/** 不能被壓掉的節點（我們自己要開的面板、入口鈕） */
const KEEP_NAME = /^(LifeSkillPractice|LifeProtoEntryButton|LifeProtoLayer)/;

export interface LifeDevPanelContext {
    readonly canvas: Node;
    readonly layer: Node;
    readonly scene: LifeProtoScene | null;
    readonly t: (k: string, ...a: unknown[]) => string;
}
/** 開啟函式回傳 true＝已開；false＝還沒準備好，下一幀再試 */
export type LifeDevPanelOpener = (ctx: LifeDevPanelContext) => boolean;

const REGISTRY = new Map<string, LifeDevPanelOpener>();

/** 登錄一個可用 ?lifeProto=street&open=<name> 打開的面板（分支各自呼叫，不必改本檔） */
export function registerLifeDevPanel(name: string, opener: LifeDevPanelOpener): void {
    REGISTRY.set(name, opener);
}

export function listLifeDevPanels(): string[] {
    return Array.from(REGISTRY.keys());
}

function openPractice(ctx: LifeDevPanelContext, skillId: string | null, generalId: string): boolean {
    const entry = findSkillPlay(skillId);
    LifeSkillPracticePanel.open(ctx.layer, ctx.t, () => undefined, entry ? { generalId, game: entry.def.expGame, skillId: skillId!, storage: lifeHintStorage() } : { generalId, storage: lifeHintStorage() });
    return true;
}

const bigImageStart = installBigImageProbe();
if (bigImageStart) registerLifeDevPanel('bigimage', () => bigImageStart()); // 大圖記憶體實測（PROG-2-12215）
registerLifeDevPanel('tea', (c) => openPractice(c, 'music_tea', devGeneralId()));
registerLifeDevPanel('skill_art', (c) => openPractice(c, null, devGeneralId()));
registerLifeDevPanel('bond', openBondDevPanel); // 結親面板預覽（PROG-2-12623，僅預覽模式）
for (const name of ['grocery', 'granary', 'market', 'listing', 'notice', 'event']) {
    registerLifeDevPanel(name, (c) => !!c.scene && c.scene.devOpen(name === 'granary' ? 'grocery' : name));
}

let fallbackGeneralId = '';
/** 名冊第一位；名冊空就用武將索引第一位當替身（沒讀到前回空字串） */
function devGeneralId(): string {
    const id = services().session.roster[0]?.id;
    if (id) return id;
    if (!fallbackGeneralId) {
        fallbackGeneralId = '-';
        resources.load('data/generals-index', JsonAsset, (err, asset) => {
            const data = (asset?.json as { data?: Array<{ uid: string }> } | undefined)?.data;
            fallbackGeneralId = !err && data?.[0]?.uid ? data[0].uid : '';
        });
    }
    return fallbackGeneralId === '-' ? '' : fallbackGeneralId;
}

function query(key: string): string | null {
    try {
        return new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get(key);
    } catch {
        return null;
    }
}

/** 是否帶了需要靜音的開發旗標（skillPlay 或 street＋open） */
export function lifeDevQuiet(): boolean {
    if (query('lifeProto') === null) return false;
    return !!query('skillPlay') || (query('lifeProto') === 'street' && !!query('open'));
}

const { ccclass } = _decorator;

@ccclass('LifeDevOpenDriver')
export class LifeDevOpenDriver extends Component {
    private elapsed = 0;
    private done = false;
    private tracked: Node | null = null;
    private panelName = '';
    private skillId = '';
    private quotaReset = false;

    public bind(): void {
        this.skillId = query('skillPlay') ?? '';
        this.panelName = this.skillId ? '' : (query('open') ?? '');
    }

    public update(dt: number): void {
        this.sweepQuiet();
        const layer = this.node.getChildByName(LAYER_NODE);
        if (!layer) { this.tick(dt); return; }
        if (this.tracked && this.tracked.isValid) {
            if (this.tracked.parent === layer && this.tracked.getSiblingIndex() !== layer.children.length - 1) this.tracked.setSiblingIndex(layer.children.length - 1);
            if (layer.getSiblingIndex() !== this.node.children.length - 1) layer.setSiblingIndex(this.node.children.length - 1);
        }
        if (!this.quotaReset && devResetQuotaAllowed(PREVIEW, typeof location !== 'undefined' ? location.search : '', typeof location !== 'undefined' ? location.hostname : '')) {
            this.quotaReset = true;
            try { services().session.devResetPracticeQuota(); } catch { this.quotaReset = false; }
        }
        if (this.done) return;
        if (!this.tick(dt)) return;
        this.tryOpen(layer);
    }

    /** 回傳 false＝已逾時，不再重試 */
    private tick(dt: number): boolean {
        this.elapsed += dt;
        if (this.elapsed > WAIT_SECONDS && !this.done) { this.done = true; return false; }
        return !this.done;
    }

    private tryOpen(layer: Node): void {
        const before = new Set(layer.children);
        const ctx: LifeDevPanelContext = {
            canvas: this.node, layer, scene: layer.getComponent(LifeProtoScene),
            t: (k, ...a) => services().i18n.t(k, ...(a as never[])),
        };
        let ok = false;
        try {
            if (this.skillId) {
                const gid = devGeneralId();
                ok = !!gid && !!findSkillPlay(this.skillId) && openPractice(ctx, this.skillId, gid);
            } else if (this.panelName) {
                const opener = REGISTRY.get(this.panelName);
                ok = !!opener && opener(ctx);
            }
        } catch {
            ok = false; // 面板還在準備，下一幀再試
        }
        if (!ok) return;
        this.done = true;
        this.tracked = layer.children.find((c) => !before.has(c)) ?? null;
    }

    private sweepQuiet(): void {
        if (!lifeDevQuiet()) return;
        const hide = (n: Node): void => { if (n.active && QUIET_NAME.test(n.name) && !KEEP_NAME.test(n.name)) n.active = false; };
        for (const c of this.node.children) hide(c);
        const layer = this.node.getChildByName(LAYER_NODE);
        if (layer) for (const c of layer.children) hide(c);
    }
}

/** 掛在大廳 Canvas 上；帶了開發旗標才會呼叫 */
export function startLifeDevOpen(canvas: Node): void {
    if (query('lifeProto') === null) return;
    if (!query('skillPlay') && !(query('lifeProto') === 'street' && query('open'))) return;
    if (canvas.getComponent(LifeDevOpenDriver)) return;
    canvas.addComponent(LifeDevOpenDriver).bind();
}
