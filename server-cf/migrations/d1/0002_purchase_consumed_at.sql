-- PROG-2-11673：Google Play 發貨後要在 3 天內 consume（SRV-02 第 6 章）；記錄成功 consume 的時間，Cron 補做沒完成的
ALTER TABLE purchase_ledger ADD COLUMN consumed_at INTEGER;
