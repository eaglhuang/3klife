/**
 * MountSlotView — 武將詳情「裝備」分頁坐騎欄要顯示什麼（純邏輯，不依賴 cc）。
 *
 * Unity 對照：給坐騎欄 UI 用的唯讀 ViewModel。
 */
import type { GeneralConfig } from '../../models/GeneralUnit';
import { isGeneralDead } from '../GeneralAging';
import { isCaptive } from '../GeneralCaptivity';
import { mountDefOf, mountPersonId, type MountDef } from './MountData';
import { STABLE_HOLDER, type MountRow, type MountState } from './MountStable';

export interface MountSlotSession {
    readonly mountState: MountState | null;
    readonly roster: readonly GeneralConfig[];
}

export interface MountChoice {
    rowId: string;
    def: MountDef;
    /** 正騎著這匹的自家人；在馬廄為 null */
    riderName: string | null;
}

export interface MountSlot {
    /** 配馬時用的人物 id（和戰場查詢同一個：templateId 優先） */
    personId: string;
    /** 自家可用的武將才能配／換／回廄 */
    own: boolean;
    /** 現在騎的那匹；holder 是存檔裡記的持有人 id */
    current: { def: MountDef; holder: string } | null;
    /** 可選的馬：馬廄的排前面，再來是其他自家人身上的 */
    choices: MountChoice[];
}

/** 開關關著回 null */
export function buildMountSlot(session: MountSlotSession, detail: { id: string; templateId?: string | null }): MountSlot | null {
    const state = session.mountState;
    if (!state) return null;
    const usable = session.roster.filter((g) => !isGeneralDead(g) && !isCaptive(g));
    const personId = detail.templateId || detail.id;
    const who = mountPersonId(personId);
    const nameOf = (holder: string): string | null => {
        const key = mountPersonId(holder);
        return usable.find((g) => mountPersonId(g.templateId || g.id) === key || mountPersonId(g.id) === key)?.name ?? null;
    };
    const own = usable.some((g) => g.id === detail.id);
    const mine = (row: MountRow): boolean => mountPersonId(row.h) === who;
    const row = state.list.find(mine);
    const def = row ? mountDefOf(row.k) : undefined;
    const choices: MountChoice[] = [];
    if (own) {
        for (const other of state.list) {
            const otherDef = mountDefOf(other.k);
            if (!otherDef || mine(other)) continue;
            const stabled = other.h === STABLE_HOLDER;
            const riderName = stabled ? null : nameOf(other.h);
            // 敵將、他府的馬不能動
            if (stabled || riderName !== null) choices.push({ rowId: other.id, def: otherDef, riderName });
        }
        choices.sort((a, b) => Number(a.riderName !== null) - Number(b.riderName !== null));
    }
    return { personId, own, current: row && def ? { def, holder: row.h } : null, choices };
}
