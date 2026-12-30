// @spec-source → 出征編制頁新版型（PROG-2-12459）
/**
 * DeployFormationModel — 出征編制頁的資料與規則（純 TS，不依賴 cc）。
 * 只吃現有編制與戰力：每位武將的名字、兵種、兵力，敵軍名與建議。缺的不編：
 * 沒有兵種就不寫兵種、沒有兵力就不寫兵力、沒有敵軍就不畫敵軍欄。
 */
import type { DeployFormationT, DeployFormationTextKey } from './DeployFormationText';

export interface DeployMemberInput {
    id: string;
    name: string;
    /** 兵種代號（INFANTRY…）；沒有就不寫 */
    unitType?: string | null;
    /** 帶兵數；沒有就不寫 */
    troops?: number | null;
    /** 主將 */
    commander?: boolean;
}

export interface DeployFormationInput {
    commanderName: string | null;
    /** 固定幾格（含空格）；members 比格數多的不顯示 */
    slotCount: number;
    members: readonly DeployMemberInput[];
    enemy: { name: string; lines?: readonly string[]; advice?: string | null } | null;
    /** 可出征（有主將、兵力夠等，由現有檢查決定） */
    canSortie: boolean;
    /** 一鍵最佳可用（權重已載入）；不可用就不顯示該鈕 */
    bestAvailable: boolean;
}

export interface DeploySlotView {
    index: number;
    id: string | null;
    name: string;
    role: string;
    /** 兵種與兵力合成一行（缺哪個就少哪個）；都沒有為空字串 */
    detail: string;
    unit: string;
    troops: string;
}

export interface DeployFormationView {
    title: string;
    sub: string;
    slots: DeploySlotView[];
    emptyLabel: string;
    enemy: { head: string; lines: string[]; advice: string | null } | null;
    goLabel: string;
    bestLabel: string | null;
    canSortie: boolean;
}

const UNIT_KEYS = new Set(['INFANTRY', 'ARCHER', 'PIKE', 'SHIELD', 'CAVALRY', 'NAVY', 'SIEGE', 'MEDIC']);

export function deployFormationView(input: DeployFormationInput, t: DeployFormationT): DeployFormationView {
    const count = Math.max(1, Math.min(6, Math.floor(input.slotCount)));
    const members = input.members.slice(0, count);
    const slots: DeploySlotView[] = Array.from({ length: count }, (_, index) => {
        const m = members[index];
        if (!m) return { index, id: null, name: '', role: '', detail: '', unit: '', troops: '' };
        const unit = m.unitType ? (UNIT_KEYS.has(m.unitType) ? t(`ui.deployForm.unit.${m.unitType}` as DeployFormationTextKey) : m.unitType) : '';
        const troops = typeof m.troops === 'number' && Number.isFinite(m.troops) && m.troops > 0 ? t('ui.deployForm.troops', String(Math.round(m.troops))) : '';
        return { index, id: m.id, name: m.name, role: m.commander ? t('ui.deployForm.role.commander') : '', detail: [unit, troops].filter(Boolean).join('　'), unit, troops };
    });
    const enemy = input.enemy && input.enemy.name
        ? { head: t('ui.deployForm.enemy', input.enemy.name), lines: (input.enemy.lines ?? []).filter((l) => l.trim().length > 0), advice: input.enemy.advice && input.enemy.advice.trim() ? t('ui.deployForm.advice', input.enemy.advice.trim()) : null }
        : null;
    return {
        title: t('ui.deployForm.title'),
        sub: input.commanderName ? t('ui.deployForm.sub', input.commanderName) : '',
        slots, emptyLabel: t('ui.deployForm.empty'), enemy,
        goLabel: t('ui.deployForm.btn.go'),
        bestLabel: input.bestAvailable ? t('ui.deployForm.btn.best') : null,
        canSortie: input.canSortie,
    };
}
