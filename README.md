# Holo

Holo is a browser-based call in which each person appears to the other as a live 3D avatar instead
of a video feed. Each browser tracks its user's face and body with MediaPipe and sends only the
movement data over WebRTC. The other browser uses it to animate a VRM avatar, while the voice
travels on the same connection.

Camera video never leaves your device, and no movement data or audio is stored.

## Status

Holo is in early development. Phase 2's tasks (a two-browser call, signalling server included) are
built and automated-tested; its gate is awaiting review. Phases, gates and tasks are in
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
npm run test:e2e   # two-browser call; starts both servers itself

# from server/
ruff check .
pytest
```

## Deploying

The server runs on Render and the web app on Vercel. Both can deploy from this GitHub repository.
Each needs the other's address, so the server goes first.

1. **Server.** In Render, create a new Blueprint from this repository and choose the branch to
   deploy. It reads [`render.yaml`](render.yaml). When it asks for `CORS_ORIGINS`, enter
   `http://localhost:5173` for now. Once it is live, `https://<server>.onrender.com/health` should
   show `{"status":"ok"}`.
2. **Web app.** In Vercel, import this repository. Set the root directory to `web`, and add the
   environment variable `VITE_SIGNALLING_URL` with the server's address:
   `https://<server>.onrender.com`, with no slash at the end. It is built into the app, so changing
   it later needs a new deployment.
3. **Branch.** Vercel deploys `main` unless told otherwise. To deploy another branch, change it in
   Project Settings, Environments, Production, Branch Tracking, then deploy again.
4. **Connect them.** In Render, set `CORS_ORIGINS` to the web app's address, such as
   `https://<app>.vercel.app`, with no slash at the end. Without it the browser blocks the app from
   creating rooms.

Good to know:

- Render's free servers sleep after 15 minutes without traffic and take about a minute to wake.
  Rooms are kept in memory, so they are lost when the server sleeps or restarts.
- There is no TURN relay yet, so two people on strict networks, such as some mobile data
  connections, may not be able to connect.

## Repository layout

| Path              | Contents                                                |
| ----------------- | ------------------------------------------------------- |
| `web/`            | Frontend app                                            |
| `server/`         | Signalling server (added in phase 2)                    |
| `docs/`           | Design summary and protocol                             |
| `CLAUDE.md`       | Project guidelines and rules                            |
| `ROADMAP.md`      | Phases and tasks                                        |
