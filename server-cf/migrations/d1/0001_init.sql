-- 3kLife D1 初始結構（doc_spec_1615 SRV-07 第 3 章，PROG-2-11665）
-- 由 wrangler d1 migrations apply 套用；改結構請新增 0002_*.sql，不要改這份。

-- 3.1 帳號與裝置
CREATE TABLE accounts (
  player_id   TEXT PRIMARY KEY,         -- 也是 DO 名稱；前綴 p_ 加 ULID
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','locked','deleted')),
  deletion_requested_at INTEGER,       -- 申請刪除時間；7 天後由 Cron 刪除（SRV-12 第 4 章）
  google_sub  TEXT UNIQUE,              -- Google 帳號綁定（Android 付費前必須，PROG-2-11862）
  apple_sub   TEXT UNIQUE,              -- Apple 帳號綁定（iOS 付費前必須）
  web_sub     TEXT UNIQUE,              -- Web 用電子信箱或第三方登入綁定的識別（供應商:主體 id）；不存信箱原文
  linked_at   INTEGER,                  -- 第一次綁定時間；NULL＝未綁定訪客（只能玩非 A 級內容，SRV-06 第 5.1.1 節）
  created_at  INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE devices (
  device_id   TEXT PRIMARY KEY,
  player_id   TEXT NOT NULL REFERENCES accounts(player_id),
  platform    TEXT NOT NULL CHECK (platform IN ('web','android','ios')),
  first_seen_at INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL
);
CREATE INDEX idx_devices_player ON devices(player_id);
-- 綁定規則（PROG-2-11862）：google_sub／apple_sub／web_sub 任一有值即為已綁定，綁定時同步寫 linked_at；
-- 訪客註冊（auth/guest）的 IP 限流放 Worker 限流 binding 與 WAF（SRV-10 第 7 章），不在 D1 存 IP。

CREATE TABLE refresh_tokens (
  token_hash  TEXT PRIMARY KEY,         -- SHA-256；不存明文
  player_id   TEXT NOT NULL,
  device_id   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  revoked_at  INTEGER,
  replaced_by TEXT                      -- 輪替後的新權杖雜湊，用來偵測重複使用
);
CREATE INDEX idx_refresh_player ON refresh_tokens(player_id);

-- 3.2 價目表（伺服器唯一價格來源）
CREATE TABLE products (
  product_id   TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  price_twd    INTEGER NOT NULL,        -- Web 綠界售價
  grant_json   TEXT NOT NULL,           -- 例：{"gems":300}
  google_sku   TEXT,
  apple_sku    TEXT,
  limit_kind   TEXT,                    -- once / monthly / weekly / null
  limit_count  INTEGER,
  active       INTEGER NOT NULL DEFAULT 1
);

-- 3.3 Web 訂單（SRV-02 第 7 章狀態機）
CREATE TABLE orders (
  order_no      TEXT PRIMARY KEY,       -- 綠界 MerchantTradeNo
  player_id     TEXT NOT NULL,
  product_id    TEXT NOT NULL,
  amount_twd    INTEGER NOT NULL,       -- 建單當下從 products 複製，之後不再讀價目表
  provider      TEXT NOT NULL DEFAULT 'ecpay',
  provider_trade_no TEXT UNIQUE,        -- 綠界 TradeNo
  status        TEXT NOT NULL CHECK (status IN ('pending','paid','granted_pending','granted','expired','refund_pending','refunded')),
  created_at    INTEGER NOT NULL,
  paid_at       INTEGER,
  granted_at    INTEGER,
  refunded_at   INTEGER
);
CREATE INDEX idx_orders_player ON orders(player_id, created_at);
CREATE INDEX idx_orders_status ON orders(status, created_at);

-- 3.4 收據唯一索引（防同一張收據重複兌換）
CREATE TABLE purchase_ledger (
  provider    TEXT NOT NULL CHECK (provider IN ('ecpay','google','apple')),
  receipt_id  TEXT NOT NULL,            -- orderNo / purchaseToken 雜湊 / transactionId
  player_id   TEXT NOT NULL,
  product_id  TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('granted_pending','granted','refund_pending','refunded','disputed')),
  amount_twd  INTEGER,                  -- 災難復原時用來核對（SRV-11）
  a_rev       INTEGER,                  -- DO 發貨成功後回傳的 aRev
  invoice_no  TEXT,                     -- 電子發票號碼（SRV-02 第 7.1 節）
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (provider, receipt_id)
);
CREATE INDEX idx_ledger_player ON purchase_ledger(player_id);
CREATE INDEX idx_ledger_pending ON purchase_ledger(state, updated_at) WHERE state IN ('granted_pending','refund_pending');
-- 兩段式發貨與 Cron 補發見 SRV-02 第 6.1 節

-- 3.5 異常紀錄（SRV-02 第 5 章）
CREATE TABLE anomaly_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id   TEXT NOT NULL,
  code        TEXT NOT NULL,            -- E70x、E72x、E75x…
  seq_from    INTEGER,
  seq_to      INTEGER,
  detail_json TEXT NOT NULL,            -- 截斷前後數值、配表版本等
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_anomaly_player ON anomaly_log(player_id, created_at);
CREATE INDEX idx_anomaly_code ON anomaly_log(code, created_at);
-- 保存 180 天後刪除（SRV-12 第 3 章）；帳號刪除時一併刪除該玩家的列

-- 3.6 全球排行（SRV-03 第 3.2 節）
CREATE TABLE leaderboard (
  season_id  TEXT NOT NULL,
  board      TEXT NOT NULL,             -- 第一批只有 kills（Q-SRV-32）
  player_id  TEXT NOT NULL,
  score      INTEGER NOT NULL,
  battle_id  TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('review','public','rejected')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, board, player_id)
);
CREATE INDEX idx_board_rank ON leaderboard(season_id, board, status, score DESC);

CREATE TABLE leaderboard_snapshot (
  season_id TEXT NOT NULL,
  board     TEXT NOT NULL,
  rank      INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  score     INTEGER NOT NULL,
  PRIMARY KEY (season_id, board, rank)
);

-- 3.7 配表版本（重演時找得到舊版本，SRV-01 Q-SRV-10）
CREATE TABLE config_versions (
  config_ver    TEXT PRIMARY KEY,
  manifest_md5  TEXT NOT NULL,
  r2_prefix     TEXT NOT NULL,          -- config/<ver>/
  published_at  INTEGER NOT NULL,
  retired_at    INTEGER                 -- 超出保留範圍後填，R2 檔保留到期再刪
);

-- 3.8 全球台詞庫索引（SRV-04 第 3、6 章；句子本身在 KV／R2）
CREATE TABLE dialogue_index (
  key_hash    TEXT PRIMARY KEY,
  key_json    TEXT NOT NULL,            -- 完整變因，供審核與重算
  status      TEXT NOT NULL CHECK (status IN ('generating','private','review','public','rejected')),
  line_count  INTEGER NOT NULL DEFAULT 0,
  owner_player TEXT,                    -- 只給生成者使用時的玩家 id
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_dialogue_status ON dialogue_index(status, updated_at);
