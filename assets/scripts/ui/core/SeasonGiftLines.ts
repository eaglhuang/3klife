/** 俘虜送禮遇到每季好感上限時的兩句提示 */
import { services } from '../../core/managers/ServiceLoader';

export function seasonFullGiftLine(): string {
    return services().i18n.tr('ui.friendship.season_full_gift', '這一季已經很熟了，禮物先留著');
}

export function seasonPartialGiftLine(willAdd: number): string {
    return services().i18n.tr('ui.friendship.season_partial_prisoner', '這次只會加 {0}，再按一次送出', String(willAdd));
}
