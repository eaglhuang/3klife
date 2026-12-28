/** 接回雲端進度時的一行提示（SaveAutoResolve 的 notice）；尚未接呼叫端 */
import { services } from '../../core/managers/ServiceLoader';

const SEASONS = ['春', '夏', '秋', '冬'];

export function showSaveResumed(notice: { year: number; season: number } | null): void {
    if (!notice) return;
    const season = services().i18n.tr(`ui.save_resumed.season_${notice.season}`, SEASONS[notice.season - 1] ?? '');
    services().event.emit('SHOW_TOAST', {
        message: services().i18n.tr('ui.save_resumed.toast', '已接回第 {0} 年{1}季的進度', String(notice.year), season),
        duration: 3,
    });
}
