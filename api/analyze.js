// Vercel Serverless Function：透過安全後端呼叫 Gemini API 進行音軌轉錄與雙語翻譯
// GEMINI_API_KEY 只存在於 Vercel 伺服器環境變數，永遠不會暴露到瀏覽器前端。

import { GoogleGenAI } from "@google/genai";

const TRANSCRIPT_SCHEMA = {
  type: "object",
  properties: {
    segments: {
      type: "array",
      description: "依時間順序排列的雙語字幕句子清單",
      items: {
        type: "object",
        properties: {
          start: { type: "number", description: "本段音檔內句子開始秒數（從 0 開始）" },
          end: { type: "number", description: "本段音檔內句子結束秒數" },
          en: { type: "string", description: "忠實轉錄的原始語音文字（英文或其他原語言）" },
          zh: { type: "string", description: "自然流暢的台灣繁體中文翻譯（若原語即為中文則潤飾為清晰字幕）" }
        },
        required: ["start", "end", "en", "zh"]
      }
    }
  },
  required: ["segments"]
};

function parseJsonSafely(rawText) {
  if (!rawText) return { segments: [] };
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  return JSON.parse(cleaned);
}

async function runTranscription(client, model, prompt, audioBase64, mimeType, useMinimalThinking = true) {
  const payload = {
    model,
    store: false,
    input: [
      { type: "text", text: prompt },
      { type: "audio", data: audioBase64, mime_type: mimeType }
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: TRANSCRIPT_SCHEMA
    }
  };
  if (useMinimalThinking) {
    payload.generation_config = { thinking_level: "minimal" };
  }
  return client.interactions.create(payload);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "僅支援 POST 請求" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "尚未在 Vercel 設定 GEMINI_API_KEY 環境變數，請先到專案 Settings → Environment Variables 新增。"
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const {
      audioBase64,
      mimeType = "audio/wav",
      chunkOffsetSec = 0,
      chunkDurationSec = 45
    } = body;

    if (!audioBase64) {
      return res.status(400).json({ error: "缺少音檔資料 (audioBase64)" });
    }

    const client = new GoogleGenAI({ apiKey });
    // 優先使用低延遲多模態模型並關閉冗長思考，避免 504 逾時
    const candidates = [
      { model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", minimal: true },
      { model: "gemini-3.8-flash", minimal: true },
      { model: "gemini-flash-latest", minimal: false }
    ];

    const prompt = [
      "你是協助聽障大學生與英文學習者的專業雙語字幕聽打員。",
      `這是一段長度約 ${Math.max(1, Math.round(chunkDurationSec))} 秒的課堂音軌。`,
      "請快速且準確地聆聽語音，逐句切分成好閱讀的字幕段落（每句約 4 到 10 秒），輸出 JSON：",
      "1. start / end：相對於本段音檔開頭 (0 秒) 的準確起訖秒數（數字，不可超過本段總長度）。",
      "2. en：忠實且正確拼寫的原文逐字稿。",
      "3. zh：自然流暢的台灣繁體中文翻譯。",
      "若完全沒有人聲，請回傳空的 segments 陣列。"
    ].join("\n");

    let interaction = null;
    let lastError = null;
    let usedModel = "";

    for (const c of candidates) {
      try {
        interaction = await runTranscription(client, c.model, prompt, audioBase64, mimeType, c.minimal);
        usedModel = c.model;
        break;
      } catch (err) {
        lastError = err;
        console.warn(`[/api/analyze] Model ${c.model} failed:`, err?.message);
      }
    }

    if (!interaction) {
      throw lastError || new Error("所有可用模型均無法完成轉錄");
    }

    const parsed = parseJsonSafely(interaction.output_text);
    const offset = Number(chunkOffsetSec) || 0;
    const maxLocal = Math.max(1, Number(chunkDurationSec) || 45);

    const segments = Array.isArray(parsed.segments)
      ? parsed.segments
          .filter((s) => s && (s.en || s.zh))
          .map((s) => {
            const localStart = Math.max(0, Math.min(maxLocal, Number(s.start) || 0));
            const localEnd = Math.max(localStart + 0.5, Math.min(maxLocal, Number(s.end) || localStart + 3));
            return {
              start: Number((offset + localStart).toFixed(1)),
              end: Number((offset + localEnd).toFixed(1)),
              en: String(s.en || "").trim(),
              zh: String(s.zh || "").trim()
            };
          })
      : [];

    return res.status(200).json({ segments, model: usedModel });
  } catch (err) {
    console.error("[/api/analyze] Error:", err);
    return res.status(500).json({
      error: `音軌轉錄失敗：${err?.message || "請稍後再試或檢查 Gemini API 配額"}`
    });
  }
}
