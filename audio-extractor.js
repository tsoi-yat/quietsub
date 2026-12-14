// 瀏覽器端音軌抽取與自動分段模組（純原生 Web Audio API，零外部套件）
// 目的：將動輒數十 MB 的 .mp4 課程影片在本地端轉為輕量 12kHz 單聲道 WAV 音軌，
// 並自動切成每段 90 秒（約 2.1MB），完美突破 Vercel 免費版 4.5MB 單次上傳限制。

const TARGET_SAMPLE_RATE = 12000;
const CHUNK_SECONDS = 90;

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeMonoWav(float32Samples, sampleRate) {
  const numSamples = float32Samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit PCM
  writeString(view, 36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, float32Samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function uint8ToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

/**
 * 將使用者上傳的影片或音檔轉成多段輕量 WAV Base64 陣列
 * @param {File} file
 * @param {(message: string, ratio: number) => void} onProgress
 * @returns {Promise<{ duration: number, chunks: Array<{ index: number, offsetSec: number, durationSec: number, base64: string, mimeType: string }> }>}
 */
export async function extractAudioChunks(file, onProgress = () => {}) {
  onProgress("讀取檔案並解碼音軌中...", 0.08);
  const arrayBuffer = await file.arrayBuffer();

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioCtx();

  let decodedBuffer;
  try {
    decodedBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } catch (err) {
    await audioCtx.close();
    throw new Error("瀏覽器無法解碼這份影音檔的音軌，請確認檔案為常見的 MP4 / WebM / MP3 / M4A / WAV 格式。");
  }

  const totalDuration = decodedBuffer.duration;
  const targetLength = Math.max(1, Math.ceil(totalDuration * TARGET_SAMPLE_RATE));

  onProgress("降取樣壓縮為高清晰語音音軌（體積縮減約 90%）...", 0.22);

  const offlineCtx = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE);
  const source = offlineCtx.createBufferSource();
  source.buffer = decodedBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);

  const renderedBuffer = await offlineCtx.startRendering();
  await audioCtx.close();

  const monoData = renderedBuffer.getChannelData(0);
  const samplesPerChunk = CHUNK_SECONDS * TARGET_SAMPLE_RATE;
  const totalChunks = Math.max(1, Math.ceil(monoData.length / samplesPerChunk));
  const chunks = [];

  for (let i = 0; i < totalChunks; i++) {
    const startSample = i * samplesPerChunk;
    const endSample = Math.min(monoData.length, startSample + samplesPerChunk);
    const slice = monoData.subarray(startSample, endSample);
    const wavBytes = encodeMonoWav(slice, TARGET_SAMPLE_RATE);

    chunks.push({
      index: i,
      offsetSec: Number((startSample / TARGET_SAMPLE_RATE).toFixed(1)),
      durationSec: Number((slice.length / TARGET_SAMPLE_RATE).toFixed(1)),
      base64: uint8ToBase64(wavBytes),
      mimeType: "audio/wav"
    });
  }

  return {
    duration: Number(totalDuration.toFixed(1)),
    chunks
  };
}
