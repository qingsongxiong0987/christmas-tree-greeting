import { config, isConfigured } from "../config.js";
import * as supabaseApi from "./supabase.js";

/**
 * 统一的回忆数据入口。
 * - 配好 Supabase：真实登录 + 私有存储 + RLS
 * - 没配置：演示模式，用内置示例卡片跑通界面（不会写入任何地方）
 */

function demoArt(from, to, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="38%" r="60%">
        <stop offset="0" stop-color="rgba(255,240,250,.55)"/><stop offset="1" stop-color="rgba(255,240,250,0)"/>
      </radialGradient>
    </defs>
    <rect width="640" height="480" fill="url(#g)"/>
    <rect width="640" height="480" fill="url(#glow)"/>
    <circle cx="150" cy="330" r="52" fill="rgba(255,255,255,.16)"/>
    <circle cx="470" cy="150" r="36" fill="rgba(255,255,255,.13)"/>
    <circle cx="520" cy="350" r="70" fill="rgba(255,255,255,.09)"/>
    <text x="50%" y="84%" text-anchor="middle" fill="rgba(255,255,255,.88)"
      font-family="Georgia, serif" font-size="26" letter-spacing="2">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function createDemoMemories() {
  return [
    {
      id: "demo-1",
      title: "今年第一场雪",
      note: "你伸手去接雪，结果只接到一滴水，然后自己笑了很久。",
      date: "2026-12-21",
      mediaType: "image",
      thumbPath: demoArt("#8d5a7a", "#3c2648", "first snow"),
      mediaPath: demoArt("#8d5a7a", "#3c2648", "first snow"),
      createdBy: "demo",
      createdAt: "2026-12-21T20:10:00Z",
      isPreset: true,
      isDemo: true
    },
    {
      id: "demo-2",
      title: "便利店的关东煮",
      note: "加班到十一点，蹲在门口分一碗汤，居然觉得很好吃。",
      date: "2026-12-18",
      mediaType: "image",
      thumbPath: demoArt("#b98a63", "#4a2b3a", "midnight snack"),
      mediaPath: demoArt("#b98a63", "#4a2b3a", "midnight snack"),
      createdBy: "demo",
      createdAt: "2026-12-18T23:30:00Z",
      isPreset: false,
      isDemo: true
    },
    {
      id: "demo-3",
      title: "你笑起来的样子",
      note: "在书店二楼，你说这本书的封面像我们家的窗帘。",
      date: "2026-12-12",
      mediaType: "image",
      thumbPath: demoArt("#7f86bd", "#392b4f", "bookstore"),
      mediaPath: demoArt("#7f86bd", "#392b4f", "bookstore"),
      createdBy: "demo",
      createdAt: "2026-12-12T16:05:00Z",
      isPreset: false,
      isDemo: true
    }
  ];
}

function localOnly(url) {
  return typeof url === "string" && (url.startsWith("blob:") || url.startsWith("data:"));
}

export function createStore() {
  const demo = !isConfigured;
  let demoMemories = demo ? createDemoMemories() : [];
  let currentUser = demo ? { id: "demo", email: "演示模式" } : null;

  return {
    isDemo: demo,
    config,

    async init() {
      if (demo) return currentUser;
      const session = await supabaseApi.getSession();
      currentUser = session?.user ?? null;
      return currentUser;
    },

    onAuthChange(callback) {
      if (demo) return () => {};
      return supabaseApi.onAuthStateChange((event, session) => {
        currentUser = session?.user ?? null;
        callback(event, currentUser);
      });
    },

    getUser() {
      return currentUser;
    },

    isAllowed() {
      if (demo) return Promise.resolve(true);
      return supabaseApi.amIAllowed();
    },

    async sendLoginEmail(email) {
      if (demo) return;
      await supabaseApi.sendLoginEmail(email);
    },

    async verifyCode(email, code) {
      if (demo) return currentUser;
      const session = await supabaseApi.verifyEmailCode(email, code);
      currentUser = session?.user ?? null;
      return currentUser;
    },

    async signOut() {
      if (demo) return;
      await supabaseApi.signOut();
      currentUser = null;
    },

    async list() {
      if (demo) {
        return [...demoMemories].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      }
      return supabaseApi.listMemories();
    },

    /** 卡片用缩略图，灯箱用原图，都是短期签名地址 */
    async mediaUrl(memory, kind = "thumb") {
      const path = kind === "thumb" ? memory.thumbPath : memory.mediaPath;
      if (!path) return null;
      if (localOnly(path)) return path;
      return supabaseApi.getSignedUrl(path);
    },

    canDelete(memory) {
      if (demo) return !memory.id.startsWith("demo-");
      if (config.deleteScope === "all") return true;
      return Boolean(currentUser?.id && memory.createdBy === currentUser.id);
    },

    async create({ file, thumb, mediaType, title, note, date, onProgress, signal }) {
      if (demo) {
        const id = `local-${Date.now()}-${Math.round(Math.random() * 1000)}`;
        const url = URL.createObjectURL(file);
        onProgress?.(1);
        const memory = {
          id,
          title,
          note,
          date,
          mediaType,
          mediaPath: url,
          thumbPath: thumb ? URL.createObjectURL(thumb) : url,
          createdBy: currentUser?.id ?? "demo",
          createdAt: new Date().toISOString(),
          isPreset: false,
          isDemo: true
        };
        demoMemories = [memory, ...demoMemories];
        return memory;
      }

      const user = currentUser;
      if (!user) throw new Error("登录状态已过期，请重新验证邮箱");
      const memoryId = supabaseApi.newMemoryId();
      const extension = mediaType === "video"
        ? (file.type.includes("mp4") ? "mp4" : "webm")
        : mediaType === "voice"
          ? (file.type.includes("mp4") ? "m4a" : file.type.includes("ogg") ? "ogg" : "webm")
          : "jpg";
      const fallbackType = mediaType === "video" ? "video/mp4"
        : mediaType === "voice" ? "audio/webm"
          : "image/jpeg";
      const { mediaPath, thumbPath } = await supabaseApi.uploadMemoryFiles({
        userId: user.id,
        memoryId,
        full: file,
        thumb,
        contentType: file.type || fallbackType,
        extension,
        onProgress,
        signal
      });
      return supabaseApi.insertMemory({
        title,
        note,
        mediaPath,
        thumbPath,
        mediaType,
        date
      });
    },

    async remove(memory) {
      if (demo) {
        demoMemories = demoMemories.filter(item => item.id !== memory.id);
        return;
      }
      await supabaseApi.deleteMemoryRow(memory);
    }
  };
}
