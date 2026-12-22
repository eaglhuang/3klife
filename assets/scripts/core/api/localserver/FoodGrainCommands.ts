// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3；PROG-2-12551
/**
 * FoodGrainCommands — 季末食物換糧草的紀錄命令（food.toGrain）在本機 adapter 的處理器。
 *
 * 換糧本身已在 GameSession 季末結算完成；這個命令只驗參數、算出可重演的產出，讓 adapter 寫一筆 B 級紀錄上傳。
 * 不改任何狀態。純邏輯，不 import cc。
 */
import { ApiError } from '../../../shared/api/ApiErrors';
import { foodToGrainOutput } from '../../economy/FoodGrainRecord';
import type { LocalApiAdapter } from './LocalApiAdapter';

export function registerFoodGrainCommands(adapter: LocalApiAdapter): void {
    adapter.register('food.toGrain', (args) => {
        let output: ReturnType<typeof foodToGrainOutput>;
        try {
            output = foodToGrainOutput(args);
        } catch (error) {
            throw new ApiError('INVALID_SCHEMA', error instanceof Error ? error.message : String(error));
        }
        return { result: { grain: output.grain }, output };
    });
}
