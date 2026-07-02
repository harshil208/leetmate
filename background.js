/* LeetCode Crew — background service worker
 * Fires one daily reminder (default 8pm local) IF you haven't solved yet today.
 * v0 keeps this simple; the real engine (per-friend nudges, custom times,
 * streak-at-risk alerts) lives in the v1 backend.
 */

const REMIND_HOUR = 20; // 8pm local

function msUntilNext(hour) {
  const now = new Date();
  const next = new Date();
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

function scheduleDaily() {
  chrome.alarms.create("dailyNudge", { when: msUntilNext(REMIND_HOUR) });
}

chrome.runtime.onInstalled.addListener(scheduleDaily);
chrome.runtime.onStartup.addListener(scheduleDaily);

async function solvedTodayMe() {
  const { me } = await chrome.storage.local.get("me");
  if (!me) return true; // nothing set → stay quiet
  const year = new Date().getUTCFullYear();
  const query = `query($u:String!,$y:Int){matchedUser(username:$u){userCalendar(year:$y){submissionCalendar}}}`;
  try {
    const r = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables: { u: me, y: year } }),
    });
    const j = await r.json();
    const raw = j?.data?.matchedUser?.userCalendar?.submissionCalendar;
    if (!raw) return false;
    const cal = JSON.parse(raw);
    const d = new Date();
    const today = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
    for (const [ts, count] of Object.entries(cal)) {
      const k = new Date(Number(ts) * 1000);
      if (`${k.getUTCFullYear()}-${k.getUTCMonth()}-${k.getUTCDate()}` === today && count > 0) return true;
    }
    return false;
  } catch (e) {
    return true; // on error, don't nag
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "dailyNudge") return;
  const solved = await solvedTodayMe();
  if (!solved) {
    chrome.notifications.create("nudge", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: "Don't break the chain 🔥",
      message: "You haven't solved on LeetCode today. Your crew's watching — get one in.",
      priority: 2,
    });
  }
  scheduleDaily(); // set up tomorrow
});

chrome.notifications.onClicked.addListener((id) => {
  if (id === "nudge") {
    chrome.tabs.create({ url: "https://leetcode.com/problemset/all/" });
    chrome.notifications.clear(id);
  }
});
