/** ?heirArts=1：學府結業覺醒或獲贈家傳奧義時的提示（結果沒帶 heirArts 就什麼都不做）。 */
import { childUltimateAwakenLine } from '../../core/systems/UltimateScriptLines';
import ultimatesRaw from '../../../resources/data/master/ultimate-definitions.json';

export interface HeirArtsGraduation {
    general?: { name: string };
    heirArts?: { awakened: ReadonlyArray<{ ultimateId: string; fromFather: boolean }>; giftUltimateId: string | null };
}

export function heirUltimateName(id: string): string {
    return (ultimatesRaw.data as Array<{ id: string; name: string }>).find((d) => d.id === id)?.name ?? id;
}

export function heirArtsNotice(result: object, toast: (message: string) => void, lookup: (key: string) => string): void {
    const { general, heirArts } = result as HeirArtsGraduation;
    if (!general || !heirArts) return;
    const names = heirArts.awakened.map((a) => heirUltimateName(a.ultimateId));
    if (heirArts.giftUltimateId) names.push(heirUltimateName(heirArts.giftUltimateId));
    if (names.length === 0) return;
    const head = heirArts.awakened.length > 0 ? `${childUltimateAwakenLine(general.name, heirArts.awakened[0].fromFather)}　` : '';
    const key = 'ui.heirarts.graduation';
    const text = lookup(key);
    toast(head + (text && text !== key ? text : '家傳奧義：{0}').replace('{0}', names.join('、')));
}
