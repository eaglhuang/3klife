/**
 * 歲末託付的孩子入冊與提示。看完祖茂卡時叫一次；進大廳再叫一次補給舊進度。重複叫不會重給。
 */
import { services } from '../../../core/managers/ServiceLoader';
import { FIRST_YEAR_ENTRUSTED_CHILD as CHILD } from '../../../core/systems/FirstYearFlow';

/** 有入冊回 true，呼叫端要存檔 */
export function settleEntrustedChild(toast: (message: string) => void): boolean {
    const { session, i18n } = services();
    const name = session.enrollEntrustedChild?.({
        male: i18n.tr(CHILD.maleNameKey, CHILD.maleNameZh),
        female: i18n.tr(CHILD.femaleNameKey, CHILD.femaleNameZh),
    });
    if (!name) return false;
    toast(i18n.tr(CHILD.settledKey, CHILD.settledZh, name));
    return true;
}
