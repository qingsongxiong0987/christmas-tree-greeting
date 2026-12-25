import { config } from "../config.js";

/** 图片压缩、缩略图、视频信息探测：全部在前端完成，减少上传体积与流量。 */

function loadBitmap(blob) {
  if ("createImageBitmap" in window) {
    return createImageBitmap(blob, { imageOrientation: "from-image" }).catch(() => loadViaImage(blob));
  }
  return loadViaImage(blob);
}

function loadViaImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("这张图片读不出来，换一张试试"));
    };
    image.src = url;
  });
}

function drawToBlob(source, width, height, quality) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error("图片压缩失败，请重试"))),
      "image/jpeg",
      quality
    );
  });
}

function fitSize(width, height, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

export async function compressImage(file, { maxEdge = config.maxImageEdge, quality = config.imageQuality } = {}) {
  const source = await loadBitmap(file);
  const { width, height } = fitSize(source.width, source.height, maxEdge);
  const blob = await drawToBlob(source, width, height, quality);
  if (source.close) source.close();
  return { blob, width, height };
}

export async function createThumbnail(source, { maxEdge = config.thumbEdge, quality = 0.72 } = {}) {
  const bitmap = source instanceof Blob ? await loadBitmap(source) : source;
  const { width, height } = fitSize(bitmap.width, bitmap.height, maxEdge);
  const blob = await drawToBlob(bitmap, width, height, quality);
  if (bitmap !== source && bitmap.close) bitmap.close();
  return blob;
}

export function inspectVideo(file, { maxSeconds = config.maxVideoSeconds } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const cleanup = () => URL.revokeObjectURL(url);

    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();
      if (!Number.isFinite(duration)) {
        reject(new Error("这个视频的时长读不出来，换一个格式试试"));
        return;
      }
      if (duration > maxSeconds + 0.6) {
        reject(new Error(`视频 ${Math.round(duration)} 秒，超过 ${maxSeconds} 秒了，剪短一点再传`));
        return;
      }
      resolve({ duration, width: video.videoWidth, height: video.videoHeight });
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("这个视频读不出来，可能是浏览器不支持的格式"));
    };
    video.src = url;
  });
}

export function grabVideoPoster(file, { time = 0.3 } = {}) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    let settled = false;

    const finish = blob => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timer = setTimeout(() => finish(null), 5000);

    video.onloadedmetadata = () => {
      try {
        video.currentTime = Math.min(time, Math.max(0, (video.duration || 1) / 3));
      } catch {
        finish(null);
      }
    };
    video.onseeked = () => {
      try {
        const { width, height } = fitSize(
          video.videoWidth || 640,
          video.videoHeight || 480,
          config.thumbEdge
        );
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(video, 0, 0, width, height);
        canvas.toBlob(blob => finish(blob), "image/jpeg", 0.72);
      } catch {
        finish(null);
      }
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}

export function formatBytes(bytes) {
  if (!bytes) return "0MB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function mediaLabel(type) {
  if (type === "video") return "视频";
  if (type === "voice") return "语音";
  return "照片";
}

export function formatDate(value) {
  if (!value) return "还没写日期";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}
