# Sun & Moon

A two-player platform adventure for desktop and mobile browsers. Change the time of day, cross floating islands and meet at the same glowing door. The game opens directly on the last selected level.

## Play together

1. Open the game and select **Invite**. The person who opens the room plays Sun.
2. Use **Copy link**, the phone share sheet, or the QR code. Keep the host tab open. The second player takes Moon automatically. The room accepts one person per character.
3. Jump onto solid bridges. The dashed ones materialize when your partner changes the phase. Stand on grass before a switch if you want to avoid a fall.
4. Both players must reach the door. The three stars on each level are optional. They unlock outfits in the wardrobe.

| Player | Move | Jump | Phase |
| --- | --- | --- | --- |
| Sun | A / D | W | S calls day |
| Moon | ← / → | ↑ | ↓ calls night |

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

The production preview uses [port 4274](http://localhost:4274). Both Vite commands include the WebSocket relay. A static file host can only run local play.

## Deploy on Vercel

1. Import this repository as a Vite project, using its root as the project directory. Keep the default build command `npm run build` and output directory `dist`. Enable Fluid compute.
2. Connect a managed Redis database supporting TCP, Pub/Sub and Lua using the Storage marketplace, or supply the connection string as the server-only environment variable `REDIS_URL`. Use the provider's `rediss://` TLS URL. Set it separately in each environment that should support online play. Keep the database close to the relay. The included [configuration](vercel.json) uses Frankfurt (`fra1`).
3. Deploy the **whole repo**, including [the room endpoint](api/room.ts). If you added the variable after deployment, redeploy. Both players must be able to access the same deployment, including any deployment protection.
4. Open the HTTPS production URL, press **Invite** and open the copied link in a second browser. Check that the room indicator turns green, then call night from the second device and day from the first.

**Redis is needed for reliable online play on Vercel.** Each WebSocket can land on a different function instance. Without Redis, only players on the same process can find one another. The Redis relay uses short-lived seat leases and ephemeral messages. It does not store progression or credentials in browser assets. See [Vercel's WebSocket deployment guide](https://vercel.com/docs/functions/websockets) for the connection lifecycle, regional limits and shared state guidance.

The host keeps the game state. The clients renew the connection before the configured five-minute function limit and reconnect after interruptions. A disconnect pauses both characters. Reopening the invitation in the second browser rejoins the current game while Sun remains online. Reloading the host restarts the selected level. Keep invitation links private. Anyone with a link can take an empty seat.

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
- WebSockets through [relay.ts](server/relay.ts). Sun runs the authoritative simulation. Moon simulates movement locally and replays inputs that Sun has not acknowledged. Both browsers smooth small visual corrections.
- [Campaign data](src/levels/index.ts), [hero artwork](src/art/characters.ts) and [background art and prompts](docs/ART.md). The instrumental theme and jump, shift and star effects are original Sound generations, encoded as MP3. Audio begins on the first interaction.

## Verification

```sh
npm test
npx playwright install --with-deps chromium
npm run test:e2e
```

The simulation suite plays all 15 levels using inputs alone, collects every star and exercises checkpoint respawns. The relay suite checks room capacity, messages and reconnects. To include its cross-instance test, set `TEST_REDIS_URL` to a disposable Redis database. Set `REDIS_URL` in the test runner environment to also exercise Redis during browser tests.

Playwright builds the app, starts its own preview on port 4286 and exercises two separate browser contexts, touch controls, rotation, pause, reconnect, level completion and rewards.
