-- 嚴重錯誤紀錄（PROG-2-12725；總PM 12/30 08:54）。獨立 D1（CRASH_DB），不跟玩家資料放一起。
-- 不存 IP、姓名、信箱、存檔內容；同指紋＋版本＋日只加次數；每日排程清 90 天前。
CREATE TABLE crash_daily (
    fp TEXT NOT NULL,
    ver TEXT NOT NULL,
    day TEXT NOT NULL,
    msg TEXT NOT NULL,
    stack TEXT NOT NULL,
    screen TEXT NOT NULL,
    os TEXT NOT NULL,
    count INTEGER NOT NULL,
    bytes INTEGER NOT NULL,
    first_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    PRIMARY KEY (fp, ver, day)
);
CREATE INDEX idx_crash_daily_ver ON crash_daily(ver, day);
CREATE TABLE crash_device (
    fp TEXT NOT NULL,
    ver TEXT NOT NULL,
    day TEXT NOT NULL,
    anon TEXT NOT NULL,
    PRIMARY KEY (fp, ver, day, anon)
);
CREATE TABLE crash_quota (
    anon TEXT NOT NULL,
    day TEXT NOT NULL,
    n INTEGER NOT NULL,
    PRIMARY KEY (anon, day)
);
