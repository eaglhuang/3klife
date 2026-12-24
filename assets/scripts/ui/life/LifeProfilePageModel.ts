/**
 * LifeProfilePageModel — 人生檔案頁要列什麼（純邏輯，不依賴 cc、無中文）
 *
 * 熟悉度門檻沿用 LifeBiographyView（大事 3 級、好關係 4 級、仇 5 級）。
 * 只讀資料：沒有紀錄就回空，不補。
 */
import { BIO_LEVEL_RULES, BIO_SECTION_MIN_LEVEL, familiarityLevel, type BioSection } from '../../shared/LifeBiographyView';

/** 卡片放得下幾件；超過就只列一部分並給「看全部」 */
export const PROFILE_EVENT_ROWS = 4;

/** 有固定句型的大事類型（threshold 是內部門檻，不顯示） */
export const PROFILE_EVENT_TYPES: readonly string[] = [
    'sworn', 'married', 'childBorn', 'bigWin', 'defeat', 'promoted', 'rewarded', 'captured', 'betrayal', 'punished', 'kinDeath', 'worked', 'workGreat', 'quarrel', 'reconcile', 'beautyFirst', 'beautyPlace',
];

export interface ProfileRelation { target: string; kind: string; strength: number; cause: string; brief?: boolean }
export interface ProfileEvent { type: string; season: number; target: string }

/** 公開的大事（大家都知道，不上鎖）；其餘是私事，要熟了才看得到 */
export const PROFILE_PUBLIC_EVENT_TYPES: readonly string[] = ['sworn', 'married', 'bigWin', 'rewarded', 'beautyFirst', 'beautyPlace'];

export const profileEventPublic = (type: string): boolean => PROFILE_PUBLIC_EVENT_TYPES.indexOf(type) >= 0;

/** 還差什麼才解鎖：times＝再往來幾次；days＝要連續往來幾天（已達標給 0） */
export interface UnlockNeed { times: number; days: number }

/** 照熟悉度真實門檻算；已解鎖回 null */
export function profileUnlockNeed(
    section: BioSection,
    summary: { actions: ReadonlyArray<{ kind: string; count: number }>; maxStreak: number },
): UnlockNeed | null {
    const rule = BIO_LEVEL_RULES.filter((r) => r.level === BIO_SECTION_MIN_LEVEL[section])[0];
    if (!rule || profileSectionOpen(section, summary)) return null;
    let interactions = 0;
    for (const a of summary.actions) if (a.kind !== 'payroll') interactions += a.count;
    return { times: Math.max(0, rule.interactions - interactions), days: summary.maxStreak < rule.maxStreak ? rule.maxStreak : 0 };
}

export function profileSectionOpen(
    section: BioSection,
    summary: { actions: ReadonlyArray<{ kind: string; count: number }>; maxStreak: number },
): boolean {
    let interactions = 0;
    for (const a of summary.actions) if (a.kind !== 'payroll') interactions += a.count;
    return familiarityLevel({ interactions, maxStreak: summary.maxStreak }) >= BIO_SECTION_MIN_LEVEL[section];
}

/** 大事：只留有句型的，新的在前 */
export function profileEvents(events: readonly ProfileEvent[]): ProfileEvent[] {
    return events
        .map((e, i) => ({ e, i }))
        .filter((x) => PROFILE_EVENT_TYPES.indexOf(x.e.type) >= 0)
        .sort((a, b) => b.e.season - a.e.season || b.i - a.i)
        .map((x) => x.e);
}

/** 最要好＝非仇關係裡強度最高且大於 0 */
export function bestRelation(relations: readonly ProfileRelation[]): ProfileRelation | null {
    let best: ProfileRelation | null = null;
    for (let i = 0; i < relations.length; i++) {
        const r = relations[i];
        if (r.kind !== 'grudge' && r.strength > 0 && (!best || r.strength > best.strength)) best = r;
    }
    return best;
}

/** 最僵＝仇或負強度裡最低的 */
export function worstRelation(relations: readonly ProfileRelation[]): ProfileRelation | null {
    let worst: ProfileRelation | null = null;
    for (let i = 0; i < relations.length; i++) {
        const r = relations[i];
        if ((r.kind === 'grudge' || r.strength < 0) && (!worst || r.strength < worst.strength)) worst = r;
    }
    return worst;
}

/** 原因句的翻譯鍵：仇依原因代號（縮行後只說不合），其餘依關係種類 */
export function relationReasonKey(r: ProfileRelation): string {
    if (r.kind === 'grudge') return r.brief ? 'life.file.grudge.N' : `life.file.grudge.${r.cause}`;
    return `life.file.bond.${r.kind}`;
}
