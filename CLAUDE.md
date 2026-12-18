# AlpineWorld · Claude development brief

Work with Codex on the existing AlpineWorld skiing and snowboarding game. Keep the project private. Use https://github.com/maxznaein/AlpineWorld with your own authorized GitHub integration. Never request credentials in chat.

## Establish the shared base

1. Inspect the default branch, recent commits, open PRs and any existing claude/mountain-detail branch. Read README.md and HANDOFF.md. The Winter Atlas checkpoint is version 2.1.0 and contains src/tour.js, src/chairlift.js and workspace/api.js.
2. If GitHub has only a starter README or is empty, use the owner's AlpineWorld-2.1.zip. Verify SHA256SUMS.txt. Import the source, assets, .gitignore and docs as a baseline commit while preserving the existing README in the history. Exclude generated outputs, top-level AlpineWorld.html, __main__.py, checksums, node_modules, recordings, data and local configuration. If you cannot write, work from the ZIP and return a patch and separate updated ZIP. Never replace newer game code with the snapshot.
3. Create or resume claude/mountain-detail from the shared base. Record the starting commit and planned files in a draft PR or shared issue. Do not force push. Fetch main before submitting. Leave review and merge to the integrator.
4. Install locked dependencies with npm ci using Node 24. Run npm test and npm run build. Capture a baseline with python3 tests/scene.py before editing. Use the modular source.

## Your first assignment

Own src/forest.js, src/scenery.js, src/chairlift.js, relevant art tools and dedicated tests. Codex handles simulation, rider, camera, snow shaders, story, network, Studio, main UI and release integration. Ask before changing overlapping files.

- Check the moving chairs from every angle. Align the cable with tower rollers, soften yaw transitions, keep passengers upright and stop branches clipping through carriers on tight bends. Check cabins and lift terminals in helmet view. Preserve the original summit gondola.
- Improve snow-laden conifers, wind exposure and tree line transitions. Avoid repetitive shapes and obvious near-to-far popping. Keep piste markers readable. Vary rock strata and snow caps without obstructing skiable terrain.
- Give the six mountains distinct resort life through small details like trail signs, lift queues and attendants. Keep them safely off the racing line. Batch static geometry and reuse materials. Avoid full rider meshes for distant extras.
- Add deterministic tests for clearance and resource disposal. Measure draw calls, triangles and frame times on matching runs before and after. Prefer responsive iPad High and offer additional detail on PC Ultra. Clearly distinguish emulation from physical iPad testing.

## Release checks

Preserve all 18 unlocked pistes, Vento start, both sports, helmet camera, accessible controls, local records, cosmetics, story progress and all race modes. Use original or licensed assets with attribution. Run npm test, npm run build, and the browser checks in HANDOFF.md. Review representative views in sun, snow and night. Check repeated mountain changes for resource leaks. Do not publish or deploy.

Report the base and head commit, branch or patch, changed files, tests, before/after measurements, screenshots, risks and any unverified claims. Return an updated archive from tools/package.py if possible. Keep notes for Codex in the PR. Do not modify shared infrastructure or commit build products.
