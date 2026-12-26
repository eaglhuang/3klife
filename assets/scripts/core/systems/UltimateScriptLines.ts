// @spec-source → 奧義系統.md §G 劇本相關；PROG-2-1780
/**
 * UltimateScriptLines — 奧義劇本句（純邏輯，不依賴 cc）
 *
 * 暫定選擇（可逆）：
 *   - 趙雲、諸葛亮的專屬句取代究極奧義句，同一次施放只說一句。
 *   - 規格寫「父親的奧義」；奧義來自母方時改說「母親」，以免與實際來源矛盾。
 *   - 查不到奧義名稱時不顯示解鎖句，不把內部 id 露給玩家。
 *
 * Unity 對照：像 ScriptableObject 上的台詞表，呼叫端只給名字與槽位。
 */
import type { GeneralUltimateSlotConfig } from '../models/GeneralUnit';

/** 5 轉解鎖的奧義欄位就是究極奧義（奧義系統 §J） */
const FINAL_ULTIMATE_SLOT = 5;

/**
 * 翻譯函式（與 battleTr 同簽名）：鍵未載入或缺譯時回傳繁中預設字串，佔位符 {0}{1} 由它代入。
 * 不傳時回傳繁中原文（保留舊行為，測試與純邏輯呼叫端不受影響）。
 */
export type UltimateLineTr = (key: string, fallback: string, ...args: (string | number)[]) => string;

const fillPlaceholders = (text: string, args: (string | number)[]): string =>
    text.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? ''));

const plainLineTr: UltimateLineTr = (_key, fallback, ...args) => fillPlaceholders(fallback, args);

/** 專屬句：奧義 id → [i18n 鍵, 繁中預設] */
const SIGNATURE_CAST_LINES: Readonly<Record<string, readonly [string, string]>> = {
    'ult-zhao-yun-3': ['battle.ult.sig.zhao_yun_3', '長坂坡的英魂再現——七進七出，無人可擋！'],
    'ult-zhuge-liang-5': ['battle.ult.sig.zhuge_liang_5', '丞相最後的計策……星辰隕落，敵軍盡滅。'],
};

export function ultimateVitalityLowLine(generalName: string, tr: UltimateLineTr = plainLineTr): string {
    return tr('battle.log.ultimate_vitality_low', '{0} 精力不足，無法發動奧義！', generalName);
}

/** 施放句；這次施放沒有專屬句也不是究極奧義時回傳 null */
export function ultimateCastLine(
    cast: { ultimateId: string; slot?: number; generalName: string; ultimateName?: string },
    tr: UltimateLineTr = plainLineTr,
): string | null {
    const signature = SIGNATURE_CAST_LINES[cast.ultimateId];
    if (signature) return tr(signature[0], signature[1]);
    if (cast.slot !== FINAL_ULTIMATE_SLOT || !cast.ultimateName) return null;
    return tr('battle.ult.final_strike', '這是{0}的全力一擊——【{1}】！！', cast.generalName, cast.ultimateName);
}

/** 這批轉生新解鎖的奧義；滿轉溢出沒有增加轉數，不算解鎖 */
export function ultimateUnlockLines(
    rebirths: ReadonlyArray<{ id: string; overflow: boolean; rebirthCount: number }>,
    generalOf: (id: string) => { name: string; ultimateSlots?: readonly GeneralUltimateSlotConfig[] } | undefined,
    ultimateNameOf: (ultimateId: string) => string | undefined,
): string[] {
    const lines: string[] = [];
    for (const rebirth of rebirths) {
        if (rebirth.overflow) continue;
        const general = generalOf(rebirth.id);
        for (const slot of general?.ultimateSlots ?? []) {
            if (slot.unlockReincarnation !== rebirth.rebirthCount) continue;
            const name = ultimateNameOf(slot.ultimateId);
            if (general && name) lines.push(`${general.name} 突破極限——第 ${slot.slot} 奧義【${name}】覺醒！`);
        }
    }
    return lines;
}

export function childUltimateAwakenLine(childName: string, fromFather: boolean): string {
    return `血脈中沉睡的力量甦醒了——${fromFather ? '父親' : '母親'}的奧義，在${childName}身上重現！`;
}
