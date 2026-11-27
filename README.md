# Strider landing page

A full scroll landing page for Strider S-04, a fictional eight-legged survey robot. A single 3D stage is pinned behind the whole page; the same robot keeps walking the floor plan, drawing the as-built behind it, while every section scrolls over it. Hover the robot and it turns to face you; click it and it hops and fires a scan ring.

Built with Next.js, Tailwind 4, three.js, Framer Motion and GSAP, with OriginKit's Rolling Letters, Text Colour Sweep, Scan Grid Button and Label Slide Button.

```bash
pnpm install
pnpm dev   # http://localhost:3000
```

## Files

- `src/strider-landing/Section.tsx`: the layout, walk loop, camera rig, tour, readouts and callouts
- `src/strider-landing/strider.ts`: the robot (gait, IK, X-ray, explode) and the stage (floor shader, lights, scan ring, LiDAR sweep)
- `src/strider-landing/plan.ts`: the floor plan, the route, and the painters for the floor textures
- `src/strider-landing/landing.css`: styles
- `src/strider-landing/components/`: the OriginKit components
- `src/strider-landing/fonts/`: Geist Mono and Silkscreen from Google Fonts; Switzer is linked from Fontshare in `src/app/layout.tsx`

With reduced motion on, the robot stands still and the full as-built drawing shows.
