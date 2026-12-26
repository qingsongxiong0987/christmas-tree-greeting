/**
 * 祝福对象：?name= 链接、标题文案、复制祝福链接。
 * 复制出来的链接只保留 name 参数，不会带上登录回调参数。
 */
export function initGreeting({ onChange } = {}) {
  const input = document.querySelector("#friendName");
  const title = document.querySelector("#greetingTitle");
  const welcomeMessage = document.querySelector("#welcomeMessage");
  const copyButton = document.querySelector("#copyLink");

  const STORAGE_KEY = "xmas-friend-name";

  function readStoredName() {
    try {
      return localStorage.getItem(STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }

  // 登录回跳时 ?name= 会被回调参数挤掉，所以名字也存一份在本地
  const initialName = new URLSearchParams(location.search).get("name") || readStoredName();
  let friendName = "";

  function update(value) {
    friendName = value.trim().slice(0, 24);
    const displayName = friendName || "亲爱的朋友";
    title.textContent = `Merry Christmas, ${displayName}`;
    welcomeMessage.textContent = `为 ${displayName} 准备了一份冬日里的小小惊喜`;
    try {
      if (friendName) localStorage.setItem(STORAGE_KEY, friendName);
    } catch {
      // 隐私模式下存不了也不影响本次显示
    }
    onChange?.(friendName);
  }

  input.value = initialName;
  update(initialName);
  input.addEventListener("input", () => update(input.value));

  copyButton.addEventListener("click", async () => {
    const link = new URL(`${location.origin}${location.pathname}`);
    if (friendName) link.searchParams.set("name", friendName);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link.toString());
      } else {
        const field = document.createElement("textarea");
        field.value = link.toString();
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("Clipboard access is unavailable.");
      }
      copyButton.textContent = "已复制";
    } catch (error) {
      copyButton.textContent = "复制失败";
      console.error("Could not copy the greeting link.", error);
    }
    setTimeout(() => { copyButton.textContent = "复制祝福链接"; }, 1800);
  });

  return {
    getFriendName: () => friendName
  };
}
