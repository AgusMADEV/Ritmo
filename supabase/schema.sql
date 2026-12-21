-- Base de datos de Ritmo en Supabase.
-- Ejecútalo una vez en Supabase → SQL Editor.
--
-- Cada fila es un documento de un usuario: una rutina guardada o una sesión
-- del historial. Las reglas (RLS) hacen que cada persona solo pueda leer y
-- cambiar sus propias filas.

create table if not exists public.docs (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  coll       text not null check (coll in ('routines', 'history')),
  id         text not null check (char_length(id) between 1 and 100),
  body       jsonb not null check (pg_column_size(body) < 65536),
  updated_at timestamptz not null default now(),
  primary key (user_id, coll, id)
);

alter table public.docs enable row level security;

-- Los proyectos nuevos no dan permisos de tabla por defecto: los usuarios con
-- sesión iniciada pueden usar la tabla, y las reglas de abajo limitan qué filas.
-- Los visitantes sin cuenta (anon) no tienen ningún permiso.
grant select, insert, update, delete on public.docs to authenticated;
revoke all on public.docs from anon;

drop policy if exists "leer lo propio" on public.docs;
drop policy if exists "crear lo propio" on public.docs;
drop policy if exists "cambiar lo propio" on public.docs;
drop policy if exists "borrar lo propio" on public.docs;

create policy "leer lo propio" on public.docs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "crear lo propio" on public.docs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "cambiar lo propio" on public.docs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "borrar lo propio" on public.docs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Avisos en tiempo real: un cambio en un dispositivo aparece al momento en los demás.
do $$
begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null;
end $$;
