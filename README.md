# Holo

Holo is a browser-based call in which each person appears to the other as a live 3D avatar instead
of a video feed. Each browser tracks its user's face and body with MediaPipe and sends only the
movement data over WebRTC. The other browser uses it to animate a VRM avatar, while the voice
travels on the same connection.

Camera video never leaves your device, and no movement data or audio is stored.

## Status

Holo is in early development. Phases 0 to 2 are done and approved, up to a full call between two
browsers. Phase 3 (weak networks and launch) is in progress. Phases, gates and tasks are in
[`ROADMAP.md`](ROADMAP.md).

## How it works

The web app (React, TypeScript, Vite) does the tracking (MediaPipe Tasks Vision) and draws the
avatar (Three.js, React Three Fiber, `@pixiv/three-vrm`). A Python FastAPI server does signalling
only: it puts two people in a room and passes the WebRTC setup messages between them.

- [`docs/design.md`](docs/design.md): design summary
- [`docs/protocol.md`](docs/protocol.md): every WebSocket and data channel message

## Running it

Run each block from the repository root, in its own terminal. The web app needs the signalling
server running too (it calls it to create rooms and to signal a call).

Web app:

```sh
cd web
npm install
npm run dev
```

Signalling server:

```sh
cd server
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Tests and lint

```sh
# from web/
npm run lint
npm run test
npm run test:e2e   # two-browser call with stand-in tracking; starts both servers itself
npm run test:e2e:tracking   # the same with the real tracking models; needs a graphics card

# from server/
ruff check .
pytest
```

## Deploying

Both halves run on Render: the signalling server as a web service and the web app as a static
site. [`render.yaml`](render.yaml) describes them.

1. In Render, create a new Blueprint from this repository and choose the branch to deploy. Later
   pushes to that branch update both services.
2. Check that `https://holo-signalling.onrender.com/health` shows `{"status":"ok"}`, then open
   `https://holo-call.onrender.com`.

If Render gives a service a different address, for example because the name is taken, update
`CORS_ORIGINS` (the web app's address) and `VITE_SIGNALLING_URL` (the server's address) in
`render.yaml` to match. If they are wrong, the browser blocks the app from creating rooms.

Good to know:

- Render's free servers sleep after 15 minutes without traffic and take about a minute to wake.
  Rooms are kept in memory, so they are lost when the server sleeps or restarts.
- Without a TURN relay, two people on strict networks, such as some mobile data connections, may
  not be able to connect.

### TURN relay

When a direct connection is not possible, a call can go through a TURN relay. Voice and movement stay
encrypted, so the relay cannot read them. Any standard TURN service works; for private testing we use
[ExpressTURN](https://www.expressturn.com/)'s free plan.

1. Create an account with the TURN service and find its server address, username and password.
2. In Render, open `holo-signalling` > **Environment** and add the values below. For local use, put
   them in `server/.env`. Never commit them.
   - `TURN_URLS`: the addresses, starting with `turn:`, separated by commas. List UDP and TCP, for
     example `turn:HOST:3478?transport=udp,turn:HOST:3478?transport=tcp`.
   - `TURN_USERNAME` and `TURN_CREDENTIAL`: the username and password.
3. After the server restarts, `/ice-config` should list the `turn:` addresses. If it shows only
   `stun:`, look for a TURN warning in the server's logs.

**Before a wider launch:** `/ice-config` is public, so anyone could copy a fixed login and use up the
relay allowance. The rate limit doesn't stop that, because one request is enough. Use a service that
supports a shared secret (`TURN_SECRET`), which creates logins that expire after 4 hours.

## Repository layout

| Path              | Contents                                                |
| ----------------- | ------------------------------------------------------- |
| `web/`            | Frontend app                                            |
| `server/`         | Signalling server (added in phase 2)                    |
| `docs/`           | Design summary and protocol                             |
| `CLAUDE.md`       | Project guidelines and rules                            |
| `ROADMAP.md`      | Phases and tasks                                        |
