/**
 * AcademyLegacyMoodRules — 把「舊心情規則（旗標關）」的釘值測試明確釘在旗標關閉下跑。
 *
 * 總PM 12/22 裁定把五段心情（ACADEMY_MOOD_STAGES.enabled）改為預設開啟。以下測試原本斷言的是舊規則數字
 * （休息 +8、失敗 -6、期中 ±10 的點數、失敗率不看心情），規則改變不是程式錯，所以這些案例改為明確關旗標跑，
 * 保留舊路徑（旗標仍可關）的回歸；新規則（段位、+1 段、失敗率修正）由 AcademyMood／AcademyEventWire 等測試負責。
 * 不改任何期望值。
 */
import { ACADEMY_MOOD_STAGES } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { ACADEMY_EXAM_ANECDOTE_DATA } from '../assets/scripts/core/systems/nurture/AcademyExamAnecdote';
import type { TestSuite } from './TestRunner';

interface Case { name: string; fn: () => void | Promise<void> }

/** names 是案例名稱的片段；符合的案例包成「旗標關」。找不到符合的名稱會丟錯，避免改名後悄悄失效。 */
export function pinLegacyMood(suite: TestSuite, names: readonly string[]): TestSuite {
    const cases = (suite as unknown as { cases: Case[] }).cases;
    for (const n of names) {
        const hit = cases.filter((c) => c.name.includes(n));
        if (hit.length === 0) throw new Error(`pinLegacyMood：找不到案例「${n}」`);
        for (const c of hit) {
            const inner = c.fn;
            c.fn = async () => {
                const prev = ACADEMY_MOOD_STAGES.enabled;
                const anecdote = ACADEMY_EXAM_ANECDOTE_DATA as unknown as { enabled?: boolean };
                const prevAnecdote = anecdote.enabled;
                ACADEMY_MOOD_STAGES.enabled = false;
                anecdote.enabled = false; // 結業趣聞也是 12/22 一併開的紀事，釘紀錄筆數的舊測試一併關
                try { await inner(); } finally { ACADEMY_MOOD_STAGES.enabled = prev; anecdote.enabled = prevAnecdote; }
            };
        }
    }
    return suite;
}

/** 新規則（五段心情＋考場趣聞）明確開著跑：預設就是開，這裡再明確設一次，避免被別的測試殘留的旗標影響。 */
export function onNewMoodRules<T>(fn: () => T): T {
    const prev = ACADEMY_MOOD_STAGES.enabled;
    const anecdote = ACADEMY_EXAM_ANECDOTE_DATA as unknown as { enabled?: boolean };
    const prevAnecdote = anecdote.enabled;
    ACADEMY_MOOD_STAGES.enabled = true;
    anecdote.enabled = true;
    try { return fn(); } finally { ACADEMY_MOOD_STAGES.enabled = prev; anecdote.enabled = prevAnecdote; }
}
