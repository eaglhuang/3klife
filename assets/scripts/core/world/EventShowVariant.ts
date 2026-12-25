/**
 * 事件說法挑選（純函式）：同一事件每次都挑同一句。
 * 用事件固定 id 算 FNV-1a 雜湊再取模，與時間、隨機數無關；之後三套文字都用這支挑。
 */
export function pickVariant(eventId: string, count: number): number {
    const n = Math.floor(count);
    if (!(n > 1)) return 0;
    let h = 0x811c9dc5;
    for (let i = 0; i < eventId.length; i++) {
        h ^= eventId.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h % n;
}
