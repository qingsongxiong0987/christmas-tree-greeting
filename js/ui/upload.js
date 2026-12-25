import { config } from "../config.js";
import { compressImage, createThumbnail, inspectVideo, grabVideoPoster, formatBytes, formatDuration, todayISO } from "../utils/media.js";
import { showToast } from "./toast.js";

/**
 * 添加回忆：多张照片或一个视频，上传前压缩、显示进度、可取消可重试。
 */
export function createUpload({ store, onUploaded }) {
  const sheet = document.querySelector("#uploadSheet");
  const closeButton = document.querySelector("#uploadClose");
  const form = document.querySelector("#uploadForm");
  const fileInput = document.querySelector("#mediaInput");
  const previewList = document.querySelector("#uploadPreview");
  const dateInput = document.querySelector("#memoryDate");
  const titleInput = document.querySelector("#memoryTitle");
  const noteInput = document.querySelector("#memoryNote");
  const progressBox = document.querySelector("#uploadProgress");
  const progressBar = document.querySelector("#uploadBar");
  const progressStatus = document.querySelector("#uploadStatus");
  const submitButton = document.querySelector("#uploadSubmit");
  const cancelButton = document.querySelector("#uploadCancel");
  const voiceButton = document.querySelector("#voiceRecord");
  const voiceHint = document.querySelector("#voiceHint");

  let items = [];
  let busy = false;
  let controller = null;

  /* ---------- 语音留言：浏览器直接录音，点上传才发出去 ---------- */
  const voiceSupported = Boolean(window.MediaRecorder && navigator.mediaDevices?.getUserMedia);
  let recorder = null;
  let recordStream = null;
  let recordChunks = [];
  let recordTimer = null;
  let recordStartedAt = 0;
  let recordSeconds = 0;
  let recordSession = 0;

  function setRecordingUi(recording) {
    voiceButton.classList.toggle("is-recording", recording);
    voiceButton.textContent = recording ? `停止录音 · ${formatDuration(recordSeconds)}` : "开始录音";
    voiceHint.textContent = recording
      ? "正在录音，说完了点一下停止"
      : "最多 60 秒，说完了再点一次停止；录音只有点「放进回忆盒」后才会上传";
  }

  function stopStream() {
    recordStream?.getTracks().forEach(track => track.stop());
    recordStream = null;
  }

  function pickAudioMime() {
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
    return candidates.find(type => window.MediaRecorder.isTypeSupported?.(type)) || "";
  }

  function addVoiceItem(blob, seconds, mimeType) {
    const extension = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `voice-${Date.now()}.${extension}`, {
      type: mimeType || blob.type || "audio/webm"
    });
    items.push({
      file,
      kind: "voice",
      objectUrl: URL.createObjectURL(file),
      seconds,
      state: "pending",
      error: ""
    });
    renderPreview();
  }

  function stopRecording() {
    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }
    if (recorder && recorder.state !== "inactive") recorder.stop();
    setRecordingUi(false);
  }

  async function startRecording() {
    if (!voiceSupported) {
      showToast("这个浏览器不支持录音，换个浏览器试试", { error: true });
      return;
    }
    if (recorder) return;
    if (items.some(item => item.kind === "voice")) {
      showToast("一次只放一段语音，先删掉上面那条", { error: true });
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      showToast("拿不到麦克风权限，检查一下浏览器的麦克风设置", { error: true });
      return;
    }

    recordStream = stream;
    recordChunks = [];
    const mimeType = pickAudioMime();
    const session = ++recordSession;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      stopStream();
      showToast("这台设备录不了音，换个浏览器试试", { error: true });
      return;
    }

    recorder.addEventListener("dataavailable", event => {
      if (event.data && event.data.size) recordChunks.push(event.data);
    });
    recorder.addEventListener("stop", () => {
      const type = recorder?.mimeType || mimeType || "audio/webm";
      const blob = new Blob(recordChunks, { type });
      recordChunks = [];
      recorder = null;
      stopStream();
      if (session !== recordSession) return; // 面板已经关掉或重置，这段直接丢掉
      if (blob.size < 1200) {
        showToast("这段太短了，再录长一点点", { error: true });
        return;
      }
      addVoiceItem(blob, Math.max(1, recordSeconds), type);
    });

    recordSeconds = 0;
    recordStartedAt = performance.now();
    recorder.start();
    setRecordingUi(true);
    recordTimer = setInterval(() => {
      recordSeconds = (performance.now() - recordStartedAt) / 1000;
      if (recordSeconds >= 60) {
        showToast("最多 60 秒，已经帮你停下了");
        stopRecording();
        return;
      }
      voiceButton.textContent = `停止录音 · ${formatDuration(recordSeconds)}`;
    }, 200);
  }

  voiceButton.addEventListener("click", () => {
    if (recorder) stopRecording();
    else startRecording();
  });

  if (!voiceSupported) {
    voiceButton.disabled = true;
    voiceHint.textContent = "这个浏览器不支持录音，照片和视频还是可以放的";
  }

  function reset() {
    recordSession += 1;
    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }
    if (recorder && recorder.state !== "inactive") recorder.stop();
    recorder = null;
    recordChunks = [];
    stopStream();
    setRecordingUi(false);

    items.forEach(item => item.objectUrl && URL.revokeObjectURL(item.objectUrl));
    items = [];
    previewList.innerHTML = "";
    fileInput.value = "";
    titleInput.value = "";
    noteInput.value = "";
    dateInput.value = todayISO();
    progressBox.hidden = true;
    progressBar.style.width = "0%";
    progressStatus.textContent = "";
    submitButton.disabled = false;
    submitButton.textContent = "放进回忆盒";
    cancelButton.hidden = true;
  }

  function open() {
    if (busy) return;
    reset();
    sheet.hidden = false;
    setTimeout(() => fileInput.focus(), 100);
  }

  function close() {
    if (busy) {
      controller?.abort();
      busy = false;
    }
    sheet.hidden = true;
    reset();
  }

  closeButton.addEventListener("click", close);
  sheet.addEventListener("click", event => {
    if (event.target === sheet) close();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !sheet.hidden) close();
  });

  function renderPreview() {
    previewList.innerHTML = "";
    items.forEach((item, index) => {
      const li = document.createElement("li");
      li.className = "upload__item";

      if (item.kind === "image") {
        const img = new Image();
        img.src = item.objectUrl;
        img.alt = item.file.name;
        li.appendChild(img);
      } else if (item.kind === "voice") {
        li.classList.add("upload__item--voice");
        const label = document.createElement("span");
        label.className = "upload__item-voice";
        label.textContent = `语音 ${formatDuration(item.seconds)}`;
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.preload = "metadata";
        audio.src = item.objectUrl;
        li.append(label, audio);
      } else {
        const video = document.createElement("video");
        video.src = item.objectUrl;
        video.muted = true;
        video.playsInline = true;
        video.preload = "metadata";
        li.appendChild(video);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "upload__item-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `移除 ${item.file.name}`);
      remove.addEventListener("click", () => {
        if (busy) return;
        URL.revokeObjectURL(item.objectUrl);
        items.splice(index, 1);
        renderPreview();
      });
      li.appendChild(remove);

      const state = document.createElement("span");
      state.className = "upload__item-state";
      state.textContent = item.state === "done" ? "已放进盒子"
        : item.state === "error" ? (item.error || "失败")
          : item.state === "uploading" ? "上传中"
            : item.kind === "video" ? "视频" : item.kind === "voice" ? "待上传" : "照片";
      li.appendChild(state);

      previewList.appendChild(li);
    });
  }

  fileInput.addEventListener("change", async () => {
    const picked = [...fileInput.files];
    if (!picked.length) return;

    const videos = picked.filter(file => file.type.startsWith("video/"));
    const images = picked.filter(file => file.type.startsWith("image/"));
    const rejected = picked.filter(file => !file.type.startsWith("video/") && !file.type.startsWith("image/"));

    if (rejected.length) {
      showToast("只支持照片和视频，其他文件先不放了", { error: true });
    }
    if (videos.length > 1 || (videos.length && images.length)) {
      showToast("一次只能放一个视频，或者几张照片", { error: true });
      fileInput.value = "";
      return;
    }
    if (videos.length && videos[0].size > config.maxUploadBytes) {
      showToast(`视频 ${formatBytes(videos[0].size)}，太大了，建议压到 50MB 以内`, { error: true });
      fileInput.value = "";
      return;
    }
    if (videos.length) {
      progressStatus.textContent = "正在检查视频时长…";
      progressBox.hidden = false;
      try {
        await inspectVideo(videos[0]);
      } catch (error) {
        showToast(error?.message || "这个视频读不出来", { error: true });
        progressBox.hidden = true;
        fileInput.value = "";
        return;
      }
      progressBox.hidden = true;
    }

    const accepted = [...images, ...videos].slice(0, 9);
    for (const file of accepted) {
      if (items.some(item => item.file === file)) continue;
      if (file.type.startsWith("image/") && file.size > 25 * 1024 * 1024) {
        showToast(`${file.name} 超过 25MB，换一张小一点的会更稳`, { error: true });
        continue;
      }
      items.push({
        file,
        kind: file.type.startsWith("video/") ? "video" : "image",
        objectUrl: URL.createObjectURL(file),
        state: "pending",
        error: ""
      });
    }
    if (items.length > 9) {
      showToast("一次最多放 9 张照片，剩下的可以下次再加", { error: true });
    }
    renderPreview();
  });

  function setProgress(ratio, text) {
    progressBox.hidden = false;
    progressBar.style.width = `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`;
    if (text) progressStatus.textContent = text;
  }

  async function uploadItem(item, index, total) {
    item.state = "uploading";
    renderPreview();

    let payload = item.file;
    let thumb = null;
    const baseLabel = total > 1 ? `第 ${index + 1}/${total} 个 · ` : "";

    if (item.kind === "image") {
      setProgress(0, `${baseLabel}正在压缩照片…`);
      const compressed = await compressImage(item.file);
      payload = compressed.blob;
      setProgress(0, `${baseLabel}正在生成缩略图…`);
      thumb = await createThumbnail(compressed.blob);
    } else if (item.kind === "voice") {
      setProgress(0, `${baseLabel}正在准备这段语音…`);
    } else {
      setProgress(0, `${baseLabel}正在生成视频封面…`);
      thumb = await grabVideoPoster(item.file).catch(() => null);
    }

    const memory = await store.create({
      file: payload,
      thumb,
      mediaType: item.kind,
      title: titleInput.value.trim() || defaultTitle(),
      note: noteInput.value.trim(),
      date: dateInput.value,
      signal: controller.signal,
      onProgress: ratio => {
        setProgress(
          (index + ratio) / total,
          `${baseLabel}正在上传 ${Math.round(ratio * 100)}%（${formatBytes(payload.size)}）`
        );
      }
    });

    item.state = "done";
    renderPreview();
    onUploaded?.(memory);
    return memory;
  }

  function defaultTitle() {
    const date = dateInput.value ? new Date(dateInput.value) : new Date();
    if (Number.isNaN(date.getTime())) return "一段日常";
    return `${date.getMonth() + 1} 月 ${date.getDate()} 日的一段日常`;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const pending = items.filter(item => item.state !== "done");
    if (!pending.length) {
      showToast("先选一张照片、一个视频，或者录一段语音吧");
      return;
    }
    busy = true;
    controller = new AbortController();
    submitButton.disabled = true;
    cancelButton.hidden = false;
    progressBox.hidden = false;
    setProgress(0, "准备上传…");

    let uploaded = 0;
    let failed = 0;

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      if (controller.signal.aborted) break;
      item.state = "pending";
      item.error = "";
      try {
        await uploadItem(item, i, pending.length);
        uploaded++;
      } catch (error) {
        if (error?.name === "AbortError") {
          progressStatus.textContent = "已取消上传";
          break;
        }
        item.state = "error";
        item.error = "失败";
        failed++;
        renderPreview();
      }
    }

    busy = false;
    const wasCancelled = controller.signal.aborted;
    controller = null;
    submitButton.disabled = false;
    cancelButton.hidden = true;

    if (uploaded && !failed) {
      progressStatus.textContent = `成功放进 ${uploaded} 段回忆`;
      setTimeout(close, 700);
    } else if (uploaded && failed) {
      progressStatus.textContent = `成功 ${uploaded} 个，还有 ${failed} 个没传上去，可以再点一次重试`;
      submitButton.textContent = "重试没传上去的";
      showToast("有内容没传上去，可以重试", { error: true });
    } else if (wasCancelled) {
      progressStatus.textContent = "已取消上传，可以重新点上传";
      submitButton.textContent = "重新上传";
    } else {
      progressStatus.textContent = "都没传上去，检查一下网络再重试";
      submitButton.textContent = "重新上传";
    }
  });

  cancelButton.addEventListener("click", () => {
    controller?.abort();
    progressStatus.textContent = "正在取消…";
  });

  return { open, close };
}
