# Measurements

The target is about 30 movement updates a second (`CLAUDE.md`, Behaviour targets).

## How to measure delay

The target is under 200 ms from someone moving to their avatar moving on the other screen.

1. Start a call and add `&debug` to the address on both devices (or open the home page with `?debug`
   before starting one). Each then shows its own part of the delay.
2. For movement from A shown on B, add A's "My tracking", B's "Network, one way" and B's "My playback
   wait". Add about 25 ms for the avatar's smoothing (`BODY_SMOOTHING_RATE`), which isn't shown.
3. Put the devices side by side and film A's person and B's screen together in slow motion while they
   raise an arm quickly. The time between the arm and the avatar starting to move is the real total. It
   also includes the camera and the screen, which the app can't see.

The network figure is half of WebRTC's round trip, so it is only right if both directions take about
the same time. It is one reading, not an average, so watch it for a few seconds.

## Delay, PC and phone (2 January 2027)

A call on the live site, read from the `debug` numbers. It connected directly, without the relay. The
PC was plugged in and connected through a second device's hotspot.

| Movement from | Seen on | Tracking | Network, one way | Playback wait | Smoothing | Total      |
| ------------- | ------- | -------- | ---------------- | ------------- | --------- | ---------- |
| PC            | Phone   | 135 ms   | 88 ms            | 100 ms        | 25 ms     | **348 ms** |
| Phone         | PC      | 31 ms    | 142 ms           | 100 ms        | 25 ms     | **298 ms** |

Both are over the 200 ms target, and the camera and screen add a little more. Nothing was filmed, so
the totals are added up rather than measured.

- **The PC tracks slowly.** At 135 ms for each detection it can send about 7 updates a second. It took
  60 ms in the December prototype below.
- **The network is slow for a direct call.** The two network figures come from the same connection, a
  moment apart, so the difference shows how much it varies.
- **Playback wait is at its limit** (`MAX_WAIT_MS`) on both sides, because updates arrive far apart or
  unevenly.

### What slows tracking on the PC

Measured in the solo demo on the same PC, in headless Chrome, with a photo of a person moving slightly
as the camera. Each setup ran twice for 12 seconds. Times are medians for one body detection.

| Setup                               | Body detection | Body updates a second |
| ----------------------------------- | -------------- | --------------------- |
| As now                              | 61 ms          | 14 to 15              |
| Avatar drawn at half the rate       | 59 ms          | 15                    |
| Avatar not drawn                    | 55 to 58 ms    | 15                    |
| Face tracked 5 times a second       | 34 to 41 ms    | 18 to 21              |
| Face tracking almost off            | 32 to 39 ms    | 21 to 24              |

A second run, when the PC was slower overall, compared face rates:

| Face tracked         | Body detection | Body updates a second |
| -------------------- | -------------- | --------------------- |
| As now (12 to 13)    | 68 to 72 ms    | 12 to 13              |
| Up to 10 a second    | 75 to 78 ms    | 12                    |
| Up to 7 a second     | 62 to 72 ms    | 13 to 14              |
| Up to 5 a second     | 52 to 59 ms    | 14 to 15              |

Drawing the avatar costs almost nothing. The face and body detectors slow each other down, but only a
face rate too low for natural mouth movement helps much. None of this explains the 135 ms seen in the
call, which is about twice what the same PC takes here.

## Live call, PC and iPhone (28 December 2026)

A call on https://holo-call.onrender.com between a Windows PC (Intel Iris Plus graphics) and an
iPhone 12 in Safari, each with its real camera and a person in view. These are the highest values
seen on the on-screen counter, not averages.

The counter shows pose frames **received**, so each screen shows the other device's movement. Lost
or late frames are skipped, so a device may track slightly faster than this:

| Movement from   | Read on  | Highest received a second |
| --------------- | -------- | ------------------------- |
| iPhone 12       | PC       | 33                        |
| PC              | iPhone   | 20                        |

The avatar was judged to follow smoothly, and voice was clear in both directions. The iPhone was on
mobile data and the PC used that iPhone's hotspot, so both were on one local network: this does not
show that a call works across two networks. End-to-end delay was not measured.

## Call across two networks (29 December 2026)

A call on the live site between an iPhone 12 and an iPhone 14 Pro Max, each on its own mobile data.
These are the highest values seen on the on-screen counter, not averages, and count received frames.

| Movement from     | Read on           | Highest received a second |
| ----------------- | ----------------- | ------------------------- |
| iPhone 12         | iPhone 14 Pro Max | 24                        |
| iPhone 14 Pro Max | iPhone 12         | 28                        |

Voice was clear in both directions and the avatars were judged to move smoothly. Delay was not
measured, and it is not known whether the call was direct or went through the relay.

## Relayed call (29 December 2026)

Two Chrome windows on the same PC, using the live site and ExpressTURN's free relay, with fake cameras
and every direct route turned off. This shows that the relay works, not that a call works across two
networks.

- The call connected with both sides on the relay. Voice played and movement arrived in both
  directions, and hanging up worked.
- Once settled, a round trip between the two windows took about 340 to 400 ms (WebRTC's own
  connection checks). One-way delay was not measured. If both directions take about the same time,
  the network alone uses most or all of the 200 ms target.
- Most of that is the distance to the relay: one round trip from the PC to it took about 150 to
  200 ms. Cloudflare's STUN server answered the same PC in 45 ms, so a closer relay should be faster.

Movement speed was not judged, because one PC was tracking for both sides.

## Movement message size (31 December 2026)

The average of 2,000 made-up full frames: all 13 joints, 52 face scores and the head rotation, with
numbers as long as the trackers' own. "Before" sends them as they are, and "after" rounds them as set
out in `protocol.md`.

|        | One message | 30 a second |
| ------ | ----------- | ----------- |
| Before | 3,594 bytes | 108 KB/s    |
| After  | 1,981 bytes | 59 KB/s     |

This is the message itself, without what the network adds to each packet. It has not been measured
on a real call.

## Tracking setups on the PC (28 December 2026)

A standalone prototype on the same PC, with the real camera and a person in view, one 15-second
run each. These are averages. It is why pose and face detection run in two GPU workers.

| Setup                             | Avatar fps | Pose/s | Face/s | Pose / face delay |
| --------------------------------- | ---------- | ------ | ------ | ----------------- |
| Main thread (the original design) | 17         | 17     | 17     | 54 / 54 ms        |
| Main thread, alternating frames   | 31         | 15     | 15     | 30 / 32 ms        |
| One worker, GPU                   | 60         | 11     | 11     | 79 / 79 ms        |
| **Two workers, both GPU (used)**  | **60**     | **15** | **15** | **60 / 59 ms**    |
| Two workers, face on CPU          | 60         | 18     | 11     | 46 / 77 ms        |
| One worker, CPU                   | 60         | 8      | 8      | 116 / 116 ms      |

"Delay" is from taking a camera frame to having its result, not the delay of a whole call.

## First load (28 December 2026)

Live site, PC on a home connection, new browser profile with a fake camera:

- About 13 MB downloaded. The tracking models were loaded 28 seconds after opening the page, and
  5 seconds on the next visit.
- On a new browser profile the first detection then took about 28 more seconds, measured with a
  local build.
