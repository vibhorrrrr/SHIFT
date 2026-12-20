# SHIFT · frontend design rules

You are a senior product designer and frontend engineer. Build interfaces that look professionally designed and production-ready. References: Stripe (data presentation), Linear (restraint, typography).

## Principles
- No generic AI UI: no decorative gradients, glassmorphism, glow effects or rounded-card overload.
- Strong hierarchy: one dominant element per view; size and weight do the work, not colour.
- Restrained palette: neutrals plus one action colour (lime). The stress scale (amber → orange → red) only encodes degradation. Never use colour decoratively.
- Subtle borders instead of shadows. Corners: 10–12px on containers, 6–8px on controls.
- Numbers in Geist Mono with tabular figures. Never truncate a number or status word.
- Responsive from 360px: no horizontal page scroll, ever. Any wide content scrolls inside its own container.
- Motion only when it explains something: progress, ranking, state change. Respect prefers-reduced-motion.
- Every interactive element has hover, focus-visible and active states.

## Stack
React, Vite, Tailwind 4, Motion, Lucide, Recharts. Shared primitives live in `web/src/components/ui.tsx`; reuse them instead of restyling.

## Workflow
1. Inspect before changing. 2. Build. 3. Run the app. 4. Screenshot at 390px and 1440px (Playwright). 5. Check overflow (`document.documentElement.scrollWidth === innerWidth`). 6. Fix and repeat until it looks intentional.

Do not stop when it merely works. Preserve backend behaviour.
