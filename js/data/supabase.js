import { config, isConfigured } from "../config.js";

/**
 * Supabase 客户端封装：登录、读取回忆、上传私有媒体、取签名地址、删除。
 * 只在配置了 Project URL / anon key 时才真正加载 SDK。
 */

let clientPromise = null;

export function getClient() {
  if (!isConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm")
      .then(({ createClient }) => createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: "pkce"
        }
      }))
      .catch(error => {
        clientPromise = null;
        throw error;
      });
  }
  return clientPromise;
}

export async function getSession() {
  const client = await getClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session ?? null;
}

export async function onAuthStateChange(callback) {
  const client = await getClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((event, session) => callback(event, session));
  return () => data.subscription.unsubscribe();
}

export async function sendLoginEmail(email) {
  const client = await getClient();
  if (!client) return;
  const redirectTo = `${location.origin}${location.pathname}`;
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: redirectTo, shouldCreateUser: true }
  });
  if (error) throw error;
}

export async function verifyEmailCode(email, token) {
  const client = await getClient();
  if (!client) return null;
  const { data, error } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (error) throw error;
  return data.session ?? null;
}

export async function signOut() {
  const client = await getClient();
  if (!client) return;
  await client.auth.signOut();
}

/** 数据库里的白名单对我是否放行（只暴露自己的状态，不泄露名单内容） */
export async function amIAllowed() {
  const client = await getClient();
  if (!client) return true;
  const { data, error } = await client.rpc("am_i_allowed");
  if (error) throw error;
  return Boolean(data);
}

const urlCache = new Map();

export async function getSignedUrl(path, seconds = config.signedUrlSeconds) {
  if (!path) return null;
  const cached = urlCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 30000) return cached.url;

  const client = await getClient();
  if (!client) return null;
  const { data, error } = await client.storage
    .from(config.storageBucket)
    .createSignedUrl(path, seconds);
  if (error) throw error;
  urlCache.set(path, {
    url: data.signedUrl,
    expiresAt: Date.now() + (seconds - 60) * 1000
  });
  return data.signedUrl;
}

const SELECT_COLUMNS = "id,title,note,media_path,thumb_path,media_type,memory_date,created_by,created_at,is_preset";

function mapRow(row) {
  return {
    id: row.id,
    title: row.title || "一段没有名字的回忆",
    note: row.note || "",
    mediaPath: row.media_path,
    thumbPath: row.thumb_path || row.media_path,
    mediaType: row.media_type,
    date: row.memory_date || (row.created_at ? row.created_at.slice(0, 10) : ""),
    createdAt: row.created_at,
    createdBy: row.created_by,
    isPreset: Boolean(row.is_preset)
  };
}

export async function listMemories() {
  const client = await getClient();
  if (!client) return [];
  const { data, error } = await client
    .from("memories")
    .select(SELECT_COLUMNS)
    .order("is_preset", { ascending: false })
    .order("memory_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapRow);
}

/**
 * 用 XHR 直传 Storage，才能拿到上传进度并支持取消。
 * supabase-js 的 upload 没有 onProgress，所以这里走 REST 端点。
 */
async function uploadWithProgress(path, blob, { contentType, onProgress, signal }) {
  const client = await getClient();
  if (!client) throw new Error("Supabase 尚未配置");
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("登录状态已过期，请重新验证邮箱");

  const endpoint = `${config.supabaseUrl}/storage/v1/object/${config.storageBucket}/${encodeURI(path)}`;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint, true);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.timeout = 180000;

    const abortHandler = () => xhr.abort();
    signal?.addEventListener("abort", abortHandler, { once: true });

    xhr.upload.onprogress = event => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      signal?.removeEventListener("abort", abortHandler);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.responseText ? JSON.parse(xhr.responseText) : {});
      } else {
        reject(new Error(`上传失败（${xhr.status}）：${xhr.responseText || "存储服务没有响应"}`));
      }
    };
    xhr.onerror = () => reject(new Error("网络中断，上传没有完成"));
    xhr.ontimeout = () => reject(new Error("上传超时，网络可能太慢了"));
    xhr.onabort = () => reject(Object.assign(new Error("已取消上传"), { name: "AbortError" }));
    xhr.send(blob);
  });
}

export async function uploadMemoryFiles({ userId, memoryId, full, thumb, contentType, extension, onProgress, signal }) {
  const base = `${userId}/${memoryId}`;
  const mediaPath = `${base}/media.${extension}`;
  await uploadWithProgress(mediaPath, full, {
    contentType,
    onProgress: ratio => onProgress?.(ratio * 0.85),
    signal
  });
  let thumbPath = null;
  if (thumb) {
    thumbPath = `${base}/thumb.jpg`;
    await uploadWithProgress(thumbPath, thumb, {
      contentType: "image/jpeg",
      onProgress: ratio => onProgress?.(0.85 + ratio * 0.15),
      signal
    });
  }
  return { mediaPath, thumbPath };
}

export async function insertMemory({ title, note, mediaPath, thumbPath, mediaType, date }) {
  const client = await getClient();
  const { data, error } = await client
    .from("memories")
    .insert({
      title,
      note,
      media_path: mediaPath,
      thumb_path: thumbPath,
      media_type: mediaType,
      memory_date: date || null
    })
    .select(SELECT_COLUMNS)
    .single();
  if (error) throw error;
  return mapRow(data);
}

export async function deleteMemoryRow(memory) {
  const client = await getClient();
  const paths = [memory.mediaPath, memory.thumbPath].filter(Boolean);
  if (paths.length) {
    const { error: storageError } = await client.storage
      .from(config.storageBucket)
      .remove(paths);
    if (storageError) throw storageError;
  }
  const { error } = await client.from("memories").delete().eq("id", memory.id);
  if (error) throw error;
}

export function newMemoryId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "m-" + Math.random().toString(16).slice(2) + Date.now().toString(16);
}
