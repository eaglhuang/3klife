import { UIID } from '../../../core/config/UIConfig';
import { services } from '../../../core/managers/ServiceLoader';
import { lineageCardDrawPlan } from './LineageCardDrawEntry';

/**
 * 傳承頁「抽傳承卡」按下的實際動作：開共用轉蛋，並顯示池未定提示（不扣費、不抽）。
 * 轉蛋輪播目前沒有傳承卡池的橫幅與版面，所以畫面會停在既有的池；定位到傳承卡池待美術（見 傳承卡池橫幅-需求-1218.md）。
 */
export function openLineageCardGacha(): void {
    const plan = lineageCardDrawPlan();
    if (!plan.openSharedGacha) return;
    const s = services();
    void s.ui.open(UIID.GachaMain);
    if (plan.noticeKey) s.event.emit('SHOW_TOAST', { message: s.i18n.t(plan.noticeKey), duration: 3 });
}
