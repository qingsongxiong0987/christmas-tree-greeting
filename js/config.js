/**
 * 公开配置：Project URL 与 anon public key 是设计上可以放进前端的公开凭据。
 * 绝对不要把 service_role key、数据库密码或任何私钥写在这个文件里。
 *
 * 未填 url / anonKey 时，页面会进入「演示模式」：用内置示例卡片走通全部界面，
 * 方便在接入 Supabase 之前先看效果。
 */
export const config = {
  supabaseUrl: "https://gcdcvfvfycopzxofyikh.supabase.co",
  supabaseAnonKey: "sb_publishable_FjHwHQL0cFKoCvv8uDG6PA_m8kOifxC",
  storageBucket: "memories",
  signedUrlSeconds: 60 * 60,

  // 树上最多展示几条最新回忆，其余只留在相册里，避免树太挤
  maxMemoriesOnTree: 8,

  // 上传限制
  maxImageEdge: 1600,
  imageQuality: 0.82,
  thumbEdge: 520,
  maxUploadBytes: 45 * 1024 * 1024,
  maxVideoSeconds: 60,

  // 删除权限由数据库 RLS 决定；"own" = 只能删自己上传的
  deleteScope: "own"
};

export const isConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
