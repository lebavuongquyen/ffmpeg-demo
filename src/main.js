import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

let videoDurationSec = 0;

const logEl = document.getElementById("log");
const uploader = document.getElementById("uploader");
const player = document.getElementById("player");
const runBtn = document.getElementById("run");
const downloadBtn = document.getElementById("download");
const extractBtn = document.getElementById("extract");
const downloadAudioBtn = document.getElementById("download-audio");
const progressBar = document.getElementById("progress-bar");

let videoBlobUrl = null;
let audioBlobUrl = null;
let fakeInterval = null;

const ffmpeg = new FFmpeg({
  log: true,
  logger: ({ message }) => {
    // Nếu cần, parse "time=" để % thật; nhưng wasm flush log không đều nên dùng fake bar cho UX
    const match = message.match(/time=(\d+):(\d+):(\d+\.\d+)/);
    if (match && videoDurationSec > 0) {
      const h = parseInt(match[1]);
      const m = parseInt(match[2]);
      const s = parseFloat(match[3]);
      const currentSec = h * 3600 + m * 60 + s;
      const percent = Math.min(100, (currentSec / videoDurationSec) * 100);
      progressBar.style.width = percent + "%";
      logEl.innerHTML = `Đang xử lý... ${percent.toFixed(1)}%`;
    }
  },
});

async function loadFFmpeg() {
  logEl.innerHTML = "Đang tải FFmpeg.wasm...";
  await ffmpeg.load({
    corePath: "/ffmpeg-core.js",
    wasmPath: "/ffmpeg-core.wasm",
  });
  logEl.innerHTML = "FFmpeg.wasm đã sẵn sàng!";
}
loadFFmpeg();

function startFakeProgress(max = 95, step = 3, ms = 300) {
  clearInterval(fakeInterval);
  progressBar.style.width = "0%";
  let p = 0;
  fakeInterval = setInterval(() => {
    p = Math.min(max, p + step);
    progressBar.style.width = p + "%";
  }, ms);
}
function finishProgress() {
  clearInterval(fakeInterval);
  progressBar.style.width = "100%";
}

async function getDuration(file) {
  const tempVideo = document.createElement("video");
  tempVideo.src = URL.createObjectURL(file);
  await new Promise((resolve) => {
    tempVideo.onloadedmetadata = resolve;
  });
  return tempVideo.duration || 0;
}

// Cắt nhanh (copy stream)
runBtn.addEventListener("click", async () => {
  if (!uploader.files.length) {
    alert("Vui lòng chọn video trước!");
    return;
  }
  const file = uploader.files[0];

  videoDurationSec = await getDuration(file);
  logEl.innerHTML = "Đang cắt nhanh...";
  startFakeProgress(); // fake bar cho UX mượt

  try {
    try {
      await ffmpeg.deleteFile("input.mp4");
    } catch {}
    try {
      await ffmpeg.deleteFile("output.mp4");
    } catch {}

    await ffmpeg.writeFile("input.mp4", await fetchFile(file));

    const cutLength = Math.min(10, Math.floor(videoDurationSec));
    // Cắt siêu nhanh: copy stream, không re-encode
    await ffmpeg.exec([
      "-ss",
      "0",
      "-t",
      `${cutLength}`,
      "-i",
      "input.mp4",
      "-c",
      "copy",
      "output.mp4",
    ]);

    const data = await ffmpeg.readFile("output.mp4");
    const videoBlob = new Blob([data.buffer], { type: "video/mp4" });
    videoBlobUrl = URL.createObjectURL(videoBlob);

    player.src = videoBlobUrl;
    downloadBtn.disabled = false;
    logEl.innerHTML = "Hoàn tất! Video đã được cắt nhanh.";
    finishProgress();
  } catch (err) {
    console.error("FFmpeg video error:", err);
    logEl.innerHTML = "Có lỗi khi cắt video: " + err.message;
    finishProgress();
  }
});

// Tách audio: copy trước, fallback re-encode
extractBtn.addEventListener("click", async () => {
  if (!uploader.files.length) {
    alert("Vui lòng chọn video trước!");
    return;
  }
  const file = uploader.files[0];
  const base = file.name.replace(/\.[^/.]+$/, ""); // tên gốc không đuôi
  const outName = `${base}_audio.m4a`; // tên output trong FS
  logEl.innerHTML = "Đang tách âm thanh...";

  try {
    // Dọn FS
    try {
      await ffmpeg.deleteFile("input.mp4");
    } catch {}
    try {
      await ffmpeg.deleteFile(outName);
    } catch {}

    // Ghi file input
    await ffmpeg.writeFile("input.mp4", await fetchFile(file));

    // Thử copy stream (nhanh, lossless)
    let success = true;
    try {
      await ffmpeg.exec(["-i", "input.mp4", "-vn", "-c:a", "copy", outName]);
    } catch {
      success = false;
    }

    // Nếu copy fail, fallback re-encode AAC
    if (!success) {
      await ffmpeg.exec([
        "-i",
        "input.mp4",
        "-vn",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        outName,
      ]);
    }

    // Đọc file output
    const data = await ffmpeg.readFile(outName);
    const audioBlob = new Blob([data.buffer], { type: "audio/mp4" });
    audioBlobUrl = URL.createObjectURL(audioBlob);

    // Bật nút download
    downloadAudioBtn.disabled = false;
    logEl.innerHTML = `Hoàn tất! Âm thanh đã được tách (${outName}).`;

    // Download với tên gốc + suffix
    downloadAudioBtn.onclick = () => {
      const a = document.createElement("a");
      a.href = audioBlobUrl;
      a.download = outName; // ví dụ holiday_audio.m4a
      a.click();
    };
  } catch (err) {
    console.error("FFmpeg audio error:", err);
    logEl.innerHTML = "Có lỗi khi tách âm thanh: " + err.message;
  }
});

// 👉 Download video đã cắt
downloadBtn.addEventListener("click", () => {
  if (!videoBlobUrl || !uploader.files.length) return;
  const file = uploader.files[0];
  const ext = file.name.split(".").pop(); // lấy phần mở rộng gốc
  const base = file.name.replace(/\.[^/.]+$/, ""); // bỏ phần mở rộng
  const a = document.createElement("a");
  a.href = videoBlobUrl;
  a.download = `${base}_cut.${ext}`; // thêm suffix _cut
  a.click();
});

// 👉 Download audio
downloadAudioBtn.addEventListener("click", () => {
  if (!audioBlobUrl || !uploader.files.length) return;
  const file = uploader.files[0];
  const base = file.name.replace(/\.[^/.]+$/, ""); // bỏ phần mở rộng
  const a = document.createElement("a");
  a.href = audioBlobUrl;
  a.download = `${base}_audio.mp3`; // thêm suffix _audio
  a.click();
});
