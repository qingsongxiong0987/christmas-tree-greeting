import { createChristmasScene } from "./scene/christmas-scene.js";
import { createStore } from "./data/store.js";
import { initGreeting } from "./ui/greeting.js";
import { createLogin } from "./ui/login.js";
import { createStory } from "./ui/story.js";
import { createAlbum } from "./ui/album.js";
import { createUpload } from "./ui/upload.js";
import { showToast } from "./ui/toast.js";
import { createMusicBox } from "./audio/music-box.js";

const welcome = document.querySelector("#welcome");
const startButton = document.querySelector("#startButton");
const giftHint = document.querySelector("#giftHint");
const fallback = document.querySelector("#fallback");
const fallbackAlbumButton = document.querySelector("#fallbackAlbum");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobileScreen = window.matchMedia("(max-width: 760px)");
const lowPower = reducedMotion
  || mobileScreen.matches
  || (navigator.deviceMemory && navigator.deviceMemory <= 4)
  || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

const store = createStore();

/* ---------- 音乐盒：默认静音，点了左下角开关才响 ---------- */
const soundToggle = document.querySelector("#soundToggle");
const soundLabel = document.querySelector("#soundLabel");

const music = createMusicBox({
  onChange: enabled => {
    soundToggle.setAttribute("aria-pressed", String(enabled));
    soundLabel.textContent = enabled ? "音乐盒 · 开" : "音乐盒 · 关";
  }
});

soundToggle.addEventListener("click", () => {
  if (music.toggle()) showToast("八音盒打开了，想安静一会儿再点一下");
});

let scene = null;
let giftOpened = false;

const album = createAlbum({
  store,
  ensureSignedIn,
  openUpload: () => {
    if (!store.getUser() && !store.isDemo) {
      login.open();
      return;
    }
    upload.open();
  },
  onScenePause: paused => scene?.setSuspended(paused),
  onTreeSync: memories => scene?.syncMemoryOrnaments(memories)
});

const upload = createUpload({
  store,
  onUploaded: memory => {
    album.notifyUploaded(memory);
    scene?.syncMemoryOrnaments(album.getMemories());
    scene?.flashLights();
    scene?.popMemoryOrnament(memory.id);
    music.playUploaded();
    showToast("这段回忆已经挂到树上了");
  }
});

let story = null;

const greeting = initGreeting({
  onChange: () => story?.updateTitle()
});

story = createStory({
  store,
  getFriendName: () => greeting.getFriendName(),
  openAlbum: () => album.open()
});

const login = createLogin({
  store,
  onSignedIn: async user => {
    album.setUser(user);
    if (!user) return;
    const allowed = await store.isAllowed().catch(() => false);
    if (!allowed) {
      showToast("这个邮箱不在回忆盒的访客名单里，换一个邮箱试试", { error: true });
      return;
    }
    await album.open();
  }
});

async function ensureSignedIn() {
  if (store.isDemo) return true;
  const user = store.getUser();
  if (!user) {
    login.open();
    return false;
  }
  const allowed = await store.isAllowed().catch(() => false);
  if (!allowed) {
    showToast("这个邮箱不在回忆盒的访客名单里", { error: true });
    login.open();
    return false;
  }
  return true;
}

/* ---------- 3D 场景 ---------- */
function webglAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext
      && (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function bootScene() {
  scene = createChristmasScene({
    lowPower,
    reducedMotion,
    onGiftActivate: handleGiftActivate,
    onMemoryOrnamentActivate: memoryId => {
      album.openMemoryById(memoryId);
    },
    onStarActivate: () => {
      music.playStar();
      showToast("星星挑了一段回忆给你");
      album.openRandom();
    },
    onAppleActivate: (count, full) => {
      music.playApple(count);
      showToast(full
        ? "小苹果已经挂满小灯了，再点一下它会一起闪"
        : `小苹果上挂好了第 ${count} 颗小灯`);
    }
  });
  return scene;
}

function handleGiftActivate() {
  if (!scene) return;
  // 已经开过盒：再点一次就是把那封信重新拿出来
  if (giftOpened) {
    if (!album.isOpen()) story.show();
    return;
  }
  giftOpened = true;
  giftHint.hidden = true;
  music.playGift();
  scene.openGift();
  scene.focusOnGift().then(() => {
    setTimeout(() => story.show(), reducedMotion ? 120 : 420);
  });
}

giftHint.addEventListener("click", handleGiftActivate);

let welcomed = false;
function beginExperience() {
  if (welcomed) return;
  welcomed = true;
  welcome.classList.add("dismissed");
  scene?.start();
  setTimeout(() => {
    if (!giftOpened) giftHint.hidden = false;
  }, reducedMotion ? 300 : 2600);
}

startButton.addEventListener("click", beginExperience);
// 整块开场层都可以点，避免只认按钮导致「点了没反应」
welcome.addEventListener("click", beginExperience);

// 关掉信纸后，把提示按钮放回来，方便再点一次礼盒
document.querySelector("#storySkip").addEventListener("click", () => {
  if (!giftOpened) return;
  giftHint.querySelector(".gift-hint__text").textContent = "再看一次这盒心事";
  giftHint.hidden = false;
});

function positionGiftHint() {
  if (giftHint.hidden || !scene) return;
  if (window.matchMedia("(max-width: 640px)").matches) return;
  const point = scene.getGiftScreenPosition();
  if (!point.visible) {
    giftHint.style.opacity = "0";
    return;
  }
  giftHint.style.opacity = "1";
  giftHint.style.left = `${point.x}px`;
  giftHint.style.top = `${point.y}px`;
}
setInterval(positionGiftHint, 260);

/* ---------- 启动 ---------- */
function showFallback() {
  fallback.hidden = false;
  giftHint.hidden = true;
  document.body.classList.add("started");
}

fallbackAlbumButton.addEventListener("click", () => album.open());

(async function boot() {
  if (!webglAvailable()) {
    showFallback();
  } else {
    try {
      bootScene();
    } catch (error) {
      console.error("3D 场景没有起来：", error);
      showFallback();
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!scene) return;
    if (document.hidden) scene.setSuspended(true);
    else if (!album.isOpen()) scene.setSuspended(false);
  });

  try {
    const user = await store.init();
    album.setUser(user);
    if (user) {
      const allowed = await store.isAllowed().catch(() => true);
      if (allowed) {
        const memories = await store.list().catch(() => []);
        scene?.syncMemoryOrnaments(memories);
      }
    }
    store.onAuthChange(async (event, nextUser) => {
      album.setUser(nextUser);
      if (event === "SIGNED_OUT") album.close();
      if (nextUser) {
        const memories = await store.list().catch(() => []);
        scene?.syncMemoryOrnaments(memories);
      }
    });
  } catch (error) {
    console.error("初始化回忆盒失败：", error);
    showToast("回忆盒连接不上，先看看树吧", { error: true });
  }
})();
