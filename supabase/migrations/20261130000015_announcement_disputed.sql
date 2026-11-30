-- Change request #8: posts that many students vote down become "disputed" (kept off plans).
-- On its own: a new enum value can only be used after this transaction commits.
alter type public.announcement_state add value if not exists 'disputed';
