begin;
create table public.super_course_orders (
 id uuid primary key default gen_random_uuid(),
 buyer uuid not null references auth.users(id) on delete cascade,
 amount integer not null default 3490 check(amount=3490),
 transaction_id text unique,
 created_at timestamptz not null default now()
);
create index on public.super_course_orders(buyer) where transaction_id is not null;
alter table public.super_course_orders enable row level security;
revoke all on public.super_course_orders from public, anon, authenticated;
grant select,insert,update on public.super_course_orders to service_role;
create function public.super_course_settle(p_order uuid,p_amount numeric,p_transaction text) returns void
language plpgsql set search_path='' as $$
begin
 update public.super_course_orders set transaction_id=p_transaction
 where id=p_order and amount=p_amount and length(trim(p_transaction))>0
 and (transaction_id is null or transaction_id=p_transaction);
 if not found then raise exception 'Order mismatch'; end if;
end;
$$;
revoke all on function public.super_course_settle(uuid,numeric,text) from public,anon,authenticated;
grant execute on function public.super_course_settle(uuid,numeric,text) to service_role;
insert into storage.buckets(id,name,public) values ('super-course','super-course',false);
create table public.super_course_viewers (
 buyer uuid primary key references auth.users(id) on delete cascade,
 viewer uuid not null,
 expires_at timestamptz not null
);
alter table public.super_course_viewers enable row level security;
revoke all on public.super_course_viewers from public,anon,authenticated;
grant select,insert,update on public.super_course_viewers to service_role;
create function public.super_course_watch(p_buyer uuid,p_viewer uuid) returns boolean
language plpgsql set search_path='' as $$
begin
 insert into public.super_course_viewers as v values(p_buyer,p_viewer,now()+interval '90 seconds')
 on conflict(buyer) do update set viewer=excluded.viewer, expires_at=excluded.expires_at
 where v.viewer=p_viewer or v.expires_at<=now();
 return found;
end;
$$;
revoke all on function public.super_course_watch(uuid,uuid) from public,anon,authenticated;
grant execute on function public.super_course_watch(uuid,uuid) to service_role;
commit;
