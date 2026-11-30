---
name: Gymmie
description: A polished mobile-first training instrument for fast logging and honest progress review.
colors:
  performance-blue: "#2563eb"
  performance-blue-deep: "#1d4ed8"
  momentum-indigo: "#4f46e5"
  kettlebell-amber: "#f59e0b"
  progress-emerald: "#10b981"
  effort-red: "#ef4444"
  chalk-white: "#ffffff"
  cool-canvas: "#f8fafc"
  deep-training-slate: "#0f172a"
  raised-training-slate: "#1e293b"
  elevated-training-slate: "#334155"
  secondary-ink: "#475569"
  muted-ink: "#64748b"
  boundary-gray: "#e2e8f0"
typography:
  display:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.1
  headline:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  compact: "6px"
  control: "8px"
  surface: "12px"
  feature: "16px"
  pill: "9999px"
spacing:
  hairline: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.performance-blue}"
    textColor: "{colors.chalk-white}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.chalk-white}"
    textColor: "{colors.secondary-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.chalk-white}"
    textColor: "{colors.deep-training-slate}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.chalk-white}"
    textColor: "{colors.deep-training-slate}"
    rounded: "{rounded.surface}"
    padding: "16px"
---

# Design System: Gymmie

## Overview

**Creative North Star: "The Polished Training Instrument"**

Gymmie should feel like a precise training tool made worth touching: focused, efficient, and trustworthy, but visibly crafted. Its sophistication comes from controlled blue-to-indigo gradients, crisp contrast, ambient depth, and responsive tactility—not ornament for its own sake.

Calm describes the hierarchy, not a flat aesthetic. Primary workout moments may carry luminous gradient energy; supporting surfaces stay disciplined so that energy remains meaningful. The interface must still scan in seconds, work one-handed between sets, and present performance data without hype or false precision.

**Key Characteristics:**

- Evidence-first hierarchy with one clear primary action.
- Polished blue-to-indigo energy reserved for meaningful emphasis.
- Touch-first density that remains legible during movement.
- Tonal light/dark surfaces with restrained ambient depth.
- Honest, accessible status communication beyond color alone.

## Colors

The palette pairs athletic blue-indigo energy with disciplined slate structure and a small amber brand spark.

### Primary

- **Performance Blue:** Default interactive voice for primary actions, active controls, links, focus, and selected states.
- **Momentum Indigo:** Gradient partner that gives high-value workout actions and brand moments dimensional energy.

### Secondary

- **Kettlebell Amber:** Warm brand accent from the icon; use sparingly for identity, highlights, and genuine warning context.

### Tertiary

- **Progress Emerald:** Positive status, successful completion, and favorable performance movement.
- **Effort Red:** Destructive actions, failures, and negative movement; never decorative urgency.

### Neutral

- **Deep Training Slate:** Dark canvas and strongest light-theme text.
- **Raised Training Slate:** Dark-mode cards, navigation, and secondary surfaces.
- **Elevated Training Slate:** Dark-mode borders, elevated controls, and hover states.
- **Chalk White:** Primary light surface and text on saturated actions.
- **Cool Canvas:** Quiet light-theme page and supporting surface.
- **Secondary Ink:** Explanatory copy and secondary labels.
- **Muted Ink:** Metadata and low-emphasis labels that must remain readable.
- **Boundary Gray:** Light-theme borders and dividers.

**The Gradient Discipline Rule.** Use blue-to-indigo gradients for primary workout momentum, selected calendar emphasis, and brand moments; never wash every card or control in gradient.

**The Semantic Color Rule.** Emerald and red communicate real outcomes or risk. They do not replace the blue interaction hierarchy.

**The Theme Parity Rule.** Every role must remain distinct in light and dark modes through tone, border, and text—not shadow alone.

## Typography

**Display Font:** System sans stack
**Body Font:** System sans stack

**Character:** Direct, familiar, and highly legible. Weight and spacing create confidence; typography never competes with workout data or asks for attention through novelty.

### Hierarchy

- **Display** (700, 30px, 1.1): Page greeting and rare top-level anchors; scales down on compact mobile layouts.
- **Headline** (700, 20px, 1.2): Primary card or feature titles.
- **Title** (600, 18px, 1.2): Section and modal headings.
- **Body** (400, 16px, 1.65): Instructions, descriptions, and readable content.
- **Label** (600, 14px, 1.25): Controls, buttons, compact stats, and navigation.
- **Micro label** (600, 11–12px, tracked when uppercase): Dates, metadata, and short category cues only.

**The System Type Rule.** The implementation currently resolves to the system stack. Do not design as though configured Inter or Archivo faces are present unless real font loading ships.

## Layout

Gymmie is mobile-first. Core controls start at a 44px touch target, frequently 48px for workout actions. Compact screens use single-column flow, short labels, safe-area-aware bottom navigation, and bottom-sheet dialogs; wider screens progressively introduce columns, larger padding, horizontal actions, and centered dialogs.

Primary pages sit inside a centered 1280px maximum container with 16px mobile gutters that grow at standard breakpoints. The working rhythm favors 4px and 8px increments: 8–12px inside compact control groups, 16–24px inside surfaces, and 24–32px between major regions. Data-dense areas stay compact without reducing touch size.

**The Gym-Floor Rule.** Mobile is the operational baseline, not a collapsed desktop layout; the next action and current state must remain reachable and obvious one-handed.

## Elevation & Depth

Depth is a hybrid of tonal layering, thin borders, and ambient shadow. Light mode uses soft lift to separate important surfaces; dark mode relies more heavily on slate tone and borders, with shadows reduced or removed. Gradients add energy to selected moments but do not substitute for hierarchy.

### Shadow Vocabulary

- **Resting lift** (`0 1px 2px rgba(0, 0, 0, 0.05)`): Buttons, compact cards, and lightweight navigation.
- **Feature lift** (`0 4px 6px -1px rgba(0, 0, 0, 0.10), 0 2px 4px -1px rgba(0, 0, 0, 0.06)`): Workout summaries and feature cards.
- **Responsive lift** (`0 10px 25px -3px rgba(0, 0, 0, 0.10), 0 4px 6px -2px rgba(0, 0, 0, 0.05)`): Hovered or intentionally emphasized surfaces.
- **Overlay lift** (`0 25px 50px -12px rgba(0, 0, 0, 0.25)`): Dialogs and mobile sheets above a dimmed backdrop.
- **Bottom-nav lift** (`0 -8px 24px rgba(15, 23, 42, 0.08)`): Upward separation from scrolling content.

**The Light Carries Lift Rule.** Shadows are ambient separation in light mode. In dark mode, prefer tonal contrast and borders so surfaces do not glow or muddy together.

## Shapes

Controls use gently curved 8px corners. Cards and major surfaces use 12–16px corners. Compact calendar cells can tighten to 6px on mobile. Pills are reserved for badges, counts, and true segmented status—not used as a universal component silhouette.

Mobile sheets square off their bottom edge and round the top; desktop dialogs become evenly rounded. Thin borders keep white and slate surfaces crisp, while the rounded-square kettlebell icon supplies the strongest brand silhouette.

**The Familiar Precision Rule.** Shape should feel touchable and polished without becoming bubbly; reserve the largest radii for feature surfaces and modal sheets.

## Components

Components feel tactile and confident: obvious state, short travel, and fast feedback.

### Buttons

- **Shape:** Gently curved control corners; primary workout actions may use the larger feature radius.
- **Primary:** Solid Performance Blue for routine confirmation. Blue-to-indigo or blue tonal gradients mark high-momentum actions such as starting, saving, or completing a workout.
- **Hover / Focus / Active:** Darken or deepen the gradient, add modest lift, show a visible blue focus ring, and allow a subtle press scale when motion is permitted.
- **Secondary:** White or tonal slate surface, visible boundary, neutral text, and no competing gradient.
- **Destructive:** Solid or softly tinted red, always paired with explicit copy.

### Chips and Badges

- **Style:** Compact, bordered, and semantically tinted. Badges may be pill-shaped because they label state rather than invite primary action.
- **State:** Selected filters use strong blue contrast; unselected filters remain neutral with a clear hover/focus response.

### Cards and Containers

- **Corner Style:** 12–16px for feature surfaces; 8px for compact groups.
- **Background:** Chalk or cool neutral in light mode; layered slate in dark mode.
- **Shadow Strategy:** Resting or feature lift in light mode, tonal separation in dark mode.
- **Border:** Subtle but present when neighboring tones are close.
- **Internal Padding:** Usually 16–24px; compact stats may use 8–12px.

### Inputs and Fields

- **Style:** 44px minimum height, 8px corners, neutral surface, visible border, and generous horizontal padding.
- **Focus:** Blue border or ring with no layout shift.
- **Error / Disabled:** Explicit text plus semantic color; disabled state lowers contrast and changes cursor without hiding the value.

### Navigation

Desktop navigation is a restrained horizontal row. Mobile navigation is a fixed, safe-area-aware bottom bar with five evenly sized text destinations, a translucent slate/white surface, and a soft upward shadow in light mode. Active and hover states use blue without turning the entire shell into a saturated band.

### Rolling Calendar Cell

The calendar is a signature compact instrument. Workout days gain border and hover lift; today uses a faint blue-indigo gradient, inset definition, and blue date text. Intensity dots and counts supplement—never replace—the date and accessible state.

**The One Primary Action Rule.** A surface may have many controls, but only one action should carry the strongest gradient, color, and lift at a time.

## Do's and Don'ts

### Do:

- **Do** preserve deliberate blue-to-indigo gradients on high-momentum workout and calendar moments.
- **Do** keep primary actions reachable at 44–48px on mobile.
- **Do** use slate tone, borders, and restrained shadow together to express depth.
- **Do** present progress with text summaries, comparable units, and accessible labels.
- **Do** keep status colors semantic and pair them with words, icons, or structure.

### Don't:

- **Don't** flatten the product into a purely austere console; its polished gradients and tactile depth are part of the identity.
- **Don't** spread gradients across every card, chip, chart series, or navigation item.
- **Don't** introduce neon athletic spectacle, aggressive motion, or social-fitness pressure.
- **Don't** nest decorative cards or inflate metrics into marketing-style hero blocks.
- **Don't** rely on color, shadow, hover, or animation as the only state signal.
