# Datasets: VTU CSE 5th semester (2022 scheme)

The files live only on the developer's machine in `dataset/vtu/` (git-ignored). College-hosted
papers are marked "all rights reserved", so the PDFs are **never committed or served to students**;
only the questions extracted from them go into the app. Downloaded 3 Dec 2026; every file was checked
(real PDF, subject code and exam session read from its header).

## Coverage

| Subject | Model paper | Dec 24/Jan 25 | Jun/Jul 25 | Jun/Jul 25 make-up | Dec 25/Jan 26 | Jun/Jul 26 |
|---|---|---|---|---|---|---|
| BCS501 SE & PM | set 1 (fixture) + alternate | fixture | fixture | fixture | fixture + scan (OCR test) | scan |
| BCS502 Computer Networks | typed | typed (+ BGSCET bundle) | typed | scan | scan (+ BLDEACET typed) | scan |
| BCS503 Theory of Computation | typed | typed (+ BGSCET bundle) | typed | scan | scan (+ BLDEACET typed) | scan |
| BCS515C UNIX System Programming | typed | typed | typed | scan | scan | scan |
| BRMK557 Research Methodology & IPR | typed | typed (+ BGSCET bundle) | scan | — | **missing** (only on CMRIT, site down) | scan |

The same VTU exam appears in several colleges' collections: count **one copy per subject per session**
(prefer the typed copy; keep the scan only as an OCR test).

Prepared copies (made locally from the downloads): the two typed bundles split into one PDF per
subject (`papers/<code>/<code>-<session>-bgscet.pdf` / `-bldeacet.pdf`) and the two-set model papers
split per set (`official/BCS515C-model-set-1.pdf`, `-set-2`, same for BRMK557). Which copy is used
for each session: `services/ai/scripts/paper_manifest.py`.

## Sources

**VTU official** (`dataset/vtu/official/`)
- 5th-sem CSE scheme: https://vtu.ac.in/pdf/2022_3to8/5csesch.pdf
- CSE sem 3–8 scheme: https://vtu.ac.in/pdf/2022_3to8/38csesch.pdf
- 5th-sem CSE syllabus incl. BCS515A–D: https://vtu.ac.in/pdf/2022_3to8/3csesyll.pdf
- Model papers: https://vtu.ac.in/pdf/QP/BCS501.pdf, …/BCS502.pdf, …/BCS503.pdf, …/BCS515C.pdf, …/BRMK557.pdf

**Exam papers** (`dataset/vtu/papers/<code>/`)
- Acharya Institute of Technology DSpace: http://lrc.acharyainstitutes.in:8080/jspui/handle/123456789/9038 (Dec 24/Jan 25),
  …/9611 (Jun/Jul 25 incl. make-up), …/10139 (Dec 25/Jan 26), …/9152 and …/9969 (BRMK557)
- KLS VDIT, Haliyal (Jun/Jul 26): https://klsvdit.edu.in/question_papers/Question%20Paper/Question%20Paper/CS/ (BCS501–503, BCS515C);
  BRMK557: https://klsvdit.edu.in/question_papers/June%20July%2026%206th%20regular%20and%2021%2022%20backlogs/Question%20Paper/BRMK557.pdf

**Typed bundles** (`dataset/vtu/bundles/`)
- BGSCET Dec 24/Jan 25 (BCS501–503, BCS515B, BRMK557): https://bgscet.ac.in/wp-content/uploads/2025/02/V_Semester_Question_Papers_Dec_2024Jan_2025.pdf
- BLDEACET Dec 25/Jan 26 (BCS501–503): https://www.bldeacet.ac.in/assets/documents/question-papers/IS/5th-Sem-Dec-2025-Jan-2026.pdf

**VTU documents for "Ask the college"** (`dataset/vtu/college-docs/`)
- 5th-sem academic calendar 2026–27 (scan): https://vtu.ac.in/wp-content/uploads/2026/08/2125-Tentative-Academic-Calendar-for-V-semester-of-all-UG-programmes-of-VTU.pdf
- Exam timetable Dec 26/Jan 27 (scan): https://vtu.ac.in/wp-content/uploads/2026/12/TT_UG_PG_D26J27_30_11_2026.pdf
- 2022-scheme B.E./B.Tech regulations (typed): https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf

## On the live site
The 20 papers that pass every check (see `docs/PROGRESS.md`, 3 Dec) are in the live database as
questions only; the PDFs are not uploaded.

## Not used
- CMRIT DSpace (http://203.201.63.46:8080/…): did not respond on 3 Dec 2026. Has BRMK557 Dec 25/Jan 26 and a solutions bundle; retry later.
- Scribd / SlideShare solved papers: need a login and are third-party uploads of uncertain copyright.
- VTUMate, VTUResource: third-party copies of the same papers.
- 2021-scheme papers (21CS51/52/61, 21RMI56): later, as extra data with a lower weight.
