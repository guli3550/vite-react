-- Keep only public Cloudflare R2 URL pointers for pre-auth Telegram customers.
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS telegram_photo_url text;

-- GULI avatar policy: image binaries live only in Cloudflare R2.
-- Supabase may retain only an R2 public URL pointer in canonical avatar fields.
-- Legacy customers.avatar_url is retired and must remain NULL.
begin;

update public.customers
set avatar_url = null,
    updated_at = now()
where avatar_url is not null;

update public.users
set telegram_photo_url = null,
    updated_at = now()
where telegram_photo_url is not null
  and telegram_photo_url !~* '^https://(media[.]gulii[.]uz|pub-[a-z0-9-]+[.]r2[.]dev)/avatars/';

update public.product_reviews
set photo_url = null
where photo_url is not null
  and photo_url !~* '^https://(media[.]gulii[.]uz|pub-[a-z0-9-]+[.]r2[.]dev)/avatars/';

update public.reel_comments
set author_avatar = '/guli-logo.png'
where author_avatar is not null
  and author_avatar !~* '^https://(media[.]gulii[.]uz|pub-[a-z0-9-]+[.]r2[.]dev)/avatars/'
  and author_avatar <> '/guli-logo.png';

commit;
