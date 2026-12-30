/**
 * Worker 共用常數（PROG-2-12496）：不能放在主模組 worker.ts 匯出，
 * workerd 載入主模組時只接受函式、類別或 handler 物件，匯出字串會讓 Worker 起不來。
 */
export const SERVICE_NAME = '3klife-api';

/** 每 10 分鐘：補發卡住的購買＋告警檢查（與 wrangler.toml 的 crons 同值） */
export const CRON_REGRANT = '*/10 * * * *';
