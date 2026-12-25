-- ============================================================
-- 002 · 允许语音留言
-- 在 Supabase 控制台 → SQL Editor 里整段执行一次即可。
-- 作用：把 memories.media_type 的取值从 image / video 放宽到 image / video / voice。
-- 只放宽约束，不动任何已有数据。
-- ============================================================

alter table public.memories
  drop constraint if exists memories_media_type_check;

alter table public.memories
  add constraint memories_media_type_check
  check (media_type in ('image', 'video', 'voice'));
