// @spec-source → PROG-2-11378（送禮喜好提示；邏輯在 core/systems/GiftPreferenceHint.ts，預覽版 ?giftHint=1 才接上畫面）
/**
 * GiftHint — 送禮窗上的「好像喜歡○○」。好感越高揭露越多；酒與賭具一律不提示。
 */
import { giftPreferenceView, parseGiftPreferenceHintConfig } from '../../core/systems/GiftPreferenceHint';
import { giftTasteOf } from '../../core/systems/GiftWorkAffection';
import configJson from '../../../resources/data/gift-preference-hint.json';
import { uxText, type UxLookup } from './UxText';

export function giftHintEnabled(preview: boolean, search = ''): boolean {
    return preview && /[?&]giftHint=1(&|$)/.test(search);
}

export const GIFTHINT_ZH: Readonly<Record<string, string>> = {
    'life.gift.hint.like': '好像喜歡{0}',
    'life.gift.hint.likes_all': '喜歡：{0}',
    'life.gift.hint.dislikes_all': '不喜歡：{0}',
    'life.gift.tag.weapon': '兵器', 'life.gift.tag.document': '文書', 'life.gift.tag.meat': '肉食', 'life.gift.tag.tea': '茶品',
    'life.gift.tag.book': '典籍', 'life.gift.tag.music': '音律', 'life.gift.tag.horse': '名駒', 'life.gift.tag.food': '糧食點心',
    'life.gift.tag.cloth': '布料飾物', 'life.gift.tag.craft': '器物工藝', 'life.gift.tag.toy': '玩偶小物', 'life.gift.tag.material': '原料木材',
    'life.gift.tag.boat': '舟船', 'life.gift.tag.feather_fan': '羽扇', 'life.gift.tag.poetry': '詩詞',
};

const nameKey = (tag: string): string => `life.gift.tag.${tag.replace(/^tag_/, '')}`;

/** 這位武將目前看得出來的喜好；好感不到或沒有可說的回 null */
export function giftHintText(
    generalId: string, affection: number, lookup?: UxLookup,
    taste: { likes: readonly string[]; dislikes: readonly string[] } = giftTasteOf(generalId, []),
): string | null {
    const t = uxText(GIFTHINT_ZH, lookup);
    // 沒有名稱的標籤（含酒、賭具）不顯示
    const named = (tag: string): boolean => Object.prototype.hasOwnProperty.call(GIFTHINT_ZH, nameKey(tag));
    const view = giftPreferenceView(taste, affection, parseGiftPreferenceHintConfig(configJson), named);
    if (view.level === 1) return view.hintLike ? t('life.gift.hint.like', t(nameKey(view.hintLike))).replace('{tag}', t(nameKey(view.hintLike))) : null;
    if (view.level !== 2) return null;
    const list = (tags: readonly string[]): string => tags.filter(named).map((tag) => t(nameKey(tag))).join('、');
    const parts: string[] = [];
    if (list(view.likes)) parts.push(t('life.gift.hint.likes_all', list(view.likes)));
    if (list(view.dislikes)) parts.push(t('life.gift.hint.dislikes_all', list(view.dislikes)));
    return parts.length ? parts.join('　') : null;
}
