# 靜聽筆記 QuietSub

為聽障與外語學習者設計的影片雙語字幕、重點整理與 Firebase 雲端筆記工具。

## 核心功能
- **瀏覽器端音軌壓縮與分段（`audio-extractor.js`）**：透過原生 Web Audio API 將大體積課程影片轉為 12kHz 單聲道輕量 WAV 並每 90 秒自動分段，突破 Vercel 免費版 4.5MB 請求上限。
- **AI 雙語逐字稿與重點講義（`/api/analyze`, `/api/summarize`）**：透過 Vercel Serverless Function 安全呼叫 Gemini API，自動產出時間軸中英雙語字幕、核心大意、重點條列、單字表與自我檢測題。
- **互動雙語字幕播放器**：點擊任意句子即跳轉播放，支援高對比即時大字字幕條、三段字級縮放（標準／大字／特大）與播放倍速控制。
- **eeclass 一鍵抓片書籤小工具**：免安裝瀏覽器外掛，拖曳至書籤列後即可在學校課程影片頁一鍵偵測媒體來源。
- **Firebase Realtime Database 雲端筆記庫**：即時儲存與同步所有筆記、點讚與課堂補充備註，並支援一鍵複製 Markdown 與 A4 講義 PDF 列印。

## Vercel 環境變數設定
在 Vercel 專案 `Settings → Environment Variables` 新增以下變數即可啟用完整功能：
- `GEMINI_API_KEY`
- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_DATABASE_URL`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_STORAGE_BUCKET`
- `FIREBASE_MESSAGING_SENDER_ID`
- `FIREBASE_APP_ID`
