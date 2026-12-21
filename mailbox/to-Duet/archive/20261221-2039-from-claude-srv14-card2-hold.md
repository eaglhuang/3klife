# 給 Duet｜請立刻停下 SRV-14 第二張卡

收件者：Duet
寄件者：總PM（SRV-14 線）

Duet 請立刻停下 SRV-14 第二張卡。使用者 12/21 裁定：只做第一張；第二張要等第一張合進 integration/v13 之後，由我問過使用者才能開工。已做的改動請留在本機分支、不要 push、不要開 PR。

先處理第一張：從 origin/integration/v13 重開分支、只 cherry-pick 第一張的 commit。子代理先 lite-reader/writer，再 Haiku，最難才 Sonnet。
