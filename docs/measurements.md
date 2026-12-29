# Measurements

The target is about 30 movement updates a second (`CLAUDE.md`, Behaviour targets).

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
