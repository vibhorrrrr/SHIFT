# SHIFT

Start with `docs/PROJECT_CONTEXT.md` (verified project facts) and `docs/TASKS.md`. Working rules: `docs/SECURITY.md`, `docs/CODING_STANDARDS.md`, `docs/TESTING.md`, `docs/TOKEN_OPTIMIZATION.md`, `docs/SWARM.md`.

## Frontend design rules

The web app (`web/`) is styled as a printed lab report, not a SaaS dashboard. Keep it that way.

### Identity
- Warm paper (`paper #f3efe6`), black ink (`ink #16130f`), one vermilion (`red #d4361f`) that means failure or the single primary emphasis. Ochre and moss appear only as degradation tiers; the highlighter yellow (`marker`) only behind the verdict phrase and text selection.
- No dark mode, no gradients used as decoration, no glows, no glassmorphism, no rounded cards. Corners are square. Depth comes from rules (hairlines, double rules), not shadows. The only shadow is the offset red block behind the primary button.
- Type: Fraunces (serif) for headings, verdict and prose that reads like a paper; IBM Plex Sans for UI; IBM Plex Mono for every number, table value and metadata line.
- Structure like a paper: masthead with double rule, numbered sections (§1, §2), italic kicker under each heading, numbered figures with captions (Fig. 2.), tables instead of cards where data is tabular, a colophon for reproducibility.

### Data honesty
- Every number shown is measured. Illustrative graphics (the hero seismograph) carry a caption that says so.
- Never truncate numbers or status words ("Crash"); truncate labels instead, with the full text in `title`.
- Heatmap colour is red ink density; healthy values stay near paper, crashes are solid ink with ✕.

### Layout
- Responsive from 360 px. No horizontal page scroll at any width: grid children get `min-w-0`, wide content scrolls inside its own container.
- Content uses the `.wrap` container: fills the window up to 1760 px with fluid side padding; type scales up on very wide screens.

### Motion
- Meaningful only: pen-drawn traces (reveal with a clip-path, never dash-based `pathLength` on non-scaling strokes, which leaves gaps), bars drawn left to right, the breaking-point stamp landing, tab underline. Animate on mount, not on scroll, so screenshots and recordings never catch hidden content. Respect `prefers-reduced-motion`.

### Workflow
- After any UI change: `npm run build` in `web/`, serve with `uvicorn api:app`, screenshot at 390x844 and 1440x900, check `document.documentElement.scrollWidth` equals the viewport on every screen and tab, and look at the screenshots before shipping.
