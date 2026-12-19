// Vercel Serverless Function：根據完整逐字稿生成台灣繁體中文重點整理、核心單字與複習題

import { GoogleGenAI } from "@google/genai";

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    suggestedTitle: { type: "string", description: "簡潔明確的影片筆記標題（中文為主，可附英文主題）" },
    overview: { type: "string", description: "2 到 3 句白話總結整支影片在講什麼" },
    keyPoints: {
      type: "array",
      description: "4 到 6 點條列式重點整理（台灣繁體中文）",
      items: { type: "string" }
    },
    vocab: {
      type: "array",
      description: "5 到 8 個本影片最值得背誦的英文關鍵單字或片語",
      items: {
        type: "object",
        properties: {
          word: { type: "string", description: "英文單字或片語" },
          pos: { type: "string", description: "詞性，例如 n. / v. / adj. / phr." },
          zh: { type: "string", description: "精準繁體中文釋義" },
          example: { type: "string", description: "簡短 B2 程度實用記憶例句（英文＋中文）" }
        },
        required: ["word", "pos", "zh", "example"]
      }
    },
    studyQuestions: {
      type: "array",
      description: "2 到 3 題快速自我檢測題（方便課堂複習）",
      items: {
        type: "object",
        properties: {
          question: { type: "string", description: "問題（繁體中文）" },
          answer: { type: "string", description: "精簡解答（繁體中文）" }
        },
        required: ["question", "answer"]
      }
    }
  },
  required: ["suggestedTitle", "overview", "keyPoints", "vocab", "studyQuestions"]
};

function parseJsonSafely(rawText) {
  const cleaned = (rawText || "{}")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  return JSON.parse(cleaned);
}

async function runSummary(client, model, prompt, useMinimalThinking = true) {
  const payload = {
    model,
    store: false,
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: SUMMARY_SCHEMA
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
    return res.status(500).json({ error: "尚未在 Vercel 設定 GEMINI_API_KEY 環境變數。" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const { title = "", transcriptText = "" } = body;

    if (!transcriptText.trim()) {
      return res.status(400).json({ error: "逐字稿內容為空，無法進行重點整理。" });
    }

    const client = new GoogleGenAI({ apiKey });
    const candidates = [
      { model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", minimal: true },
      { model: "gemini-3.8-flash", minimal: true },
      { model: "gemini-flash-latest", minimal: false }
    ];

    const prompt = [
      "你是一位親切且擅長整理大學英文課重點的助教，協助聽障與英文程度中級以下的學生快速吸收課程影片內容。",
      title ? `使用者暫定標題：${title}` : "使用者未提供標題，請根據內容擬定簡潔標題。",
      "請根據以下影片逐字稿，用清楚、好懂的「台灣繁體中文」產出結構化複習講義（JSON 格式）：",
      "- overview：2~3 句核心大意，讓人 10 秒抓到主題。",
      "- keyPoints：4~6 點具體重點，不要寫空泛廢話。",
      "- vocab：挑選 5~8 個影片中真正出現且實用的關鍵英文單字／片語，例句控制在 B2 程度以下、生活好懂。",
      "- studyQuestions：2~3 題觀念小測驗與簡短解答。",
      "",
      "=== 逐字稿內容 ===",
      transcriptText.slice(0, 24000)
    ].join("\n");

    let interaction = null;
    let lastError = null;

    for (const c of candidates) {
      try {
        interaction = await runSummary(client, c.model, prompt, c.minimal);
        break;
      } catch (err) {
        lastError = err;
        console.warn(`[/api/summarize] Model ${c.model} failed:`, err?.message);
      }
    }

    if (!interaction) {
      throw lastError || new Error("重點整理生成失敗");
    }

    const parsed = parseJsonSafely(interaction.output_text);
    return res.status(200).json(parsed);
  } catch (err) {
    console.error("[/api/summarize] Error:", err);
    return res.status(500).json({
      error: `重點整理生成失敗：${err?.message || "請稍後再試"}`
    });
  }
}
