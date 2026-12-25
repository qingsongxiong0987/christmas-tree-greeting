const stack = () => document.querySelector("#toastStack");

export function showToast(message, { error = false, duration = 3200 } = {}) {
  const host = stack();
  if (!host) return;
  const toast = document.createElement("div");
  toast.className = "toast" + (error ? " toast--error" : "");
  toast.textContent = message;
  host.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = "opacity 240ms ease";
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 260);
  }, duration);
}
