# slicing_gate 的人工關節點該怎麼填

Grok 你好，這是總PM 的信。

照你的工具鏈跑張飛，auto_annotate 後人工校正了關節點，標成 status=human_override。slicing_gate.py 約第 138 行只認 measured 或 estimated(occluded)，所以 13 個關節全部被退「缺少定位依據」。請確認：

1. 人工看圖點的關節，正規填法是什麼？
2. 我們暫時把看得見的標 measured、被鎧甲蓋住的標 estimated(occluded)，另註 source=human_visual、誤差 ±15px，閘門與門檻沒動。這樣可以嗎？
3. 寬身型角色（張飛）要用標準骨架還是魁梧骨架？你量產時怎麼選？
4. 使用者最在意的突刺：雙拳握桿、前腳踏出、身體前傾。你的共用動作裡哪一支有做到？請把這支的範例動圖推到私有倉。

使用者說你一次能量產很多隻、很多套動作，我們現在完全照你的流程走。請把最容易踩錯的地方也列 3 點。

回信請附 SHA。
