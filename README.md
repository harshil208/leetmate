# LeetCode Crew 🔥

A Chrome extension that turns LeetCode into a gym you show up to *together*. Add your
friends by username and see, at a glance, **who's in today**, everyone's **streak**, and
who's about to torch one — with a one-tap **"poke"** that copies a ready-to-paste nudge for
your group chat.

This is a **v0**: no login, no server, no friend has to install anything. It reads each
member's *public* LeetCode profile directly.

## Install (Load unpacked)

1. Unzip this folder somewhere permanent.
2. Go to `chrome://extensions` in Chrome (or any Chromium browser: Edge, Brave, Arc…).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the `leetcode-crew` folder.
5. Pin the flame icon and open it. Enter your LeetCode username, then add friends.

## How it works

- Calls LeetCode's public GraphQL endpoint (`matchedUser`) for each username to get
  solved counts, current streak, and the submission calendar.
- **"In today"** = the person made at least one submission in today's calendar bucket.
- The crew list lives in `chrome.storage.local`. Results are cached ~5 min; hit ↻ to force refresh.
- A daily reminder (8pm local, in `background.js`) only fires **if you personally haven't
  solved today** — no nagging once you've shown up.

## Known limits (honest ones)

- **Public profiles only.** If a friend's profile is private, you'll see "profile private
  or not found." Nothing to fix on your end — it's their setting.
- **Unofficial API.** LeetCode can change or rate-limit the GraphQL endpoint anytime; the
  code fails soft when that happens.
- **"In today" counts submissions, not accepted answers**, and day boundaries are UTC.
  True "solved" detection (accepted-only, in your timezone, in real time) needs the v1
  logged-in mode below.

## Roadmap → v1 (the part that actually makes it stick)

The tracker is the easy 20%. The accountability engine is the product:

- **Real-time solve detection** — a content script on leetcode.com that catches *your own*
  accepted submission the instant it happens and logs it (accurate, AC-only, no polling).
- **Shared crew via invite code** — a Firebase/Firestore backend so a crew is one object
  everyone joins; live "who's in today" without each client polling every friend.
- **Smarter nudges** — per-friend reminders, custom times, and "streak-at-risk" alerts that
  reach people on mobile, not just desktop.
- **Rest days & streak freezes** — accountability without shame; a planned rest doesn't
  break the chain.
- **Weekly goals + a shared daily problem** — commit to N/week; everyone gets the same
  problem to race on.
