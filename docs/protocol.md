# Holo protocol

> **This file is the source of truth for messages.** Where it differs from the
> [design doc](https://claude.ai/artifact/T6G2Qhzgjvbzw7Df2aCrYi), the differences are listed in
> [`design.md`](design.md#differences-from-the-design-doc).
>
> - **Settled** (from `CLAUDE.md`): message names, which channel carries each one, and the rules.
> - **Settled** (30 December 2026): the `pose` fields and their format. The iPhone app will use
>   the same ones as the web app, so any later change has to be made in both.
> - **In use, but not yet approved**: every other field. Clients must still send and accept them as
>   written here, because the web app and the server already do. The exceptions, which are
>   settled, are `type`, the hologram on/off state, the `quality` level and anything marked settled
>   under [Open questions](#open-questions).

Every message is one JSON object with a `type` field. Receivers validate each message and drop
(and log) anything unknown or malformed.

## Overview

| Message         | Transport         | Direction                   |
| --------------- | ----------------- | --------------------------- |
| `join`          | WebSocket         | client to server            |
| `peer-joined`   | WebSocket         | server to client            |
| `peer-left`     | WebSocket         | server to client            |
| `offer`         | WebSocket         | client to server to client  |
| `answer`        | WebSocket         | client to server to client  |
| `ice-candidate` | WebSocket         | client to server to client  |
| `room-full`     | WebSocket         | server to client            |
| `error`         | WebSocket         | server to client            |
| `pose`          | `movement` channel | peer to peer               |
| `hologram`      | `control` channel  | peer to peer               |
| `quality`       | `control` channel  | peer to peer               |
| `bye`           | `control` channel  | peer to peer               |

## HTTP endpoints

| Endpoint          | Method | Purpose                                              |
| ----------------- | ------ | ----------------------------------------------------- |
| `/health`         | GET    | Liveness check.                                        |
| `/rooms`          | POST   | Creates a room, returns `{ "code": "AB3XQZ" }`.         |
| `/rooms/{code}`   | GET    | Looks up a room; 404 if it does not exist.              |
| `/ice-config`     | GET    | Returns `{ "iceServers": [{ "urls": [...] }] }` for `RTCPeerConnection`, read from the `STUN_URLS` environment variable (see `server/.env.example`). If a TURN relay is set up (`TURN_URLS`), it is listed too, with a `username` and `credential`. These expire after 4 hours when `TURN_SECRET` is set; otherwise they are a fixed login. |

Room codes are 6 characters from an alphabet with no `0`/`O` or `1`/`I`/`L`, so a shared code is
never ambiguous when read aloud or typed. Rooms live only in memory and vanish when the server
restarts (no call data is ever stored, per CLAUDE.md). A room that has been empty for 30 minutes is
deleted, and its code then works like one that never existed.

One address can create 20 rooms, look up 30 codes and fetch `/ice-config` 60 times a minute. After
that it gets a `429` until the next minute starts (`server/app/rate_limit.py`). Joining over the
WebSocket is not limited.

## WebSocket (signalling)

The client connects to `/ws/{code}`, so the room code is in the URL and not repeated in messages.
A room holds two people. The client is expected to `POST /rooms` (or already know a code) before
connecting; connecting with an unknown code gets an `error` with code `room-not-found`.

### `join`

Asks to enter the room.

```json
{ "type": "join", "clientId": "5f0c8f3e-2b7a-4c55-9d5e-0c1f7f3f8a21" }
```

`clientId` is random (16 to 64 characters), made by the browser for one call and kept only in memory.
If a connection with the same `clientId` is already in the room, the new one replaces it: after a
network drop the server can take a while to notice that the old connection is dead, and the room
would otherwise look full. The other person gets `peer-joined` again, and no `peer-left`. The server
never passes `clientId` on. It is optional, so pages from before it existed still work.

### `peer-joined`

Tells the person already in the room that the other one has arrived. Proposed: whoever receives
this creates the offer, so the two sides never both offer at once. Someone who joins again after a
network drop triggers it too, and the offer then sets up a new connection to replace the lost one.

```json
{ "type": "peer-joined" }
```

### `peer-left`

The other person disconnected from the signalling server. Once the call is connected this doesn't end
it: voice and movement don't go through the server.

```json
{ "type": "peer-left" }
```

### `offer` and `answer`

The WebRTC session descriptions. Each side describes the media and data channels it supports: one
sends an offer, the other replies with an answer. The server passes both through unchanged.
The description carries audio and data channels only, never video.

The `sdp` strings below are shortened.

```json
{ "type": "offer", "sdp": "v=0\r\no=- 4611731400430051336 2 IN IP4 127.0.0.1\r\n..." }
```

```json
{ "type": "answer", "sdp": "v=0\r\no=- 8167112938442118452 2 IN IP4 127.0.0.1\r\n..." }
```

### `ice-candidate`

One network address at which a peer might be reachable. Candidates are sent as the browser finds
them, so there are several per call. Passed through unchanged. `candidate` has the shape of the
browser's `RTCIceCandidate.toJSON()`.

```json
{
  "type": "ice-candidate",
  "candidate": {
    "candidate": "candidate:842163049 1 udp 1677729535 203.0.113.7 46154 typ srflx raddr 0.0.0.0 rport 0",
    "sdpMid": "0",
    "sdpMLineIndex": 0,
    "usernameFragment": "EsAw"
  }
}
```

### `room-full`

Sent to a third person who tries to join.

```json
{ "type": "room-full" }
```

### `error`

`code` is for the program, `message` is for logs.

```json
{ "type": "error", "code": "invalid-message", "message": "Unknown message type" }
```

## Data channel `movement`

Created with `ordered: false` and `maxRetransmits: 0`: a late frame is useless, so lost frames are
skipped and never resent. Carries `pose` only.

### `pose`

About 30 a second normally. When Reduced, 15 a second and without the knees and ankles. None when
Frozen.

- `seq` increases by 1 per frame. The receiver drops any frame older than the last one it applied.
- `t` is the sender's capture time in milliseconds: `performance.now()` when it started processing
  this frame, just before running the detectors -- a close approximation, not the exact camera-capture
  instant. The two computers' clocks are not synchronised either, so `t` alone does not give the
  one-way delay. The receiver orders and drops frames by `seq`, and uses the differences between
  `t` values to play movement back evenly, slightly behind live (`web/src/sync/createFramePlayback.ts`).
  `t` must therefore rise from one frame to the next. If `t` is ever used to measure delay, use a
  more precise capture-time source.
- `joints` holds MediaPipe **world** landmarks: metres, origin at the hips, already converted
  to the avatar's axes: Y points up, and Z points forward, towards the sender's camera
  (`tracking` negates MediaPipe's Y and Z, which point down and away from the camera, before a
  frame is ever sent -- the receiver never needs to know MediaPipe's own convention). A joint
  with `visibility` below 0.5 is not guessed: the receiver ignores it, and the web app's avatar
  eases that part back to its resting pose.
- `head` is the head rotation as a quaternion `[x, y, z, w]`.
- `face` maps blendshape names to scores from 0 to 1. An empty `face` means the face landmarker
  didn't detect a face this frame -- `head` is then a placeholder too, not a real measurement.
  Like a low-visibility joint, the receiver eases the head and every expression back toward
  neutral rather than treating either as measured.

Values are sent as readable JSON, rounded by the sender (`web/src/sync/packPoseFrame.ts`). Receivers
also accept full-length numbers, because rounding changes the length of the numbers and not the shape
of the message.

| Value                       | Decimal places | Smallest step            |
| --------------------------- | -------------- | ------------------------ |
| joint `x`, `y`, `z`         | 3              | 1 mm                     |
| joint `visibility`          | 2              | 0.01                     |
| `head`                      | 4              | about a hundredth of a degree |
| `face` scores               | 2              | 0.01                     |
| `t`                         | 1              | 0.1 ms                   |

The example shows only some joints and blendshapes.

```json
{
  "type": "pose",
  "seq": 1042,
  "t": 34733.4,
  "head": [0.02, -0.11, 0.0, 0.994],
  "face": { "jawOpen": 0.41, "eyeBlinkLeft": 0.03, "eyeBlinkRight": 0.04 },
  "joints": {
    "leftShoulder": { "x": 0.17, "y": 0.45, "z": 0.08, "visibility": 0.99 },
    "rightShoulder": { "x": -0.17, "y": 0.45, "z": 0.07, "visibility": 0.99 },
    "leftElbow": { "x": 0.29, "y": 0.22, "z": 0.05, "visibility": 0.93 },
    "leftWrist": { "x": 0.33, "y": 0.02, "z": 0.14, "visibility": 0.31 }
  }
}
```

## Data channel `control`

Ordered and reliable.

### `hologram`

Sent with `"off"` only **after** the sender has stopped tracking and stopped sending `pose` frames.
The receiver then shows "Hologram paused" and plays the idle loop.

```json
{ "type": "hologram", "state": "off" }
```

```json
{ "type": "hologram", "state": "on" }
```

### `quality`

The step of the weak network ladder the sender is now sending at: `normal`, `reduced` or `frozen`.
It reports what the sender is doing; it does not ask the other side to change anything. Each side
watches its own connection, so the two can be on different steps. Sent whenever the step changes. On
`frozen`, the receiver shows "Weak connection" and the avatar plays the idle loop, while the
sender sees "Your connection is weak".

Reconnecting and Ended are left out because the channel may not work in those states.

```json
{ "type": "quality", "level": "reduced" }
```

### `bye`

The sender is hanging up on purpose, so the receiver ends the call instead of trying to reconnect.

```json
{ "type": "bye" }
```

## Open questions

These need a decision before the code that depends on them is written.

1. ~~**`pose` fields:** are the names and nesting of `head`, `face` and `joints` right?~~
   **Settled:** yes, they stay as they are for the first iPhone version. `joints` sends
   `nose`, `leftShoulder`, `rightShoulder`, `leftElbow`, `rightElbow`, `leftWrist`,
   `rightWrist`, `leftHip`, `rightHip`, `leftKnee`, `rightKnee`, `leftAnkle` and `rightAnkle`
   (`web/src/shared/poseFrame.ts`) — fingers and legs-when-not-visible are not yet handled.
2. ~~**`pose` size:** all 52 blendshapes as named JSON is a few kilobytes per frame at 30 a second.
   Is that acceptable, or should values be rounded, sent as arrays or packed as binary?~~
   **Settled:** named JSON with rounded values, because it is easy to read while two apps learn to
   talk to each other. For a made-up full frame, rounding takes the size from about 108 KB/s to about
   60 KB/s at 30 frames a second. Move to binary only if measurements on real calls show it is needed.
3. ~~**`seq` restart:** does `seq` keep counting after hologram off and on, or after reconnecting?
   If it restarts, the receiver must reset, or it will drop every new frame.~~ **Settled:** `seq`
   keeps counting across a hologram pause and resume within the same call (`tracking/usePoseFrame`
   does not reset it just because sending is paused). A genuine reconnect creates a new peer
   connection and a new `sync` frame receiver (`web/src/sync/createFrameReceiver.ts`), which starts
   tracking "last applied `seq`" from scratch, so no special resync handshake is needed.
4. ~~**`quality` meaning:** does it report what the sender is now sending, or ask the other side to
   send less?~~ **Settled:** it reports what the sender is now sending.
5. ~~**Who offers:** is the `peer-joined` receiver the right choice?~~ **Settled:** yes. Whoever
   receives `peer-joined` creates the offer (`server/app/main.py`'s websocket endpoint only sends
   `peer-joined` to the peer already in the room, never to the one who just joined).
6. ~~**`error` codes and size limits:** which codes exist, and what is the largest message the
   server accepts?~~ **Settled for the signalling WebSocket:** the server drops (and logs) any
   message over 16 KiB (`server/app/messages.py`'s `MAX_MESSAGE_SIZE`), replying with the same
   `invalid-message` error as any other unknown or malformed message, and uses these `error`
   codes: `room-not-found` (the `/ws/{code}` code doesn't exist), `invalid-message` (the first
   message after connecting wasn't `join`, or a later message was unknown, malformed or
   oversized). More codes may be added as later tasks need them.
