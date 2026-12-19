-- Any signed-in user can upload to the public `events` and `avatars` buckets
-- (insert policies are bucket-only), and neither bucket had a size or type
-- limit, so anything (an .html, an .svg with script, a 2 GB file) was stored
-- and served from our Supabase domain. Applies to new uploads only.
--
-- 10 MB: AddEventModal compresses to a ~1600px JPEG, but falls back to the
-- original file when it can't decode it (HEIC in a desktop browser), and
-- Profile uploads the phone photo as-is. No SVG: it can carry script.
-- Safe to re-run.

update storage.buckets
set file_size_limit = 10 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
where id in ('events', 'avatars');
