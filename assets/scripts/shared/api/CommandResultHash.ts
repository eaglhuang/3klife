// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3 CommandRecord.localResultHash、§4.1 重演；PROG-2-11669
/**
 * CommandResultHash — B 級命令「結果摘要」（零依賴，不 import cc；客戶端與 Worker 共用）。
 *
 * 客戶端執行 B 級命令後，把命令的產出（例：wallet.earn 的 { gold: 100 }）算成摘要放進
 * `CommandRecord.localResultHash`；伺服器重演同一筆命令後用同一個函式算摘要比對（不一致回 E700）。
 * 摘要只拿來比對，不作為真偽依據（伺服器結果優先）。
 *
 * Unity 對照：像客戶端與伺服器共用的一個 `static string Hash(string cmd, object result)`，兩邊引用同一份 dll。
 */
import { sha256Hex, stableStringify } from '../battle/BattleInputLog';

/** 摘要格式版本；改格式要換前綴，避免新舊客戶端互相誤判 */
export const COMMAND_RESULT_HASH_PREFIX = 'crh1';

export function commandResultHash(name: string, output: unknown): string {
    return sha256Hex(`${COMMAND_RESULT_HASH_PREFIX}:${name}:${stableStringify(output)}`);
}
