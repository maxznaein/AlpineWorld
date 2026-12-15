# AlpineWorld 2.1 · Winter Atlas

A downhill skiing and snowboarding game for modern browsers with WebGL 2. This copy is self-contained. No sign-in, app install or download is needed during offline play.

## Play
In the release ZIP, extract the archive and open **AlpineWorld.html** in a desktop browser. The html file contains the game, fonts, music-free sound synthesis, textures and all six mountain views. On iPad, use the hosted link when available. The Files preview on iOS may not run scripts.

If you already have Python 3 on your device, you can also run `python3 AlpineWorld.zip` from the folder containing the ZIP. Open `http://127.0.0.1:8765` on that same device while Python is running. If your ZIP has another name, use that filename in the command. The optional launcher serves only the game on this device.

- Choose **Skis** or **Snowboard**. Each has its own rider colours.
- Open **Piste map** to change mountains, runs or modes. No locks or levels.
- Drag on the snow or hold the left and right controls. Slide between them without lifting your thumb. A keyboard also works. Use A and D to turn, W to tuck, S to brake, Space to jump, C to switch cameras, R to restart and Esc to pause.
- Time trials add two seconds for each missed gate. Free ride removes flags. Moguls adds staggered bumps and smooth escape lines. Snow park scores air and rotations. Hold a turn after takeoff and release to line up with the landing.
- **Rider** lets you rotate the athlete and change six items. The appearance does not affect performance.
- Preferences and records use local storage when the browser allows it. They are separate from the project source.

**Story** opens the six-chapter Winter Atlas with saved progress. Choose either sport and start with a free ride at Vento. The piste map stays unlocked.

The standalone game runs solo. For a two-rider local race and shared Studio use `npm run rooms` with Node 24. See [HANDOFF.md](HANDOFF.md) for setup, test coverage and private hosting requirements. [CLAUDE.md](CLAUDE.md) assigns parallel work.

## Continue in another AI
Upload the whole ZIP and ask the assistant to read **HANDOFF.md**. It contains the project goals, current status and file guide. If the chat cannot accept a ZIP, extract it and upload the handoff, editable source and assets to a project with file support. Keep a copy of the most recent ZIP locally before switching assistants.

## Develop
From the extracted directory, use Node 24 and npm.

```sh
npm ci
npm test
npm run build
```

Open the rebuilt `build/AlpineWorld.html`. If preferred, `npm start` runs an optional local Python launcher. Git checkouts contain source only. The release ZIP's top-level HTML is a playable snapshot. Rebuild from the modules for new changes. Run `python3 tools/package.py path/to/AlpineWorld.zip` to generate a fresh archive after building.

## Credits
All routes, resort names in their game context, snow reports and maps are designed for play. Do not use them to navigate a real mountain. The original skyline rendering uses elevation samples from [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/). The camera locations, slopes, snow cover, lighting, shading and atmosphere are artistically modified.

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.

Third-party notices for Three.js, Lucide and fflate appear under `public`. Manrope and Barlow font licenses are in `public/fonts`. The source art tools are included. The raw DEM cache, node_modules and any personal workspace content are omitted. Ordinary builds use only the finished local assets.
