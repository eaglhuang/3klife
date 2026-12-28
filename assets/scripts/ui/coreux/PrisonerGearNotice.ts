// @spec-source → 武將背包（倉庫）系統.md §「裝備品質與來源」
/**
 * PrisonerGearNotice — 抓到人繳獲裝備的一句話（預覽版加 ?prisonerGear=1 才開）。提示用 ui/kit。
 */
import { PREVIEW } from 'cc/env';
import { gearDefinitionOf } from '../../core/systems/GearDefinitions';
import { GEAR_BIND_TEXT } from '../../core/systems/GearBind';
import { prisonerGearEnabled, type PrisonerGearNotice } from '../../core/systems/PrisonerGear';
import { showUiToast } from '../kit/UiStatus';
import { uiString } from '../kit/UiKitNodes';

export function prisonerGearOn(): boolean {
    return prisonerGearEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);
}

export const PRISONER_GEAR_TEXT = Object.freeze({
    'ui.prisoner_gear.got': '繳獲俘虜的裝備：{0}，已收進倉庫。',
    'ui.prisoner_gear.full': '繳獲俘虜的裝備：{0}，倉庫滿了照樣收下。',
} as const);

/** 逐件跳提示，回傳那幾句話給呼叫端寫進戰報 */
export function showPrisonerGearNotices(notices: readonly PrisonerGearNotice[]): string[] {
    return notices.map((notice) => {
        const key = notice.overflow ? 'ui.prisoner_gear.full' : 'ui.prisoner_gear.got';
        const slainKey = notice.overflow ? 'ui.gear_bind.slain_full' : 'ui.gear_bind.slain_got';
        const args = [gearDefinitionOf(notice.gearId)?.name ?? notice.gearId];
        const text = notice.slain ? { key: slainKey, zhTW: GEAR_BIND_TEXT[slainKey], args } : { key, zhTW: PRISONER_GEAR_TEXT[key], args };
        showUiToast({ text, tone: 'success', keepIfCovered: true });
        return uiString(text);
    });
}
