-- GULI MARKET browser Web Push storage. Private tables: server service role only.
create table if not exists public.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  subscriber_id text not null,
  auth_type text not null default 'customer',
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  expiration_time timestamptz,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists web_push_subscriptions_subscriber_idx on public.web_push_subscriptions(subscriber_id);
create table if not exists public.web_push_deliveries (
  delivery_key text primary key,
  subscriber_id text not null,
  subscription_id uuid not null references public.web_push_subscriptions(id) on delete cascade,
  status text not null default 'processing' check(status in ('processing','sent','expired')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists web_push_deliveries_created_idx on public.web_push_deliveries(created_at);
alter table public.web_push_subscriptions enable row level security;
alter table public.web_push_deliveries enable row level security;
revoke all on public.web_push_subscriptions from anon, authenticated;
revoke all on public.web_push_deliveries from anon, authenticated;
grant all on public.web_push_subscriptions to service_role;
grant all on public.web_push_deliveries to service_role;
