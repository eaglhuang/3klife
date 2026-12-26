/**
 * UIBloodlineMirrorInfusion — 血脈灌注後在命鏡升階頁顯示結果（重複名將分流彈窗與復生重練協議規格書 §3；DUP-04；PROG-2-2071）
 *
 * 執行灌注（GameSession.infuseSpiritCard），把灌注前後的血脈等級、英靈濃度、虎符層級
 * 組成命鏡升階頁（ascension state）的文字。灌注數值由呼叫端傳入（規格未定）。
 */
import type { SpiritCard } from '../../core/models/SpiritCard';
import type { SpiritCardInfusionState } from '../../core/systems/BloodlineInfusion';
import type { MirrorStageResultTexts } from './UIBloodlineMirrorStageResult';

export interface MirrorInfusionSession {
    infuseSpiritCard(uid: string, duplicateCardValue: number, generalId?: string): Promise<SpiritCard | null>;
}

/** 依命鏡 layout 節點名給的文字。和升星結果共用同一頁，九欄都要填，漏填會露出升星頁的預設字 */
export type MirrorInfusionResultTexts = MirrorStageResultTexts;

/** 查翻譯：沒有該鍵時回傳中文退回字 */
export type MirrorInfusionLookup = (key: string, zhTW: string) => string;

const zhOnly: MirrorInfusionLookup = (_key, zhTW) => zhTW;

const value = (n: number | undefined): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

export function buildMirrorInfusionResultTexts(
    name: string,
    before: SpiritCardInfusionState,
    after: SpiritCardInfusionState,
    tr: MirrorInfusionLookup = zhOnly,
): MirrorInfusionResultTexts {
    return {
        StateBadgeLabel: tr('ui.general.ultimate.result.infuse.badge', '英靈強化'),
        HeaderSubtitle: tr('ui.general.ultimate.result.infuse.subtitle', '重複取得的名將，已用來強化英靈卡'),
        RarityLabel: tr('ui.general.ultimate.result.infuse.reach', '血脈、英靈、虎符的變化'),
        PrimaryActionLabel: tr('ui.general.ultimate.result.continue', '繼續'),
        HeaderTitle: `${name}・強化英靈卡`,
        PhaseLabel: `血脈等級: Lv${value(before.bloodlineLevel)} → Lv${value(after.bloodlineLevel)}`,
        MirrorLabel: `英靈濃度: ${value(before.spiritPower)} → ${value(after.spiritPower)}`,
        CrestLabel: `虎符層級: ${value(before.linkedTallyLevel)} → ${value(after.linkedTallyLevel)}`,
        ProgressLabel: '強化完成',
    };
}

/** 灌注並回傳升階頁文字；session 無法灌注（找不到卡或未掛存檔）時回傳 null */
export async function runMirrorInfusion(
    session: MirrorInfusionSession,
    card: Pick<SpiritCard, 'uid' | 'name'> & SpiritCardInfusionState,
    duplicateCardValue: number,
    generalId?: string,
    tr: MirrorInfusionLookup = zhOnly,
): Promise<MirrorInfusionResultTexts | null> {
    const infused = await session.infuseSpiritCard(card.uid, duplicateCardValue, generalId);
    return infused ? buildMirrorInfusionResultTexts(card.name, card, infused, tr) : null;
}
