import { showToast } from "./toast.js";

/**
 * 登录弹层：邮箱魔法链接 + 验证码兜底（微信等内置浏览器打不开链接时用）。
 */
export function createLogin({ store, onSignedIn }) {
  const sheet = document.querySelector("#loginSheet");
  const closeButton = document.querySelector("#loginClose");
  const form = document.querySelector("#loginForm");
  const emailInput = document.querySelector("#loginEmail");
  const sendButton = document.querySelector("#loginSend");
  const codeBlock = document.querySelector("#loginCodeBlock");
  const codeForm = document.querySelector("#loginCodeForm");
  const codeInput = document.querySelector("#loginCode");
  const status = document.querySelector("#loginStatus");

  let lastEmail = "";
  let busy = false;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  function open(prefillEmail = "") {
    if (store.isDemo) {
      // 演示模式不需要真的登录
      onSignedIn?.({ email: "演示模式" });
      return;
    }
    sheet.hidden = false;
    if (prefillEmail && !emailInput.value) emailInput.value = prefillEmail;
    setTimeout(() => emailInput.focus(), 120);
  }

  function close() {
    sheet.hidden = true;
    setStatus("");
  }

  closeButton.addEventListener("click", close);
  sheet.addEventListener("click", event => {
    if (event.target === sheet) close();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !sheet.hidden) close();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const email = emailInput.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus("邮箱格式好像不太对，再检查一下？", true);
      return;
    }
    busy = true;
    sendButton.disabled = true;
    setStatus("正在发送登录链接…");
    try {
      await store.sendLoginEmail(email);
      lastEmail = email;
      codeBlock.hidden = false;
      setStatus(`登录链接已发到 ${email}。点开邮件里的链接就能进来；如果打不开，把邮件里的验证码填在下面。`);
    } catch (error) {
      setStatus(
        error?.message?.includes("rate limit")
          ? "邮件发得太频繁了，等一分钟再试一次。"
          : `发送失败：${error?.message || "网络好像不太稳"}`,
        true
      );
    } finally {
      busy = false;
      sendButton.disabled = false;
    }
  });

  codeForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const code = codeInput.value.trim();
    if (!code) {
      setStatus("先把邮件里的验证码填进来", true);
      return;
    }
    busy = true;
    setStatus("正在验证…");
    try {
      const user = await store.verifyCode(lastEmail || emailInput.value.trim(), code);
      if (!user) throw new Error("验证没有返回登录状态，请重新发送一次登录链接");
      setStatus("验证成功，正在打开回忆盒…");
      close();
      onSignedIn?.(user);
    } catch (error) {
      setStatus(`验证失败：${error?.message || "验证码可能过期了，重新发一封试试"}`, true);
    } finally {
      busy = false;
    }
  });

  // 魔法链接回跳失败时，把原因说清楚
  const params = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
  const authError = params.get("error_description") || hashParams.get("error_description");
  if (authError) {
    open();
    setStatus(`登录链接失效了：${authError}。重新收一封邮件就行。`, true);
    showToast("登录链接失效，请重新获取", { error: true });
  }

  return { open, close };
}
