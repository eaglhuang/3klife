// @spec-source → 羈絆戰場效果整併方案規格書 doc_spec_1358 §2.2 ③；奧義系統.md (doc_spec_0030) E-10；戰場相鄰合攻聯動與情誼共鳴規格書 doc_spec_0323；PROG-2-11201
/**
 * ComboRoster — 列出「哪兩位能合攻／發組合奧義、還缺什麼」（純邏輯，不依賴 cc；只供顯示，不參與戰鬥判定）。
 *
 * 判定照戰場現況：
 *   - 合攻：兩位都是虎符部隊的來源武將，且 kinLevelBetween 的等級有合攻觸發率。
 *   - 組合奧義：一位是主將、另一位是虎符部隊的來源武將。
 *   - 手牌來源武將：卡組目錄卡依兵種綁到持有虎符（bindHeldTallyInstances，與開戰同一套）。
 *
 * Unity 對照：編隊畫面的 SynergyPreview 靜態類，輸入目前編成，輸出可成立與缺件清單。
 */
import { bindHeldTallyInstances, buildTallyCardCatalog } from '../config/TallyCardCatalog';
import type { TallyCardData } from '../../shared/TallyCardContract';
import { PLAYER_DECK_MAX_SIZE } from '../services/PlayerDeckRules';
import { comboChanceOfLevel } from './ComboAttackKin';
import type { HistoricalPairTable } from './HistoricalPairs';
import { kinLevelBetween, type KinPairLike } from './KinBattleEffects';

export type ComboNeed =
    | { kind: 'commander' | 'commanderUnavailable' | 'tally' | 'noCard'; generalId: string }
    | { kind: 'deck'; generalId: string; troopType: string; count: number };

export interface ComboEntry {
    kind: 'ultimate' | 'assist';
    /** 組合奧義：主將位；合攻：任一位 */
    first: string;
    /** 組合奧義：虎符部隊位 */
    second: string;
    /** 組合奧義 id（顯示名） */
    comboId?: string;
    /** 合攻觸發率 0~1 */
    chance?: number;
    /** 空陣列代表目前編成就能用 */
    needs: ComboNeed[];
}

export interface ComboUltimateRef {
    readonly id: string;
    readonly generals: readonly [string, string];
}

export interface ComboHeldTally {
    uid: string;
    templateId: string;
    troopType?: string;
}

export interface ComboContext {
    commanderId: string | null;
    /** 手牌虎符的來源武將 */
    handSources: ReadonlySet<string>;
    pairs: HistoricalPairTable | null;
    dynamic: ReadonlyArray<KinPairLike>;
    ultimates: ReadonlyArray<ComboUltimateRef>;
    /** 以下兩項只影響「缺什麼」的說明 */
    deployableIds?: ReadonlySet<string>;
    held?: Readonly<Record<string, ComboHeldTally>>;
}

/** 目前卡組上場時，手牌虎符的來源武將（卡組空＝目錄前幾張，與戰場一致） */
export function comboHandSources(deckIds: readonly string[], held: Readonly<Record<string, ComboHeldTally>>): Set<string> {
    const catalog = buildTallyCardCatalog();
    let ids = deckIds.filter((id) => catalog.has(id));
    if (ids.length === 0) ids = Array.from(catalog.keys());
    const cards: TallyCardData[] = ids.slice(0, PLAYER_DECK_MAX_SIZE).map((id) => catalog.get(id)!);
    const sources = new Set<string>();
    for (const card of bindHeldTallyInstances(cards, held as Parameters<typeof bindHeldTallyInstances>[1])) {
        const source = card.instanceUid ? held[card.instanceUid]?.templateId : undefined;
        if (source) sources.add(source);
    }
    return sources;
}

/** 讓某武將的虎符進手牌還缺什麼；已在手牌回傳 null */
function tallyNeed(ctx: ComboContext, generalId: string): ComboNeed | null {
    if (ctx.handSources.has(generalId)) return null;
    const held = ctx.held ?? {};
    // 綁卡順序＝同兵種持有虎符依 uid 排序，排第 n 張就要帶 n 張該兵種卡
    const sorted = Object.keys(held).sort().map((key) => held[key]);
    const own = sorted.filter((card) => card.templateId === generalId);
    if (own.length === 0) return { kind: 'tally', generalId };
    const catalog = Array.from(buildTallyCardCatalog().values());
    for (const card of own) {
        const troopType = card.troopType;
        if (!troopType) continue;
        const count = sorted.filter((c) => c.troopType === troopType).indexOf(card) + 1;
        if (count <= Math.min(PLAYER_DECK_MAX_SIZE, catalog.filter((c) => c.unitType === troopType).length)) {
            return { kind: 'deck', generalId, troopType, count };
        }
    }
    return { kind: 'noCard', generalId };
}

function commanderNeed(ctx: ComboContext, generalId: string): ComboNeed | null {
    if (ctx.commanderId === generalId) return null;
    return { kind: !ctx.deployableIds || ctx.deployableIds.has(generalId) ? 'commander' : 'commanderUnavailable', generalId };
}

/** 缺件代價：換主將、換卡組是當下可做（1），其餘要先取得（10） */
function needCost(needs: readonly ComboNeed[]): number {
    return needs.reduce((sum, need) => sum + (need.kind === 'commander' || need.kind === 'deck' ? 1 : 10), 0);
}

const present = (needs: Array<ComboNeed | null>): ComboNeed[] => needs.filter((n): n is ComboNeed => n !== null);

/** 全部組合：目前可用的排最前，其次缺得少的；同分時組合奧義在前 */
export function listCombos(ctx: ComboContext): ComboEntry[] {
    const entries: ComboEntry[] = [];
    for (const pair of ctx.ultimates) {
        const [a, b] = pair.generals;
        const options = ([[a, b], [b, a]] as const).map(([first, second]) => ({
            kind: 'ultimate' as const,
            first,
            second,
            comboId: pair.id,
            needs: present([commanderNeed(ctx, first), tallyNeed(ctx, second)]),
        }));
        entries.push(needCost(options[1].needs) < needCost(options[0].needs) ? options[1] : options[0]);
    }
    const seen = new Set<string>();
    const candidates: Array<[string, string]> = [
        ...(ctx.pairs?.all() ?? []).map((r): [string, string] => [r.templateA, r.templateB]),
        ...ctx.dynamic.map((r): [string, string] => [r.uidA, r.uidB]),
    ];
    for (const [first, second] of candidates) {
        const key = first < second ? `${first}|${second}` : `${second}|${first}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const chance = comboChanceOfLevel(kinLevelBetween(ctx.pairs, ctx.dynamic, first, second));
        if (chance <= 0) continue;
        entries.push({ kind: 'assist', first, second, chance, needs: present([tallyNeed(ctx, first), tallyNeed(ctx, second)]) });
    }
    return entries.sort((x, y) => needCost(x.needs) - needCost(y.needs));
}

/** 目前編成就能用的組合 */
export function readyCombos(ctx: ComboContext): ComboEntry[] {
    return listCombos(ctx).filter((entry) => entry.needs.length === 0);
}

/** 與某張虎符（來源武將）有關、目前編成成立的組合 */
export function combosOfTally(ctx: ComboContext, sourceId: string): ComboEntry[] {
    return readyCombos(ctx).filter((e) => (e.kind === 'ultimate' ? e.second === sourceId : e.first === sourceId || e.second === sourceId));
}

export type ComboLookup = (key: string, ...args: string[]) => string;
export type ComboNameOf = (generalId: string) => string;

const percent = (ratio: number): string => `${Math.round(ratio * 100)}%`;

function needText(need: ComboNeed, t: ComboLookup, nameOf: ComboNameOf): string {
    const name = nameOf(need.generalId);
    if (need.kind !== 'deck') return t(`combo.need.${need.kind}`, name);
    const troop = t(`battle.troop.${need.troopType}`);
    return need.count > 1 ? t('combo.need.deckMany', String(need.count), troop, name) : t('combo.need.deck', troop, name);
}

/** 名單一列：標題（誰＋誰、種類）與狀態（可用或缺什麼） */
export function comboRowText(entry: ComboEntry, t: ComboLookup, nameOf: ComboNameOf, multiplier: number): { title: string; status: string } {
    const pair = t('combo.pair', nameOf(entry.first), nameOf(entry.second));
    const kind = entry.kind === 'ultimate'
        ? t('combo.rule.ultimate', t(`combo.name.${entry.comboId}`), nameOf(entry.first), nameOf(entry.second), String(multiplier))
        : t('combo.rule.assist', percent(entry.chance ?? 0));
    const status = entry.needs.length === 0
        ? t('combo.ready')
        : entry.needs.map((need) => needText(need, t, nameOf)).join(t('combo.need.sep'));
    return { title: `${pair}｜${kind}`, status };
}

/** 戰場部署提示的一行；onField 為場上已有部隊的來源武將 */
export function comboBattleLine(entry: ComboEntry, t: ComboLookup, nameOf: ComboNameOf, onField: ReadonlySet<string>, selected: string | null = null): string {
    // 合攻把選中的那張卡放前面
    const swap = entry.kind === 'assist' && selected === entry.second;
    const first = swap ? entry.second : entry.first;
    const second = swap ? entry.first : entry.second;
    const line = entry.kind === 'ultimate'
        ? t('combo.battle.ultimate', nameOf(first), nameOf(second), t(`combo.name.${entry.comboId}`))
        : t('combo.battle.assist', nameOf(first), nameOf(second), percent(entry.chance ?? 0));
    const partner = entry.kind === 'assist' ? second : null;
    return selected && partner && onField.has(partner) ? `${line}${t('combo.battle.onField', nameOf(partner))}` : line;
}
