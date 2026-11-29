# 0005: Extra dev tooling allowed

**Date:** 2026-11-29 · **Status:** accepted (approved by the project lead)

**Decision:** Added to the CLAUDE.md allowed list: typescript, @types/*, eslint, eslint-config-next, Tailwind's build plugins, vitest, jsdom, @testing-library/react, ruff, and the packages shadcn/ui's CLI installs (shadcn, cn, @base-ui/react, class-variance-authority, lucide-react, tw-animate-css).

**Why:** The original list had only runtime libraries; strict TypeScript, linting and tests (all required by our own rules) need these tools.
