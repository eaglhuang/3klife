/**
 * BeautyContestSchedule — 美女大會每年排程與諸侯派員（純邏輯，不依賴 cc，不做畫面）
 *
 * 規格：docs/遊戲規格文件/系統規格書/美女大會比賽規則規格書.md（doc_spec_1598）
 * 排程數值：assets/resources/data/world-stage/beauty-contest-schedule.json（暫定）
 *
 * 職責：
 *   1. 每年固定一季開辦（季序號由 JSON 決定），並於開辦前一季發預告事件。
 *   2. 電腦諸侯依自家女將的魅力與才藝挑人報名（確定性，同種子同結果）。
 *   3. 組出可直接餵給 startBeautyContest 的 BeautyContestInput。
 *
 * 季序號為全域連續編號（1 = 第 1 年春），每年 seasonsPerYear 季，
 * 與 BeautyContest 的 season 參數一致。BeautyContest.ts 只被呼叫、不被修改。
 */
import scheduleData from '../../../../resources/data/world-stage/beauty-contest-schedule.json';
import contestConfig from '../../../../resources/data/beauty-contest/beauty-contest-config.json';
import { makeRng } from '../../life/LifeSeedRng';
import type { BeautyContestInput, ContestPlayerEntry, ContestRelation, ContestStats } from '../BeautyContest';

/** 諸侯自家女將（報名候選）。poetry／poise 未提供時由 talent／charm 推算。 */
export interface LordWoman {
    readonly id: string;
    readonly name: string;
    readonly lordId: string;
    readonly talent: number;
    readonly charm: number;
    readonly poetry?: number;
    readonly poise?: number;
}

export interface BeautyContestAnnouncement {
    readonly kind: 'beauty_contest_announce';
    /** 預告發出的季（開辦前一季） */
    readonly season: number;
    /** 開辦季 */
    readonly holdSeason: number;
    readonly holdYear: number;
    readonly provisional: true;
    readonly headlineKey: string;
    readonly bodyKey: string;
}

export interface BeautyContestRosterOptions {
    readonly season: number;
    readonly citySeed: string;
    /** 玩家方報名（上限 beauty-contest-config.json 的 playerMaxEntries） */
    readonly playerEntries: readonly ContestPlayerEntry[];
    readonly lordWomen: readonly LordWoman[];
    readonly relations?: Readonly<Record<string, ContestRelation>>;
    readonly cheers?: Readonly<Record<string, number>>;
    readonly playerDojos?: readonly { readonly id: string; readonly name: string }[];
}

interface ScheduleCfg {
    seasonsPerYear: number;
    firstHoldYear: number;
    holdSeasonOfYear: number;
    announceLeadSeasons: number;
    npcPick: {
        perLordMax: number;
        minScore: number;
        entryRate: number;
        weights: { talent: number; charm: number };
    };
}

const SCHEDULE = scheduleData as unknown as ScheduleCfg;
const CONTEST = contestConfig as unknown as { playerMaxEntries: number; npcRedCount: number };

/** 季序號所屬年份（1 起算）。 */
export function yearOfSeason(season: number): number {
    return Math.floor((season - 1) / SCHEDULE.seasonsPerYear) + 1;
}

/** 季序號在該年的第幾季（1 起算）。 */
export function seasonOfYear(season: number): number {
    return ((season - 1) % SCHEDULE.seasonsPerYear) + 1;
}

/** 某年的開辦季序號。 */
export function holdSeasonForYear(year: number): number {
    return (year - 1) * SCHEDULE.seasonsPerYear + SCHEDULE.holdSeasonOfYear;
}

/** 該季是否為開辦季。 */
export function isHoldSeason(season: number): boolean {
    if (!Number.isInteger(season) || season < 1) return false;
    const year = yearOfSeason(season);
    return year >= SCHEDULE.firstHoldYear && season === holdSeasonForYear(year);
}

/** 該季是否為預告季（開辦前 announceLeadSeasons 季）。 */
export function isAnnounceSeason(season: number): boolean {
    return isHoldSeason(season + SCHEDULE.announceLeadSeasons);
}

/** 從指定季起（含）算，下一次開辦季的序號。 */
export function nextHoldSeason(fromSeason: number): number {
    let year = yearOfSeason(Math.max(1, fromSeason));
    for (let guard = 0; guard < 10000; guard++) {
        const hold = holdSeasonForYear(year);
        if (year >= SCHEDULE.firstHoldYear && hold >= fromSeason) return hold;
        year++;
    }
    throw new Error('beauty-contest-schedule: 找不到下一次開辦季');
}

/** 產出預告事件；該季不是預告季時回 null。 */
export function buildAnnouncementEvent(season: number): BeautyContestAnnouncement | null {
    if (!isAnnounceSeason(season)) return null;
    const holdSeason = season + SCHEDULE.announceLeadSeasons;
    return {
        kind: 'beauty_contest_announce',
        season,
        holdSeason,
        holdYear: yearOfSeason(holdSeason),
        provisional: true,
        headlineKey: 'BEAUTYSCHED.announce.headline',
        bodyKey: 'BEAUTYSCHED.announce.body',
    };
}

/** 女將的綜合挑選分：才藝與魅力加權。 */
export function scoreLordWoman(w: LordWoman): number {
    const { talent, charm } = SCHEDULE.npcPick.weights;
    return w.talent * talent + w.charm * charm;
}

/** 將候選女將轉成比賽用能力值（與 BeautyContest 的四項能力對應）。 */
export function toContestStats(w: LordWoman): ContestStats {
    const clamp = (v: number): number => Math.min(100, Math.max(0, Math.round(v)));
    return {
        talent: clamp(w.talent),
        poetry: clamp(w.poetry ?? w.talent),
        poise: clamp(w.poise ?? w.charm),
        popularity: clamp(w.charm),
    };
}

/**
 * 電腦諸侯報名：依諸侯 id 排序，每位諸侯最多 perLordMax 人，挑分數達門檻且通過報名機率者；
 * 全體再依分數取前 npcRedCount 名。同種子、同輸入必得同結果。
 */
export function selectNpcEntrants(
    lordWomen: readonly LordWoman[],
    season: number,
    citySeed: string,
    excludeIds: ReadonlySet<string> = new Set(),
): ContestPlayerEntry[] {
    const rng = makeRng(`beauty-contest-sched:${season}:${citySeed}`);
    const byLord = new Map<string, LordWoman[]>();
    for (const w of lordWomen) {
        if (excludeIds.has(w.id)) continue;
        byLord.set(w.lordId, [...(byLord.get(w.lordId) ?? []), w]);
    }
    const picked: LordWoman[] = [];
    const lordIds = Array.from(byLord.keys()).sort();
    for (const lordId of lordIds) {
        const ranked = (byLord.get(lordId) ?? [])
            .slice()
            .sort((a, b) => (scoreLordWoman(b) - scoreLordWoman(a)) || (a.id < b.id ? -1 : 1));
        let taken = 0;
        for (const w of ranked) {
            if (taken >= SCHEDULE.npcPick.perLordMax) break;
            if (scoreLordWoman(w) < SCHEDULE.npcPick.minScore) continue;
            if (rng() >= SCHEDULE.npcPick.entryRate) continue;
            picked.push(w);
            taken++;
        }
    }
    return picked
        .sort((a, b) => (scoreLordWoman(b) - scoreLordWoman(a)) || (a.id < b.id ? -1 : 1))
        .slice(0, CONTEST.npcRedCount)
        .map((w) => ({ id: w.id, name: w.name, stats: toContestStats(w) }));
}

/** 玩家報名驗證：人數不得超過上限、id 不得重複。 */
export function assertPlayerEntries(entries: readonly ContestPlayerEntry[]): void {
    if (entries.length > CONTEST.playerMaxEntries) {
        throw new RangeError(`beauty-contest-schedule: 玩家一屆最多 ${CONTEST.playerMaxEntries} 人，收到 ${entries.length}`);
    }
    if (new Set(entries.map((e) => e.id)).size !== entries.length) {
        throw new RangeError('beauty-contest-schedule: 玩家報名 id 重複');
    }
}

/**
 * 組出 startBeautyContest 的輸入。非開辦季、玩家超額或 id 重複時丟出 RangeError。
 * NPC 候選若與玩家 id 相同會被略過。
 */
export function buildBeautyContestRoster(opts: BeautyContestRosterOptions): BeautyContestInput {
    if (!isHoldSeason(opts.season)) {
        throw new RangeError(`beauty-contest-schedule: 第 ${opts.season} 季不是開辦季`);
    }
    assertPlayerEntries(opts.playerEntries);
    const playerIds = new Set(opts.playerEntries.map((e) => e.id));
    const npcs = selectNpcEntrants(opts.lordWomen, opts.season, opts.citySeed, playerIds);
    return {
        season: opts.season,
        citySeed: opts.citySeed,
        players: opts.playerEntries,
        npcs,
        playerDojos: opts.playerDojos,
        relations: opts.relations,
        cheers: opts.cheers,
    };
}
