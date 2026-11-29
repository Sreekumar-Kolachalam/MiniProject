# 0006: Autonomous build mode and default product choices

**Date:** 2026-11-29 · **Status:** accepted (project lead asked Claude Code to continue alone)

**Decision:** Claude Code works through Steps 1.3–5.1 without stopping for routine choices:
- May download the `sentence-transformers/all-MiniLM-L6-v2` model (~90 MB, Hugging Face) and install Tesseract (Homebrew) + `pytesseract` for OCR.
- Uses the guide's suggested defaults for product decisions, each written down in `docs/decisions/` so the team can change it.
- Commits and pushes after each step once lint and tests pass. Never touches production, never deletes real data, never invents "real" data (unseen papers, scans, answers, students).
- Steps that need accounts or real data are built and tested with sample data, then marked "needs you" in `docs/PROGRESS.md`.

**Why:** The lead is unavailable; this keeps the build moving while leaving every human-only task clearly listed.
