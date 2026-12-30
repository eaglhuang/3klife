// @spec-source → 因子解鎖系統.md (doc_spec_0013) §A、因子爆發系統.md (doc_spec_0010) §F；PROG-2-11327
/**
 * FactorInheritFeedback — 子嗣「傳承因子回饋」資料與文字（純邏輯，不依賴 cc）
 *
 * 用途：第二代（子嗣）及冠或入學時，列出身上的因子、星等、覺醒狀態，以及目前實際加了多少攻擊。
 *
 * 實際數字的來源（不另外編造）：
 * - 出生時因子全部鎖定（toGeneConfigs 寫 isLocked = true）。
 * - 戰場只計入已覺醒（isLocked = false）的因子：每星攻擊 +FACTOR_ATTACK_BONUS_PER_STAR，合計封頂 FACTOR_ATTACK_BONUS_CAP（BattleRoster.computeAttackBonus）。
 * - 所以未覺醒的因子目前加成為 0，回饋畫面照實寫「尚未覺醒，目前不加成」。
 *
 * 文字：每句都是「key＋中文備用字」，由呼叫端傳入翻譯函式（四語系）；沒有傳就用中文備用字。
 * 暫定：繼承來源（哪位祖先給的）沒有存進武將資料，本檔不顯示來源。
 *
 * Unity 對照：像一個 static 查表函式，輸入武將的 genes 與因子字典，輸出顯示用的資料與文字。
 */
import type { GeneralGeneConfig } from '../models/GeneralUnit';
import { FACTOR_ATTACK_BONUS_CAP, FACTOR_ATTACK_BONUS_PER_STAR } from './BattleRoster';
import { resolveFactorColor, type FactorColor, type FactorDictionary } from './FactorInheritance';

export interface FactorInheritRow {
    id: string;
    name: string;
    /** 色系；判定不出來時為 null */
    color: FactorColor | null;
    /** 星等（genes 的 level，至少 0） */
    stars: number;
    awakened: boolean;
    /** 這一項目前加的攻擊比例（未覺醒為 0，未封頂） */
    attackAdded: number;
}

export interface FactorInheritFeedback {
    rows: FactorInheritRow[];
    totalCount: number;
    awakenedCount: number;
    lockedCount: number;
    /** 已覺醒因子合計攻擊比例（已封頂） */
    attackAdded: number;
    attackCapped: boolean;
}

/** 翻譯函式：key 找不到時回傳 fallback（中文備用字） */
export type FactorFeedbackTranslate = (key: string, fallback: string) => string;

const FALLBACK: Readonly<Record<string, string>> = Object.freeze({
    'lineage.factorFeedback.title': '傳承來的因子',
    'lineage.factorFeedback.childTitle': '{0}的{1}',
    'lineage.factorFeedback.empty.summary': '這位子嗣目前沒有傳承來的因子。',
    'lineage.factorFeedback.empty.note': '因子會從祖上傳下來；沒有的話，就要等之後的培育慢慢長出來。',
    'lineage.factorFeedback.summary': '共 {0} 個因子，已覺醒 {1} 個，目前攻擊 +{2}%',
    'lineage.factorFeedback.summaryCapped': '（已達上限 {0}%）',
    'lineage.factorFeedback.note.locked': '還有 {0} 個尚未覺醒，覺醒後每一星攻擊 +{1}%，尚未覺醒的目前不加成。',
    'lineage.factorFeedback.note.all': '每一星攻擊 +{0}%，合計上限 {1}%。',
    'lineage.factorFeedback.row.awakened': '{0}　{1}　{2}★　攻擊 +{3}%',
    'lineage.factorFeedback.row.locked': '{0}　{1}　{2}★　（未覺醒，不加成）',
    'lineage.factorFeedback.more': '另有 {0} 個因子未列出',
    'lineage.factorFeedback.color.blue': '藍色',
    'lineage.factorFeedback.color.pink': '粉色',
    'lineage.factorFeedback.color.green': '綠色',
    'lineage.factorFeedback.color.purple': '紫色',
    'lineage.factorFeedback.color.white': '白色',
    'lineage.factorFeedback.color.red': '紅色',
    'lineage.factorFeedback.color.none': '—',
    'lineage.factorFeedback.close': '知道了',
});

/** 把 {0} {1}… 依序換成參數；沒有對應參數的佔位保留原樣 */
export function fillTemplate(template: string, args: readonly (string | number)[]): string {
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const i = Number(index);
        return i < args.length ? String(args[i]) : match;
    });
}

const identityTranslate: FactorFeedbackTranslate = (_key, fallback) => fallback;

function say(tr: FactorFeedbackTranslate, key: string, ...args: (string | number)[]): string {
    return fillTemplate(tr(key, FALLBACK[key] ?? key), args);
}

/** 攻擊比例轉成整數百分比字串，例如 0.03 → "3" */
export function formatAttackPercent(fraction: number): string {
    return String(Math.round(fraction * 100));
}

/**
 * 整理子嗣的因子資料（不含文字）。
 * 排序：已覺醒在前，其次星等高到低，再依名稱。
 */
export function buildFactorInheritFeedback(
    genes: readonly GeneralGeneConfig[] | null | undefined,
    dictionary?: FactorDictionary,
): FactorInheritFeedback {
    const rows: FactorInheritRow[] = [];
    for (const gene of genes ?? []) {
        if (!gene?.id) continue;
        const stars = Math.max(0, Math.floor(gene.level ?? 0));
        const awakened = gene.isLocked !== true;
        rows.push({
            id: gene.id,
            name: gene.displayName || dictionary?.get(gene.id)?.displayName || gene.id,
            color: resolveFactorColor(gene.id, dictionary, gene),
            stars,
            awakened,
            attackAdded: awakened ? stars * FACTOR_ATTACK_BONUS_PER_STAR : 0,
        });
    }
    rows.sort((a, b) => Number(b.awakened) - Number(a.awakened) || b.stars - a.stars || a.name.localeCompare(b.name));

    const awakenedCount = rows.filter((row) => row.awakened).length;
    const rawAttack = rows.reduce((sum, row) => sum + row.attackAdded, 0);
    return {
        rows,
        totalCount: rows.length,
        awakenedCount,
        lockedCount: rows.length - awakenedCount,
        attackAdded: Math.min(FACTOR_ATTACK_BONUS_CAP, rawAttack),
        attackCapped: rawAttack > FACTOR_ATTACK_BONUS_CAP,
    };
}

export interface FactorInheritTexts {
    title: string;
    summary: string;
    note: string;
    /** 每個因子一行，已依排序；超過 maxRows 的不在這裡 */
    rowLines: string[];
    /** 超過 maxRows 時的收尾說明，否則為空字串 */
    moreLine: string;
}

/** 把回饋資料轉成文字。maxRows 限制列數，避免文字區爆版。 */
export function factorInheritTexts(
    feedback: FactorInheritFeedback,
    tr: FactorFeedbackTranslate = identityTranslate,
    maxRows = Number.POSITIVE_INFINITY,
): FactorInheritTexts {
    const title = say(tr, 'lineage.factorFeedback.title');
    const perStar = formatAttackPercent(FACTOR_ATTACK_BONUS_PER_STAR);
    const cap = formatAttackPercent(FACTOR_ATTACK_BONUS_CAP);

    if (feedback.totalCount === 0) {
        return {
            title,
            summary: say(tr, 'lineage.factorFeedback.empty.summary'),
            note: say(tr, 'lineage.factorFeedback.empty.note'),
            rowLines: [],
            moreLine: '',
        };
    }

    const attack = formatAttackPercent(feedback.attackAdded);
    const summary = say(tr, 'lineage.factorFeedback.summary', feedback.totalCount, feedback.awakenedCount, attack)
        + (feedback.attackCapped ? say(tr, 'lineage.factorFeedback.summaryCapped', cap) : '');
    const note = feedback.lockedCount > 0
        ? say(tr, 'lineage.factorFeedback.note.locked', feedback.lockedCount, perStar)
        : say(tr, 'lineage.factorFeedback.note.all', perStar, cap);

    const shown = feedback.rows.slice(0, Math.max(0, maxRows));
    const rowLines = shown.map((row) => {
        const colorLabel = row.color ? say(tr, `lineage.factorFeedback.color.${row.color}`) : say(tr, 'lineage.factorFeedback.color.none');
        const stars = String(row.stars);
        return row.awakened
            ? say(tr, 'lineage.factorFeedback.row.awakened', row.name, colorLabel, stars, formatAttackPercent(row.attackAdded))
            : say(tr, 'lineage.factorFeedback.row.locked', row.name, colorLabel, stars);
    });
    const hidden = feedback.rows.length - shown.length;
    const moreLine = hidden > 0 ? say(tr, 'lineage.factorFeedback.more', hidden) : '';

    return { title, summary, note, rowLines, moreLine };
}

/** 「知道了」按鈕文字 */
export function factorFeedbackCloseLabel(tr: FactorFeedbackTranslate = identityTranslate): string {
    return say(tr, 'lineage.factorFeedback.close');
}

/** 彈窗標題：有子嗣名就帶上名字 */
export function factorFeedbackHeading(texts: FactorInheritTexts, childName: string | undefined, tr: FactorFeedbackTranslate = identityTranslate): string {
    return childName ? say(tr, 'lineage.factorFeedback.childTitle', childName, texts.title) : texts.title;
}
