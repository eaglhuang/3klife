/**
 * FameUltimateFlag — 五階奧義的名聲改讀武將本人名聲（generalFame）的開關，預設關。
 * 只有預覽建置且網址帶 ?fameUltimate=1 才打開（同 LateWorldEvents 的寫法）。
 */
import { PREVIEW } from 'cc/env';

export function fameUltimateFlagged(preview: boolean = PREVIEW, search?: string): boolean {
    if (!preview) return false;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]fameUltimate=1(&|$)/.test(query);
}
