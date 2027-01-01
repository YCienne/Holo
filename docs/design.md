# Holo design summary

This summarises how Holo works now. It was checked against the
[design doc](https://claude.ai/artifact/T6G2Qhzgjvbzw7Df2aCrYi) on 1 January 2027, and
[the differences](#differences-from-the-design-doc) are listed at the end.

## What Holo is

A browser-based call in which each person appears to the other as a live 3D avatar instead of a
video feed. Each browser tracks its user's face and body with MediaPipe and sends only movement
data over WebRTC. The other browser uses it to animate a VRM avatar. Voice travels on the same
connection.

## How it works

1. `media` opens the camera and microphone.
2. `tracking` turns camera frames into a `PoseFrame`: body landmarks, head pose and face
   blendshapes.
   Pose and face detection each run in their own web worker, so a slow detection never blocks
   rendering. A busy detector skips camera frames instead of queueing them, and each pose result is
   paired with the newest face result. The camera frames never leave the browser.
3. `sync` packs the `PoseFrame` into a `pose` message, and unpacks it on the other side.
4. `connection` handles signalling and the `RTCPeerConnection`.
5. `avatar` loads the VRM model and drives its bones and face.
6. `call-ui` provides the screens, controls, labels and a small mirrored self-preview, and plays
   the other person's voice.

A FastAPI server does signalling only: it puts two people in a room and passes WebRTC setup
messages between them. Movement and voice go over the WebRTC connection, through a TURN relay
(from phase 3) when a direct path is not possible.

Messages are listed in [`protocol.md`](protocol.md).

## Fixed rules

- Camera video never leaves the device. No video track is ever added.
- Hologram off stops tracking and sending at the source.
- Movement data and audio are never stored.
- The avatar's scale does not change with the user's distance from the camera.
- Voice comes first: movement data is reduced before audio is touched.
- No secrets in the repo.

## Avatar animation

- **Body:** our own retargeting from MediaPipe world landmarks to VRM bones, parent first, with
  smoothing. Kalidokit is not used.
- **Face:** blendshape scores map directly onto VRM expressions; head pose drives the head.
- **Visibility:** a joint below 0.5 visibility is not guessed. The avatar eases that part back to its
  resting pose.
- **No new frames:** the avatar plays a gentle idle breathing loop.

## Targets

- About 30 movement updates a second in normal conditions.
- Under 200 ms from movement to the other screen, with the mouth in sync with the voice.

## Weak networks

| State        | Behaviour                                                                          |
| ------------ | ---------------------------------------------------------------------------------- |
| Normal       | Full movement data                                                                 |
| Reduced      | 15 updates a second; fingers and legs dropped first; head, face and shoulders kept |
| Frozen       | No frames; idle loop; voice continues; "Weak connection" label                     |
| Reconnecting | "Reconnecting" label and idle loop; retries for up to about 30 seconds             |
| Ended        | The call is over                                                                   |

Each side reads its own connection about once a second and picks its own step. These limits are
starting estimates, to be tuned on real weak networks (`web/src/connection/networkLadder.ts`):

| Step    | Entered after 3 readings in a row of    | Left after 10 readings in a row under |
| ------- | --------------------------------------- | ------------------------------------- |
| Reduced | 5% voice loss or a 600 ms round trip    | 3% voice loss and 450 ms              |
| Frozen  | 15% voice loss or a 1,200 ms round trip | 10% voice loss and 900 ms             |

When the connection itself drops, the browser gets 3 seconds to recover by itself. After that, each
side joins the room again and a new connection is set up. If that hasn't worked 30 seconds after the
drop, the call ends with "The connection was lost" (`web/src/connection/startCallSession.ts`).

On the weak network steps, the avatar recovers one step at a time. Voice is never reduced. While
Frozen, the other person sees "Weak connection" and you see "Your connection is weak".

## Technology

React, TypeScript and Vite; MediaPipe Tasks Vision; Three.js through React Three Fiber with
`@pixiv/three-vrm`; browser WebRTC; Python, FastAPI and WebSockets for signalling. Tests use
Vitest, pytest and Playwright. The frontend and the server are both hosted on Render.
There is no database until phase 4 (Postgres).

## Phases

| Phase | Scope                     | Gate                                                   |
| ----- | ------------------------- | ------------------------------------------------------ |
| 0     | Design and setup          | Design agreed, guideline written, repo ready           |
| 1     | Solo tracking demo        | The avatar follows me smoothly on my PC                |
| 2     | Two-browser call          | A full call works across two different networks        |
| 3     | Weak networks and launch  | Under 200 ms delay; survives a bad network             |
| 4     | Accounts and history      | I can call a saved contact from their profile          |
| 5     | Native iPhone app with AR | The avatar stands life-size in the other person's room |

Accounts, contacts and call history (phase 4) are for the iPhone app only, with sign-in through
Supabase. People on the web join by link as guests.

Tasks for each phase are in [`ROADMAP.md`](../ROADMAP.md).

## Differences from the design doc

### Built differently

| Design doc                                                  | Now                                                                                                                                                 |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| The web app is hosted on Vercel                             | Render hosts both the web app and the server                                                                                                        |
| `hologram` carries `"on": true` or `false`                  | It carries `"state": "on"` or `"off"`                                                                                                               |
| `quality` carries `fps` and `level`                         | It carries `level` only                                                                                                                             |
| `join` carries a display name                               | It carries a random `clientId`, used to rejoin after a network drop                                                                                 |
| During a call, your small corner preview is your own avatar | It is your camera's picture, shown only to you                                                                                                      |
| Room codes look like `K7Q-29M`                              | They are 6 characters with no dash                                                                                                                  |
| A `pose` message may later become binary                    | It stays as JSON with rounded numbers, unless real calls show a need                                                                                |
| A full call needs about 21 KB/s each way                    | Movement alone is about 59 KB/s as JSON, estimated from made-up frames and without what the network adds (see [`measurements.md`](measurements.md)) |

### Not built

The roadmap has no open task for any of these.

- **Old rooms are never deleted.** The design doc deletes a room when both people leave, or after 30
  minutes empty. The server keeps every room until it restarts.
- **No box for a room code.** The home screen can only start a call, so joining needs the link.
- **No preview while waiting.** The waiting screen shows the link, without your own avatar or a tip
  about lighting.
- **No call again button.** The call ended screen only goes back to the home screen.
- **`GET /rooms/{code}` doesn't say how many people are in the room.**
- **Movement isn't lined up with the voice.** `t` is used to play movement evenly, not to match it to
  the audio.
- **Hidden joints return to rest.** The design doc hides a body part the camera can't see. The avatar
  eases it back to its resting pose instead.
