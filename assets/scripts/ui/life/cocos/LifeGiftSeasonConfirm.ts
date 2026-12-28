/**
 * LifeGiftSeasonConfirm — 送作品前的每季好感上限提示：已滿就擋（不扣禮物）；會超過就先問「這次只會加 N」。
 */
import type { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { showConfirmModal } from '../../components/ConfirmModal';

const KEY = 'life.gift.season-cap';

/** 可以送回 true；不需要提示時直接 true */
export function confirmSeasonGift(parent: Node, generalId: string, workUid: string): Promise<boolean> {
    const preview = services().session.giftSeasonPreview?.(generalId, workUid);
    if (!preview || preview.willAdd >= preview.wanted) return Promise.resolve(true);
    const i18n = services().i18n;
    return new Promise((resolve) => {
        const full = preview.willAdd <= 0;
        showConfirmModal(parent, {
            key: KEY,
            touch: true,
            title: '',
            body: full
                ? i18n.tr('ui.friendship.season_full_gift', '這一季已經很熟了，禮物先留著')
                : i18n.tr('ui.friendship.season_partial_gift', '這一季快滿了，這次只會加 {0}', String(preview.willAdd)),
            buttons: full
                ? [{ label: i18n.tr('ui.academy.opportunity.confirm', '知道了'), primary: true, onClick: () => resolve(false) }]
                : [
                    { label: i18n.tr('ui.friendship.gift_send', '還是送'), primary: true, onClick: () => resolve(true) },
                    { label: i18n.tr('ui.friendship.gift_hold', '先留著'), onClick: () => resolve(false) },
                ],
        });
    });
}
