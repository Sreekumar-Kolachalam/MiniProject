# 0012: Notification channels and timing

**Date:** 2026-11-29 · **Status:** accepted (defaults chosen in autonomous mode)

- **Channels built:** email (Resend REST API) and Telegram (Bot API), both through plain HTTPS with `httpx` (no new packages). Each stays silent until its keys are set (`RESEND_API_KEY` + `RESEND_FROM`, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_WEBHOOK_SECRET`).
- **Web push: not built yet.** It needs the `pywebpush` package (not on the allowed list) and VAPID keys. Ask before adding.
- **When:** daily plan at 07:00 IST (only if the student has tasks that day); deadline alerts at 07:00 IST three days before, one day before and on the day; a message when an announcement for your subjects becomes confirmed or official. Quiet hours move a message to the end of the quiet period.
- **Never twice:** every notification has an idempotency key (e.g. `daily:<user>:<date>`) that is unique in the database, and sending uses a `SKIP LOCKED` queue so two workers can't send the same message.
- **Telegram linking:** Settings shows a one-time code (valid 15 minutes); the student sends `/start CODE` to the bot. Students can never set a chat id themselves.
