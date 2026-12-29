# 07 出征面板鈕文字折成三行

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
「外交・征伐」折成兩行加階級「郡守」再加鎖，三行擠；「洪戰」加階級「州牧」也折兩行。

## 重現步驟
1. 大廳，右下「出征」（約 x346, y813）。
2. 看第二、三顆鈕。

## 嚴重度
難看（輕）

## 建議歸組
出征面板鈕文字

## 建議修法
功能名與階級分開排版，或加寬鈕。

## 原始碼檔:行
assets/scripts/ui/core/LobbyCityHubController.ts:42；assets/resources/data/officer-feature-unlocks.json:169（外交・征伐）、:185（洪戰）

## r48 是否已修
未驗

## 截圖
shots/07-sortie-button-wrap-390x844.svg

