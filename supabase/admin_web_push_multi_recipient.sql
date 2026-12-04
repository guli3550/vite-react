-- Allow one browser PushSubscription endpoint to serve both a customer
-- account and the admin device without either role overwriting the other.
alter table public.web_push_subscriptions
  drop constraint if exists web_push_subscriptions_endpoint_key;

create unique index if not exists web_push_subscriptions_subscriber_endpoint_uidx
  on public.web_push_subscriptions(subscriber_id, endpoint);
