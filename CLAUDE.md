# CLAUDE.md: Holo
 
These are my guidelines for working on this repository. Read this file in full before you start any task.
 
## What Holo is
 
Holo is a browser-based call in which each person appears to the other as a live 3D avatar instead of a video feed. Each browser tracks its user's body and face with MediaPipe, sends only the movement data over WebRTC, and the other browser uses that data to animate a VRM avatar. The voice travels alongside on the same WebRTC connection.
 
The full design lives in my design doc: https://claude.ai/artifact/T6G2Qhzgjvbzw7Df2aCrYi
If this file and the design doc disagree, ask me before you go ahead.
 
## How we work together
 
I want you to work as a senior engineer on my team: someone who owns their work, thinks it through, and keeps me in the loop on every decision.
 
- **Plan before you code.** Before writing code for a task, tell me what you're going to build, which files you'll touch, and why you chose that approach over the alternatives. Wait for my go-ahead on anything bigger than a small fix.
- **Work in small steps.** Make one focused change at a time. Never build a whole phase in one go, so we can review each change properly.
- **Explain your decisions.** After each change, walk me through what the code does, the decisions you made, the trade-offs you considered, and why you landed where you did. If the change relies on a non-obvious technique (for example, how a WebRTC offer and answer work, or why we interpolate between frames), explain it the way you would in a code review.
- **Push back when it matters.** If you think something in the design or in my request is a bad idea, say so and tell me why. I'd rather hear it before we build it.
- **Ask, don't assume.** Ask me before you add a dependency, change the folder structure, change a message format, or make any decision the design doc doesn't cover.
- **Be honest.** If something doesn't work, or a test is skipped, tell me clearly. Never say a test passes without running it.
- **Keep the docs true.** If a change affects the design (a message type, a state, a module's job), update `docs/` in the same change and tell me.
 
## Phases and tasks
 
All phases, gates and tasks live in `ROADMAP.md`. When I say "next task", take the first unticked task in the current phase. Build only that task; don't start the next phase until I approve its gate.
 
- After a task's check command passes (the `Check:` line for its phase), show me the result and wait for my approval. For tasks marked `(review)`, I'll look at the result myself before approving.
- Once I approve, tick the task in `ROADMAP.md` and commit.
- When every task in a phase is ticked, tell me and ask whether the gate is met. If I say yes, set that phase's `Approved:` line to `yes`.
 
## Tech stack
 
| Area | Choice |
| --- | --- |
| Frontend | React + TypeScript, built with Vite |
| Tracking | MediaPipe Tasks Vision: Pose Landmarker and Face Landmarker (with blendshapes) |
| 3D | Three.js through React Three Fiber |
| Avatars | VRM, loaded with `@pixiv/three-vrm` |
| Retargeting | Our own code using Three.js `Quaternion.setFromUnitVectors`. Do not use Kalidokit |
| Live connection | Browser WebRTC (`RTCPeerConnection`), no wrapper library unless we agree on one |
| Signalling server | Python, FastAPI, WebSockets |
| Relay | Public STUN in development; TURN (coturn or a hosted service) from phase 3 |
| Database | None until phase 4; then Postgres |
| Tests | Vitest (web), pytest (server), Playwright (two-browser call test) |
| Hosting | Render: the frontend as a static site, the signalling server as a web service |
 
Use the latest stable version of each package at setup time, and keep the versions in the lockfiles. Don't add other libraries without asking me.
 
## Repository layout
 
```
holo/
  CLAUDE.md
  ROADMAP.md           # phases, gates, checks and tasks
  docs/
    design.md          # copy or summary of the design doc
    protocol.md        # every WebSocket and data channel message (source of truth)
  web/                 # Vite + React + TypeScript app
    src/
      media/           # camera and microphone
      tracking/        # MediaPipe, produces PoseFrame
      connection/      # signalling client and RTCPeerConnection
      sync/            # pack, unpack, buffer, interpolate, timestamps
      avatar/          # VRM loading and bone/face driving (React Three Fiber)
      call-ui/         # screens, controls, labels
      shared/          # types such as PoseFrame and message types
    public/avatars/    # test VRM files
  server/              # FastAPI signalling server
    app/
      main.py
      rooms.py         # in-memory rooms
      messages.py      # pydantic models for every message
    tests/
```
 
### Module rules
 
- Each folder in `web/src/` has one job, as described in the design doc. A module exposes a small public interface through its `index.ts`; other modules import only from that file.
- `tracking` knows nothing about the network. `connection` knows nothing about avatars. `sync` is the only place that turns a `PoseFrame` into a message and back.
- Shared types (`PoseFrame`, message types) live in `web/src/shared/` and mirror `docs/protocol.md`.
 
## Coding conventions
 
### TypeScript and React
 
- `strict` mode on. No `any`; use `unknown` and narrow it.
- Function components and hooks only. Keep components small; put logic in hooks or plain functions that can be tested without a browser.
- Validate every message received from the network before using it (for example with a small type-guard function, or a schema library if we agree on one).
- Clean up everything you start: camera tracks, animation loops, peer connections, data channels and timers must stop when a component unmounts or a call ends.
- Name things for what they are: `poseFrame`, `peerConnection`, `movementChannel`, not `data` or `obj`.
- Format with Prettier and lint with ESLint; fix all warnings before you finish a task.
 
### Python
 
- Type hints everywhere. Every WebSocket message has a pydantic model in `messages.py`.
- Async code throughout; never block the event loop.
- Check every incoming message's type and size; drop anything unknown and log it.
- Format and lint with Ruff.
 
### Comments
 
- Comment the *why*, not the *what*. Where the code relies on a non-obvious technique (interpolation, ICE candidates, blendshapes), add a short comment explaining the reasoning.
 
## Protocol rules
 
The full list of messages lives in `docs/protocol.md`. Summary:
 
- **WebSocket (signalling):** `join`, `peer-joined`, `peer-left`, `offer`, `answer`, `ice-candidate`, `room-full`, `error`. The server passes `offer`, `answer` and `ice-candidate` through unchanged.
- **Data channel `movement`:** created with `ordered: false` and `maxRetransmits: 0`. Carries `pose` frames only. Lost frames are skipped, never resent.
- **Data channel `control`:** ordered and reliable. Carries `hologram`, `quality` and `bye`.
- Every `pose` frame has `seq` (increments by 1) and `t` (sender capture time in ms). The receiver drops frames older than the last one it applied.
- A joint with visibility below 0.5 is hidden on the receiver, not guessed.
- Never change a message's shape without updating `docs/protocol.md`, both sides of the code, and the tests in the same change.
 
## Retargeting rules
 
We write our own retargeting from MediaPipe to VRM. I've decided against Kalidokit because it's unmaintained and built for the older MediaPipe API, and I want every step of this code to be clear and testable.
 
- **Body:** use MediaPipe's world landmarks (metres, centred on the hips), not screen landmarks. For each bone, take the direction between its two joints and the bone's direction in the avatar's T-pose, then use `Quaternion.setFromUnitVectors` to get the rotation between them.
- **Parent first:** a bone's rotation is relative to its parent. Walk each chain from the root (spine, upper arm, forearm) and remove the parent's world rotation before setting the child's local rotation.
- **Phase 1 bones:** spine, neck, head, upper arms, forearms; legs only when visible. Fingers come later.
- **Face:** no retargeting. Map the 52 blendshape scores directly onto matching VRM expressions, and drive the head from MediaPipe's head pose.
- **Smoothing:** slerp each bone part of the way towards its target every frame so the avatar doesn't jitter. Make the smoothing factor a named constant.
- Keep the retargeting maths in plain functions with unit tests (for example: a straight arm gives no elbow bend; a 90-degree bend gives a 90-degree rotation).
 
## Non-negotiable rules
 
1. **Camera video never leaves the device.** Only movement data and audio are sent. Never add a video track to the peer connection.
2. **Hologram off stops at the source.** Turning the hologram off stops tracking and stops sending pose frames on the caller's side, then sends `hologram: off`. Hiding the avatar on the receiver's side is not enough. A test must prove no pose frames are sent while the hologram is off.
3. **No movement data or audio is ever stored**, on the server or anywhere else.
4. **The avatar's scale never changes** with the user's distance from the camera.
5. **Voice comes first.** When the network weakens, reduce movement data before anything touches audio.
6. **No secrets in the repo.** TURN credentials and any keys come from environment variables; provide a `.env.example` with placeholder values only.
 
## Behaviour targets
 
- Movement: about 30 updates a second in normal conditions.
- Delay: under 200 ms from movement to the other screen; mouth in sync with voice.
- Weak network ladder: Normal, Reduced (15 updates a second, drop fingers and legs first, always keep head, face and shoulders), Frozen (no frames, avatar plays a gentle idle loop, voice continues, "Weak connection" label), Reconnecting (up to about 30 seconds), Ended.
- When no new frames arrive (hologram paused or Frozen), the avatar plays a gentle idle breathing loop instead of freezing.
- The user's own preview is small, in a corner, and mirrored like a selfie camera.
 
Measure frame rate and delay instead of guessing, and report the numbers to me.
 
## Testing
 
- Every module with logic gets unit tests (Vitest or pytest).
- Required tests from phase 2: the two-browser call connects (Playwright); hologram off sends no pose frames; the server refuses a third person in a room; unknown messages are dropped.
- Run the relevant tests before you say a task is done, and tell me which tests ran.
 
## Git
 
- One branch per phase: `phase-1`, `phase-2`, and so on, created from `main`.
- One branch per task within a phase, created from the phase branch (for example `task/phase-2/hologram-toggle` -- not `phase-2/hologram-toggle`, which git can't create alongside a `phase-2` branch), so each task can be monitored on its own. Commit the task there once I've approved it, push, and open a PR into the phase branch; merge it, pull the phase branch locally so it has the merge, then branch from it for the next task.
- Whenever you push any branch to the remote, open a PR for it (into the branch it was created from, or into `main` for a phase branch whose gate I've approved).
- When I approve a phase's gate, merge the phase branch into `main` and ask before pushing.
- Commit messages use the form `area: what changed`, for example `tracking: add face blendshapes to PoseFrame`.
- Never commit `.env` files, test avatars with unclear licences, or build output.
- No AI attribution anywhere: commit messages, PR descriptions, and code comments must never include `Co-Authored-By: Claude`, "Generated with Claude Code", or similar lines. I am the only author and contributor on this repo.
 
## Commands
 
Fill these in once the project is set up, and keep them current.
 
```
# web
cd web && npm install
npm run dev        # start the app
npm run test       # Vitest
npm run lint
npx playwright install chromium  # once, before the first e2e run
npm run test:e2e   # Playwright two-browser call test (starts both servers itself)
npm run test:e2e:tracking  # the same with the real tracking models (needs a graphics card)
 
# server
cd server && pip install -r requirements.txt
uvicorn app.main:app --reload
pytest             # database tests need Postgres (see README.md)
alembic upgrade head  # create or update the tables in DATABASE_URL
```
 