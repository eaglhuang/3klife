// @spec-source → 名將挑戰賽賽季卡培育期準備指引規格書（一）L.3、L.4；（二）L.5、L.9（PROG-2-10096，數值暫定）
/**
 * TournamentPrepHints — 名將挑戰賽培育期推薦：地形、天氣、BOSS 弱點、杯賽特殊規則 → 兵種（前 2）與武將類型（前 1）（純邏輯，不依賴 cc）。
 *
 * 分數 = 地形 + 天氣 + BOSS 弱點 + 特殊規則；同分依資料檔順序；分數 ≤ 0 不推薦。
 * 數值全在 assets/resources/data/tournament-prep-hints.json，JSON 格式不對時回傳 null，卡片就不顯示推薦區（不報錯）。
 *
 * Unity 對照：像一張 ScriptableObject 權重表，加總後取前幾名。
 */
import type { TournamentStatus, TournamentVenue } from './TournamentLocal';
import { TOURNAMENT_BOSS_TAG_LABEL } from './TournamentLocal';
import { TOURNAMENT_PREPARATION_DAYS } from './TournamentSeason';
import prepHintsJson from '../../../resources/data/tournament-prep-hints.json';

/** i18n 翻譯函式：key、zhTW 原文、{0}{1}… 參數（與 I18nSystem.tr 同形） */
export type PrepTranslate = (key: string, zhTW: string, ...args: string[]) => string;

export const identityPrepTranslate: PrepTranslate = (_key, zhTW, ...args) =>
    args.reduce((text, arg, i) => text.split(`{${i}}`).join(arg), zhTW);

export interface TournamentPrepGeneralType {
    labelKey: string;
    label: string;
    skillTags?: readonly string[];
    troopAptitude?: readonly string[];
}

export interface TournamentPrepTable {
    version: number;
    maxTroops: number;
    maxGeneralTypes: number;
    troopCodes: readonly string[];
    terrain: Readonly<Record<string, Readonly<Record<string, number>>>>;
    weather: Readonly<Record<string, Readonly<Record<string, number>>>>;
    bossTag: Readonly<Record<string, Readonly<Record<string, number>>>>;
    ruleBonus: { minMultiplier: number; bonus: number; penaltyBelow: number; penalty: number };
    ruleTagTarget: Readonly<Record<string, string>>;
    generalTypes: Readonly<Record<string, TournamentPrepGeneralType>>;
}

/** 一筆推薦：id 為兵種代碼或武將類型 id；reason 為貢獻最大的來源（如 terrain.river），供 i18n 查「因為…」 */
export interface TournamentPrepPick {
    id: string;
    score: number;
    reason: string;
}

export interface TournamentPrepHints {
    troops: TournamentPrepPick[];
    generalTypes: TournamentPrepPick[];
}

const TYPE_PREFIX = 'type:';

/** 兵種代碼 → 中文（沿用 AptitudeView 名稱；i18n 缺鍵時的原文） */
const TROOP_ZH: Readonly<Record<string, string>> = {
    CAVALRY: '騎兵', INFANTRY: '步兵', SHIELD: '盾兵', PIKE: '長槍兵', ARCHER: '弓兵', SIEGE: '攻城', NAVY: '水軍',
};

/** 推薦來源 → 「因為…」原文（i18n 缺鍵時的原文） */
const BECAUSE_ZH: Readonly<Record<string, string>> = {
    'terrain.plain': '平原地形', 'terrain.river': '水域地形', 'terrain.mountain': '山地地形',
    'terrain.fortress': '關隘地形', 'terrain.desert': '沙漠地形', 'terrain.forest': '林地地形',
    'weather.rainy': '雨天', 'weather.fog': '大霧', 'weather.windy': '大風', 'weather.night': '夜戰', 'weather.thunder': '雷暴',
    'boss.fire': `BOSS 弱點${TOURNAMENT_BOSS_TAG_LABEL.FIRE}`,
    'boss.slow': `BOSS 弱點${TOURNAMENT_BOSS_TAG_LABEL.SLOW}`,
    'boss.anti_control': `BOSS 弱點${TOURNAMENT_BOSS_TAG_LABEL.ANTI_CONTROL}`,
    'boss.anti_cavalry': `BOSS 弱點${TOURNAMENT_BOSS_TAG_LABEL.ANTI_CAVALRY}`,
    'boss.ranged': `BOSS 弱點${TOURNAMENT_BOSS_TAG_LABEL.RANGED}`,
    'rule.fire': '本屆特殊規則加成', 'rule.cavalry': '本屆特殊規則加成',
};

/** 驗證 JSON 形狀；不對就回 null（卡片不顯示推薦區） */
export function parseTournamentPrepTable(raw: unknown): TournamentPrepTable | null {
    if (!raw || typeof raw !== 'object') return null;
    const d = raw as Record<string, unknown>;
    const isNumMap = (v: unknown): boolean => !!v && typeof v === 'object' && Object.values(v as object).every((n) => typeof n === 'number' && Number.isFinite(n));
    const isNumMapMap = (v: unknown): boolean => !!v && typeof v === 'object' && Object.values(v as object).every(isNumMap);
    const rb = d.ruleBonus as Record<string, unknown> | undefined;
    if (typeof d.version !== 'number' || typeof d.maxTroops !== 'number' || typeof d.maxGeneralTypes !== 'number') return null;
    if (!Array.isArray(d.troopCodes) || !d.troopCodes.every((c) => typeof c === 'string')) return null;
    if (!isNumMapMap(d.terrain) || !isNumMapMap(d.weather) || !isNumMapMap(d.bossTag)) return null;
    if (!rb || ['minMultiplier', 'bonus', 'penaltyBelow', 'penalty'].some((k) => typeof rb[k] !== 'number')) return null;
    if (!d.ruleTagTarget || typeof d.ruleTagTarget !== 'object' || !Object.values(d.ruleTagTarget as object).every((v) => typeof v === 'string')) return null;
    if (!d.generalTypes || typeof d.generalTypes !== 'object') return null;
    for (const t of Object.values(d.generalTypes as object)) {
        const row = t as Record<string, unknown>;
        if (typeof row?.labelKey !== 'string' || typeof row?.label !== 'string') return null;
    }
    return d as unknown as TournamentPrepTable;
}

/** 資料檔解析結果；JSON 壞掉時為 null */
export const TOURNAMENT_PREP_TABLE: TournamentPrepTable | null = parseTournamentPrepTable(prepHintsJson);

interface Candidate { id: string; score: number; bestPoints: number; reason: string }

function addPoints(map: Map<string, Candidate>, id: string, points: number, source: string): void {
    const c = map.get(id) ?? { id, score: 0, bestPoints: 0, reason: '' };
    c.score += points;
    if (points > c.bestPoints) {
        c.bestPoints = points;
        c.reason = source;
    }
    map.set(id, c);
}

/** 依杯賽場地算培育期推薦；table 為 null 時回空推薦 */
export function buildTournamentPrepHints(venue: Readonly<TournamentVenue>, table: TournamentPrepTable | null = TOURNAMENT_PREP_TABLE): TournamentPrepHints {
    const empty: TournamentPrepHints = { troops: [], generalTypes: [] };
    if (!table) return empty;
    const map = new Map<string, Candidate>();
    for (const [id, pts] of Object.entries(table.terrain[venue.terrain] ?? {})) addPoints(map, id, pts, `terrain.${venue.terrain}`);
    for (const [id, pts] of Object.entries(table.weather[venue.weather] ?? {})) addPoints(map, id, pts, `weather.${venue.weather.toLowerCase()}`);
    for (const tag of venue.boss.weaknessTags) {
        for (const [id, pts] of Object.entries(table.bossTag[tag] ?? {})) addPoints(map, id, pts, `boss.${tag.toLowerCase()}`);
    }
    for (const [tag, mult] of Object.entries(venue.specialRule?.tagMultipliers ?? {})) {
        const target = table.ruleTagTarget[tag];
        if (!target) continue;
        const source = `rule.${tag.toLowerCase()}`;
        if (mult >= table.ruleBonus.minMultiplier) addPoints(map, target, table.ruleBonus.bonus, source);
        else if (mult < table.ruleBonus.penaltyBelow) addPoints(map, target, table.ruleBonus.penalty, source);
    }

    const typeOrder = Object.keys(table.generalTypes);
    const troopRank = (id: string): number => { const i = table.troopCodes.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
    const typeRank = (id: string): number => { const i = typeOrder.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
    const pick = (c: Candidate): TournamentPrepPick => ({ id: c.id, score: c.score, reason: c.reason });

    const all = Array.from(map.values()).filter((c) => c.score > 0);
    const troops = all
        .filter((c) => !c.id.startsWith(TYPE_PREFIX))
        .sort((a, b) => b.score - a.score || troopRank(a.id) - troopRank(b.id))
        .slice(0, table.maxTroops)
        .map(pick);
    const generalTypes = all
        .filter((c) => c.id.startsWith(TYPE_PREFIX) && table.generalTypes[c.id.slice(TYPE_PREFIX.length)])
        .map((c) => ({ ...c, id: c.id.slice(TYPE_PREFIX.length) }))
        .sort((a, b) => b.score - a.score || typeRank(a.id) - typeRank(b.id))
        .slice(0, table.maxGeneralTypes)
        .map(pick);
    return { troops, generalTypes };
}

function troopLabel(code: string, tr: PrepTranslate): string {
    return tr(`tournament.prep.troop.${code.toLowerCase()}`, TROOP_ZH[code] ?? code);
}

function typeLabel(id: string, table: TournamentPrepTable, tr: PrepTranslate): string {
    const t = table.generalTypes[id];
    return t ? tr(t.labelKey, t.label) : id;
}

function becauseText(reason: string, tr: PrepTranslate): string {
    const zh = BECAUSE_ZH[reason];
    return zh ? tr(`tournament.prep.because.${reason}`, zh) : '';
}

/** 培育期推薦一句：`先練這些：弓兵（水域地形）、水軍（水域地形）；火攻謀士（BOSS 弱點火攻）`；沒有推薦回空字串 */
export function tournamentPrepRecommendText(hints: TournamentPrepHints, table: TournamentPrepTable | null, tr: PrepTranslate = identityPrepTranslate): string {
    if (!table) return '';
    const withReason = (label: string, pick: TournamentPrepPick): string => {
        const because = becauseText(pick.reason, tr);
        return because ? `${label}（${because}）` : label;
    };
    const troopPart = hints.troops.map((p) => withReason(troopLabel(p.id, tr), p)).join('、');
    const typePart = hints.generalTypes.map((p) => withReason(typeLabel(p.id, table, tr), p)).join('、');
    if (!troopPart && !typePart) return '';
    const body = [troopPart, typePart].filter((s) => s !== '').join('；');
    return `${tr('tournament.card.recommend', '先練這些：')}${body}`;
}

/** 武將兵種適性命中等級：A、B 算命中（generals.json 的 troopAptitude 為 A～D；AiTallySelection 缺適性時預設 B） */
export const PREP_APTITUDE_HIT_GRADES: readonly string[] = ['A', 'B'];

/** 適性鍵 → 兵種代碼：generals.json 用 ENGINEER，與 SortieDeploy.TROOP_TYPE_CODE（engineer → SIEGE）一致 */
const APTITUDE_KEY_ALIAS: Readonly<Record<string, string>> = { ENGINEER: 'SIEGE' };

/** 盾、長槍沒有自己的適性欄位，看步兵適性（與戰場 BattleAptitude 的對照一致） */
const TROOP_APTITUDE_OF: Readonly<Record<string, string>> = { SHIELD: 'INFANTRY', PIKE: 'INFANTRY' };

/**
 * 武將的兵種適性是否對上任一推薦兵種（適性 A／B）。只看兵種：資料裡武將沒有火攻、控速等武將類型標籤，
 * 所以「武將類型」不參與標記（PROG-2-10096）。
 */
export function aptitudeMatchesPrepTroops(aptitude: Readonly<Record<string, string>> | undefined, troopCodes: readonly string[]): boolean {
    if (!aptitude || troopCodes.length === 0) return false;
    const wanted = troopCodes.map((code) => TROOP_APTITUDE_OF[code] ?? code);
    return Object.entries(aptitude).some(([key, grade]) => {
        const upper = key.trim().toUpperCase();
        const code = APTITUDE_KEY_ALIAS[upper] ?? upper;
        return wanted.includes(code) && PREP_APTITUDE_HIT_GRADES.includes(String(grade).trim().toUpperCase());
    });
}

/**
 * 比賽後一行：這次陣容有沒有用到本屆推薦兵種，以及下次怎麼調。
 * 註：賽事陣容只存武將 id（TournamentTeamSnapshot），沒有記錄實際出戰兵種，這裡以陣容武將的兵種適性判斷。
 */
export function tournamentLineupTroopNote(
    troopCodes: readonly string[],
    lineupAptitudes: ReadonlyArray<Readonly<Record<string, string>> | undefined>,
    tr: PrepTranslate = identityPrepTranslate,
): string {
    if (troopCodes.length === 0) return tr('tournament.prep.lineupNone', '本屆沒有兵種推薦，陣容照戰力排。');
    const names = troopCodes.map((code) => troopLabel(code, tr)).join('、');
    const hit = lineupAptitudes.some((apt) => aptitudeMatchesPrepTroops(apt, troopCodes));
    return hit
        ? tr('tournament.prep.lineupHit', '陣容有推薦兵種：{0}（有武將適性 A／B），下次維持這個方向。', names)
        : tr('tournament.prep.lineupMiss', '陣容沒有推薦兵種，下次報名前可先培育{0}適性 A／B 的武將。', names);
}

/** 競賽期收合的一行：`這屆主打：弓兵、水軍`；沒有兵種推薦回空字串 */
export function tournamentCompetitionFocusText(hints: TournamentPrepHints, tr: PrepTranslate = identityPrepTranslate): string {
    if (hints.troops.length === 0) return '';
    const names = hints.troops.map((p) => troopLabel(p.id, tr)).join('、');
    return tr('tournament.card.recommendShort', '這屆主打：{0}', names);
}

/** 卡片推薦區的文字：培育期看推薦，競賽期收合成一行，結束後不顯示 */
export function tournamentPrepCardLine(status: Readonly<TournamentStatus>, table: TournamentPrepTable | null = TOURNAMENT_PREP_TABLE, tr: PrepTranslate = identityPrepTranslate): string {
    if (status.phase === 'ENDED') return '';
    const hints = buildTournamentPrepHints(status.venue, table);
    return status.phase === 'PREPARATION'
        ? tournamentPrepRecommendText(hints, table, tr)
        : tournamentCompetitionFocusText(hints, tr);
}

/** 培育期「還有 N 天進入競賽期」的 N（7 − 第幾日），不小於 0 */
export function daysUntilCompetition(dayInSeason: number): number {
    return Math.max(0, TOURNAMENT_PREPARATION_DAYS - Math.floor(dayInSeason));
}
