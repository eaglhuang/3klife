// 天下大勢「諸侯來訪」互動：季度演出後，對 involvesPlayer=true 的事件排隊依序彈出。
// 純邏輯，不依賴 cc（方便測試）。畫面由 ui/components/LordInteractionPanel.ts 負責。
// 事件型別先照 world-stage 共用合約（WorldStageTypes）的欄位抄一份；A 的型別合併後可改為 import。

import { lordEffectLines, planLordEffects, type LordFixMode, type LordTr } from './LordFixRules';
import { beautyShowText } from '../../core/systems/BeautyShowContest';
import { worldEventText } from '../../core/systems/WorldStageDirector';

/** 季度事件種類（共用合約） */
export type LordInteractionKind = 'trade' | 'gift' | 'diplomacy' | 'summit' | 'war' | 'scheme' | 'intel' | 'assassination' | 'marriage' | 'beauty_show' | 'disaster' | 'unrest' | 'barbarian' | 'domestic';

/** 互動的具體樣態（決定標題、開場台詞佔位鍵） */
export const INTERACTION_VARIANTS = [
    'gift',
    'trade_invite',
    'alliance_talk',
    'marriage_proposal',
    'beauty_show_invite',
    'grain_loan',
    'aid_request',
    'war_threat',
    'intel_trade',
    'assassin_caught',
    'generic',
] as const;
export type InteractionVariant = (typeof INTERACTION_VARIANTS)[number];

export interface InteractionEffect {
    /** 'player' 為玩家自己的資源；其他為勢力 id（關係類 stat 填對方勢力 id） */
    factionId: string;
    /** 例如 gold、food、wood、prestige；與某勢力的關係用 relation */
    stat: string;
    delta: number;
}

export interface InteractionChoice {
    id: string;
    labelKey: string;
    effects: InteractionEffect[];
}

export interface LordInteractionEvent {
    id: string;
    season: number;
    kind: LordInteractionKind;
    actorFactionId: string;
    targetFactionId?: string;
    headlineKey: string;
    /** 標題佔位值（{actor}、{name}）；季報事件才有，畫面上要替換掉（PROG-2-12475） */
    headlineVars?: Readonly<Record<string, string>>;
    involvesPlayer: boolean;
    /** 可選：指定互動樣態；沒給就依 kind 推。 */
    variant?: string;
    playerChoices?: InteractionChoice[];
    /** 事件本身的效果（引擎已套到勢力的部分不在此；factionId 為 'player' 的由選完後套用到玩家資源）。 */
    effects?: InteractionEffect[];
}

/** 勢力資源表：factionId → (stat → 數值)。玩家資源放在 'player'。 */
export type FactionStatTable = Record<string, Record<string, number>>;

/** 諸侯個性（0～100），對應 lord-personality.json 的欄位。 */
export interface LordTraits {
    aggression: number;
    cunning: number;
    honor: number;
}

export interface LordProfile {
    factionId: string;
    surname: string;
    displayName: string;
    /** 勢力色塊（沒有頭像時用） */
    factionColor: string;
    /** 既有武將頭像路徑；沒有就留空，畫面改用色塊加姓氏字 */
    portraitPath?: string;
    traits: LordTraits;
}

export interface FloatLine {
    text: string;
    positive: boolean;
}

const KIND_DEFAULT_VARIANT: Readonly<Record<LordInteractionKind, InteractionVariant>> = {
    trade: 'trade_invite',
    gift: 'gift',
    diplomacy: 'grain_loan',
    summit: 'alliance_talk',
    war: 'war_threat',
    scheme: 'generic',
    intel: 'intel_trade',
    assassination: 'assassin_caught',
    marriage: 'marriage_proposal',
    beauty_show: 'beauty_show_invite',
    disaster: 'generic',
    unrest: 'generic',
    barbarian: 'generic',
    domestic: 'generic',
};

/** 事件的互動樣態：有效的 variant 優先，否則依種類推。 */
export function resolveVariant(event: Pick<LordInteractionEvent, 'kind' | 'variant'>): InteractionVariant {
    const given = event.variant as InteractionVariant | undefined;
    if (given && (INTERACTION_VARIANTS as readonly string[]).includes(given)) return given;
    return KIND_DEFAULT_VARIANT[event.kind];
}

/** 諸侯語氣：依個性最突出的一項，決定開場台詞佔位鍵。 */
export function lordTone(traits: LordTraits): 'bold' | 'cunning' | 'honest' | 'calm' {
    if (traits.aggression >= 70 && traits.aggression >= traits.cunning && traits.aggression >= traits.honor) return 'bold';
    if (traits.cunning >= 70 && traits.cunning >= traits.honor) return 'cunning';
    if (traits.honor >= 70) return 'honest';
    return 'calm';
}

/** 開場台詞佔位鍵；台詞檔（LordLineService）取不到時的退回文字。 */
export function openingLineKey(traits: LordTraits, variant: InteractionVariant): string {
    return `worldStage.lord.line.${lordTone(traits)}.${variant}`;
}

/** 台詞階段：開場、選了好選項（accept）、選了壞選項（reject）。 */
export type LordLinePhase = 'opening' | 'accept' | 'reject';

/** 取台詞：回傳 null 時呼叫端退回 i18n 佔位。由宿主綁定 LordLineService。 */
export type LordLinePicker = (event: LordInteractionEvent, phase: LordLinePhase) => string | null;

/**
 * 選項好壞：各效果的正負號加總，負數為壞選項；沒有效果（知道了）或加總 ≥ 0 為好選項。
 * 單位不同（金錢、糧草、關係）只看方向，不比大小。
 */
export function choiceTone(choice: Pick<InteractionChoice, 'effects'>): 'accept' | 'reject' {
    let score = 0;
    for (const e of choice.effects) {
        if (e.delta > 0) score++;
        else if (e.delta < 0) score--;
    }
    return score < 0 ? 'reject' : 'accept';
}

export const WORLD_STAGE_TITLE_KEY_PREFIX = 'worldStage.interaction.title.';

/**
 * 面板文字的繁中後備：天下事件、美女大會的字在各自的字串檔，不一定收進翻譯表；「知道了」是缺選項時補的那顆。
 * 查不到回 key 本身。
 */
export function lordTextFallback(key: string, locale: string = 'zh-TW'): string {
    if (key === 'worldStage.choice.ack') return '知道了';
    const event = worldEventText(key, locale);
    return event !== key ? event : beautyShowText(key, locale);
}

/** 選項至少 2、至多 3 個；缺選項時只給一個「知道了」（不改變任何數值）。 */
export function normalizeChoices(event: Pick<LordInteractionEvent, 'playerChoices'>): InteractionChoice[] {
    const given = event.playerChoices ?? [];
    if (given.length === 0) return [{ id: 'ack', labelKey: 'worldStage.choice.ack', effects: [] }];
    return given.slice(0, 3);
}

/** 套用一組效果，回傳新資源表（不改動傳入物件）。 */
export function applyEffects(table: FactionStatTable, effects: readonly InteractionEffect[]): FactionStatTable {
    const next: FactionStatTable = {};
    for (const [faction, stats] of Object.entries(table)) next[faction] = { ...stats };
    for (const e of effects) {
        const bucket = next[e.factionId] ?? (next[e.factionId] = {});
        bucket[e.stat] = (bucket[e.stat] ?? 0) + e.delta;
    }
    return next;
}

const STAT_LABEL: Readonly<Record<string, string>> = {
    gold: '金錢',
    food: '糧草',
    wood: '木材',
    prestige: '名望',
};

/** 把效果轉成飄字：「金錢 −300」「與曹操關係 +10」。 */
export function describeEffects(effects: readonly InteractionEffect[], nameOf: (factionId: string) => string): FloatLine[] {
    const lines: FloatLine[] = [];
    for (const e of effects) {
        if (e.delta === 0) continue;
        const sign = e.delta > 0 ? '+' : '−';
        const abs = Math.abs(e.delta);
        const label = e.stat === 'relation'
            ? `與${nameOf(e.factionId)}關係`
            : (STAT_LABEL[e.stat] ?? e.stat);
        lines.push({ text: `${label} ${sign}${abs}`, positive: e.delta > 0 });
    }
    return lines;
}

/** 排隊：只收 involvesPlayer=true 的事件，保持季度內原順序，一件一件彈。 */
export class LordInteractionQueue {
    private readonly items: LordInteractionEvent[] = [];
    private cursor = 0;

    /** 加入事件，回傳實際加入的件數。 */
    enqueue(events: readonly LordInteractionEvent[]): number {
        let added = 0;
        for (const ev of events) {
            if (!ev.involvesPlayer) continue;
            this.items.push(ev);
            added++;
        }
        return added;
    }

    get current(): LordInteractionEvent | null {
        return this.items[this.cursor] ?? null;
    }

    /** 尚未處理的事件（目前這件排第一） */
    get pending(): readonly LordInteractionEvent[] {
        return this.items.slice(this.cursor);
    }

    /** 尚未處理的件數（含目前這件）。 */
    get remaining(): number {
        return Math.max(0, this.items.length - this.cursor);
    }

    /** 進入下一件；回傳新的目前事件（沒有了回 null）。 */
    advance(): LordInteractionEvent | null {
        if (this.cursor < this.items.length) this.cursor++;
        return this.current;
    }
}

/** 玩家資源的變動（stat → 差額），由宿主套用到金錢、糧草等真正的玩家資源。 */
export type PlayerDelta = Record<string, number>;

/** 只取 factionId 為 'player' 的效果，依 stat 加總（差額為 0 的略過）。 */
export function playerDeltaOf(effects: readonly InteractionEffect[]): PlayerDelta {
    const out: PlayerDelta = {};
    for (const e of effects) {
        if (e.factionId !== 'player' || e.delta === 0) continue;
        out[e.stat] = (out[e.stat] ?? 0) + e.delta;
    }
    return out;
}

export interface ChoiceResult {
    table: FactionStatTable;
    /** 要套用到玩家資源的差額（事件效果＋所選選項的玩家效果）。 */
    playerDelta: PlayerDelta;
    /** 寫回諸侯的效果（factionId 為勢力 id，例如 relation）；玩家效果不在此。 */
    nationDelta: InteractionEffect[];
    lines: FloatLine[];
    /** 諸侯對這個選項的反應台詞（accept 或 reject）；沒有台詞檔時為 null。 */
    reaction: string | null;
    next: LordInteractionEvent | null;
}

/**
 * 互動控制器：持有資源表與排隊。
 * choose() 套用選項效果，回傳飄字與下一件事件；全部處理完 next 為 null。
 */
export class LordInteractionController {
    private table: FactionStatTable;
    private readonly queue = new LordInteractionQueue();

    constructor(
        table: FactionStatTable,
        private readonly nameOf: (factionId: string) => string,
        private readonly linePicker: LordLinePicker | null = null,
        private readonly fix?: { mode: LordFixMode; tr: LordTr },
    ) {
        this.table = applyEffects(table, []);
    }

    enqueue(events: readonly LordInteractionEvent[]): number {
        return this.queue.enqueue(events);
    }

    get current(): LordInteractionEvent | null {
        return this.queue.current;
    }

    get remaining(): number {
        return this.queue.remaining;
    }

    get pendingEvents(): readonly LordInteractionEvent[] {
        return this.queue.pending;
    }

    get resources(): FactionStatTable {
        return this.table;
    }

    /** 目前事件的選項（已正規化為 2～3 個，缺時為一個「知道了」）。 */
    get options(): InteractionChoice[] {
        return this.current ? normalizeChoices(this.current) : [];
    }

    /** 某件事按某個選項時要顯示的效果行（清單預覽與按下後的飄字共用） */
    linesFor(event: LordInteractionEvent, choice: InteractionChoice): FloatLine[] {
        if (this.fix) return lordEffectLines(planLordEffects(this.fix.mode, event.effects ?? [], choice.effects), this.nameOf, this.fix.tr);
        return describeEffects([...(event.effects ?? []), ...choice.effects], this.nameOf);
    }

    choose(choiceId: string): ChoiceResult | null {
        const choice = this.options.find((c) => c.id === choiceId);
        const current = this.current;
        if (!choice || !current) return null;
        // 事件本身的效果與所選選項的效果一起套用（玩家資源由 playerDelta 交給宿主）。
        const plan = this.fix ? planLordEffects(this.fix.mode, current.effects ?? [], choice.effects) : null;
        const effects = plan ? plan.apply : [...(current.effects ?? []), ...choice.effects];
        this.table = applyEffects(this.table, effects);
        const reaction = this.linePicker ? this.linePicker(current, choiceTone(choice)) : null;
        return {
            table: this.table,
            playerDelta: playerDeltaOf(effects),
            nationDelta: effects.filter((e) => e.factionId !== 'player' && e.delta !== 0),
            lines: this.linesFor(current, choice),
            reaction,
            next: this.queue.advance(),
        };
    }
}

export interface InteractionView {
    title: string;
    lordName: string;
    portrait: { kind: 'avatar'; path: string } | { kind: 'color'; color: string; surname: string };
    opening: string;
    body: string;
    options: { id: string; label: string }[];
}

/**
 * 替換標題的佔位值（{actor}、{name}）。缺值的佔位字直接拿掉，不留 {actor} 字樣，句子仍不含名字（PROG-2-12475）。
 */
export function fillHeadline(template: string, vars: Readonly<Record<string, string>> = {}): string {
    return template.replace(/\{(\w+)\}/g, (_whole, key: string) => vars[key] ?? '').replace(/\s{2,}/g, ' ').trim();
}

/** 組出畫面資料；t 為翻譯函式（四語系），拿不到時回傳鍵本身。開場台詞優先用 linePicker，取不到才退回 i18n 佔位。 */
export function buildInteractionView(
    event: LordInteractionEvent,
    lord: LordProfile,
    t: (key: string) => string,
    linePicker: LordLinePicker | null = null,
): InteractionView {
    const variant = resolveVariant(event);
    const portrait: InteractionView['portrait'] = lord.portraitPath
        ? { kind: 'avatar', path: lord.portraitPath }
        : { kind: 'color', color: lord.factionColor, surname: lord.surname };
    const openingLine = linePicker ? linePicker(event, 'opening') : null;
    return {
        title: t(`${WORLD_STAGE_TITLE_KEY_PREFIX}${variant}`),
        lordName: lord.displayName,
        portrait,
        opening: openingLine ?? t(openingLineKey(lord.traits, variant)),
        body: fillHeadline(t(event.headlineKey), event.headlineVars),
        options: normalizeChoices(event).map((c) => ({ id: c.id, label: t(c.labelKey) })),
    };
}
