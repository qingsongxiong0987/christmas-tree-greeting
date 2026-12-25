-- ============================================================
-- 我们的小小回忆盒 · Supabase 初始化脚本
-- 在 Supabase 控制台 → SQL Editor 里整段执行一次即可。
-- 执行前把下面 allowed_emails 里的两个邮箱换成你和朋友的。
--
-- 安全原则：
--   1) 只有白名单里的邮箱登录后才能读写；
--   2) 私人照片/视频放在 Private 桶里，前端只能拿短期签名地址；
--   3) 白名单只存在于数据库，不写进任何前端代码；
--   4) service_role key 与数据库密码永远不进仓库。
-- ============================================================

-- ---------- 1. 白名单 ----------
create table if not exists public.allowed_emails (
  email text primary key,
  label text,
  created_at timestamptz not null default now()
);

comment on table public.allowed_emails is '允许进入回忆盒的邮箱，仅两个人';

-- TODO: 替换成真实邮箱（这里只是占位）
insert into public.allowed_emails (email, label) values
  ('you@example.com', '我'),
  ('friend@example.com', '朋友')
on conflict (email) do nothing;

-- ---------- 2. 是否在白名单里 ----------
create or replace function public.is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.allowed_emails a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 前端只查询「我自己有没有权限」，不会拿到名单本身
create or replace function public.am_i_allowed()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_allowed_user();
$$;

revoke all on function public.is_allowed_user() from public;
grant execute on function public.am_i_allowed() to anon, authenticated;

-- 白名单表本身不允许任何前端角色直接读写
alter table public.allowed_emails enable row level security;
revoke all on table public.allowed_emails from anon, authenticated;

-- ---------- 3. 回忆表 ----------
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 60),
  note text check (note is null or char_length(note) <= 200),
  media_path text not null,
  thumb_path text,
  media_type text not null check (media_type in ('image', 'video', 'voice')),
  memory_date date,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  is_preset boolean not null default false
);

create index if not exists memories_memory_date_idx
  on public.memories (memory_date desc nulls last, created_at desc);

alter table public.memories enable row level security;
alter table public.memories force row level security;

-- 表级权限：即使项目里关掉了「自动授予新表的 API 访问权限」，下面两条也能保证前端可用。
-- 注意：表级 GRANT 只决定「能不能碰这张表」，具体能读/写哪些行仍然由下面的 RLS 决定。
grant usage on schema public to anon, authenticated;
grant select, insert, delete on public.memories to authenticated;

-- 只有白名单用户能看到全部回忆
drop policy if exists "memories_select_allowed" on public.memories;
create policy "memories_select_allowed"
  on public.memories
  for select
  to authenticated
  using (public.is_allowed_user());

-- 只能以自己身份新增
drop policy if exists "memories_insert_own" on public.memories;
create policy "memories_insert_own"
  on public.memories
  for insert
  to authenticated
  with check (public.is_allowed_user() and created_by = auth.uid());

-- 删除：每人只能删自己上传的（改成两个人互删时，去掉 created_by 那一行条件即可）
drop policy if exists "memories_delete_own" on public.memories;
create policy "memories_delete_own"
  on public.memories
  for delete
  to authenticated
  using (public.is_allowed_user() and created_by = auth.uid());

-- ---------- 4. 私有存储桶 ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('memories', 'memories', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

-- 路径约定： {auth.uid()}/{memory_id}/media.* 与 thumb.jpg
-- 未登录无法列出、读取、上传；白名单里的两个人可以互相看对方的照片和语音，
-- 但上传和删除只能动自己目录下的文件。

drop policy if exists "memories_bucket_read_own" on storage.objects;
drop policy if exists "memories_bucket_read_allowed" on storage.objects;
create policy "memories_bucket_read_allowed"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'memories'
    and public.is_allowed_user()
  );

drop policy if exists "memories_bucket_insert_own" on storage.objects;
create policy "memories_bucket_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'memories'
    and public.is_allowed_user()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "memories_bucket_update_own" on storage.objects;
create policy "memories_bucket_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'memories'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "memories_bucket_delete_own" on storage.objects;
create policy "memories_bucket_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'memories'
    and public.is_allowed_user()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------- 5. 第一条预置回忆（可选） ----------
-- 上传第一张照片后，把它的 id 换成下面的值再执行，就会固定成为「第一条回忆」。
-- update public.memories set is_preset = true where id = '在这里填 memory id';

-- ---------- 6. 语音留言（旧项目升级时执行） ----------
-- 这张表原本只允许 image / video。已经跑过本脚本的旧项目，
-- 请再执行一次 supabase/migrations/002_voice.sql，把 voice 加进去。

-- ---------- 7. 自检 ----------
-- 登录后可以在 SQL Editor 用下面两句确认权限是否生效（会以 postgres 身份执行，仅作参考）：
-- select * from public.memories;
-- select public.is_allowed_user();
