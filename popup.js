/* LeetCode Crew — popup logic
 * Zero backend: reads each member's PUBLIC LeetCode profile via the
 * unofficial GraphQL endpoint, stores the crew list in chrome.storage.local.
 */

const GQL = "https://leetcode.com/graphql";
const CACHE_TTL = 5 * 60 * 1000; // 5 min

const view = document.getElementById("view");
const toastEl = document.getElementById("toast");

/* ---- storage helpers ------------------------------------------------- */
function getStore() {
  return new Promise((res) =>
    chrome.storage.local.get(["me", "friends"], (d) =>
      res({ me: d.me || null, friends: d.friends || [] })
    )
  );
}
function setStore(patch) {
  return new Promise((res) => chrome.storage.local.set(patch, res));
}
function getCache(username) {
  return new Promise((res) =>
    chrome.storage.local.get(["cache:" + username], (d) => res(d["cache:" + username] || null))
  );
}
function setCache(username, data) {
  return chrome.storage.local.set({ ["cache:" + username]: { data, ts: Date.now() } });
}

/* ---- date helpers ---------------------------------------------------- */
// Calendar keys are unix seconds at UTC midnight for each active day.
function utcDay(d) {
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}
const TODAY = utcDay(new Date());

/* ---- LeetCode fetch -------------------------------------------------- */
const QUERY = `
query crewMember($username: String!, $year: Int) {
  matchedUser(username: $username) {
    username
    profile { realName userAvatar ranking }
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    userCalendar(year: $year) { streak totalActiveDays submissionCalendar }
  }
}`;

async function fetchMember(username, { force = false } = {}) {
  if (!force) {
    const c = await getCache(username);
    if (c && Date.now() - c.ts < CACHE_TTL) return c.data;
  }
  const year = new Date().getUTCFullYear();
  let json;
  try {
    const r = await fetch(GQL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { username, year } }),
    });
    json = await r.json();
  } catch (e) {
    return { username, error: "network" };
  }
  const u = json && json.data && json.data.matchedUser;
  if (!u) return { username, error: "notfound" };

  const all = (u.submitStatsGlobal?.acSubmissionNum || []).find((x) => x.difficulty === "All");
  const cal = u.userCalendar || {};
  let calMap = {};
  try { calMap = cal.submissionCalendar ? JSON.parse(cal.submissionCalendar) : {}; } catch (e) {}

  let inToday = false, todayCount = 0;
  for (const [ts, count] of Object.entries(calMap)) {
    if (utcDay(new Date(Number(ts) * 1000)) === TODAY) { todayCount = count; inToday = count > 0; }
  }

  const data = {
    username: u.username,
    realName: (u.profile?.realName || "").trim() || null,
    avatar: u.profile?.userAvatar || null,
    ranking: u.profile?.ranking ?? null,
    solved: all?.count ?? 0,
    streak: cal.streak ?? 0,
    activeDays: cal.totalActiveDays ?? 0,
    inToday,
    todayCount,
  };
  await setCache(username, data);
  return data;
}

/* ---- ui utils -------------------------------------------------------- */
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove("show"), 1900);
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

/* ---- render: onboarding --------------------------------------------- */
function renderOnboard(prefill = "") {
  view.innerHTML = `
    <div class="onboard">
      <h1>Grind together.</h1>
      <p>LeetCode is easier when someone's watching. Drop your username to start —
         then add the friends you're keeping honest.</p>
      <div class="add">
        <input id="me-input" class="field" placeholder="your leetcode username"
               autocomplete="off" spellcheck="false" value="${esc(prefill)}" />
        <button id="me-go" class="btn">Start</button>
      </div>
      <div id="me-err" class="inline-err" style="display:none"></div>
    </div>`;
  const input = document.getElementById("me-input");
  const btn = document.getElementById("me-go");
  const err = document.getElementById("me-err");
  input.focus();

  async function submit() {
    const name = input.value.trim();
    if (!name) return;
    err.style.display = "none";
    btn.disabled = true; btn.textContent = "…";
    const m = await fetchMember(name, { force: true });
    if (m.error) {
      err.textContent = m.error === "network"
        ? "Couldn't reach LeetCode. Check your connection and retry."
        : `No LeetCode user called “${name}”. Check the spelling.`;
      err.style.display = "block";
      btn.disabled = false; btn.textContent = "Start";
      return;
    }
    await setStore({ me: m.username });
    render();
  }
  btn.addEventListener("click", submit);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
}

/* ---- render: dashboard ---------------------------------------------- */
async function renderDashboard(store) {
  // skeleton while fetching
  view.innerHTML = `
    <div class="hero"><div class="hero-eyebrow">Today</div>
      <div class="skeleton" style="height:44px;margin:0"></div></div>
    <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;

  const usernames = [store.me, ...store.friends];
  const results = await Promise.all(usernames.map((u) => fetchMember(u)));
  const me = results[0];
  const crew = results.slice(1);

  const inCount = results.filter((r) => !r.error && r.inToday).length;
  const total = results.length;

  // ---- hero ----
  const meOk = me && !me.error;
  const meIn = meOk && me.inToday;
  const meStreak = meOk ? me.streak : 0;

  const headline = !meOk
    ? `Couldn't load your profile`
    : meIn
      ? `You're in today.`
      : `You haven't solved yet today.`;
  const crewLine = `<b>${inCount}</b> of <b>${total}</b> in the crew already showed up.`;

  let html = `
    <div class="hero">
      <div class="hero-eyebrow">Today · ${new Date().toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"})}</div>
      <div class="hero-row">
        <div class="streak-badge">
          <span class="flame-glyph">🔥</span>
          <div>
            <div class="streak-num num">${meStreak}</div>
            <div class="streak-unit">day streak</div>
          </div>
        </div>
        <div class="hero-status">
          <div class="headline ${meIn ? "done" : ""}">${headline}</div>
          <div class="sub">${crewLine}</div>
        </div>
      </div>
    </div>`;

  // ---- roster ----
  // sort: you first, then people NOT in today (highest streak first — most to lose),
  // then people in today (highest streak first).
  const rows = crew.map((m, i) => ({ m, name: store.friends[i] }));
  rows.sort((a, b) => {
    const ai = a.m.inToday ? 1 : 0, bi = b.m.inToday ? 1 : 0;
    if (ai !== bi) return ai - bi;               // not-yet (0) above in-today (1)
    return (b.m.streak || 0) - (a.m.streak || 0); // higher streak first
  });

  html += `
    <div class="section-head">
      <span class="section-title">The crew</span>
      <span class="count-pill num">${crew.length} ${crew.length === 1 ? "friend" : "friends"}</span>
    </div>
    <div class="roster">
      ${rowHTML(me, store.me, true)}
      ${rows.map((r) => rowHTML(r.m, r.name, false)).join("")}
      ${crew.length === 0 ? `<div class="empty">No crew yet. Add the friend who talked you into this.</div>` : ""}
    </div>

    <div class="add">
      <input id="add-input" class="field" placeholder="add a friend's username"
             autocomplete="off" spellcheck="false" />
      <button id="add-go" class="btn">Add</button>
    </div>
    <div id="add-err" class="inline-err" style="display:none"></div>

    <div class="footer">
      <span>you: <b>${esc(store.me)}</b></span>
      <button id="change-me" class="link">change</button>
    </div>`;

  view.innerHTML = html;
  wireDashboard(store);
}

function initials(s) {
  const parts = String(s || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function avatarHTML(m, fallbackLabel) {
  const inCls = m && !m.error && m.inToday ? "in" : "";
  const label = (m && (m.realName || m.username)) || fallbackLabel;
  const fallback = `<span class="ava-fallback">${esc(initials(label))}</span>`;
  if (m && m.avatar) {
    return `<span class="ava ${inCls}"><img src="${esc(m.avatar)}" alt="" referrerpolicy="no-referrer" />${fallback}</span>`;
  }
  return `<span class="ava ${inCls} noimg">${fallback}</span>`;
}

function rowHTML(m, name, isMe) {
  if (m && m.error) {
    return `<div class="row pending" data-name="${esc(name)}">
      ${avatarHTML(m, name)}
      <div class="who"><div class="name">${esc(name)}</div>
        <div class="meta miss">${m.error === "notfound" ? "profile private or not found" : "couldn't load"}</div></div>
      ${isMe ? "" : `<button class="row-x" data-x="${esc(name)}" title="Remove">×</button>`}
    </div>`;
  }
  const streak = m.streak || 0;
  const atRisk = !m.inToday && streak >= 3;
  const display = m.realName || m.username;
  const showHandle = m.realName && m.realName.toLowerCase() !== m.username.toLowerCase();
  const status = m.inToday
    ? `${m.todayCount} ${m.todayCount === 1 ? "sub" : "subs"} today`
    : `<span class="miss">not in yet</span>`;
  const sub = showHandle
    ? `@${esc(m.username)} · ${status} · ${m.solved} solved`
    : `${status} · ${m.solved} solved`;

  return `<div class="row ${isMe ? "me" : ""}" data-name="${esc(name)}">
    ${avatarHTML(m, name)}
    <div class="who">
      <div class="name">${esc(display)}${isMe ? `<span class="metag">you</span>` : ""}</div>
      <div class="meta num">${sub}</div>
    </div>
    <span class="streak-chip ${atRisk ? "risk" : ""} num"><span class="f">🔥</span>${streak}</span>
    ${!isMe && !m.inToday
      ? `<button class="poke" data-poke="${esc(m.username)}" data-streak="${streak}">poke</button>`
      : ""}
    ${!isMe ? `<button class="row-x" data-x="${esc(name)}" title="Remove">×</button>` : ""}
  </div>`;
}

/* ---- wire dashboard events ------------------------------------------ */
function wireDashboard(store) {
  const input = document.getElementById("add-input");
  const btn = document.getElementById("add-go");
  const err = document.getElementById("add-err");

  async function addFriend() {
    const name = input.value.trim();
    if (!name) return;
    err.style.display = "none";
    if (name.toLowerCase() === store.me.toLowerCase() ||
        store.friends.some((f) => f.toLowerCase() === name.toLowerCase())) {
      err.textContent = "They're already in the crew.";
      err.style.display = "block";
      return;
    }
    btn.disabled = true; btn.textContent = "…";
    const m = await fetchMember(name, { force: true });
    if (m.error) {
      err.textContent = m.error === "network"
        ? "Couldn't reach LeetCode. Retry in a moment."
        : `No LeetCode user called “${name}”.`;
      err.style.display = "block";
      btn.disabled = false; btn.textContent = "Add";
      return;
    }
    const friends = [...store.friends, m.username];
    await setStore({ friends });
    render();
  }
  btn.addEventListener("click", addFriend);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") addFriend(); });

  // remove
  view.querySelectorAll("[data-x]").forEach((b) =>
    b.addEventListener("click", async () => {
      const nm = b.getAttribute("data-x");
      const friends = store.friends.filter((f) => f !== nm);
      await setStore({ friends });
      chrome.storage.local.remove("cache:" + nm);
      render();
    })
  );

  // poke -> copy a ready-to-paste nudge for the group chat
  view.querySelectorAll("[data-poke]").forEach((b) =>
    b.addEventListener("click", async () => {
      const who = b.getAttribute("data-poke");
      const streak = Number(b.getAttribute("data-streak"));
      const msg = streak >= 3
        ? `@${who} you haven't solved today 👀 don't torch a ${streak}-day streak — get one in 🔥`
        : `@${who} the crew's grinding and you're not 👀 knock one out today 💪`;
      try {
        await navigator.clipboard.writeText(msg);
        toast("Nudge copied — paste it in the group chat 👊");
      } catch (e) {
        toast(msg);
      }
    })
  );

  // avatar fallback: if the photo fails to load, reveal the initials underneath
  view.querySelectorAll(".ava img").forEach((img) =>
    img.addEventListener("error", () => { img.style.display = "none"; })
  );

  // change "you"
  const change = document.getElementById("change-me");
  if (change) change.addEventListener("click", () => renderOnboard(store.me));
}

/* ---- top-level render ----------------------------------------------- */
async function render() {
  const store = await getStore();
  if (!store.me) return renderOnboard();
  return renderDashboard(store);
}

// manual refresh: bust cache for everyone
document.getElementById("refresh").addEventListener("click", async (e) => {
  e.currentTarget.classList.add("spin");
  const store = await getStore();
  const keys = [store.me, ...store.friends].map((u) => "cache:" + u);
  chrome.storage.local.remove(keys, () => {
    render().then(() => setTimeout(() => e.currentTarget.classList.remove("spin"), 400));
  });
});

render();
