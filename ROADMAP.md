# Holo roadmap
 
This file holds every phase, its gate and its tasks. Keep the format below, so progress stays easy to read:
 
- A phase starts with a line `## Phase <number>: <name>`.
- `Gate:` is the condition I approve before the next phase starts.
- `Approved:` is `no` until I approve the gate, then `yes`.
- `Check:` is the command to run after every task in that phase.
- Tasks are lines `- [ ] <number>. <task>`. Done tasks are `- [x]`.
- A task ending in `(review)` needs my eyes before it's ticked, even when its check passes.
 
## Phase 0: Design and setup
Gate: Design agreed, guideline written, repo ready
Approved: yes
Check: `git status`
 
- [x] 1. Write the design doc.
- [x] 2. Write CLAUDE.md.
- [x] 3. Create `docs/protocol.md` listing every WebSocket and data channel message from the design doc, with example JSON for each.
- [x] 4. Create `docs/design.md` with a summary of the design doc and a link to it.
- [x] 5. Add a root `.gitignore` (node_modules, build output, `.env`, Python caches) and a `README.md` describing Holo and how to run it.
 
## Phase 1: Solo tracking demo
Gate: The avatar follows me smoothly on my PC
Approved: yes
Check: `cd web && npm run lint && npm run test -- --run`
 
- [x] 1. Set up `web/` with Vite, React, TypeScript, ESLint, Prettier and Vitest, with one passing placeholder test.
- [x] 2. `media`: open the webcam and show my camera on screen (for development only).
- [x] 3. `tracking`: run Pose Landmarker on each frame and log the world landmarks.
- [x] 4. `tracking`: add Face Landmarker with blendshapes and head pose; produce one `PoseFrame` type.
- [x] 5. `avatar`: load a test VRM avatar in a React Three Fiber scene. (review)
- [x] 6. `avatar`: drive the avatar's head and face from the `PoseFrame` (head pose and blendshapes mapped to VRM expressions). (review)
- [x] 7. `avatar`: write the retargeting for the spine, neck and arms (see Retargeting rules in CLAUDE.md), add smoothing, and hide joints with low visibility. (review)
- [x] 8. `call-ui`: show the mirrored self-preview in a corner and an on-screen frame-rate counter. (review)
- [x] 9. Measure the frame rate on my PC and write the result in `docs/measurements.md`. (review)
 
## Phase 2: Two-browser call
Gate: A full call works across two different networks
Approved: yes
Check: `cd web && npm run lint && npm run test -- --run && cd ../server && ruff check . && pytest`
 
- [x] 1. Set up `server/` with FastAPI, Ruff and pytest, with a `/health` endpoint and a passing test.
- [x] 2. Server: add `POST /rooms` and `GET /rooms/{code}` with in-memory rooms and random room codes.
- [x] 3. Server: add the `/ws/{code}` WebSocket with `join`, `peer-joined`, `peer-left`, `room-full` and `error`, plus tests (including refusing a third person).
- [x] 4. Server: pass `offer`, `answer` and `ice-candidate` through unchanged; drop unknown messages; add tests.
- [x] 5. Server: add `/ice-config` returning STUN settings from environment variables; add `.env.example`.
- [x] 6. `connection`: signalling client in the web app that joins a room over WebSocket.
- [x] 7. `connection`: create the peer connection, exchange offer, answer and ICE candidates, and add the microphone audio track.
- [x] 8. `connection`: open the `movement` data channel (unordered, no retries) and the `control` channel (reliable).
- [x] 9. `sync`: pack and send pose frames with `seq` and `t`; unpack, validate and drop late frames on the receiver.
- [x] 10. `avatar`: show the other person's avatar from received frames, with the idle loop when frames stop.
- [x] 11. Hologram off and on: stop tracking and sending at the source, send the `hologram` control message, show "Hologram paused"; add the test that no pose frames are sent while off.
- [x] 12. `call-ui`: home, waiting, call and call-ended screens; shareable link; mute and hang up (`bye`).
- [x] 13. Playwright test: two browsers join a room and connect.
 
## Phase 3: Weak networks and launch
Gate: Under 200 ms delay; survives a bad network
Approved: no
Check: `cd web && npm run lint && npm run test -- --run && cd ../server && ruff check . && pytest`
 
- [x] 1. `connection`: read packet loss and round-trip time from WebRTC stats every second.
- [x] 2. Weak network ladder: Normal, Reduced (15 updates a second, drop fingers and legs first, keep head, face and shoulders), Frozen (idle loop, voice continues, "Weak connection" label), with hysteresis so it doesn't flicker.
- [x] 3. `sync`: interpolate between frames on the receiver so Reduced still looks smooth.
- [x] 4. Reconnecting: show "Reconnecting", retry for about 30 seconds, then end the call with a reason.
- [x] 5. TURN relay: support TURN servers and short-lived credentials in `/ice-config`.
- [ ] 6. Measure delay end to end and record it in `docs/measurements.md`.
- [x] 7. Deploy the frontend and the server to Render; document the steps in `README.md`.
- [x] 8. `sync`: round the numbers in `pose` messages before sending, as set out in `docs/protocol.md`, with tests; record the message size before and after in `docs/measurements.md`.
 
## Phase 4: Accounts and history
Accounts are for the iPhone app only: people on the web join by link as guests. The server side is built here and the screens in `holo-ios`.
Paused after task 1, until the iPhone app can make a full call (phase 3 of the `holo-ios` roadmap).

Gate: I can call a saved contact from their profile
Approved: no
Check: `cd web && npm run lint && npm run test -- --run && cd ../server && ruff check . && pytest`
 
- [ ] 1. Add Postgres with migrations for users, avatars, contacts, calls, call_participants and quality_events.
- [ ] 2. Server: check sign-ins from the iPhone app, using Supabase, and create a profile the first time someone signs in.
- [ ] 3. Avatars: let a user upload and choose a VRM avatar. Only needed if VRM wins the comparison with the points figure in `holo-ios`.
- [ ] 4. Server: add, list and remove contacts.
- [ ] 5. Server: record calls, participants and quality events, and return a user's call history.
- [ ] 6. Call a saved contact directly from their profile in the iPhone app. Both people need an account. Ringing a phone when the app is closed needs push notifications, and so the paid Apple Developer Program.
 
## Phase 5: Native iPhone app with AR
Gate: The avatar stands life-size in the other person's room
Approved: no
Check: `echo "Phase 5 is tracked in the holo-ios repository"`
 
- [x] 1. Set up xtool on Windows (through WSL) and run a small test app, a cube on the floor, on my iPhone 12. This can start before phases 3 and 4 are finished. (review)
- [x] 2. Plan the Swift app with me in a separate repository before any of its code is written. The app lives in `holo-ios`, which has its own `CLAUDE.md` and `ROADMAP.md`.
- [ ] 3. Finish the phases in the `holo-ios` roadmap. They can run alongside phases 3 and 4. Both apps follow `docs/protocol.md` here, so a message change has to be made in both.
 
