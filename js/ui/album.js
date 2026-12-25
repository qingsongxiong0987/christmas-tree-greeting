import { createMemoryCard } from "./memory-card.js";
import { showToast } from "./toast.js";
import { formatDate, mediaLabel } from "../utils/media.js";

/**
 * 回忆相册面板：列表状态、图片放大、视频播放、删除二次确认。
 * 打开时通知外边暂停 3D 渲染。
 */
export function createAlbum({ store, onScenePause, onTreeSync, ensureSignedIn, openUpload }) {
  const panel = document.querySelector("#album");
  const grid = document.querySelector("#albumGrid");
  const stateBox = document.querySelector("#albumState");
  const stateTitle = document.querySelector("#albumStateTitle");
  const stateText = document.querySelector("#albumStateText");
  const stateAction = document.querySelector("#albumStateAction");
  const addButton = document.querySelector("#albumAdd");
  const closeButton = document.querySelector("#albumClose");
  const logoutButton = document.querySelector("#albumLogout");
  const userLabel = document.querySelector("#albumUser");
  const subLabel = document.querySelector("#albumSub");

  const lightbox = document.querySelector("#lightbox");
  const lightboxStage = document.querySelector("#lightboxStage");
  const lightboxTitle = document.querySelector("#lightboxTitle");
  const lightboxMeta = document.querySelector("#lightboxMeta");
  const lightboxNote = document.querySelector("#lightboxNote");
  const lightboxDelete = document.querySelector("#lightboxDelete");
  const lightboxClose = document.querySelector("#lightboxClose");

  let memories = [];
  let isOpen = false;
  let loading = false;
  let activeMemory = null;
  let deleteArmedAt = 0;
  let stateHandler = null;

  function setUser(user) {
    if (store.isDemo) {
      userLabel.textContent = "演示模式 · 未连接 Supabase";
      subLabel.textContent = "这些是示例卡片，接入后端后换成你们的照片";
      return;
    }
    userLabel.textContent = user?.email ? `已登录：${user.email}` : "未登录";
    subLabel.textContent = "今天最想记住的瞬间";
  }

  function hideState() {
    stateBox.hidden = true;
    stateAction.hidden = true;
    stateHandler = null;
  }

  function showState(title, text, actionLabel, action) {
    stateBox.hidden = false;
    stateTitle.textContent = title;
    stateText.textContent = text;
    if (actionLabel && action) {
      stateAction.hidden = false;
      stateAction.textContent = actionLabel;
      stateHandler = action;
    } else {
      stateAction.hidden = true;
      stateHandler = null;
    }
  }

  stateAction.addEventListener("click", () => stateHandler?.());

  function renderSkeletons() {
    grid.innerHTML = "";
    for (let i = 0; i < 4; i++) {
      const li = document.createElement("li");
      li.className = "memory-card memory-card--skeleton";
      li.innerHTML = '<div class="memory-card__media"><div class="memory-card__skeleton"></div></div>'
        + '<p class="memory-card__date">正在打开盒子…</p>'
        + '<h3 class="memory-card__title"> </h3>';
      grid.appendChild(li);
    }
  }

  function render() {
    grid.innerHTML = "";
    if (!memories.length) {
      showState(
        "盒子里还空着",
        "第一段回忆要由你来放。照片或小视频都可以，我们会一起记住它。",
        "添加一段回忆",
        () => openUpload?.()
      );
      return;
    }
    hideState();
    const fragment = document.createDocumentFragment();
    memories.forEach(memory => {
      const li = document.createElement("li");
      li.appendChild(createMemoryCard(memory, {
        store,
        badge: memory.isPreset ? "第一条回忆" : null,
        onOpen: openLightbox
      }));
      fragment.appendChild(li);
    });
    grid.appendChild(fragment);
  }

  async function load({ silent = false } = {}) {
    if (loading) return;
    loading = true;
    if (!silent) {
      grid.innerHTML = "";
      hideState();
      renderSkeletons();
    }
    try {
      if (!navigator.onLine) throw new Error("offline");
      memories = await store.list();
      render();
      onTreeSync?.(memories);
    } catch (error) {
      grid.innerHTML = "";
      const offline = error?.message === "offline" || !navigator.onLine;
      showState(
        offline ? "现在没有网络" : "回忆没加载出来",
        offline
          ? "连上网络后再点一次重试，已经上传的内容不会丢。"
          : `${error?.message || "服务没有响应"}。可以稍后再试，或者先看看树。`,
        "重试",
        () => load()
      );
    } finally {
      loading = false;
    }
  }

  async function open() {
    if (!(await ensureSignedIn())) return;
    panel.hidden = false;
    isOpen = true;
    onScenePause?.(true);
    setUser(store.getUser());
    await load();
  }

  function close() {
    panel.hidden = true;
    isOpen = false;
    onScenePause?.(false);
    closeLightbox();
  }

  /* ---- 灯箱 ---- */
  function closeLightbox() {
    lightbox.hidden = true;
    lightboxStage.innerHTML = "";
    activeMemory = null;
    lightboxDelete.hidden = true;
    deleteArmedAt = 0;
    lightboxDelete.textContent = "删除这条回忆";
  }

  async function openLightbox(memory) {
    activeMemory = memory;
    lightbox.hidden = false;
    lightboxTitle.textContent = memory.title;
    lightboxMeta.textContent = `${formatDate(memory.date)} · ${mediaLabel(memory.mediaType)}`;
    lightboxNote.textContent = memory.note || "";
    lightboxStage.innerHTML = '<p class="media-loading">正在取回这段回忆…</p>';
    lightboxDelete.hidden = !store.canDelete(memory);
    deleteArmedAt = 0;
    lightboxDelete.textContent = "删除这条回忆";

    try {
      const url = await store.mediaUrl(memory, "full");
      if (!url) throw new Error("拿不到这张照片的临时地址");
      lightboxStage.innerHTML = "";
      if (memory.mediaType === "video") {
        const video = document.createElement("video");
        video.src = url;
        video.controls = true;
        video.autoplay = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.addEventListener("error", () => {
          lightboxStage.innerHTML = '<p class="media-loading">视频打不开，可能签名地址过期了，关掉重开一次试试。</p>';
        });
        lightboxStage.appendChild(video);
      } else if (memory.mediaType === "voice") {
        const audio = document.createElement("audio");
        audio.src = url;
        audio.controls = true;
        audio.autoplay = true;
        audio.preload = "metadata";
        audio.addEventListener("error", () => {
          lightboxStage.innerHTML = '<p class="media-loading">这段语音打不开，关掉重开一次试试。</p>';
        });
        lightboxStage.appendChild(audio);
      } else {
        const img = new Image();
        img.alt = memory.title;
        img.addEventListener("error", () => {
          lightboxStage.innerHTML = '<p class="media-loading">照片加载失败，关掉重开一次试试。</p>';
        });
        img.src = url;
        lightboxStage.appendChild(img);
      }
    } catch (error) {
      lightboxStage.innerHTML = `<p class="media-loading">${error?.message || "加载失败"}</p>`;
    }
  }

  lightboxDelete.addEventListener("click", async () => {
    if (!activeMemory) return;
    if (Date.now() - deleteArmedAt > 4000) {
      deleteArmedAt = Date.now();
      lightboxDelete.textContent = "真的删除？再点一次确认";
      return;
    }
    lightboxDelete.disabled = true;
    lightboxDelete.textContent = "正在删除…";
    try {
      const target = activeMemory;
      await store.remove(target);
      closeLightbox();
      memories = memories.filter(item => item.id !== target.id);
      render();
      onTreeSync?.(memories);
      showToast("已经删掉了，树上的装饰也一起收了回去");
    } catch (error) {
      showToast(`删除失败：${error?.message || "稍后再试"}`, { error: true });
      lightboxDelete.disabled = false;
      lightboxDelete.textContent = "删除这条回忆";
    }
  });

  lightboxClose.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", event => {
    if (event.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !lightbox.hidden) closeLightbox();
  });

  closeButton.addEventListener("click", close);
  addButton.addEventListener("click", () => openUpload?.());
  logoutButton.addEventListener("click", async () => {
    await store.signOut();
    close();
    showToast("已经退出登录，下次再来需要重新验证邮箱");
  });

  window.addEventListener("online", () => {
    if (isOpen) load({ silent: true });
  });

  return {
    open,
    close,
    refresh: load,
    setUser,
    isOpen: () => isOpen,
    getMemories: () => memories,
    /** 点星星用：随机翻开一段过去的回忆 */
    async openRandom() {
      await open();
      if (!memories.length) return;
      const pick = memories[Math.floor(Math.random() * memories.length)];
      openLightbox(pick);
    },
    /** 点树上的装饰球：直接打开它对应的那条回忆 */
    async openMemoryById(id) {
      await open();
      const target = memories.find(memory => memory.id === id);
      if (target) openLightbox(target);
    },
    notifyUploaded(memory) {
      memories = [memory, ...memories].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      if (isOpen) render();
      onTreeSync?.(memories);
    }
  };
}
