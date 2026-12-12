// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 資格；PROG-2-11178
/**
 * KaimengHostData — 把名冊／友誼／家族登記整理成開蒙禮彈窗要的資料（純邏輯，不依賴 cc）。
 *
 * Unity 對照：Presenter 的資料來源轉接器，大廳只負責把遊戲狀態丟進來。
 *
 * 暫定值（待裁定）：友誼值換算友誼等級的分界、相性固定 ○、傳承師師門名稱依姓氏生成。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { KaimengMentorProfile } from '../../core/services/KaimengRiteService';
import type { RosterMentorEntry } from '../../core/systems/RitualCeremonyModel';
import { generateShimenName } from '../../core/systems/ShimenModel';
import { surnameOf } from '../../core/systems/VirtualAncestorGenerator';
import { GENERAL_STATUS_DEAD } from '../../core/systems/GeneralAging';
import type { KaimengChildInfo } from './KaimengFlowController';

/** 傳承師最小年齡：與學府入學年齡一致，未滿者仍是孩子 */
export const KAIMENG_MENTOR_MIN_AGE = 15;

/** 友誼值 → 友誼等級 1～4 的下限（暫定；專案尚無共用換算表） */
export const KAIMENG_FRIEND_LV_FLOORS: readonly number[] = [1, 20, 50, 80];

export function kaimengFriendLv(value: number): number {
    return KAIMENG_FRIEND_LV_FLOORS.filter((floor) => value >= floor).length;
}

export interface KaimengHostSource {
    roster: readonly GeneralConfig[];
    /** 培育畫面目前選中的子嗣 */
    childId: string | null;
    /** 該子嗣的培育回合；沒有培育中的場次傳 0 */
    round: number;
    year: number;
    /** 家主（目前主將） */
    leadId: string | null;
    /** 家族登記的種類與生父母；沒登記傳 undefined */
    family: { kind: string; parentIds: readonly string[] } | undefined;
    /** 出征、占用、被別場培育鎖定中的武將 */
    busyIds: ReadonlySet<string>;
    friendshipOf(generalId: string): number;
}

function genderOf(general: GeneralConfig): 'male' | 'female' | null {
    if (general.gender === '女' || general.gender === 'female') return 'female';
    if (general.gender === '男' || general.gender === 'male') return 'male';
    return null;
}

function alive(general: GeneralConfig): boolean {
    return (general.status ?? '').toLowerCase() !== GENERAL_STATUS_DEAD;
}

/** 可開蒙的孩子；家臣子嗣、配偶、已故者回傳 null */
export function kaimengChildOf(src: Readonly<KaimengHostSource>): KaimengChildInfo | null {
    const child = src.roster.find((g) => g.id === src.childId);
    if (!child || !alive(child)) return null;
    if (src.family?.kind === 'retainerChild' || src.family?.kind === 'spouse') return null;
    const surname = surnameOf(child.name);
    return {
        childId: child.id,
        displayName: child.name,
        surname,
        givenName: child.name.slice(surname.length),
        age: Math.floor(child.age ?? 0),
        year: src.year,
        round: src.round,
        compatSymbol: '○',
    };
}

/** 傳承師候選（可用者）與缺人判定用的名冊 */
export function kaimengMentorsOf(src: Readonly<KaimengHostSource>): { candidates: KaimengMentorProfile[]; roster: RosterMentorEntry[] } {
    const candidates: KaimengMentorProfile[] = [];
    const roster: RosterMentorEntry[] = [];
    for (const general of src.roster) {
        const gender = genderOf(general);
        if (!gender || general.id === src.childId || !alive(general) || general.captivity) continue;
        if (general.age !== undefined && general.age < KAIMENG_MENTOR_MIN_AGE) continue;
        const available = !src.busyIds.has(general.id);
        roster.push({ id: general.id, gender, available });
        if (!available) continue;
        const exemptKind = general.id === src.leadId ? 'HOUSE_HEAD' as const
            : src.family && src.family.parentIds.indexOf(general.id) >= 0 ? 'BIRTH_PARENT' as const
            : undefined;
        candidates.push({
            id: general.id,
            name: general.name,
            gender,
            friendLv: kaimengFriendLv(src.friendshipOf(general.id)),
            ...(exemptKind ? { exemptKind } : {}),
            shimenId: `shimen:${general.id}`,
            shimenName: generateShimenName(surnameOf(general.name), 'inclusive'),
        });
    }
    // 免門檻與友誼高的排前面，玩家切換時先看到能選的人
    candidates.sort((a, b) => (b.exemptKind ? 5 : b.friendLv) - (a.exemptKind ? 5 : a.friendLv));
    return { candidates, roster };
}

/** 把「目前狀態」讀取函式轉成彈窗要的三個資料來源（每次呼叫都重讀） */
export function kaimengPopupSources(source: () => KaimengHostSource) {
    return {
        child: (): KaimengChildInfo | null => kaimengChildOf(source()),
        candidates: (): KaimengMentorProfile[] => kaimengMentorsOf(source()).candidates,
        roster: (): RosterMentorEntry[] => kaimengMentorsOf(source()).roster,
    };
}
