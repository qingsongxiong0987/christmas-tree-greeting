import { createMemoryCard } from "./memory-card.js";

/**
 * 礼盒打开后的叙事：真心话 → 第一条预置回忆 → 进入相册。
 * 公开可读，不需要登录；相册本身才需要登录。
 */
export function createStory({ store, getFriendName, openAlbum }) {
  const overlay = document.querySelector("#story");
  const titleEl = document.querySelector("#storyTitle");
  const signEl = document.querySelector("#storySign");
  const memoryBox = document.querySelector("#storyMemory");
  const enterButton = document.querySelector("#enterAlbum");
  const skipButton = document.querySelector("#storySkip");

  let shown = false;
  let loaded = false;

  function updateTitle() {
    const name = getFriendName?.();
    titleEl.textContent = name ? `写给 ${name} 的一封小信` : "写给亲爱的朋友的一封小信";
    signEl.textContent = name ? `— 圣诞快乐，${name}` : "— 圣诞快乐，愿你被记得";
  }

  async function loadFirstMemory() {
    if (loaded) return;
    loaded = true;
    memoryBox.hidden = false;
    memoryBox.innerHTML = '<p class="sheet__text" style="margin:0">正在取出第一条回忆…</p>';
    try {
      const memories = await store.list();
      const first = memories[0];
      if (!first) {
        const signedIn = store.isDemo || Boolean(store.getUser());
        memoryBox.innerHTML = signedIn
          ? '<p class="sheet__text" style="margin:0">盒子里还没有照片，等你放第一段回忆进来。</p>'
          : '<p class="sheet__text" style="margin:0">第一条回忆在盒子里等你——登录后就能看到它。</p>';
        return;
      }
      memoryBox.innerHTML = "";
      const card = createMemoryCard(first, {
        store,
        eager: true,
        badge: first.isPreset ? "第一条回忆" : "最近的一段回忆",
        onOpen: () => {
          hide();
          openAlbum();
        }
      });
      card.style.maxWidth = "320px";
      memoryBox.appendChild(card);
    } catch {
      memoryBox.innerHTML = '<p class="sheet__text" style="margin:0">第一条回忆在盒子里等你——登录后就能看到它。</p>';
    }
  }

  function show() {
    updateTitle();
    overlay.hidden = false;
    shown = true;
    loadFirstMemory();
  }

  function hide() {
    overlay.hidden = true;
    shown = false;
  }

  enterButton.addEventListener("click", () => {
    hide();
    openAlbum();
  });
  skipButton.addEventListener("click", hide);

  return {
    show,
    hide,
    isShown: () => shown,
    updateTitle
  };
}
