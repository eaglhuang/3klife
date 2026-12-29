// @spec-source → 武將人物介面規格書.md (doc_ui_0012) §6.6、§6.7；武將詳情新畫面（PROG-2-12426）
/**
 * GeneralDetailModel — 武將詳情新畫面的內容：能力（含兵種適性）、技能、關係、故事，加上升星、星階兩頁與頭部的稀有度、將階。純邏輯，不依賴 cc。
 *
 * 規則都取現有的：星階條件在 BloodlineTransmissionUltimate、升星張數在 BloodlineFeatStages、
 * 關係在 RelationGraph、一起追打的機會在 ComboAttackKin。這裡只把它們翻成玩家看得懂的字。
 * 「奧義」只指招式；看星數的那個叫「星階」。
 *
 * Unity 對照：像 MVP 的 Presenter，輸出 ViewModel，不碰 GameObject。
 */
import { tacticLabelOrUnnamed } from '../../core/systems/TacticFallbackName';
import affinityStages from '../../../resources/data/affinity-line-stages.json';
import { affinityStageOf, type AffinityStageTable } from '../../core/dialogue/AffinityLineService';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { CAREER_EP_MAX } from '../../core/systems/CareerEp';
import type { LoyaltyGaugeView } from '../../core/systems/LoyaltyGauge';
import { inferRarityTier } from '../../core/gacha/GachaRarity';
import { isLukVisible } from '../../core/systems/LuckVisibility';
import { HISTORICAL_STAR_UP_COST, templateCardStarUpProgress } from '../../core/systems/BloodlineFeatStages';
import { checkNextStage, normalizeUltimateState, ULTIMATE_MAX_STAGE, ULTIMATE_STAGE_RULES } from '../../core/systems/BloodlineTransmissionUltimate';
import { isDescendant } from '../../core/systems/ChildMagistrate';
import { comboChanceOfLevel } from '../../core/systems/ComboAttackKin';
import { generalRankTitle } from '../../core/systems/GeneralRankProgress';
import type { HistoricalPairTable } from '../../core/systems/HistoricalPairs';
import { kinLevelBetween } from '../../core/systems/KinBattleEffects';
import type { DynamicRelation } from '../../core/systems/KinRelation';
import { buildRelationGraph } from '../../core/systems/RelationGraph';
import { sortRelationGraph } from '../../core/systems/RelationGraphStyle';
import { withInheritedUltimates } from '../../core/systems/UltimateSlotUnlock';
import { ultimateProgressOfGeneral } from '../../core/systems/UltimateProgress';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../../shared/SkillRuntimeContract';
import { buildGeneralDetailIdentity } from '../components/GeneralDetailOverviewMapper';
import { bloodlineVignetteViewOf } from '../core/BloodlineVignetteText';
import { commercialDisplayTier, pullResultRarityLabel } from '../core/GachaResultRanking';
import { powerScoreOf, statPowerOf, STAT_POWER_KEYS } from '../../shared/StatPower';
import { resolveStat } from '../components/general-detail/GeneralDetailFormatters';
import type { LifeSkillRow } from '../life/LifeSkillPresenter';
import { GENERAL_DETAIL_TEXT, generalDetailText, type GeneralDetailLookup, type GeneralDetailTextId } from './GeneralDetailUxText';
import { battleCapStarNote, isStatCapped, powerStatDisplay, type LayeredStatKey } from '../../core/systems/StatLayers';

export interface GeneralDetailContext {
    general: GeneralConfig;
    /** 第幾位（從 0 起）、名冊共幾位 */
    index: number;
    total: number;
    lookup?: GeneralDetailLookup;
    /** 目前 PvP 賽季 ID（pvpSeasonIdOf）；資料頁「本季」用，拿不到就不傳 */
    currentSeasonId?: string;
    /** 本季好感已滿時的標示（好感數字旁）；沒滿不傳 */
    seasonFullText?: string;
    /** 忠誠度；看別人的武將（不在名冊）時不傳，畫面就不列 */
    loyalty?: LoyaltyGaugeView;
    nameOf(generalId: string): string;
    /** 對方在不在名冊：不在就沒有他的頁可看 */
    inRoster(generalId: string): boolean;
    table: HistoricalPairTable | null;
    relations: readonly DynamicRelation[];
    /** 和玩家的交情 -100～100 */
    friendship: number;
    /** 第一年抽到重複的會自動升星；之後由玩家自己選 */
    autoStarUp: boolean;
    lifeRows: readonly LifeSkillRow[];
    tactics: ReadonlyMap<string, CanonicalTacticDefinition>;
    ultimates: ReadonlyMap<string, CanonicalUltimateDefinition>;
}

export interface KeyValue { label: string; value: string }
export interface StarSummary { stars: number; cardsText: string; ratio: number }
export interface HeadView { name: string; sub: string; nthText: string; canCycle: boolean; tags: [string, string] }
export interface StatsView {
    stats: KeyValue[];
    /** 兵種適性合成一行（例：騎兵 S・步兵 A）；沒有任何一項資料時是空字串，畫面就不畫 */
    troopsText: string;
    /** 有任一項超過戰場上限（該格數字後面加 *）時的說明行；沒有是空字串 */
    capNote: string;
}
export interface StoryView { rumor: string; progress: string; bits: Array<{ text: string; open: boolean }>; bio: string }
export type StepTone = 'done' | 'now' | 'later';
export interface StarUpView extends StarSummary {
    sub: string;
    line: string;
    steps: Array<{ title: string; need: string; state: string; tone: StepTone }>;
    /** 滿 5 星就不放「去轉蛋」 */
    canGacha: boolean;
}
export interface StageView {
    sub: string;
    head: string;
    steps: Array<{ title: string; state: string; tone: StepTone }>;
    needTitle: string;
    needs: KeyValue[];
    note: string;
    /** 五階都點亮就沒有按鈕 */
    action: { label: string; enabled: boolean } | null;
}
export interface MoveView { name: string; brief: string; full: string }
export interface SkillsView { tactics: MoveView[]; ultimates: MoveView[]; ultimateTitle: string; leftNote: string; arts: ArtView[] }
/** 全部奧義（含還沒打開的）；查不到定義的名字留空，不露程式代號 */
export interface ArtView extends MoveView { locked: boolean }
export interface LifeView { rows: Array<{ skillId: string; name: string; level: string; hobby: boolean; ratio: number }>; note: string }
export interface BondRow { id: string; name: string; relation: string; intimacy: string; comboText: string; canOpen: boolean; hearts: number | null }
export interface BondsView { stage: string; valueText: string; ratio: number; hint: string; rows: BondRow[] }

const STAGES = affinityStages.stages as AffinityStageTable;
const textOf = (ctx: GeneralDetailContext) => (id: GeneralDetailTextId, ...args: Array<string | number>): string => generalDetailText(ctx.lookup, id, ...args);
/** 遊戲原有的鍵；查不到回空字串 */
const gameText = (ctx: GeneralDetailContext, key: string | undefined): string => {
    const text = key ? ctx.lookup?.(key) ?? '' : '';
    return text === key ? '' : text;
};
const grouped = (value: number): string => Math.floor(value).toLocaleString('en-US');

/** 和 GameSession.awakenBloodlineUltimate 同一個來源，畫面寫夠了就一定點得亮 */
const progressOf = (general: GeneralConfig) => ultimateProgressOfGeneral(general);

export function buildHead(ctx: GeneralDetailContext): HeadView {
    const who = buildGeneralDetailIdentity(ctx.general, null);
    return {
        name: ctx.general.name,
        sub: [who.faction, who.role].filter((part) => part !== '—').join('　'),
        // 不是從名冊點進來的，沒有第幾位
        nthText: ctx.total > 1 ? textOf(ctx)('nth', ctx.index + 1, ctx.total) : '',
        canCycle: ctx.total > 1,
        // 稀有度和抽將結果卡同一套算法；遊戲沒有武將等級，成長看將階
        tags: [
            `${textOf(ctx)('rarity')} ${pullResultRarityLabel(commercialDisplayTier({ general: ctx.general, rarityTier: inferRarityTier(ctx.general) }))}`,
            textOf(ctx)('rank_tag', ctx.general.generalRank ?? 0, generalRankTitle(ctx.general.generalRank ?? 0, key => ctx.lookup?.(key) ?? key)),
        ],
    };
}

/** 子嗣不是靠同名卡升星，回 null，畫面就不放這一列 */
export function starSummary(ctx: GeneralDetailContext): StarSummary | null {
    const general = ctx.general;
    if (isDescendant(general as { fatherId?: string; motherId?: string })) return null;
    const stars = normalizeUltimateState(general.bloodlineUltimate).stageCap;
    const progress = templateCardStarUpProgress(stars, general.starUpCards ?? 0);
    if (!progress) return { stars, cardsText: textOf(ctx)('star_full'), ratio: 1 };
    return { stars, cardsText: textOf(ctx)('cards', progress.cards, progress.need), ratio: progress.cards / progress.need };
}

const STATS = [
    { id: 'str', zh: '武力' }, { id: 'lea', zh: '統率' }, { id: 'int', zh: '智力' }, { id: 'pol', zh: '政治' }, { id: 'cha', zh: '魅力' }, { id: 'luk', zh: '運氣' },
] as const;
const TROOPS = [
    { id: 'CAVALRY', key: 'ui.apt.cavalry', zh: '騎兵' }, { id: 'INFANTRY', key: 'ui.apt.infantry', zh: '步兵' },
    { id: 'ARCHER', key: 'ui.apt.archer', zh: '弓兵' }, { id: 'SIEGE', key: 'ui.apt.siege', zh: '工兵' },
] as const;

/** 藍底能力頁的功業一行：ep 缺值回空字串（不畫）；有值夾在 0～CAREER_EP_MAX */
export function careerEpLineText(ep: unknown, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): string {
    if (typeof ep !== 'number' || !Number.isFinite(ep)) return '';
    const n = Math.min(CAREER_EP_MAX, Math.max(0, Math.floor(ep)));
    return t('career_ep_line', n, CAREER_EP_MAX);
}

/** 能力：六項；還沒看清的天賦與沒公開的運氣都寫「未知」，不露數字 */
export function buildStats(ctx: GeneralDetailContext): StatsView {
    const general = ctx.general;
    const layers = general.dualLayerStats as Record<string, { current?: number; base?: number; revelationLevel?: string } | undefined> | undefined;
    const lukVisible = isLukVisible({ isVisible: general.lukVisible });
    const aptitude = general.troopAptitude as Record<string, string | undefined> | undefined;
    let capped = false;
    return {
        stats: STATS.map(({ id, zh }) => {
            const layer = layers?.[id];
            const value = Math.round(layer?.current ?? layer?.base ?? resolveStat(general, id) ?? 0);
            const hidden = (id === 'luk' && !lukVisible) || layer?.revelationLevel === 'HIDDEN' || layer?.revelationLevel === 'TENDENCY';
            // 窄欄只放「500*」，上限數字寫在下方說明行
            const shown = id === 'luk' ? String(value) : powerStatDisplay(general, id as LayeredStatKey, undefined, 'star') ?? String(value);
            if (!hidden && id !== 'luk' && isStatCapped(general, id as LayeredStatKey)) capped = true;
            return { label: gameText(ctx, `ui.stat.${id}`) || zh, value: hidden ? textOf(ctx)('id_unknown') : shown };
        }),
        troopsText: TROOPS
            .map(({ id, key, zh }) => ({ label: gameText(ctx, key) || zh, grade: aptitude?.[id] ?? '' }))
            .filter((row) => row.grade && row.grade !== '—')
            .map((row) => `${row.label} ${row.grade}`)
            .join('・'),
        // 物件屬性照順序求值：stats 先算完，capped 這時已定
        capNote: capped ? battleCapStarNote((key) => gameText(ctx, key)) : '',
    };
}

export interface StatCardView { name: string; born: string; grown: string; use: string; luck: string }
/** 五維小卡：天生值、實力值（天賦還沒看清就不露）、這項在遊戲裡管什麼 */
export function buildStatCard(ctx: GeneralDetailContext, index: number): StatCardView {
    const layers = ctx.general.dualLayerStats as Record<string, { current?: number; base?: number; revelationLevel?: string } | undefined> | undefined;
    const t = textOf(ctx);
    const id = STAT_POWER_KEYS[index];
    const rows = buildStats(ctx).stats;
    const row = rows[STATS.findIndex((stat) => stat.id === id)];
    const layer = layers?.[id];
    const hidden = layer?.revelationLevel === 'HIDDEN' || layer?.revelationLevel === 'TENDENCY';
    const grown = hidden ? undefined : statPowerOf(ctx.general, id);
    const luck = rows[STATS.length - 1];
    return {
        name: row.label,
        born: t('stat_born', hidden ? t('id_unknown') : String(Math.round(layer?.base ?? layer?.current ?? resolveStat(ctx.general, id) ?? 0))),
        grown: grown === undefined ? '' : t('stat_grown', grouped(grown)),
        use: t(`stat_use_${id}` as GeneralDetailTextId),
        luck: `${luck.label}　${luck.value}`,
    };
}

export interface PowerView { value: string; grade: string | null }

/** 戰力（全武將都有，算法在 shared/StatPower）；評級章只有結業生有，沒有回 null */
export function buildPower(general: GeneralConfig): PowerView | null {
    const score = powerScoreOf(general);
    if (score === undefined) return null;
    const rating = (general as { graduationRating?: string }).graduationRating;
    return { value: grouped(score), grade: rating && ['S', 'A', 'B', 'C'].includes(rating) ? rating : null };
}

export type TroopKind = 'cavalry' | 'infantry' | 'archer' | 'siege';
export interface HeroInfo { title: string; line: string; troop: TroopKind | null; rarity: string; aptitudes: Array<{ troop: TroopKind; grade: string }> }
const APTITUDE_ORDER = 'SABCD';

/** 大畫面的稱號、資訊列（陣營・最擅長的兵種・年齡）；缺哪項就少哪項 */
export function buildHeroInfo(ctx: GeneralDetailContext): HeroInfo {
    const general = ctx.general as GeneralConfig & { title?: string; age?: number };
    const aptitude = general.troopAptitude as Record<string, string | undefined> | undefined;
    const rank = (id: string): number => { const at = APTITUDE_ORDER.indexOf(aptitude?.[id] || '?'); return at < 0 ? 99 : at; };
    const best = [...TROOPS].sort((a, b) => rank(a.id) - rank(b.id))[0];
    const has = rank(best.id) < 99;
    const troop = has ? gameText(ctx, best.key) || best.zh : '';
    const who = buildGeneralDetailIdentity(ctx.general, null);
    const faction = who.faction === '—' ? '' : who.faction;
    const t = textOf(ctx);
    const line = faction && troop && general.age ? t('hero_line', faction, troop, general.age)
        : faction && troop ? t('hero_line_noage', faction, troop) : buildHead(ctx).sub;
    const aptitudes = TROOPS.filter((item) => rank(item.id) < 99)
        .map((item) => ({ troop: item.id.toLowerCase() as TroopKind, grade: aptitude![item.id]! }));
    const rarity = pullResultRarityLabel(commercialDisplayTier({ general: ctx.general, rarityTier: inferRarityTier(ctx.general) }));
    // 多數武將的稱號欄只填了自己的名字：名字旁邊不必再寫一次
    const title = (general.title ?? '').replace(/[【】]/g, '').trim();
    return { title: title === general.name ? '' : title, line, troop: has ? best.id.toLowerCase() as TroopKind : null, rarity, aptitudes };
}

/** 故事：傳聞、小故事的解鎖規則和血統小傳同一份 */
export function buildStory(ctx: GeneralDetailContext): StoryView {
    const view = bloodlineVignetteViewOf(ctx.general, (key, ...args) => ctx.lookup?.(key, ...args) ?? key);
    return {
        rumor: view.rumor,
        progress: view.progress,
        bits: view.cells.map((cell) => ({ text: cell.line, open: cell.unlocked })),
        bio: ctx.general.historicalAnecdote?.trim() ?? '',
    };
}

export function buildStarUp(ctx: GeneralDetailContext): StarUpView | null {
    const summary = starSummary(ctx);
    if (!summary) return null;
    const t = textOf(ctx);
    const { stars } = summary;
    const progress = templateCardStarUpProgress(stars, ctx.general.starUpCards ?? 0);
    const left = progress ? Math.max(1, progress.need - progress.cards) : 0;
    const line = !progress ? t('star_full_line')
        : ctx.autoStarUp ? t('star_auto', left, ctx.general.name, stars + 1)
        : t('star_choose', left, stars + 1);
    return {
        ...summary,
        sub: t('star_sub', ctx.general.name, stars),
        line,
        steps: [1, 2, 3, 4].map((from) => {
            const tone: StepTone = from < stars ? 'done' : from === stars ? 'now' : 'later';
            return {
                title: t('star_to', from + 1),
                need: t('star_need', HISTORICAL_STAR_UP_COST[from].templateCards),
                state: t(tone === 'done' ? 'star_done' : tone === 'now' ? 'star_now' : 'star_later'),
                tone,
            };
        }),
        canGacha: !!progress,
    };
}

export function buildStage(ctx: GeneralDetailContext): StageView {
    const t = textOf(ctx);
    const state = normalizeUltimateState(ctx.general.bloodlineUltimate);
    const have = progressOf(ctx.general);
    const ready = checkNextStage(state, have).ok;
    const next = state.stageCurrent + 1;
    const stepState = (n: number): string => {
        if (n <= state.stageCurrent) return t('stage_lit');
        if (n > state.stageCap) return t('stage_star', n);
        if (n > next) return t('stage_wait');
        return t(ready ? 'stage_ready' : 'stage_short');
    };
    const base = {
        sub: t('star_sub', ctx.general.name, state.stageCap),
        head: t('stage_head', state.stageCurrent, state.stageCap),
        steps: ULTIMATE_STAGE_RULES.map(({ stage }) => ({
            title: String(stage),
            state: stepState(stage),
            tone: (stage <= state.stageCurrent ? 'done' : stage === next && stage <= state.stageCap ? 'now' : 'later') as StepTone,
        })),
    };
    if (next > ULTIMATE_MAX_STAGE) return { ...base, needTitle: t('stage_all'), needs: [], note: '', action: null };

    const rule = ULTIMATE_STAGE_RULES[next - 1];
    const needs: KeyValue[] = [];
    let blocked = '';
    const need = (label: string, has: number, want: number, enough: GeneralDetailTextId, lack: GeneralDetailTextId, off: GeneralDetailTextId): void => {
        const gap = want - has;
        needs.push({ label, value: gap > 0 ? t(lack, grouped(has), grouped(gap)) : t(enough, grouped(has)) });
        if (gap > 0 && !blocked) blocked = t(off, grouped(gap));
    };
    if (next > state.stageCap) need(t('need_star', next), state.stageCap, next, 'has_star', 'lack_star', 'off_star');
    if (rule.fame > 0) need(t('need_fame', grouped(rule.fame)), have.fame, rule.fame, 'has_fame', 'lack_fame', 'off_fame');
    if (rule.incidents > 0) need(t('need_feat', rule.incidents), have.incidents, rule.incidents, 'has_feat', 'lack_feat', 'off_feat');
    if (rule.epicIncidents > 0) need(t('need_epic', rule.epicIncidents), have.epicIncidents, rule.epicIncidents, 'has_feat', 'lack_feat', 'off_feat');
    return {
        ...base,
        needTitle: t('stage_need', next),
        needs,
        note: ready ? t('stage_free') : '',
        action: { label: ready ? t('stage_go', next) : blocked, enabled: ready },
    };
}

/** 清單一行放得下的字數（半形算半個） */
const BRIEF_WIDTH = 16;
const widthOf = (text: string): number => Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : 0.5), 0);
/** 清單只放第一句；還是太長就停在放得下的逗號，點開才看全文 */
const briefOf = (text: string): string => {
    const parts = text.split('。')[0].split('，');
    let brief = parts[0];
    for (let i = 1; i < parts.length && widthOf(`${brief}，${parts[i]}`) <= BRIEF_WIDTH; i++) brief += `，${parts[i]}`;
    return brief;
};

export function buildSkills(ctx: GeneralDetailContext): SkillsView {
    const t = textOf(ctx);
    const general = ctx.general;
    const move = (name: string, full: string): MoveView => ({ name, brief: briefOf(full), full });
    const ids = general.tacticSlots?.length ? general.tacticSlots.map((slot) => slot.tacticId) : general.learnedTactics ?? [];
    const slots = withInheritedUltimates(general.ultimateSlots, general.inheritedUltimates);
    const life = general.rebirthCount ?? 1;
    const opened = slots.filter((slot) => slot.isUnlocked === true || (ctx.ultimates.get(slot.ultimateId)?.unlockReincarnation ?? slot.unlockReincarnation ?? slot.slot) <= life);
    const left = slots.length - opened.length;
    return {
        tactics: ids.map((id) => {
            const def = ctx.tactics.get(id);
            return move(def?.displayName ?? tacticLabelOrUnnamed(id), gameText(ctx, def?.descKey));
        }),
        ultimates: opened.map((slot) => {
            const def = ctx.ultimates.get(slot.ultimateId);
            return move(def?.name ?? slot.ultimateId, def?.description ?? '');
        }),
        ultimateTitle: slots.length > 0 ? `${t('ultimate')} ${t('page', opened.length, slots.length)}` : t('ultimate'),
        leftNote: left > 0 ? t('ultimate_left', left) : '',
        arts: slots.map((slot) => {
            const def = ctx.ultimates.get(slot.ultimateId);
            return { ...move(def?.name ?? '', def?.description ?? ''), locked: !opened.includes(slot) };
        }),
    };
}

export function buildLife(ctx: GeneralDetailContext): LifeView {
    return {
        rows: ctx.lifeRows.map((row) => ({
            skillId: row.skillId,
            name: row.nameText ?? (gameText(ctx, row.nameKey) || row.skillId),
            level: gameText(ctx, row.levelNameKey),
            hobby: row.hobby,
            ratio: row.progress,
        })),
        note: textOf(ctx)(ctx.lifeRows.length > 0 ? 'life_note' : 'life_none'),
    };
}

/** 有關係的人，照關係圖鑑的順序；沒有對應文字的關係不列，免得露出程式代號 */
function bondNodes(ctx: GeneralDetailContext): Array<{ id: string; type: string; intimacy: number | null }> {
    const rows: Array<{ id: string; type: string; intimacy: number | null }> = [];
    for (const node of sortRelationGraph(buildRelationGraph(ctx.general.id, ctx.table, ctx.relations)).nodes) {
        const main = node.edges.find((edge) => `rel_${edge.type}` in GENERAL_DETAIL_TEXT);
        if (main) rows.push({ id: node.id, type: main.type, intimacy: main.intimacy });
    }
    return rows;
}

export function buildBonds(ctx: GeneralDetailContext): BondsView {
    const t = textOf(ctx);
    const value = Math.round(ctx.friendship);
    const stage = affinityStageOf(value, STAGES);
    const name = (id: string): string => t(`friend_${id}` as GeneralDetailTextId);
    const later = STAGES.filter((row) => row.minFriendship > value);
    const goal = later[0]?.minFriendship ?? 100;
    const hint = later.length === 0 ? ''
        : stage !== 'stranger' && later.length > 1 ? t('friend_next2', later[0].minFriendship, name(later[0].id), later[1].minFriendship, name(later[1].id))
        : t('friend_next', later[0].minFriendship, name(later[0].id));
    return {
        stage: name(stage),
        // 零和負數只寫數字，條是空的
        valueText: (value > 0 ? t('page', value, goal) : String(value)) + (ctx.seasonFullText ? `　${ctx.seasonFullText}` : ''),
        ratio: Math.max(0, Math.min(1, value / goal)),
        hint,
        rows: bondNodes(ctx).map((node) => {
            const chance = comboChanceOfLevel(kinLevelBetween(ctx.table, ctx.relations, ctx.general.id, node.id));
            return {
                id: node.id,
                name: ctx.nameOf(node.id),
                relation: t(`rel_${node.type}` as GeneralDetailTextId),
                intimacy: node.intimacy === null ? '' : t('intimacy', Math.round(node.intimacy)),
                comboText: chance > 0 ? t('combo', Math.round(chance * 100)) : '',
                canOpen: ctx.inRoster(node.id),
                // 親密度 0～100 換成 5 顆心；史實關係沒有親密度就不畫
                hearts: node.intimacy === null ? null : Math.max(0, Math.min(5, Math.round(node.intimacy / 20))),
            };
        }),
    };
}

/** 一頁放不下時分頁；page 超出範圍就夾回來 */
export function pageOf<T>(rows: readonly T[], page: number, size: number): { items: T[]; page: number; pages: number } {
    const pages = Math.max(1, Math.ceil(rows.length / size));
    const at = Math.max(0, Math.min(pages - 1, page));
    return { items: rows.slice(at * size, at * size + size), page: at, pages };
}
