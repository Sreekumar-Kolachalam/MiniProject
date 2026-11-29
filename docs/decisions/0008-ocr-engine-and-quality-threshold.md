# 0008: OCR engine and quality threshold

**Date:** 2026-11-29 · **Status:** accepted (default chosen in autonomous mode)

**Decision:**
- OCR uses **Tesseract 5** via `pytesseract` (the guide preferred PaddleOCR, but it pulls in PaddlePaddle, a very large framework; Tesseract is small, free, already packaged for Docker and CI).
- Pages are rendered at 300 dpi, auto-contrasted, deskewed (±6°), and small photos are upscaled.
- A scan is trusted only if Tesseract's average word confidence is **≥ 70** and it found **≥ 400 characters**. Otherwise the paper goes to `review` with "unreadable - ask uploader for a clearer copy", shown to the student as a request for a sharper photo/PDF.
- OCR text then goes through the same VTU rules and the 20-marks check, so a badly read scan ends in `review`, never in the analysis.

**Revisit when:** real scans exist (`services/ai/tests/scans/`). If Tesseract struggles with them, try PaddleOCR (ask first: large install).
