import { formatDate } from "../utils/media.js";

/** 拍立得样式的回忆卡片：缩略图在进入视口时才取签名地址，节省流量。 */

export function createMemoryCard(memory, { store, onOpen, badge, eager = false }) {
  const card = document.createElement("article");
  card.className = "memory-card";
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `查看回忆：${memory.title}`);

  if (badge) {
    const badgeEl = document.createElement("span");
    badgeEl.className = "memory-card__badge";
    badgeEl.textContent = badge;
    card.appendChild(badgeEl);
  }

  const media = document.createElement("div");
  media.className = "memory-card__media";

  if (memory.mediaType === "voice") {
    // 语音没有画面，用一排会跳动的音波当封面
    media.classList.add("memory-card__media--voice");
    media.innerHTML = '<span class="memory-card__voice-bars" aria-hidden="true">'
      + "<i></i><i></i><i></i><i></i><i></i><i></i><i></i>"
      + '</span><span class="memory-card__voice-label">一段语音 · 点开听听</span>';
  } else {
    if (memory.mediaType === "video") media.classList.add("memory-card__media--video");

    const skeleton = document.createElement("div");
    skeleton.className = "memory-card__skeleton";
    media.appendChild(skeleton);

    const img = new Image();
    img.alt = memory.title;
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("load", () => {
      img.classList.add("is-loaded");
      skeleton.remove();
    });
    img.addEventListener("error", () => {
      skeleton.remove();
      media.style.background = "linear-gradient(135deg,#6c4a68,#3a2745)";
      media.insertAdjacentHTML("beforeend",
        '<p style="position:absolute;inset:0;display:grid;place-items:center;color:rgba(255,235,244,.72);font:11px/1.6 \'Segoe UI\',sans-serif;text-align:center;padding:10px">缩略图加载失败<br>点开可以重试</p>');
    });
    media.appendChild(img);

    let revealTimer = null;
    const loadThumb = async () => {
      try {
        const url = await store.mediaUrl(memory, "thumb");
        if (url) {
          img.src = url;
        } else {
          img.dispatchEvent(new Event("error"));
        }
      } catch {
        img.dispatchEvent(new Event("error"));
      }
    };

    if (eager) {
      loadThumb();
    } else if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          observer.disconnect();
          clearTimeout(revealTimer);
          revealTimer = setTimeout(loadThumb, 60);
        });
      }, { rootMargin: "160px" });
      observer.observe(card);
    } else {
      loadThumb();
    }
  }
  card.appendChild(media);

  const date = document.createElement("p");
  date.className = "memory-card__date";
  date.textContent = formatDate(memory.date);
  card.appendChild(date);

  const title = document.createElement("h3");
  title.className = "memory-card__title";
  title.textContent = memory.title;
  card.appendChild(title);

  if (memory.note) {
    const note = document.createElement("p");
    note.className = "memory-card__note";
    note.textContent = memory.note;
    card.appendChild(note);
  }

  const open = () => onOpen?.(memory);
  card.addEventListener("click", open);
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });

  return card;
}
