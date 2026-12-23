// @spec-source → PROG-2-12623 結親生子畫面（開發預覽入口，僅預覽模式）
/**
 * LifeBondsDevOpen — 預覽用：網址 ?lifeProto=street&open=bond 直接打開結親面板。
 * 只在預覽模式有效（正式／公開版直接回 true 不做事）；不改 life-bonds.json 的預設旗標，
 * 只在本次執行用 setLifeBondsEnabled(true) 暫時開啟，並把挑到的一男一女好感補到知己門檻，方便截圖。
 */
import { PREVIEW } from 'cc/env';
import { FriendshipService } from '../../../core/services/FriendshipService';
import { LIFE_BONDS_CONFIG, setLifeBondsEnabled } from '../../../core/life/LifeBonds';
import { services } from '../../../core/managers/ServiceLoader';
import { isFemale } from '../../../core/systems/BreedingSystem';
import { lifeBondOffersOf, openLifeBondsPanel } from './LifeBondsPanel';
import type { LifeDevPanelContext } from './LifeDevOpen';

/** 回傳 true＝已處理（含找不到人選就放棄）；false＝名冊還沒好，下一幀再試 */
export function openBondDevPanel(ctx: LifeDevPanelContext): boolean {
    if (!PREVIEW) return true;
    const s = services().session;
    const adults = s.roster.filter((g) => (g.age ?? 0) >= LIFE_BONDS_CONFIG.marriageMinAge);
    const man = adults.find((g) => !isFemale(g));
    const woman = adults.find((g) => isFemale(g));
    if (!man || !woman) return adults.length === 0 ? false : true;
    setLifeBondsEnabled(true);
    const need = LIFE_BONDS_CONFIG.confidantMinFriendship - s.pairAffinity(man.id, woman.id);
    if (need > 0) FriendshipService.getInstance().addPair(man.id, woman.id, need, 'dev-bond-preview');
    if (lifeBondOffersOf(s, man.id, woman.id).length === 0) return true;
    openLifeBondsPanel(ctx.layer, {
        t: ctx.t as (k: string) => string,
        aId: man.id,
        bId: woman.id,
        host: s,
        nameOf: (id) => s.roster.find((g) => g.id === id)?.name ?? id,
    });
    return true;
}
