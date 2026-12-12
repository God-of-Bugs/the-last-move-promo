# The Last Move — Promo Page

Scroll-driven WebGL promo page for **The Last Move**, a third-person detective
stealth thriller by **Mayank Kumar** (in development).

Detective Aarav investigates an impossible robbery at the National Reserve —
02:17 AM, an 11-second blackout, and nothing was taken. Mastermind: ZERO.

- Wishlist / follow: https://voxelsmith.itch.io/ (coming soon)
- LinkedIn: https://www.linkedin.com/in/mayank-kumar-125222384/
- GitHub: https://github.com/God-of-Bugs

Built with React, Three.js / React Three Fiber, GSAP ScrollTrigger, Lenis and
GLSL post-processing. Art is procedural; sound is generated with Web Audio.

## Develop

```bash
npm install
npm run dev     # poster textures decode automatically (predev)
npm run build   # production build into dist/ (prebuild decodes posters)
```

Poster textures live in `posters/` as base64 text and are restored into
`public/textures/` by `scripts/decode-posters.mjs` before dev/build.
