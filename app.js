// 靜聽筆記 QuietSub — 主程式（Firebase Realtime Database ＋ Gemini 安全後端 ＋ 互動字幕）

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import { getDatabase, ref, push, update, remove, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-database.js";
import { extractAudioChunks } from "./audio-extractor.js";

// ===== DOM 元件參照 =====
const el = {
  syncDot: document.getElementById("syncDot"),
  syncText: document.getElementById("syncText"),
  noteTitleInput: document.getElementById("noteTitleInput"),
  dropzone: document.getElementById("dropzone"),
  mediaFileInput: document.getElementById("mediaFileInput"),
  progressBox: document.getElementById("progressBox"),
  progressLabel: document.getElementById("progressLabel"),
  progressPercent: document.getElementById("progressPercent"),
  progressFill: document.getElementById("progressFill"),
  errorBox: document.getElementById("errorBox"),

  uploadPanel: document.getElementById("uploadPanel"),
  playerPanel: document.getElementById("playerPanel"),
  videoPlayer: document.getElementById("videoPlayer"),
  replaceMediaBtn: document.getElementById("replaceMediaBtn"),
  liveCaptionEn: document.getElementById("liveCaptionEn"),
  liveCaptionZh: document.getElementById("liveCaptionZh"),

  libraryCount: document.getElementById("libraryCount"),
  librarySearchInput: document.getElementById("librarySearchInput"),
  noteList: document.getElementById("noteList"),
  libraryEmpty: document.getElementById("libraryEmpty"),
  loadSampleBtn: document.getElementById("loadSampleBtn"),

  activeNoteTitle: document.getElementById("activeNoteTitle"),
  activeNoteMeta: document.getElementById("activeNoteMeta"),
  likeNoteBtn: document.getElementById("likeNoteBtn"),
  likeCount: document.getElementById("likeCount"),
  copyMdBtn: document.getElementById("copyMdBtn"),
  printPdfBtn: document.getElementById("printPdfBtn"),

  transcriptList: document.getElementById("transcriptList"),
  transcriptSearchInput: document.getElementById("transcriptSearchInput"),
  summaryContent: document.getElementById("summaryContent"),
  memoCount: document.getElementById("memoCount"),
  memoForm: document.getElementById("memoForm"),
  memoAuthorInput: document.getElementById("memoAuthorInput"),
  memoBodyInput: document.getElementById("memoBodyInput"),
  submitMemoBtn: document.getElementById("submitMemoBtn"),
  memoList: document.getElementById("memoList"),

  grabberDialog: document.getElementById("grabberDialog"),
  openGrabberBtn: document.getElementById("openGrabberBtn"),
  closeGrabberBtn: document.getElementById("closeGrabberBtn"),
  bookmarkletLink: document.getElementById("bookmarkletLink"),
  copyBookmarkletBtn: document.getElementById("copyBookmarkletBtn")
};

// ===== 全域狀態 =====
let db = null;
let isFirebaseReady = false;
let notesMap = {};
let activeNoteId = null;
let activeSegmentIndex = -1;
let currentObjectUrl = null;
let isProcessing = false;

const LOCAL_STORAGE_KEY = "quietsub_local_notes_v1";

// 內建示範筆記（確保首次開啟或報告 Demo 時能立即操作所有互動字幕與列印功能）
const SAMPLE_NOTE = {
  title: "示範筆記：Why Accessible Captions Help Everyone（無障礙字幕如何幫助每個人）",
  createdAt: Date.now(),
  duration: 42,
  overview: "這段英文短講說明為何高對比雙語字幕不只對聽障與聽損者至關重要，也能大幅提升外語學習者在專業課堂中的理解速度與記憶力。",
  keyPoints: [
    "無障礙設計中的「人行道斜坡效應（Curb-Cut Effect）」：原本為聽障者打造的字幕工具，最終讓所有外語學習者與通勤族都受益。",
    "在英語授課影片中，同時提供時間軸英文原文與自然中文翻譯，可降低聽力遺漏造成的學習焦慮。",
    "透過點擊字幕直接跳轉重播難句，搭配條列重點與關鍵單字表，複習效率可比單純重聽提升一倍以上。"
  ],
  vocab: [
    {
      word: "accessibility",
      pos: "n.",
      zh: "無障礙設計；可及性",
      example: "Good accessibility makes online lectures easier for every student to follow.（良好的無障礙設計讓每位學生都能輕鬆跟上線上課程。）"
    },
    {
      word: "curb-cut effect",
      pos: "n. phr.",
      zh: "斜坡效應（為少數族群做的設計造福大眾）",
      example: "Video captions are a classic example of the curb-cut effect.（影片字幕是斜坡效應的經典例子。）"
    },
    {
      word: "verbatim",
      pos: "adj. / adv.",
      zh: "逐字的；一字不差地",
      example: "The tool creates a verbatim transcript so I never miss key exam terms.（這個工具會產出逐字稿，讓我不再漏掉考試關鍵字。）"
    },
    {
      word: "comprehension",
      pos: "n.",
      zh: "理解力；領悟",
      example: "Reading along with subtitles greatly improved my listening comprehension.（搭配字幕閱讀大幅提升了我的聽力理解力。）"
    }
  ],
  studyQuestions: [
    {
      question: "什麼是「人行道斜坡效應（Curb-Cut Effect）」？",
      answer: "指原本為了身障或聽障族群設計的友善設施（如斜坡、字幕），最後反而讓推嬰兒車的人或外語學習者等大眾都一起受惠。"
    },
    {
      question: "為什麼時間軸雙語逐字稿比純文字稿更適合英文課複習？",
      answer: "因為可以針對聽不懂的句子點擊秒數反覆重播，並即時對照中文意思，省下反覆拖拉進度條的時間。"
    }
  ],
  segments: [
    {
      start: 0.0,
      end: 7.5,
      en: "Have you ever watched an English lecture video and felt completely lost when the speaker talked too fast?",
      zh: "你是否曾經看過英文課程影片，卻因為講者語速太快而完全跟不上？"
    },
    {
      start: 7.5,
      end: 16.0,
      en: "For deaf and hard-of-hearing students, missing even a few key words can make the entire lesson confusing.",
      zh: "對聽障與聽損學生而言，只要漏聽幾個關鍵字，整堂課的內容就可能變得難以理解。"
    },
    {
      start: 16.0,
      end: 25.5,
      en: "In design, we call the solution the curb-cut effect: when we build clear captions for accessibility, everyone learns better.",
      zh: "在設計領域，我們稱這種現象為「斜坡效應」：當我們為了無障礙打造清晰字幕時，所有人的學習效果都會變好。"
    },
    {
      start: 25.5,
      end: 34.0,
      en: "By pairing verbatim bilingual transcripts with structured key takeaways, reviewing class videos becomes calm and effortless.",
      zh: "只要將逐字雙語字幕與結構化重點整理結合，複習課堂影片就能變得從容且毫不費力。"
    },
    {
      start: 34.0,
      end: 42.0,
      en: "Click any sentence here to jump right to that moment, or export the whole study sheet as a clean A4 handout.",
      zh: "點擊這裡的任意一句就能跳轉到對應秒數，或將整份筆記匯出成乾淨的 A4 複習講義。"
    }
  ],
  likes: 1,
  memos: {
    seed1: {
      author: "Kim（開發者）",
      text: "歡迎測試！試著點上方「大字／特大」按鈕，或在這裡輸入一則課堂備註體驗 Firebase 即時同步。",
      createdAt: Date.now()
    }
  }
};

// ===== 工具函式 =====
function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightText(text, keyword) {
  const safe = escapeHtml(text);
  if (!keyword) return safe;
  const escapedKey = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return safe.replace(new RegExp(`(${escapedKey})`, "gi"), "<mark>$1</mark>");
}

function showError(msg) {
  el.errorBox.textContent = msg;
  el.errorBox.classList.remove("hidden");
}

function clearError() {
  el.errorBox.textContent = "";
  el.errorBox.classList.add("hidden");
}

function setProgress(message, ratio) {
  el.progressBox.classList.remove("hidden");
  el.progressLabel.textContent = message;
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  el.progressPercent.textContent = `${pct}%`;
  el.progressFill.style.width = `${pct}%`;
}

function hideProgress() {
  el.progressBox.classList.add("hidden");
}

// ===== 1. Firebase 雲端資料庫連線（優先讀取 Vercel 環境變數 API，其次本機 config.js） =====
async function initFirebase() {
  let firebaseConfig = null;

  try {
    const res = await fetch("/api/firebase-config");
    if (res.ok) {
      const data = await res.json();
      if (data.configured && data.config) {
        firebaseConfig = data.config;
      }
    }
  } catch (_) {
    // 本機無後端執行時忽略，改嘗試本機 config.js
  }

  if (!firebaseConfig && window.LOCAL_FIREBASE_CONFIG?.apiKey && !window.LOCAL_FIREBASE_CONFIG.apiKey.startsWith("YOUR_")) {
    firebaseConfig = window.LOCAL_FIREBASE_CONFIG;
  }

  if (!firebaseConfig) {
    el.syncDot.className = "status-dot local";
    el.syncText.textContent = "本機暫存模式（未連雲端）";
    loadLocalNotes();
    return;
  }

  try {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    isFirebaseReady = true;

    el.syncDot.className = "status-dot connected";
    el.syncText.textContent = "Firebase 即時同步中";

    // 即時監聽 Firebase Realtime Database 的 notes 節點
    const notesRef = ref(db, "notes");
    onValue(notesRef, (snapshot) => {
      notesMap = snapshot.val() || {};
      renderLibrary();

      if (activeNoteId && notesMap[activeNoteId]) {
        renderActiveNote(notesMap[activeNoteId]);
      } else {
        const ids = getSortedNoteIds();
        if (ids.length > 0 && !activeNoteId) {
          selectNote(ids[0]);
        }
      }
    });
  } catch (err) {
    console.error("Firebase 初始化失敗:", err);
    el.syncDot.className = "status-dot local";
    el.syncText.textContent = "本機暫存模式";
    loadLocalNotes();
  }
}

function loadLocalNotes() {
  try {
    notesMap = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "{}");
  } catch (_) {
    notesMap = {};
  }
  renderLibrary();
  const ids = getSortedNoteIds();
  if (ids.length > 0) {
    selectNote(ids[0]);
  }
}

function saveLocalNotes() {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(notesMap));
  renderLibrary();
}

async function saveNewNote(noteData) {
  if (isFirebaseReady && db) {
    const newRef = await push(ref(db, "notes"), {
      ...noteData,
      createdAt: serverTimestamp()
    });
    return newRef.key;
  } else {
    const id = `local_${Date.now()}`;
    notesMap[id] = { ...noteData, createdAt: Date.now() };
    saveLocalNotes();
    return id;
  }
}

async function deleteNoteById(id) {
  if (!confirm("確定要從筆記庫刪除這份筆記嗎？")) return;

  if (isFirebaseReady && db) {
    await remove(ref(db, `notes/${id}`));
  } else {
    delete notesMap[id];
    saveLocalNotes();
  }

  if (activeNoteId === id) {
    activeNoteId = null;
    const ids = getSortedNoteIds();
    if (ids.length > 0) {
      selectNote(ids[0]);
    } else {
      resetReadingView();
    }
  }
}

// ===== 2. 影片上傳 → 瀏覽器端抽音軌 → 呼叫安全後端 Gemini API =====
async function handleMediaFile(file) {
  if (!file || isProcessing) return;
  clearError();
  isProcessing = true;

  // 立即在左側載入本地影片供同步播放（完全不浪費頻寬上傳原片）
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentObjectUrl = URL.createObjectURL(file);
  el.videoPlayer.src = currentObjectUrl;
  el.playerPanel.classList.remove("hidden");

  const customTitle = el.noteTitleInput.value.trim();
  const fallbackTitle = file.name.replace(/\.[^.]+$/, "");

  try {
    // 步驟 A：瀏覽器端抽取輕量音軌並自動分段（每段 90 秒）
    const { duration, chunks } = await extractAudioChunks(file, (msg, ratio) => {
      setProgress(msg, ratio * 0.3);
    });

    // 步驟 B：逐段送到 Vercel 安全後端呼叫 Gemini 聽打雙語字幕（內建短暫逾時自動重試機制）
    const allSegments = [];
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const stepRatio = 0.3 + (i / chunks.length) * 0.5;
      setProgress(`AI 正在聆聽並轉錄第 ${i + 1} / ${chunks.length} 段音軌...`, stepRatio);

      let data = null;
      let lastErrMsg = "";
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (attempt === 2) {
          setProgress(`第 ${i + 1} 段回應較慢，自動重試中...`, stepRatio);
        }
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: chunk.base64,
            mimeType: chunk.mimeType,
            chunkOffsetSec: chunk.offsetSec,
            chunkDurationSec: chunk.durationSec
          })
        });

        const parsed = await res.json().catch(() => ({}));
        if (res.ok) {
          data = parsed;
          break;
        }
        lastErrMsg = parsed.error || `轉錄服務回傳錯誤（狀態碼 ${res.status}）`;
        if (![502, 503, 504, 429].includes(res.status)) break;
      }

      if (!data) {
        throw new Error(lastErrMsg || "音軌轉錄失敗");
      }

      if (Array.isArray(data.segments)) {
        allSegments.push(...data.segments);
      }
    }

    if (allSegments.length === 0) {
      throw new Error("這段檔案中沒有偵測到清晰人聲語音，請確認影片是否包含口語旁白。");
    }

    // 步驟 C：將完整逐字稿送往後端生成重點整理與核心單字表
    setProgress("正在彙整重點摘要、核心單字表與複習題...", 0.86);
    const fullTranscriptText = allSegments
      .map((s) => `[${formatTime(s.start)}] ${s.en}`)
      .join("\n");

    const sumRes = await fetch("/api/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: customTitle || fallbackTitle,
        transcriptText: fullTranscriptText
      })
    });

    const sumData = await sumRes.json().catch(() => ({}));
    if (!sumRes.ok) {
      throw new Error(sumData.error || "重點整理生成失敗");
    }

    // 步驟 D：寫入 Firebase Realtime Database 雲端筆記庫
    setProgress("正在同步筆記至 Firebase 雲端資料庫...", 0.96);
    const finalNote = {
      title: customTitle || sumData.suggestedTitle || fallbackTitle,
      duration,
      overview: sumData.overview || "",
      keyPoints: sumData.keyPoints || [],
      vocab: sumData.vocab || [],
      studyQuestions: sumData.studyQuestions || [],
      segments: allSegments,
      likes: 0,
      memos: {}
    };

    const savedId = await saveNewNote(finalNote);
    el.noteTitleInput.value = "";
    setProgress("完成！已產出雙語逐字稿與重點講義。", 1);

    setTimeout(() => hideProgress(), 1200);
    selectNote(savedId, finalNote);
  } catch (err) {
    console.error(err);
    hideProgress();
    showError(err.message || "分析過程發生錯誤，請確認已在 Vercel 設定 GEMINI_API_KEY 後再試。");
  } finally {
    isProcessing = false;
    el.mediaFileInput.value = "";
  }
}

// ===== 3. 畫面渲染：筆記庫、雙語逐字稿、重點與單字、課堂備註 =====
function getSortedNoteIds() {
  return Object.keys(notesMap).sort((a, b) => {
    const ta = Number(notesMap[a]?.createdAt) || 0;
    const tb = Number(notesMap[b]?.createdAt) || 0;
    return tb - ta;
  });
}

function renderLibrary() {
  const keyword = el.librarySearchInput.value.trim().toLowerCase();
  const ids = getSortedNoteIds().filter((id) => {
    const n = notesMap[id];
    if (!n) return false;
    if (!keyword) return true;
    return (
      String(n.title || "").toLowerCase().includes(keyword) ||
      String(n.overview || "").toLowerCase().includes(keyword)
    );
  });

  el.libraryCount.textContent = `${Object.keys(notesMap).length} 份筆記`;
  el.noteList.innerHTML = "";

  if (Object.keys(notesMap).length === 0) {
    el.libraryEmpty.classList.remove("hidden");
    return;
  }
  el.libraryEmpty.classList.add("hidden");

  ids.forEach((id) => {
    const note = notesMap[id];
    const li = document.createElement("li");
    li.className = `note-item ${id === activeNoteId ? "active" : ""}`;
    li.dataset.id = id;

    const segCount = Array.isArray(note.segments) ? note.segments.length : 0;
    const dateStr = note.createdAt ? new Date(note.createdAt).toLocaleDateString("zh-TW") : "剛剛";

    li.innerHTML = `
      <div>
        <p class="note-item-title">${escapeHtml(note.title || "未命名影片筆記")}</p>
        <p class="note-item-meta">${dateStr} · ${segCount} 句字幕 · ${note.likes || 0} 人覺得有幫助</p>
      </div>
      <button type="button" class="note-del-btn" data-delete="${id}" title="刪除此筆記">刪除</button>
    `;

    li.addEventListener("click", (evt) => {
      if (evt.target.closest("[data-delete]")) {
        evt.stopPropagation();
        deleteNoteById(id);
        return;
      }
      selectNote(id);
    });

    el.noteList.appendChild(li);
  });
}

function selectNote(id, fallbackData = null) {
  activeNoteId = id;
  activeSegmentIndex = -1;
  const note = notesMap[id] || fallbackData;
  if (!note) return;

  renderLibrary();
  renderActiveNote(note);
}

function resetReadingView() {
  el.activeNoteTitle.textContent = "請上傳課程影片，或從左側點選雲端筆記";
  el.activeNoteMeta.textContent = "支援逐句點擊跳轉、雙語對照、單字表整理與 A4 講義列印";
  el.likeNoteBtn.disabled = true;
  el.copyMdBtn.disabled = true;
  el.printPdfBtn.disabled = true;
  el.submitMemoBtn.disabled = true;
  el.transcriptList.innerHTML = `<div class="empty-reading"><p>尚未選取筆記。</p></div>`;
  el.summaryContent.innerHTML = `<div class="empty-reading"><p>尚未選取筆記。</p></div>`;
  el.memoList.innerHTML = "";
  el.memoCount.textContent = "0";
}

function renderActiveNote(note) {
  el.activeNoteTitle.textContent = note.title || "未命名影片筆記";
  const segs = Array.isArray(note.segments) ? note.segments : [];
  const durText = note.duration ? `片長約 ${formatTime(note.duration)}` : "";
  el.activeNoteMeta.textContent = `${durText ? durText + " · " : ""}共 ${segs.length} 段雙語字幕 · 點擊任意句子即可定位播放`;

  el.likeNoteBtn.disabled = false;
  el.copyMdBtn.disabled = false;
  el.printPdfBtn.disabled = false;
  el.submitMemoBtn.disabled = false;
  el.likeCount.textContent = String(note.likes || 0);

  renderTranscript(segs);
  renderSummary(note);
  renderMemos(note.memos || {});
}

function renderTranscript(segments) {
  const keyword = el.transcriptSearchInput.value.trim();
  el.transcriptList.innerHTML = "";

  if (!segments.length) {
    el.transcriptList.innerHTML = `<div class="empty-reading"><p>此筆記目前沒有字幕段落。</p></div>`;
    return;
  }

  segments.forEach((seg, index) => {
    if (
      keyword &&
      !String(seg.en || "").toLowerCase().includes(keyword.toLowerCase()) &&
      !String(seg.zh || "").toLowerCase().includes(keyword.toLowerCase())
    ) {
      return;
    }

    const row = document.createElement("div");
    row.className = `subtitle-row ${index === activeSegmentIndex ? "active" : ""}`;
    row.dataset.index = String(index);
    row.dataset.start = String(seg.start || 0);
    row.innerHTML = `
      <span class="sub-time">${formatTime(seg.start)}</span>
      <div class="sub-body">
        <p class="sub-en">${highlightText(seg.en, keyword)}</p>
        <p class="sub-zh">${highlightText(seg.zh, keyword)}</p>
      </div>
    `;
    el.transcriptList.appendChild(row);
  });
}

function renderSummary(note) {
  const keyPointsHtml = (note.keyPoints || [])
    .map((pt) => `<li>${escapeHtml(pt)}</li>`)
    .join("");

  const vocabHtml = (note.vocab || [])
    .map(
      (v) => `
      <tr>
        <td><span class="vocab-word">${escapeHtml(v.word)}</span><span class="vocab-pos">${escapeHtml(v.pos)}</span></td>
        <td>${escapeHtml(v.zh)}</td>
        <td>${escapeHtml(v.example)}</td>
      </tr>`
    )
    .join("");

  const qaHtml = (note.studyQuestions || [])
    .map(
      (q, i) => `
      <details class="qa-item">
        <summary>Q${i + 1}. ${escapeHtml(q.question)}</summary>
        <p class="qa-answer">${escapeHtml(q.answer)}</p>
      </details>`
    )
    .join("");

  el.summaryContent.innerHTML = `
    <section class="summary-section">
      <h3>核心大意</h3>
      <p class="overview-text">${escapeHtml(note.overview || "暫無摘要")}</p>
    </section>

    <section class="summary-section">
      <h3>課程重點條列</h3>
      <ol class="keypoints-list">${keyPointsHtml || "<li>暫無重點項目</li>"}</ol>
    </section>

    <section class="summary-section">
      <h3>關鍵單字與片語整理</h3>
      <table class="vocab-table">
        <thead>
          <tr>
            <th style="width: 24%;">單字／片語</th>
            <th style="width: 24%;">中文釋義</th>
            <th>情境例句</th>
          </tr>
        </thead>
        <tbody>${vocabHtml || '<tr><td colspan="3">暫無單字資料</td></tr>'}</tbody>
      </table>
    </section>

    <section class="summary-section">
      <h3>課後自我檢測（點擊展開解答）</h3>
      ${qaHtml || "<p>暫無測驗題</p>"}
    </section>
  `;
}

function renderMemos(memosObj) {
  const entries = Object.values(memosObj || {}).sort(
    (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
  );
  el.memoCount.textContent = String(entries.length);
  el.memoList.innerHTML = "";

  if (!entries.length) {
    el.memoList.innerHTML = `<li class="empty-reading"><p>還沒有補充筆記，成為第一個寫下課堂重點的人吧。</p></li>`;
    return;
  }

  entries.forEach((m) => {
    const li = document.createElement("li");
    li.className = "memo-card";
    const timeStr = m.createdAt ? new Date(m.createdAt).toLocaleString("zh-TW", { hour12: false }) : "剛剛";
    li.innerHTML = `
      <div class="memo-meta">
        <strong>${escapeHtml(m.author || "同學")}</strong>
        <span>${timeStr}</span>
      </div>
      <p class="memo-text">${escapeHtml(m.text)}</p>
    `;
    el.memoList.appendChild(li);
  });
}

// =========================================================================
// ★ 課堂 5 分鐘簡報「最關鍵的一段程式碼」展示區塊 ★
// Event（點擊字幕或影片播放）→ 抓取數值（dataset.start / currentTime）→ 改變網頁物件
// =========================================================================
function highlightSubtitleByIndex(index, shouldScroll = false) {
  const note = notesMap[activeNoteId];
  if (!note || !Array.isArray(note.segments) || !note.segments[index]) return;

  activeSegmentIndex = index;
  const seg = note.segments[index];

  // 1. 更新影片下方高對比「即時大字字幕條」
  el.liveCaptionEn.textContent = seg.en || "";
  el.liveCaptionZh.textContent = seg.zh || "";

  // 2. 更新右側逐字稿清單的 .active 高亮狀態
  const rows = el.transcriptList.querySelectorAll(".subtitle-row");
  rows.forEach((row) => {
    const isCurrent = Number(row.dataset.index) === index;
    row.classList.toggle("active", isCurrent);
    if (isCurrent && shouldScroll) {
      row.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
}

// 使用者動作 (Event 1)：點擊右側任意雙語字幕句 → 抓出該句開始秒數 → 控制影片跳轉並高亮顯示
el.transcriptList.addEventListener("click", (event) => {
  const row = event.target.closest(".subtitle-row");
  if (!row) return;

  const targetSeconds = Number(row.dataset.start);
  const targetIndex = Number(row.dataset.index);

  highlightSubtitleByIndex(targetIndex, false);

  if (el.videoPlayer.src) {
    el.videoPlayer.currentTime = targetSeconds;
    el.videoPlayer.play().catch(() => {});
  }
});

// 使用者動作 (Event 2)：影片持續播放觸發 timeupdate → 抓取目前秒數 → 自動切換對應雙語字幕
el.videoPlayer.addEventListener("timeupdate", () => {
  const note = notesMap[activeNoteId];
  if (!note || !Array.isArray(note.segments)) return;

  const now = el.videoPlayer.currentTime;
  const idx = note.segments.findIndex((s) => now >= s.start && now < s.end);
  if (idx !== -1 && idx !== activeSegmentIndex) {
    highlightSubtitleByIndex(idx, true);
  }
});

// ===== 4. 匯出 Markdown 與 A4 講義列印 =====
function buildMarkdown(note) {
  const lines = [
    `# ${note.title || "靜聽筆記"}`,
    "",
    "## 核心大意",
    note.overview || "",
    "",
    "## 重點整理",
    ...(note.keyPoints || []).map((p, i) => `${i + 1}. ${p}`),
    "",
    "## 關鍵單字與片語",
    "| 單字／片語 | 詞性 | 中文釋義 | 情境例句 |",
    "| --- | --- | --- | --- |",
    ...(note.vocab || []).map((v) => `| **${v.word}** | ${v.pos} | ${v.zh} | ${v.example} |`),
    "",
    "## 時間軸雙語逐字稿",
    ...(note.segments || []).map((s) => `- **[${formatTime(s.start)}]** ${s.en}\n  ${s.zh}`)
  ];
  return lines.join("\n");
}

el.copyMdBtn.addEventListener("click", async () => {
  const note = notesMap[activeNoteId];
  if (!note) return;
  try {
    await navigator.clipboard.writeText(buildMarkdown(note));
    const oldText = el.copyMdBtn.textContent;
    el.copyMdBtn.textContent = "已複製！";
    setTimeout(() => (el.copyMdBtn.textContent = oldText), 1600);
  } catch (_) {
    alert("瀏覽器阻擋自動複製，請改用「列印 A4 講義」功能。");
  }
});

el.printPdfBtn.addEventListener("click", () => {
  // 展開所有自我檢測題以便列印在 A4 講義上
  document.querySelectorAll(".qa-item").forEach((d) => d.setAttribute("open", ""));
  window.print();
});

// ===== 5. Firebase 即時互動：點讚「有幫助」與新增課堂補充筆記 =====
el.likeNoteBtn.addEventListener("click", async () => {
  const note = notesMap[activeNoteId];
  if (!note) return;
  const nextLikes = (Number(note.likes) || 0) + 1;

  if (isFirebaseReady && db) {
    await update(ref(db, `notes/${activeNoteId}`), { likes: nextLikes });
  } else {
    notesMap[activeNoteId].likes = nextLikes;
    saveLocalNotes();
    renderActiveNote(notesMap[activeNoteId]);
  }
});

el.memoForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeNoteId) return;
  const text = el.memoBodyInput.value.trim();
  if (!text) return;
  const author = el.memoAuthorInput.value.trim() || "同學";

  if (isFirebaseReady && db) {
    await push(ref(db, `notes/${activeNoteId}/memos`), {
      author,
      text,
      createdAt: serverTimestamp()
    });
  } else {
    const memoId = `m_${Date.now()}`;
    if (!notesMap[activeNoteId].memos) notesMap[activeNoteId].memos = {};
    notesMap[activeNoteId].memos[memoId] = { author, text, createdAt: Date.now() };
    saveLocalNotes();
    renderActiveNote(notesMap[activeNoteId]);
  }

  el.memoBodyInput.value = "";
});

// ===== 6. 載入示範筆記 =====
el.loadSampleBtn.addEventListener("click", async () => {
  el.loadSampleBtn.disabled = true;
  try {
    const id = await saveNewNote(SAMPLE_NOTE);
    selectNote(id, SAMPLE_NOTE);
  } finally {
    el.loadSampleBtn.disabled = false;
  }
});

// ===== 7. eeclass 一鍵抓片書籤小工具（Bookmarklet） =====
const BOOKMARKLET_CODE = `javascript:(()=>{const found=new Set();const scanDoc=(d)=>{try{d.querySelectorAll('video,audio,source').forEach(el=>{if(el.src)found.add(el.src);if(el.currentSrc)found.add(el.currentSrc)});d.querySelectorAll('iframe').forEach(f=>{try{if(f.contentDocument)scanDoc(f.contentDocument)}catch(e){}})}catch(e){}};scanDoc(document);performance.getEntriesByType('resource').forEach(r=>{if(/\\.(mp4|m4a|webm|mov|mp3|m3u8)(\\?|$)/i.test(r.name))found.add(r.name)});const urls=[...found].filter(u=>u&&!u.startsWith('blob:'));const old=document.getElementById('qs-grab-box');if(old)old.remove();const box=document.createElement('div');box.id='qs-grab-box';box.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;width:360px;max-width:92vw;background:#FAF9F6;color:#1A1A18;border:1px solid #1E3A2F;border-radius:8px;padding:16px;box-shadow:0 14px 36px rgba(0,0,0,.22);font:14px/1.5 sans-serif;';const list=urls.length?urls.map((u,i)=>'<div style="margin:8px 0;padding:8px;background:#fff;border:1px solid #E4E0D6;border-radius:5px;word-break:break-all;"><div style="font-size:12px;color:#5B5852;margin-bottom:6px;">來源 '+(i+1)+'</div><a href="'+u+'" target="_blank" download style="display:inline-block;background:#1E3A2F;color:#fff;padding:5px 10px;border-radius:4px;text-decoration:none;margin-right:8px;font-size:12px;">開啟／下載影片</a><button onclick="navigator.clipboard.writeText(\\''+u.replace(/'/g,"\\\\'")+'\\');this.textContent=\\'已複製\\'" style="background:#fff;border:1px solid #C9C3B6;padding:4px 9px;border-radius:4px;cursor:pointer;font-size:12px;">複製網址</button></div>').join(''):'<p style="color:#5B5852;margin:8px 0;">尚未偵測到影片檔案。請先在 eeclass 按一下影片「播放」讓串流載入 1 秒後，再點一次書籤即可抓到！</p>';box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #E4E0D6;padding-bottom:8px;margin-bottom:8px;"><strong>靜聽筆記 · 影片來源偵測</strong><button id="qs-close" style="background:none;border:none;cursor:pointer;color:#1E3A2F;text-decoration:underline;">關閉</button></div>'+list;document.body.appendChild(box);document.getElementById('qs-close').onclick=()=>box.remove();})();`;

el.bookmarkletLink.href = BOOKMARKLET_CODE;
el.bookmarkletLink.addEventListener("click", (e) => {
  e.preventDefault();
  alert("請直接用滑鼠按住這個按鈕，拖曳到瀏覽器最上方的「書籤列」再放開！");
});

el.copyBookmarkletBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(BOOKMARKLET_CODE);
  el.copyBookmarkletBtn.textContent = "已複製書籤程式碼！到書籤管理員貼在「網址」欄即可";
  setTimeout(() => {
    el.copyBookmarkletBtn.textContent = "若看不到書籤列，點此複製程式碼手動新增書籤";
  }, 3000);
});

el.openGrabberBtn.addEventListener("click", () => el.grabberDialog.showModal());
el.closeGrabberBtn.addEventListener("click", () => el.grabberDialog.close());
el.grabberDialog.addEventListener("click", (e) => {
  if (e.target === el.grabberDialog) el.grabberDialog.close();
});

// ===== 8. UI 互動控制（字級、頁籤、語言、倍速、拖曳上傳、搜尋） =====
document.querySelectorAll(".font-switcher .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".font-switcher .seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.documentElement.dataset.fontSize = btn.dataset.size;
  });
});

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
      b.setAttribute("aria-selected", String(b === btn));
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${target}`);
    });
  });
});

document.querySelectorAll(".lang-switcher .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".lang-switcher .seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    el.transcriptList.dataset.langMode = btn.dataset.lang;
  });
});

document.querySelectorAll(".speed-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".speed-group .seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    el.videoPlayer.playbackRate = Number(btn.dataset.rate) || 1;
  });
});

el.dropzone.addEventListener("click", () => el.mediaFileInput.click());
el.dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    el.mediaFileInput.click();
  }
});

el.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  el.dropzone.classList.add("dragover");
});

el.dropzone.addEventListener("dragleave", () => {
  el.dropzone.classList.remove("dragover");
});

el.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  el.dropzone.classList.remove("dragover");
  const file = e.dataTransfer?.files?.[0];
  if (file) handleMediaFile(file);
});

el.mediaFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) handleMediaFile(file);
});

el.replaceMediaBtn.addEventListener("click", () => el.mediaFileInput.click());
el.librarySearchInput.addEventListener("input", renderLibrary);
el.transcriptSearchInput.addEventListener("input", () => {
  const note = notesMap[activeNoteId];
  if (note) renderTranscript(note.segments || []);
});

// 啟動應用
initFirebase();
