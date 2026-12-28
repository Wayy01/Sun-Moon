# Sun & Moon

A two-player platform adventure for desktop and mobile browsers. Change the time of day, cross floating islands and meet at the same glowing door. The game opens directly on the last selected level.

## Play together

1. Open the game and select **Invite**. The person who opens the room plays Sun.
2. Use **Copy link**, the phone share sheet, or the QR code. Keep the host tab open. The second player opens the link and taps **Join as Moon**. Opening a link by itself does not reserve a spot.
3. Jump onto solid bridges. The dashed ones materialize when your partner changes the phase. Stand on grass before a switch if you want to avoid a fall.
4. Both players must reach the door. The three stars on each level are optional. They unlock outfits in the wardrobe.

| Player | Move | Jump | Phase |
| --- | --- | --- | --- |
| Sun | A / D | W | S calls day |
| Moon | ← / → | ↑ | ↓ calls night |

Keep the link private. If Moon is already connected in another browser, the new browser can select **Play here instead** to transfer control and disconnect the old tab. The host keeps the level and progress. Reloading a joined guest tab reconnects automatically. Keep Sun’s tab open, since reloading it restarts the level.

Walking into your partner stops you side by side. Jump over each other to switch places.

Both keyboard layouts work for your own character online. On one shared keyboard, each layout controls its respective character. **R** restarts the level, **Esc** pauses, **F** toggles full screen, **M** toggles sound and **H** opens help.

On a phone, use the left thumb for movement and the right thumb for jumping or changing phase. Hold jump for more height. Landscape shows the full level. Portrait follows your character, with an overview button at the top right. When playing locally on a phone, tap the hero name between the controls to swap characters. Invite a second device for simultaneous play.

## Start locally

Use Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

Open [localhost on port 5274](http://localhost:5274). Local development uses an in-memory relay. For a second phone or computer on the same network, open the **Network** address printed by Vite. An invite from localhost uses the first network address available. On machines with several network adapters, open the desired network address before inviting. Both players need to be able to reach the server.

```sh
npm run build
npm run preview
```

The production preview uses [port 4274](http://localhost:4274). By default it uses the same direct connections as the deployed game. For an offline LAN preview, run `VITE_ROOM_TRANSPORT=relay npm run build` before `npm run preview`.

## Deploy on Vercel

1. Import this repository as a Vite project. Use the repository root, build command `npm run build` and output directory `dist`.
2. Open the production HTTPS site and choose **Invite**. Share the link with someone who can access that deployment. Have them tap **Join as Moon**.
3. Check that both devices show **In room**, then call night from Moon and day from Sun.

**The default production build needs no Redis or server credentials.** The host and guest find each other through PeerJS Cloud and play over a WebRTC data channel. Both devices need WebRTC and access to PeerJS signaling. Network addresses can be visible to the other player. Local single-device play does not load PeerJS.

### Optional WebSocket relay

For networks that block WebRTC, set the server-only environment variable `REDIS_URL` to a managed Redis connection string supporting TCP, Pub/Sub and Lua. Enable Fluid compute and deploy the repository including [the relay endpoint](api/room.ts). The variable must be present at build time and runtime. Rebuild after adding or removing it. The browser receives only a flag selecting the relay. Keep the database close to the function region in [vercel.json](vercel.json).

This mode uses Redis to coordinate WebSockets across function instances. A single-process development server can also relay locally without Redis. Leave `VITE_ROOM_TRANSPORT` unset on Vercel so a build without shared storage uses direct connections.

## Campaign and saves

| World | Levels | New ability |
| --- | --- | --- |
| Sunlit Vale | 1–5 | Switch between day and night |
| Amber Ruins | 6–10 | Hold jump while falling to glide |
| Starfall Peaks | 11–15 | Release jump and press it again in the air for a double jump |

Colored seals need the matching hero. Push a crate onto a square seal to hold it. Beacons are team checkpoints. A fall resets both players, crates and gate puzzles, and keeps the stars collected during that attempt.

Best times, highest star counts, unlocked levels, equipped outfits and sound preferences are saved in local storage per browser. The host chooses the next level. Each player earns progress for completed levels on their own device. Outfits unlock at 3, 9, 18, 30 and 45 total stars.

## Implementation

- TypeScript and Canvas 2D with cached, painted scenery, animated characters and a 120 Hz fixed-step simulation. Jump buffering, coyote time, variable jump height and collision handling are in [simulation.ts](src/game/simulation.ts).
- [WebRTC](src/game/direct.ts) or the [WebSocket relay](server/relay.ts) carries game messages. Sun runs the authoritative simulation. Moon simulates movement locally and replays inputs that Sun has not acknowledged. Both browsers smooth small visual corrections.
- [Campaign data](src/levels/index.ts), [hero artwork](src/art/characters.ts) and [background art and prompts](docs/ART.md). The instrumental theme and jump, shift and star effects are original Sound generations, encoded as MP3. Audio begins on the first interaction.

## Verification

```sh
npm test
npx playwright install --with-deps chromium
npm run test:e2e
```

The simulation suite plays all 15 levels using inputs alone, collects every star and exercises checkpoint respawns. The relay suite checks room capacity, messages and reconnects. To include its cross-instance tests, set `TEST_REDIS_URL` to a disposable Redis database. Set `REDIS_URL` in the test runner environment to also exercise Redis during browser tests.

Playwright builds the app, starts its own preview on port 4286 and exercises separate browser contexts, invite previews, device transfers, touch controls, rotation, pause, reconnect, level completion and rewards. The default run uses live PeerJS signaling. Use `VITE_ROOM_TRANSPORT=relay npm run test:e2e` to run against the local relay without internet access.
