-- PROG-2-11674：台詞閘道每日統計與全域預算（SRV-04 第 5 章；doc_spec_1612）
-- generated 同時是全域每日預算的計數：以條件式 UPDATE 原子扣減，超過就不生成（E772）
CREATE TABLE dialogue_stats (
  day        TEXT PRIMARY KEY,          -- UTC 日期 YYYY-MM-DD
  lookups    INTEGER NOT NULL DEFAULT 0,
  hits       INTEGER NOT NULL DEFAULT 0,
  misses     INTEGER NOT NULL DEFAULT 0,
  generated  INTEGER NOT NULL DEFAULT 0
);
