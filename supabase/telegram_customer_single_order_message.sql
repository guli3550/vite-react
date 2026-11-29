-- Persist the customer's single Telegram order message and status-notice state.
alter table if exists public.orders
  add column if not exists telegram_status_message_ids bigint[],
  add column if not exists telegram_status_media_signature text,
  add column if not exists telegram_last_notified_status text;
