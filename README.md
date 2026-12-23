# QER3A TAG · القرعة

The Moroccan street chase game, online. Hold the bottle: catch someone. Don't hold it when the timer hits zero.

## Install and run
Requires **Node.js 22.13 or newer**.

    npm install
    cp .env.example .env     # optional
    npm start                # http://localhost:3000
    npm run dev              # restarts on server changes

**Play on phones on the same Wi-Fi:** find your computer's local IP (e.g. 192.168.1.20) and open `http://192.168.1.20:3000` on each phone. Allow Node through the firewall if asked. The Invite button shares a link to whatever address you opened.

## How to play
- Phone: left joystick (small push = walk, full push = run), right button = sprint.
- Computer: WASD / ZQSD / arrows, Space or Shift = sprint, Esc = pause.
- The bottle passes automatically when the holder gets within 1.5 m, facing the target, with no obstacle between.
- After a transfer: the new holder is stunned 0.7 s, cannot hit for 2 s, and (3+ players) cannot tag back the previous holder for 5 s.
- Everyone except the final holder survives. The "winner" shown is the survivor who held the bottle for the least time, then with the most hits.
- A player who disconnects keeps their seat for 30 s; if they held the bottle it moves at once.
- Quick Match (and Play) joins a public room; it starts 10 s after a second player arrives.

## Project structure
    shared/   rules, maps, bots (used by the server AND by Practice mode)
    server/   app.js (sockets, rate limits) · rooms.js (rooms, game loop) · db.js (SQLite) · index.js
    public/   index.html · css/ · js/ (main, scene, audio)
    test/     rules.test.js · multiplayer.test.js

Tune speed, range, cooldown and stamina in `CFG` at the top of `shared/game.js`.

## Security model
Clients send only a direction and a sprint flag, with a sequence number. The server simulates movement, collisions, hits and bottle ownership. Each server tick grants one input, so flooding does not speed a player up. Replayed sequence numbers are dropped, requests are rate limited and payloads are size capped and validated.

## Database
SQLite, built into Node (it prints an "experimental" warning on Node 22; that is expected). Accounts are **guest accounts**: a random token kept on the device; the server stores only its hash, the name and statistics. There is no email or password login, so clearing browser data loses the statistics. Rounds under 30 s, and cancelled rounds, are not recorded.

## Deployment
You need a host that runs a long-lived Node process with WebSockets (a VPS, Render, Railway, Fly.io...). Static or serverless-only hosting will not work.

Docker:

    docker build -t qer3a .
    docker run -d --restart unless-stopped -p 3000:3000 -v qer3a-data:/app/data qer3a

Without Docker: build command `npm ci --omit=dev`, start command `npm start`. Use HTTPS in production (the host's certificate, or Caddy/Nginx in front; with Nginx forward the `Upgrade` and `Connection` headers). Keep `DB_PATH` on a persistent disk. `/health` is the health check.

Run **one instance only**: rooms live in memory. Scaling out would need sticky sessions and shared room routing.

## Testing
    npm test        # about 1 minute

Automated: room create/join/full, 2, 3 and 12 players, several rooms at once, bottle transfer, speed-hack and replay attempts, disconnect/reconnect, seat expiry, timer and winner, statistics, replay, quick match, rate limiting, 150 ms latency each way, hit rules, map reachability, bot play.

Manual checklist for real devices (not yet done):
1. Android Chrome and iPhone Safari: joystick and sprint together, portrait and landscape.
2. Sound and vibration (the iPhone silent switch may mute web audio; iPhone has no web vibration).
3. Switch to another app for 10 s and come back.
4. Play on mobile data against a deployed server.
5. Frame rate on an older phone with 12 players.

## Known limits
- Not yet tried on physical phones or deployed to a public server.
- Graphics are deliberately simple low-poly shapes made in code, with procedural animation. No imported character models.
- Sounds and music are synthesised, not recordings.
- Practice needs no multiplayer connection, but the page must first load from your server (no offline install).
