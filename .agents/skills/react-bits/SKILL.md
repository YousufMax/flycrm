---
name: react-bits
description: Use when designing or upgrading React/Next.js UI components, dashboards, forms, cards, steppers, or animations using the official DavidHDev/react-bits registry (TypeScript + Tailwind CSS).
---

# React Bits UI Skill

Use this skill when building or polishing React / Next.js UI surfaces in `apps/web` with components and patterns from `https://github.com/DavidHDev/react-bits` (`https://reactbits.dev`).

## Project Stack Alignment

- **Framework**: Next.js 15 App Router (`apps/web/src/app/...`)
- **Styling**: Tailwind CSS + `cn()` utility (`@/lib/utils`)
- **Language**: TypeScript (`src/ts-tailwind` variant from React Bits)
- **Brand Palette**: Apple-inspired clean white (`#FFFFFF` / `#FAFAFA`), slate borders (`border-slate-200`), and Fly Foreign bKash Magenta (`#E2136E`) primary accent.

## Installing Official React Bits Components

Prefer the **TypeScript + Tailwind (`TS-TW`)** variant via `shadcn` CLI or `jsrepo`:

```bash
# Using shadcn registry (places files in components/ui)
npx shadcn@latest add "https://reactbits.dev/r/<ComponentName>-TS-TW"

# Or using jsrepo
npx jsrepo add github/DavidHDev/react-bits/ts-tailwind/<Category>/<ComponentName>
```

Available React Bits categories:
1. **Text Animations** (33): `SplitText`, `BlurText`, `ShinyText`, `CountUp`, `GradientText`, etc.
2. **Animations** (38): `AnimatedContent`, `FadeContent`, `GlareHover`, `StarBorder`, `Magnet`, etc.
3. **Components** (48): `SpotlightCard`, `TiltedCard`, `MagicBento`, `Stepper`, `Dock`, `ProfileCard`, `AnimatedList`, `Carousel`, etc.
4. **Micro** (34): Buttons, toggles, badges, indicators.
5. **Backgrounds** (63): `Aurora`, `Particles`, `GridMotion`, `DotGrid`, `Iridescence`, etc.

## Integration Rules for Fly Foreign ERP

1. **Always check `apps/web/src/components/ui/` first** before installing duplicates (`stepper.tsx`, `button.tsx`, `input.tsx`, `label.tsx`, `card.tsx`, `avatar.tsx`, `country-phone-input.tsx`, `smart-media-upload.tsx` already exist).
2. **Preserve accessibility & performance**: Respect `prefers-reduced-motion`, avoid heavy WebGL backgrounds on dense data-entry forms, and keep CRM/ERP tables and forms crisp, legible, and high-contrast.
3. **Adapt colors to brand tokens**: Replace default neon/dark colors with `#E2136E` accent and `slate-900`/`slate-200` light surfaces unless building a dark hero section.
4. **Verify after integration**: Run `tsc --noEmit` and `next build` in `apps/web` after adding or editing any component.
