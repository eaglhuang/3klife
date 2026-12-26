// @spec-source → 戰法場景規格書.md (doc_spec_0039) B-1；WBS SCN-04；PROG-2-2103
/**
 * HallSceneGambitText — 場景戰法的大廳提示文字（純函式，文案暫定）。
 */

import { BattleTactic } from '../../shared/CommonEnums';
import type { SceneGambitOutcome } from '../../core/systems/HallSceneGambit';
import { battleTacticLabel } from '../../shared/BattleEntryParams';

/** 接取任務成功後的提示 */
export function sceneGambitPendingNotice(tactic: BattleTactic): string {
    return `下一場戰鬥將嘗試發動【${battleTacticLabel(tactic)}】`;
}

/** 出征編制的勾選列（裁決 11/09 第 12 題） */
export function sceneGambitToggleText(tactic: BattleTactic, armed: boolean): string {
    return `任務戰法加成【${battleTacticLabel(tactic)}】：${armed ? '已勾選' : '未勾選'}`;
}

/** 本關有專屬地利，而勾選中的任務戰法是另一種：帶出戰前要先問玩家 */
export function gambitReplacesTerrain(terrain: BattleTactic | undefined, pending: { tactic: BattleTactic; disarmed?: boolean } | null): boolean {
    if (!pending || pending.disarmed || !terrain || terrain === BattleTactic.Normal) return false;
    return pending.tactic !== terrain;
}

const CONFIRM_TEXTS = {
    title: '要帶任務戰法嗎？',
    body: '本關地利是【{0}】。任務戰法【{1}】發動成功會取代它。',
    use: '帶任務戰法',
    keep: '保留本關地利',
} as const;

/** 確認窗文字：查 i18n（sceneGambit.replace.<key>），查不到用繁中預設 */
export function gambitReplaceTexts(lookup: (key: string) => string, terrain: BattleTactic, tactic: BattleTactic): Record<keyof typeof CONFIRM_TEXTS, string> {
    const t = (key: keyof typeof CONFIRM_TEXTS): string => {
        const i18nKey = `sceneGambit.replace.${key}`;
        const found = lookup(i18nKey);
        return (found && found !== i18nKey ? found : CONFIRM_TEXTS[key])
            .replace('{0}', battleTacticLabel(terrain)).replace('{1}', battleTacticLabel(tactic));
    };
    return { title: t('title'), body: t('body'), use: t('use'), keep: t('keep') };
}

/** 開戰前的判定結果提示 */
export function sceneGambitNotice(outcome: SceneGambitOutcome): string {
    const label = battleTacticLabel(outcome.tactic);
    if (outcome.kind === 'triggered') return `發動【${label}】！`;
    if (outcome.kind === 'failed') return `【${label}】發動失敗，本場照常開戰`;
    const stat = outcome.reason === 'int' ? '主將智力' : '情報';
    return `${stat} ${outcome.current}，未達 ${outcome.required}，【${label}】留待下一場`;
}

const HELD_TEXTS = {
    title: '任務戰法先留著',
    body: '這一關照原本的戰場打，任務戰法【{0}】沒有用掉，下一關再用。',
    ok: '知道了',
    toggle: '任務戰法：這一關先留著',
} as const;

/** 本關不發動任務戰法時的一句說明（i18n 鍵 sceneGambit.held.*） */
export function gambitHeldTexts(lookup: (key: string) => string, tactic: BattleTactic): Record<keyof typeof HELD_TEXTS, string> {
    const t = (key: keyof typeof HELD_TEXTS): string => {
        const i18nKey = `sceneGambit.held.${key}`;
        const found = lookup(i18nKey);
        return (found && found !== i18nKey ? found : HELD_TEXTS[key]).replace('{0}', battleTacticLabel(tactic));
    };
    return { title: t('title'), body: t('body'), ok: t('ok'), toggle: t('toggle') };
}
