import { icon } from "./icons.js";
import { strings } from "./lang.js";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog"),
  panel = $("#panel");
let p,
  editions,
  login,
  user,
  generation,
  page = "Library",
  kind = "Reading",
  r = null,
  active = "",
  pageNo = 0,
  filterLevel,
  query = "",
  filter = "",
  reveals = new Set(),
  jobTimer,
  searchTimer,
  groups = 0,
  servicesOpen = false,
  noticeTimer,
  noticeText = "",
  // Counts screens. An answer for an earlier screen is dropped.
  visit = 0,
  // Counts dialogs opened and closed, for the same reason.
  dialogs = 0,
  // Where the Library was when a reading opened.
  libraryScroll = 0;
function t(s) {
  if (p?.immersion === "中文" && /^Provider HTTP [0-9]+$/.test(s))
    return "服务返回 HTTP " + s.split(" ").pop();
  const v = Object.hasOwn(strings, s) ? strings[s] : null;
  return v && (p?.immersion === "中文" || Number(p?.immersion) >= v[1])
    ? v[0]
    : s;
}
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids.filter((x) => x !== undefined && x !== null));
  return e;
}
const row = (...kids) => el("div", "row", ...kids),
  head = (tag, s) => el(tag, "", t(s)),
  // Chinese labels take a Chinese colon.
  withColon = (s) => t(s) + (/\p{Script=Han}$/u.test(t(s)) ? "：" : ": ");
// Runs an action now and shows its error, if any.
async function attempt(fn) {
  try {
    await fn();
  } catch (err) {
    if (!err.signIn) notice(err.message);
  }
}
const btn = (s, fn, cls = "") => {
  const b = el("button", cls, t(s));
  let busy = false;
  // A second press while the first still runs does nothing.
  b.onclick = async () => {
    if (busy) return;
    busy = true;
    await attempt(fn);
    busy = false;
  };
  return b;
};
// A button with an icon, and its name in words or only for screen readers.
function iconButton(name, label, fn, cls = "") {
  const b = btn("", fn, "icon-button " + cls);
  b.append(icon(name));
  b.setAttribute("aria-label", t(label));
  b.title = t(label);
  return b;
}
function labelled(name, label, fn, cls = "") {
  const b = btn(label, fn, cls);
  b.prepend(icon(name));
  return b;
}
// Tells apart buttons that repeat in a list, for screen readers.
function named(button, subject) {
  button.setAttribute("aria-label", button.textContent + " · " + subject);
  return button;
}
// Chinese text needs its language for the right glyphs and voice.
function hanzi(tag, s, cls) {
  const e = el(tag, cls, s);
  e.lang = "zh-CN";
  return e;
}
// Redrawing replaces the focused control. Returns a function that focuses the
// new copy, found by its name.
function rememberFocus(parent) {
  const old = document.activeElement;
  if (!parent.contains(old)) return () => {};
  const name = (e) => e.getAttribute("aria-label") ?? e.textContent;
  const same = () =>
    [...parent.querySelectorAll(old.tagName)].filter(
      (e) => name(e) === name(old),
    );
  const at = same().indexOf(old);
  return () => {
    if (!parent.contains(document.activeElement))
      same()[at]?.focus({ preventScroll: true });
  };
}
// How much of Lulu to show. This also applies before anyone signs in.
const mascotChoices = [
  ["often", "Often"],
  ["sometimes", "Sometimes"],
  ["never", "Never"],
];
let mascot = "often";
try {
  const saved = localStorage.getItem("luludu.mascot");
  // Version 0.11 had only on and off.
  if (saved === "off") mascot = "never";
  else if (mascotChoices.some(([key]) => key === saved)) mascot = saved;
} catch {
  // Storage may be blocked in private browsing.
}
// Poses for daily screens are only for Often.
function lulu(pose, daily = false) {
  if (mascot === "never" || (daily && mascot !== "often")) return null;
  const art = el("span", "lulu " + pose);
  art.setAttribute("aria-hidden", "true");
  return art;
}
function mascotSetting() {
  const change = (v) => {
    mascot = v;
    try {
      localStorage.setItem("luludu.mascot", v);
    } catch {
      notice("Mascot setting only applies until reload");
    }
  };
  const label = "Show Lulu in this browser";
  return field(label, select(mascotChoices, mascot, change, label));
}
function notice(s) {
  clearTimeout(noticeTimer);
  noticeText = t(s);
  showNotice();
  noticeTimer = setTimeout(clearNotice, 6500);
}
function clearNotice() {
  clearTimeout(noticeTimer);
  noticeText = "";
  showNotice();
}
// A dialog covers the page, so it has a notice of its own.
function showNotice() {
  for (const n of document.querySelectorAll(".notice"))
    n.textContent = dialog.contains(n) === dialog.open ? noticeText : "";
}
// Finds the control to focus after the dialog closes, when the one that opened
// it has been redrawn.
let returnFocus = null;
dialog.onclose = () => {
  dialogs++;
  showNotice();
  returnFocus?.()?.focus({ preventScroll: true });
  returnFocus = null;
};
const wordAt = (id, at) => () =>
  document.getElementById(id)?.querySelector('[data-offset="' + at + '"]');
dialog.onclick = (e) => {
  const box = dialog.getBoundingClientRect();
  const inside =
    e.clientX >= box.left &&
    e.clientX <= box.right &&
    e.clientY >= box.top &&
    e.clientY <= box.bottom;
  // The keyboard and some menus report a click at 0, 0.
  if (e.target === dialog && !inside && e.detail) dialog.close();
};
function modal(heading, ...kids) {
  dialogs++;
  const title = heading.matches("h2") ? heading : heading.querySelector("h2");
  panel.replaceChildren(
    el(
      "div",
      "sheet-head",
      heading,
      iconButton("close", "Close", () => dialog.close()),
    ),
    ...kids.filter((x) => x != null),
  );
  dialog.setAttribute("aria-label", title.textContent);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  title.tabIndex = -1;
  title.focus();
  showNotice();
}
// Returns a function that closes the dialog now open. It does nothing if that
// dialog has been closed or replaced while a request was running.
function closeLater() {
  const shown = dialogs;
  return () => {
    if (shown === dialogs) dialog.close();
  };
}
// A short list of choices, all visible.
function segments(values, value, use, label) {
  let changes = 0;
  const box = el("div", "segments"),
    group = "group" + ++groups;
  box.setAttribute("role", "radiogroup");
  box.setAttribute("aria-label", t(label));
  const radios = values.map(([key, text, name = text]) => {
    const radio = el("input");
    radio.type = "radio";
    radio.name = group;
    radio.checked = key === value;
    radio.setAttribute("aria-label", t(name));
    radio.onchange = () => {
      const change = ++changes;
      return attempt(async () => {
        try {
          await use(key);
          value = key;
        } catch (err) {
          // A later choice may still be saved.
          if (change === changes)
            radios.forEach((x, i) => (x.checked = values[i][0] === value));
          throw err;
        }
      });
    };
    box.append(el("label", "", radio, el("span", "", t(text))));
    return radio;
  });
  return box;
}
// The subject tells apart controls that repeat in a list.
function select(values, value, change, label, subject) {
  let changes = 0;
  const e = el("select");
  e.setAttribute(
    "aria-label",
    t(label) + (subject ? " · " + subject : ""),
  );
  for (let v of values) {
    const [key, name] = Array.isArray(v) ? v : [v, v];
    const o = el("option", "", t(String(name)));
    o.value = key;
    e.append(o);
  }
  e.value = value;
  e.onchange = () =>
    attempt(async () => {
      const chosen = e.value,
        latest = ++changes;
      try {
        await change(chosen);
        value = chosen;
      } catch (err) {
        // The choice was not saved, so do not show it. A later one may be.
        if (latest === changes) e.value = value;
        throw err;
      }
    });
  return e;
}
function input(value, label, type = "text") {
  const e = el("input");
  e.type = type;
  e.value = value;
  e.placeholder = t(label);
  e.setAttribute("aria-label", t(label));
  return e;
}
// Controls after the labelled one go beside the label.
const field = (s, e, ...rest) => {
  const label = el("label", "", t(s), e);
  return rest.length ? row(label, ...rest) : label;
};
async function api(a, b = {}) {
  const unreachable = () => {
    throw Error("Cannot reach the server");
  };
  const res = await fetch("/api/" + a, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(user ? { "X-LuluDu-User": user.id } : {}),
    },
    body: JSON.stringify(b),
    // The place in a reading is also saved while the page closes.
    keepalive: a === "position",
  }).catch(unreachable);
  if (res.status === 401) {
    // Reload after a session ends, so nothing still running can show or change
    // the last person's data.
    if (user) location.reload();
    else signIn();
  }
  if (!res.ok) {
    // A proxy in front of the server answers with a page of its own.
    const { error } = await res.json().catch(unreachable);
    throw Object.assign(Error(error), { signIn: res.status === 401 });
  }
  return a === "speech" ? res.blob() : res.json().catch(unreachable);
}
function signIn() {
  document.body.className = "signed-out";
  const name = input("", "Username"),
    password = input("", "Password", "password"),
    error = el("p", "error");
  // The labels are already visible.
  name.placeholder = password.placeholder = "";
  name.autocomplete = "username";
  name.autocapitalize = "none";
  password.autocomplete = "current-password";
  error.setAttribute("role", "alert");
  const form = el(
    "form",
    "",
    lulu(matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "reading"),
    el("h1", "", siteTitle),
    field("Username", name),
    field("Password", password),
    error,
    el("button", "primary", t("Sign in")),
  );
  form.id = "signin";
  form.onsubmit = async (e) => {
    e.preventDefault();
    error.textContent = "";
    try {
      await api("login", { name: name.value, password: password.value });
      await init();
    } catch (err) {
      error.textContent = t(err.message);
    }
  };
  main.replaceChildren(form);
  setThemeColor();
  name.focus();
}
// Each answer holds every setting, so changes are sent one at a time. An answer
// to an earlier change would otherwise undo a later one.
let saving = Promise.resolve();
function save(v) {
  const saved = saving.then(async () => {
    p = await api("save", v);
    if (user.owner) generation = !!p.model;
  });
  saving = saved.catch(() => {});
  return saved;
}
const levels = [1, 2, 3, 4, 5, 6].map((n) => [n, "HSK " + n]);
function language() {
  return select(
    ["English", ...levels.map(([n, s]) => [String(n), s]), "中文"],
    p.immersion,
    async (v) => {
      await save({ immersion: v });
      shell();
      await render();
    },
    "English / 中文",
  );
}
function shell() {
  document.documentElement.lang = p.immersion === "中文" ? "zh-CN" : "en";
  $("#title").textContent = t(page);
  $("nav").replaceChildren(
    ...["Library", "Vocabulary", "Settings"].map((s) => {
      const b = labelled(s.toLowerCase(), s, () => go(s));
      if (page === s) b.setAttribute("aria-current", "page");
      return b;
    }),
  );
  setThemeColor();
}
// Phone browsers color the area around the page to match its top.
function setThemeColor() {
  const bar = document.body.className ? document.documentElement : $("#top");
  $('meta[name="theme-color"]').content =
    getComputedStyle(bar).backgroundColor;
}
matchMedia("(prefers-color-scheme: dark)").addEventListener(
  "change",
  setThemeColor,
);
async function go(s) {
  pageNo = 0;
  query = "";
  filter = "";
  filterLevel = p.level;
  await show(s);
  window.scrollTo(0, 0);
}
// Leaving a reading keeps the search, filters and place in the Library.
async function backToLibrary() {
  await show("Library");
  window.scrollTo(0, libraryScroll);
}
function show(s) {
  stop();
  savePlaceNow();
  leavePage();
  clearTimeout(searchTimer);
  clearNotice();
  // A word still being looked up must not open over the next screen.
  dialogs++;
  if (dialog.open) dialog.close();
  page = s;
  // The controls of a closed reading must not stay while the next screen loads.
  if (r) main.replaceChildren();
  r = null;
  $("#filters")?.remove();
  remember();
  shell();
  return render();
}
async function render() {
  clearTimeout(jobTimer);
  if (r) return drawReader();
  const drawing = {
    Library: library,
    Vocabulary: vocabulary,
    Settings: settings,
  }[page]();
  // The function above has already counted this visit.
  const v = visit;
  try {
    await drawing;
  } catch (err) {
    if (v === visit && !err.signIn) failed(err, render);
  }
}
function failed(err, again) {
  main.replaceChildren(
    el(
      "div",
      "empty",
      lulu("puzzled"),
      head("p", err.message),
      btn("Try again", again),
    ),
  );
}
// The address shows the open screen, so that Back, Forward and reload work.
function address() {
  if (r) return "#read/" + encodeURIComponent(r.id);
  return page === "Library" ? "" : "#" + page.toLowerCase();
}
function remember() {
  if (location.hash !== address())
    history.pushState(null, "", location.pathname + address());
}
async function openAddress() {
  const [name, id] = location.hash.slice(1).split("/");
  if (name === "read" && id) {
    page = "Library";
    filterLevel ??= p.level;
    shell();
    const opening = openRead(decodeURIComponent(id)),
      v = visit;
    return opening.catch(async (err) => {
      if (err.signIn || v !== visit) return;
      // Replace the address, or Back would only return here.
      history.replaceState(null, "", location.pathname);
      await go("Library");
      notice(err.message);
    });
  }
  const s = ["Vocabulary", "Settings"].find((x) => x.toLowerCase() === name);
  if (!s && r) return backToLibrary();
  return go(s ?? "Library");
}
window.onpopstate = () => {
  if (!p) return;
  // Back closes what is open on top of the screen first.
  if (dialog.open || !$("#gloss").hidden) {
    dialog.close();
    closeGloss();
    remember();
  } else attempt(openAddress);
};
function filters(kind) {
  const q = input(
    query,
    kind === "Library" ? "Search title or text" : "Hanzi, pinyin or English",
    "search",
  );
  // The full label does not fit on a phone.
  q.placeholder = t("Search");
  q.enterKeyHint = "search";
  const apply = () => {
    clearTimeout(searchTimer);
    // Phone keyboards add a space after a word.
    query = q.value.trim();
    pageNo = 0;
    return render();
  };
  const soon = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => attempt(apply), 300);
  };
  // A Chinese keyboard shows pinyin until the word is chosen.
  q.oninput = (e) => {
    if (!e.isComposing) soon();
  };
  q.addEventListener("compositionend", soon);
  q.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    // Close the keyboard of a phone to show the results.
    if (matchMedia("(pointer: coarse)").matches) q.blur();
    attempt(apply);
  };
  const change = (level) => {
    filterLevel = level;
    // The Library opens at this level next time.
    if (level && kind === "Library") attempt(() => save({ level }));
    return apply();
  };
  const bar = el(
    "div",
    "",
    el(
      "div",
      "levels",
      el("span", "muted", "HSK"),
      segments(
        [[0, "All", "All levels"], ...levels.map(([n, s]) => [n, String(n), s])],
        filterLevel,
        change,
        "Level",
      ),
    ),
    el("div", "find", icon("search"), q),
    select(
      [["", "All states"], ...(kind === "Library" ? statuses : states)],
      filter,
      (v) => {
        filter = v;
        return apply();
      },
      "State",
    ),
  );
  bar.id = "filters";
  return bar;
}
// Draws a list with its filters. The filters stay in place while the list
// changes, so that typing is not interrupted.
function listScreen(kind, above, below) {
  const refocus = rememberFocus(main);
  if (!$("#filters"))
    main.replaceChildren(el("div", "above"), filters(kind), el("div", "below"));
  $(".above").replaceChildren(...above.filter(Boolean));
  $(".below").replaceChildren(...below.filter(Boolean));
  refocus();
}
function emptyList(pose, text) {
  return el(
    "div",
    "empty",
    lulu(pose),
    head("p", text),
    query || filter || filterLevel
      ? btn("Show all", () => {
          query = "";
          filter = "";
          filterLevel = 0;
          $("#filters")?.remove();
          return render();
        })
      : null,
  );
}
const statuses = ["Unread", "In progress", "Read"],
  states = ["New", "Known"];
function pages(rows) {
  const turn = (by) => async () => {
    pageNo += by;
    await render();
    $("#filters")?.scrollIntoView();
  };
  return row(
    pageNo ? btn("Previous", turn(-1)) : null,
    rows.length > 25 ? btn("Next", turn(1)) : null,
  );
}
const kinds = [
  ["Reading", "Prose"],
  ["Dialogues", "Dialogues"],
  ["Songs", "Songs"],
];
// The counts follow the search, level and state, so a match in another tab shows.
function kindTabs(counts) {
  return el(
    "div",
    "tabs",
    ...kinds.map(([k, name]) => {
      const tab = btn(name, () => {
        kind = k;
        pageNo = 0;
        return render();
      });
      tab.append(" ", el("span", "count", String(counts[k] ?? 0)));
      tab.setAttribute("aria-pressed", String(k === kind));
      return tab;
    }),
  );
}
let finishedReading = false,
  // The tab and level that the suggested reading was chosen for.
  suggestedFor = "";
async function library() {
  const v = ++visit;
  const { rows, resume, counts } = await api("library", {
    kind,
    q: query,
    level: filterLevel,
    status: filter,
    page: pageNo,
  });
  if (v !== visit) return;
  // The last reading on a page can leave the list when its status changes.
  if (!rows.length && pageNo) {
    pageNo--;
    return library();
  }
  // Without a reading to continue, the suggestion stays during a search.
  const choice = kind + filterLevel,
    searching = choice === suggestedFor && $("#filters");
  suggestedFor = choice;
  const suggestion =
    (!resume && searching && $(".continue")) ||
    continueBlock(
      resume ?? rows.find((x) => x.status === "Unread") ?? rows[0],
      !!resume,
    );
  const jobs = el("section");
  listScreen(
    "Library",
    [
      generation
        ? btn("Generate readings", generate, "generate")
        : null,
      suggestion,
      kindTabs(counts),
    ],
    [
      ...rows.slice(0, 25).map(readingRow),
      rows.length
        ? null
        : emptyList(
            query ? "puzzled" : filter === "Unread" ? "nap" : "books",
            "No matching readings",
          ),
      pages(rows),
      jobs,
    ],
  );
  attempt(() => updateJobs(jobs));
}
function continueBlock(x, started) {
  if (!x) return null;
  const pose = finishedReading ? "finished" : started ? "books" : "hello";
  finishedReading = false;
  const b = btn("", () => openRead(x.id), "continue");
  b.append(
    el(
      "span",
      "",
      el("small", "", t(started ? "Continue reading" : "Start reading")),
      hanzi("strong", x.title),
      el("small", "", x.en),
    ),
    lulu(pose, pose !== "hello") ?? "",
    icon("forward"),
  );
  return b;
}
function readingRow(x) {
  const open = btn("", () => openRead(x.id), "open");
  open.append(
    hanzi("strong", x.title),
    el("span", "", x.en),
    el(
      "small",
      "",
      [
        filterLevel ? null : "HSK " + x.level,
        x.characters + " " + t("characters"),
        // The icon beside it shows Unread.
        x.status === "Unread" ? null : t(x.status),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  );
  const icons = { Unread: "unread", "In progress": "progress", Read: "read" };
  const status = el(
    "label",
    "status",
    icon(icons[x.status]),
    select(
      statuses,
      x.status,
      async (status) => {
        const v = visit;
        await api("status", { id: x.id, status });
        unsaved.delete(x.id);
        if (v === visit) await render();
      },
      "Reading status",
      x.title,
    ),
  );
  status.title = t(x.status);
  return el("div", "item", open, status);
}
let showJobs = false;
async function updateJobs(box) {
  const jobs = await api("jobs").catch(() => null);
  if (!box.isConnected) return;
  clearTimeout(jobTimer);
  // Keep trying, because the connection may come back.
  if (!jobs) {
    jobTimer = setTimeout(() => updateJobs(box), 5000);
    return;
  }
  const refocus = rememberFocus(box);
  const before = box.querySelector("details")?.open;
  box.replaceChildren();
  if (!jobs.length) return;
  const summary = el(
    "details",
    "",
    head("summary", "Generation history"),
  );
  summary.open = before ?? jobs.some((j) => j.status !== "Saved");
  box.append(summary);
  const cancellable = new Set();
  for (const [index, j] of jobs.entries()) {
    const line = row(el("small", "", String(index + 1) + ". " + t(j.status)));
    if (j.status === "Saved") line.append(btn(j.title, () => openRead(j.id)));
    else if (["Failed", "Cancelled"].includes(j.status))
      line.append(
        el("span", "", t(j.error)),
        generation
          ? named(
              btn("Retry", async () => {
                await api("retry", { id: j.id });
                await updateJobs(box);
              }),
              index + 1,
            )
          : "",
      );
    else if (!cancellable.has(j.batch)) {
      // One button stops all readings of a batch, so show it once.
      cancellable.add(j.batch);
      line.append(
        btn("Cancel batch", async () => {
          await api("cancel", { batch: j.batch });
          await updateJobs(box);
        }),
      );
    }
    summary.append(line);
  }
  if (jobs.some((j) => ["Generating", "Queued"].includes(j.status))) {
    summary.firstChild.after(lulu("thinking", true) ?? "");
    jobTimer = setTimeout(() => updateJobs(box), 1500);
  }
  refocus();
  // The list is below the readings, so a new batch would go unnoticed.
  if (showJobs) {
    showJobs = false;
    summary.firstChild.focus({ preventScroll: true });
    summary.scrollIntoView({ block: "center" });
  }
}
function generate() {
  const level = select(levels, p.level, () => {}, "Level"),
    qty = input(5, "Quantity", "number"),
    topic = input("", "Topic"),
    length = select(
      [
        [3, "Short"],
        [6, "Medium"],
        [12, "Long"],
      ],
      6,
      () => {},
      "Length",
    );
  qty.min = 1;
  qty.max = 50;
  modal(
    head("h2", "Generate readings"),
    field("Level", level),
    field("Quantity", qty),
    field("Length", length),
    field("Optional topic", topic),
    el(
      "div",
      "sheet-actions",
      btn(
        "Generate",
        async () => {
          const close = closeLater();
          await api("generate", {
            level: +level.value,
            quantity: +qty.value,
            topic: topic.value,
            length: +length.value,
          });
          close();
          if (page !== "Library" || r) return;
          showJobs = true;
          await render();
        },
        "primary",
      ),
    ),
  );
}
async function openRead(id) {
  const v = ++visit;
  savePlaceNow();
  // A word of the last reading must not open over this one.
  dialogs++;
  if (page === "Library" && !r) libraryScroll = window.scrollY;
  clearTimeout(searchTimer);
  stop();
  // A place still being saved is newer than the one the server has.
  const place = unsaved.get(id);
  const next = await api("read", { id });
  if (v !== visit) return;
  if (place) next.position = place;
  clearNotice();
  // The last reading could be used while this one loaded.
  dialogs++;
  if (dialog.open) dialog.close();
  closeGloss();
  stop();
  r = next;
  active = r.position;
  reveals = new Set();
  remember();
  drawReader();
  showPlace();
}
// The reading bar stays at the top of Page view.
const barBottom = () =>
  $("#bar") ? $("#bar").getBoundingClientRect().height : 0;
// Puts the saved sentence at the top of the screen. The scroll handler then
// leaves the saved place alone until the reader scrolls.
let placed = null;
function showPlace() {
  window.scrollTo(0, 0);
  const line = document.getElementById(active);
  if (active !== r.body[0][0].id && line)
    window.scrollBy(0, line.getBoundingClientRect().top - barBottom() - 8);
  placed = window.scrollY;
}
function scrollActive() {
  requestAnimationFrame(() =>
    document.getElementById(active)?.scrollIntoView({ block: "nearest" }),
  );
}
// The server uses the turn to ignore an earlier place that arrives late. They
// are sent without waiting, because the page may be about to close.
const tab = Math.random().toString(36).slice(2);
let turn = 0;
const unsaved = new Map();
async function position(s) {
  // The title is not a place in the text.
  if (!r || s === r.titleSentence) return;
  active = s.id;
  document.querySelector(".current")?.classList.remove("current");
  document.getElementById(active)?.classList.add("current");
  const { id, status, opened } = r;
  const place = active;
  unsaved.set(id, place);
  try {
    await api("position", {
      id,
      position: place,
      status,
      opened,
      tab,
      turn: ++turn,
    });
  } finally {
    if (unsaved.get(id) === place) unsaved.delete(id);
  }
}
async function pref(k, v) {
  const before = r;
  await save({ [k]: v });
  if (r !== before) return;
  drawReader();
  if (k === "view") showPlace();
}
function leavePage() {
  clearTimeout(scrollTimer);
  scrollTimer = null;
  closeGloss();
  document.body.className = "";
  document.title = siteTitle;
}
const siteTitle = document.title;
let scrollTimer = null;
// The bar at the top of both reading views. Page view has Chinese text.
function readingBar() {
  const printed = p.view === "Page";
  const back = printed
    ? quiet("返回", "Back to library", backToLibrary)
    : btn("Back to library", backToLibrary, "quiet");
  const listenTo = printed
    ? quiet("听", "Play reading", playReading)
    : iconButton("sound", "Play reading", playReading);
  back.prepend(icon("back"));
  if (printed) listenTo.prepend(icon("sound"));
  const bar = row(
    back,
    row(
      listenTo,
      printed
        ? quiet("版式", "Text and view", pageMenu)
        : iconButton("text", "Text and view", pageMenu),
    ),
  );
  bar.id = "bar";
  return bar;
}
function addWords(line, s) {
  // A line must not start with a closing mark or end with an opening one, so
  // each word is kept together with the marks beside it.
  let group = null,
    opening = "";
  for (const token of s.tokens) {
    if (!token.word) {
      const [, closing, between, next] = token.w.match(
        /^([\p{Pe}\p{Pf}\p{Po}]*)(.*?)([\p{Ps}\p{Pi}]*)$/su,
      );
      (group ?? line).append(closing);
      line.append(between);
      opening = next;
      group = null;
      continue;
    }
    const b = btn(
      "",
      async () => {
        returnFocus = wordAt(s.id, token.at);
        playWord(token.w, token.py);
        attempt(() => position(s));
        await word(token.w, s.zh, token.py, true, inSentence(token, s));
      },
      "token",
    );
    b.dataset.offset = token.at;
    b.append(
      token.py &&
        (p.pinyin === "All" ||
          (p.pinyin === "Unfamiliar" && !r.familiar.includes(token.w)))
        ? el("ruby", "", token.w, el("rt", "", token.py))
        : token.w,
    );
    group = el("span", "group", opening, b);
    opening = "";
    line.append(group);
  }
  line.append(opening);
}
function drawReader() {
  if (p.view === "Page") return drawPage();
  leavePage();
  document.body.className = "study";
  const refocus = rememberFocus(main);
  const title = hanzi("h1", "");
  title.id = r.titleSentence.id;
  addWords(title, r.titleSentence);
  main.replaceChildren(
    readingBar(),
    title,
    el("p", "muted", r.en),
    el(
      "small",
      "",
      "HSK " +
        r.level +
        " · " +
        t(r.status) +
        " · " +
        t("Level coverage") +
        " " +
        Math.round((100 * r.inside) / r.total) +
        "%",
    ),
  );
  for (const para of r.body) {
    const article = el("article");
    for (const s of para) {
      const line = el("div", "han");
      line.lang = "zh-CN";
      addWords(line, s);
      const section = el(
        "section",
        "sentence" + (active === s.id ? " current" : ""),
        s.speaker ? el("small", "", s.speaker) : null,
        line,
        row(
          iconButton("sound", "Play sentence", () => play([s], 0)),
          p.translation === "On demand"
            ? iconButton(
                "translate",
                reveals.has(s.id) ? "Hide translation" : "Show translation",
                () => {
                  attempt(() => position(s));
                  reveals.has(s.id) ? reveals.delete(s.id) : reveals.add(s.id);
                  drawReader();
                  document
                    .getElementById(s.id)
                    ?.querySelectorAll(".row button")[1]
                    ?.focus();
                },
              )
            : null,
        ),
      );
      section.id = s.id;
      section.onclick = (e) => {
        if (!e.target.closest("button")) attempt(() => position(s));
      };
      if (
        p.translation === "Shown" ||
        (p.translation === "On demand" && reveals.has(s.id))
      )
        section.append(el("p", "translation", s.en));
      article.append(section);
    }
    main.append(article);
  }
  if (r.notes.length)
    main.append(
      el(
        "details",
        "",
        head("summary", "Notes"),
        ...r.notes.map((note) => el("p", "", note.zh + " · " + note.en)),
      ),
    );
  const read = r.status === "Read";
  main.append(
    el(
      "div",
      "ending row",
      read ? lulu("finished", true) : null,
      read
        ? btn("Next reading", finish)
        : btn(
            "Mark as read",
            async () => {
              const finished = r;
              stop();
              Object.assign(
                finished,
                await api("status", { id: finished.id, status: "Read" }),
              );
              unsaved.delete(finished.id);
              finishedReading = true;
              finished.status = "Read";
              if (r !== finished) return;
              // It may have been started again while this was saved.
              stop();
              drawReader();
              $(".ending").scrollIntoView({ block: "nearest" });
              notice("Read");
            },
            "primary",
          ),
    ),
  );
  showPlayer();
  setThemeColor();
  refocus();
}
// Page view. Nothing on the page shows that it is study material. Its few
// controls have Chinese text, with labels for screen readers in the chosen
// language.
function quiet(zh, label, fn) {
  const b = btn("", fn, "quiet");
  b.textContent = zh;
  b.lang = "zh-CN";
  b.setAttribute("aria-label", t(label));
  return b;
}
function pageWord(token, s) {
  // A button cannot sit inside a line of justified text.
  const w = el("span", "word", token.w);
  w.tabIndex = -1;
  w.dataset.offset = token.at;
  w.setAttribute("role", "button");
  w.onclick = () => attempt(() => gloss(w, token, s));
  w.onkeydown = async (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    await attempt(() => gloss(w, token, s));
    $("#gloss button")?.focus();
  };
  return w;
}
function drawPage() {
  // Changing the text size moves every line, so find the place by sentence.
  const before = window.scrollY && topLine();
  const top = before && before.getBoundingClientRect().top;
  document.body.className =
    "page theme-" +
    p.theme.toLowerCase() +
    " text-" +
    p.textSize.toLowerCase().replace(" ", "-");
  document.title = r.title;
  const sentences = r.body.flat();
  const length = sentences
    .map((s) => s.zh.match(/\p{Script=Han}/gu)?.length ?? 0)
    .reduce((a, b) => a + b, 0);
  const title = hanzi("h1", "");
  title.id = r.titleSentence.id;
  for (const token of r.titleSentence.tokens)
    title.append(token.word ? pageWord(token, r.titleSentence) : token.w);
  const article = el(
    "article",
    "",
    title,
    // Native adults read about 300 to 500 characters a minute.
    el(
      "p",
      "byline",
      "全文约 " + length + " 字 · " + Math.ceil(length / 400) + " 分钟",
    ),
  );
  article.lang = "zh-CN";
  const song = r.kind === "Songs";
  article.classList.toggle("song", song);
  for (const para of r.body) {
    let block = null,
      open = false;
    // Some texts have straight quotes. Print them as Chinese ones.
    const quotes = (text) =>
      text.replaceAll('"', () => ((open = !open) ? "“" : "”"));
    // Browsers do not end a line between ” and “, which stretches the text.
    const punctuation = (text) =>
      quotes(text)
        .split(/(?<=[”’」）》])(?=[“‘「（《])/u)
        .flatMap((part, i) => (i ? [el("wbr"), part] : [part]));
    for (const s of para) {
      // Each spoken line and the text after it start a paragraph. Other
      // sentences run together.
      if (!block || s.speaker || block.className === "speech") {
        block = el("p", s.speaker ? "speech" : "");
        article.append(block);
      }
      if (s.speaker) block.append(el("span", "speaker", s.speaker + "："));
      if (song && block.childElementCount) block.append(el("br"));
      const sentence = el("span", "line");
      sentence.id = s.id;
      if (/^[“‘「（《"]/.test(s.zh)) block.append(el("wbr"));
      for (const token of s.tokens) {
        if (!token.word) {
          sentence.append(...punctuation(token.w));
          continue;
        }
        sentence.append(pageWord(token, s));
      }
      block.append(sentence);
    }
  }
  // Tab stops at one word. The arrow keys move between words.
  const words = [...article.querySelectorAll(".word")];
  if (words[0]) words[0].tabIndex = 0;
  article.onfocusin = (e) => {
    article.querySelector('[tabindex="0"]').tabIndex = -1;
    e.target.tabIndex = 0;
  };
  article.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    words[words.indexOf(e.target) + step]?.focus();
  };
  const refocus = rememberFocus(main);
  const ending = row(
    r.status === "Read"
      ? quiet("下一篇", "Next reading", finish)
      : quiet("读完", "Finish", finish),
  );
  ending.classList.add("ending");
  main.replaceChildren(readingBar(), article, ending);
  const after = before && document.getElementById(before.id);
  if (after) {
    window.scrollBy(0, after.getBoundingClientRect().top - top);
    placed = window.scrollY;
  }
  showPlayer();
  setThemeColor();
  refocus();
}
// The first sentence on screen in Page view.
const topLine = () =>
  [...document.querySelectorAll(".page .line")].find(
    (e) => e.getBoundingClientRect().bottom > barBottom() + 4,
  );
// Marks the reading as read and offers the next one in its place.
async function finish() {
  const v = visit,
    finished = r,
    first = finished.status !== "Read";
  // The reading opens at the start next time, so its last place is not saved.
  clearTimeout(scrollTimer);
  scrollTimer = null;
  // A playing reading would save its place again.
  stop();
  if (first)
    Object.assign(
      finished,
      await api("status", { id: finished.id, status: "Read" }),
    );
  unsaved.delete(finished.id);
  if (r === finished) stop();
  finished.status = "Read";
  finished.finished = first;
  const { rows } = await api("library", {
    kind: finished.kind,
    q: "",
    level: finished.level,
    status: "Unread",
    page: 0,
  });
  if (v !== visit) return;
  finishedReading = true;
  const [next] = rows;
  if (!first) return next ? openRead(next.id) : go("Library");
  const ending = $(".ending");
  ending.replaceChildren(
    lulu("finished", true) ?? "",
    hanzi("p", "已读"),
    next
      ? quiet("下一篇：" + next.title, "Next reading", () => openRead(next.id))
      : quiet("返回", "Back to library", backToLibrary),
  );
  ending.lastChild.setAttribute(
    "aria-label",
    next ? withColon("Next reading") + next.title : t("Back to library"),
  );
  ending.lastChild.focus({ preventScroll: true });
  ending.scrollIntoView({ block: "nearest" });
}
function pageMenu() {
  closeGloss();
  returnFocus = () =>
    [...document.querySelectorAll("#bar button")].at(-1);
  const option = (k, name, values) =>
    el(
      "div",
      "option",
      el("span", "", t(name)),
      segments(values, p[k], (v) => pref(k, v), name),
    );
  modal(
    head("h2", "Text and view"),
    el(
      "div",
      "option",
      el("span", "", t("View")),
      segments(
        [
          ["Page", "Page view"],
          ["Study", "Study view"],
        ],
        p.view,
        async (v) => {
          dialog.close();
          await pref("view", v);
        },
        "View",
      ),
    ),
    ...(p.view === "Page"
      ? [
          option("textSize", "Text size", [
            ["Small", "Small"],
            ["Medium", "Medium"],
            ["Large", "Large"],
            ["Extra large", "Extra large"],
          ]),
          option("theme", "Background", [
            ["Light", "Light"],
            ["Paper", "Paper"],
            ["Dark", "Dark"],
          ]),
        ]
      : [
          option("pinyin", "Pinyin", [
            ["All", "All words"],
            ["Unfamiliar", "New words"],
            ["Off", "Off"],
          ]),
          option("translation", "English translation", [
            ["Hidden", "Hidden"],
            ["On demand", "On demand"],
            ["Shown", "Shown"],
          ]),
        ]),
  );
}
// A small note at the bottom of the screen for the selected word.
async function gloss(target, token, s) {
  if (target.classList.contains("selected")) return closeGloss();
  closeGloss();
  target.classList.add("selected");
  const inTitle = s === r.titleSentence;
  if (inTitle) ignoreScroll();
  playWord(token.w, token.py);
  // A place that cannot be saved must not hide the meaning.
  attempt(() => position(s));
  const x = await api("word", {
    w: token.w,
    context: s.zh,
    exposure: true,
  }).catch((err) => {
    // Otherwise the next tap would only clear the selection.
    if (target.classList.contains("selected")) closeGloss();
    throw err;
  });
  if (!target.isConnected || !target.classList.contains("selected")) return;
  const [form] = likelyFirst(x.forms, token.py);
  const found = inSentence(token, s);
  const common = form && withColon("Common meanings") + commonMeaning(form);
  const box = $("#gloss");
  const english = el("p", "", s.en);
  english.hidden = true;
  const translation = labelled("translate", "Translate", () => {
    english.hidden = !english.hidden;
    // On a low screen the end of the note is out of view.
    if (!english.hidden) box.scrollTop = box.scrollHeight;
    translation.setAttribute("aria-pressed", String(!english.hidden));
    uncover();
  });
  translation.setAttribute("aria-pressed", "false");
  const save = btn("", async () => {
    await toggleSaved(x, form, token.py, s.zh, found);
    showSaved();
  });
  const showSaved = () => {
    save.replaceChildren(
      icon(x.saved ? "saved" : "save"),
      t(x.saved ? "Saved" : "Save"),
    );
    save.setAttribute("aria-pressed", String(!!x.saved));
  };
  showSaved();
  const others = otherReadings(x.forms, token.py);
  box.replaceChildren(
    el(
      "div",
      "word-head",
      hanzi("strong", token.w),
      el("span", "", token.py || form?.[0] || ""),
      iconButton("close", "Close", closeGloss),
    ),
    el("p", "", found.en ?? common ?? t("No dictionary entry")),
    ...phraseLines(found),
    others.length
      ? el(
          "p",
          "others",
          t("Also pronounced") + " ",
          ...others.map(([other]) => listen(token.w, other, other)),
        )
      : "",
    english,
    row(
      labelled("sound", "Play", () => playWord(token.w, token.py)),
      translation,
      save,
      labelled("more", "More", () => {
        closeGloss();
        returnFocus = wordAt(s.id, token.at);
        return word(token.w, s.zh, token.py, false, found);
      }),
    ),
  );
  box.lastChild.classList.add("actions");
  box.hidden = false;
  // Keep the selected word above the note.
  function uncover() {
    // The note may still be moving, so measure where it will be.
    const covered =
      target.getBoundingClientRect().bottom -
      (window.innerHeight -
        box.offsetHeight -
        parseFloat(getComputedStyle(box).bottom));
    if (covered <= -16) return;
    window.scrollBy(0, covered + 16);
    if (inTitle) ignoreScroll();
  }
  uncover();
}
function closeGloss() {
  const box = $("#gloss"),
    selected = document.querySelector(".word.selected");
  if (box.contains(document.activeElement))
    selected?.focus({ preventScroll: true });
  box.hidden = true;
  selected?.classList.remove("selected");
}
document.addEventListener("click", (e) => {
  // The path still includes a button that has just been replaced.
  const inside = e
    .composedPath()
    .some((n) => n.id === "gloss" || n.classList?.contains("word"));
  if (!inside) closeGloss();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeGloss();
});
// Remember the first sentence still on screen, so the reading opens there.
function savePlace() {
  scrollTimer = null;
  if (placed !== null && Math.abs(window.scrollY - placed) < 4) return;
  placed = null;
  // A playing reading saves its own place, and a finished one starts again.
  if ((reading && !paused) || r?.finished) return;
  const s = r?.body.flat().find((s) => s.id === topLine()?.id);
  if (s && s.id !== active) attempt(() => position(s));
}
// Leaves the saved place alone until the reader scrolls from here.
function ignoreScroll() {
  clearTimeout(scrollTimer);
  scrollTimer = null;
  placed = window.scrollY;
}
// Saves the place without waiting when the reader leaves soon after scrolling.
function savePlaceNow() {
  if (scrollTimer === null) return;
  clearTimeout(scrollTimer);
  savePlace();
}
window.addEventListener("scroll", () => {
  clearTimeout(scrollTimer);
  scrollTimer = document.body.classList.contains("page")
    ? setTimeout(savePlace, 800)
    : null;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) savePlaceNow();
});
// The server sends the usual entry first. Put those with the pinyin of the
// sentence before the others.
const likelyFirst = (forms, py) =>
  [...forms].sort((a, b) => (b[0] === py) - (a[0] === py));
// Plays one reading of a word that has several.
function listen(w, py, text) {
  const play = () => playWord(w, py);
  const b = text ? btn("", play, "link") : iconButton("sound", "Play word", play);
  if (text) b.textContent = text;
  b.setAttribute("aria-label", t("Play word") + " " + py);
  return b;
}
// One entry for each pronunciation other than the one in the sentence.
function otherReadings(forms, py) {
  const plain = (s) => s.toLowerCase().replaceAll(" ", "");
  const seen = new Set([plain(py || forms[0]?.[0] || "")]);
  return likelyFirst(forms, py).filter(([other]) => {
    if (seen.has(plain(other))) return false;
    seen.add(plain(other));
    return true;
  });
}
// What a reading says about a word in its sentence or title.
const inSentence = (token, s) => ({
  title: s === r.titleSentence,
  at: token.at,
  translation: s.en,
  en: token.en,
  sense: token.sense,
  phrases: (s.phrases ?? []).filter((x) => x.at <= token.at && x.end >= token.end),
});
const phraseLines = ({ phrases = [] }) =>
  phrases.map((x) => el("p", "", x.w + " = " + x.en));
const commonMeaning = (form) => form?.[1].slice(0, 2).join("; ") ?? "";
// Adds the word and its sentence to the Anki list, or takes it off again.
async function toggleSaved(x, form, py, zh, found) {
  if (x.saved) await api("unsaveWord", { w: x.w });
  else
    await api("saveWord", {
      w: x.w,
      py: py || form?.[0] || "",
      en: found.en ?? commonMeaning(form),
      zh,
      translation: found.translation ?? "",
    });
  x.saved = !x.saved;
}
// All dictionary entries, with the sense used in the sentence marked.
function senseList(w, forms, sense) {
  const used = forms.find(([, senses]) => senses.includes(sense));
  return [...forms]
    .sort((a, b) => (b === used) - (a === used))
    .map((form) =>
      el(
        "div",
        "form",
        el("h3", "", form[0], listen(w, form[0])),
        el(
          "ol",
          "",
          ...form[1].map((s) =>
            el("li", "", form === used && s === sense ? el("mark", "", s) : s),
          ),
        ),
      ),
    );
}
// The sentence of a word, with the word marked.
function example(w, context, at) {
  const start = at ?? context.indexOf(w);
  if (!context) return null;
  if (start < 0) return hanzi("p", context, "example");
  const line = hanzi("p", context.slice(0, start), "example");
  line.append(el("strong", "", w), context.slice(start + w.length));
  return line;
}
async function word(w, context = "", py = "", exposure = true, found = {}) {
  const opening = ++dialogs;
  const x = await api("word", { w, context, exposure }),
    s = x.familiarity || "New";
  if (opening !== dialogs) return;
  const forms = likelyFirst(x.forms, py);
  // The number of the dialog is from before the change was saved.
  async function refresh(shown) {
    const place = dialog.scrollTop,
      at = [...panel.querySelectorAll("button")].indexOf(document.activeElement);
    if (r) {
      const open = r;
      const known = await api("word", { w });
      open.familiar = open.familiar.filter((k) => k !== w);
      if (known.familiarity === "Known") open.familiar.push(w);
      if (r !== open) return;
      drawReader();
    } else if (page === "Vocabulary") await render();
    // The dialog may have been closed, or show something else by now.
    if (shown !== dialogs) return;
    await word(w, context, py, false, found);
    if (!dialog.open) return;
    dialog.scrollTop = place;
    panel.querySelectorAll("button")[at]?.focus({ preventScroll: true });
  }
  const shownPinyin = py || forms[0]?.[0];
  modal(
    el(
      "div",
      "word-head",
      hanzi("h2", w),
      el("span", "", shownPinyin ?? ""),
      iconButton("sound", "Play word", () => playWord(w, shownPinyin)),
    ),
    el(
      "small",
      "",
      [
        x.level ? "HSK " + x.level : t("Outside this edition"),
        t(s),
        t("Encounters") + " " + (x.encounters || 0),
        x.seen
          ? t("Last seen") + " " + new Date(x.seen).toLocaleDateString(document.documentElement.lang)
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    found.en
      ? head("h3", found.title ? "In this title" : "In this sentence")
      : null,
    found.en ? el("p", "meaning", found.en) : null,
    ...phraseLines(found),
    example(w, context || x.context || "", context ? found.at : undefined),
    found.translation ? el("p", "muted", found.translation) : null,
    head("h3", forms.length ? "All readings and senses" : "No dictionary entry"),
    ...senseList(w, forms, found.sense),
    head("h3", "Characters"),
    row(
      ...[...new Set(w)].map((c) => {
        const b = btn("", () =>
          character(c, () => word(w, context, py, false, found)),
        );
        b.append(c);
        b.lang = "zh-CN";
        return b;
      }),
    ),
    el(
      "div",
      "sheet-actions",
      btn(s === "Known" ? "Undo known" : "I know this word", async () => {
        const shown = dialogs;
        await api("known", { w, known: s !== "Known" });
        await refresh(shown);
      }),
      btn(x.saved ? "Remove from Anki list" : "Save for Anki", async () => {
        const shown = dialogs;
        await toggleSaved(x, forms[0], py, context || x.context || "", found);
        await refresh(shown);
      }),
    ),
  );
}
async function character(c, back) {
  const opening = ++dialogs;
  const x = await api("character", { c });
  if (opening !== dialogs) return;
  modal(
    el("div", "word-head", hanzi("h2", c)),
    ...senseList(c, x.forms),
    x.words.length ? head("h3", "Words containing this character") : null,
    row(
      ...x.words.map((x) => {
        const b = btn("", () => word(x.w));
        b.append(hanzi("span", x.w), " · HSK " + x.level);
        return b;
      }),
    ),
    el(
      "div",
      "sheet-actions",
      btn("Back", back),
      btn(x.known ? "Undo known" : "I know this character", async () => {
        const shown = dialogs;
        await api("charKnow", { c, known: !x.known });
        if (page === "Vocabulary" && !r) await render();
        if (shown === dialogs) await character(c, back);
      }),
    ),
  );
}
async function vocabulary() {
  const v = ++visit;
  const d = await api("vocab", {
    q: query,
    level: filterLevel,
    state: filter,
    page: pageNo,
  });
  if (v !== visit) return;
  if (!d.rows.length && pageNo) {
    pageNo--;
    return vocabulary();
  }
  const part = (label, n, of) => t(label) + " " + n + " / " + of;
  listScreen(
    "Vocabulary",
    [
      el(
        "p",
        "muted",
        part("Known words", d.known, d.words) +
          " · " +
          part("Known characters", d.charKnown, d.chars),
      ),
      d.saved.length ? savedWords(d.saved) : null,
    ],
    [
      ...d.rows.slice(0, 25).map((x) => {
        const b = btn("", () => word(x.w, "", x.form?.[0]), "entry");
        b.append(
          hanzi("strong", x.w),
          el("span", "", x.form?.[0] ?? ""),
          el("span", "", x.form?.[1]?.slice(0, 2).join(", ") ?? ""),
          el(
            "small",
            "",
            filterLevel ? "" : "HSK " + x.level + " ",
            x.familiarity === "Known" ? icon("read") : "",
            x.familiarity === "Known" ? t("Known") : "",
          ),
        );
        return b;
      }),
      d.rows.length
        ? null
        : emptyList(query ? "puzzled" : "nap", "No matching words"),
      pages(d.rows),
    ],
  );
}
function savedWords(saved) {
  return el(
    "details",
    "",
    el("summary", "", t("Saved for Anki") + " · " + saved.length),
    ...saved.map((x) =>
      row(
        hanzi("strong", x.w),
        el("span", "", [x.py, x.en].filter(Boolean).join(" · ")),
        hanzi("small", x.zh),
        named(
          btn("Remove", async () => {
            await api("unsaveWord", { w: x.w });
            if (page !== "Vocabulary") return;
            await render();
            $(".above details")?.setAttribute("open", "");
          }),
          x.w,
        ),
      ),
    ),
    head("p", "In Anki, choose File → Import and select the downloaded file."),
    row(
      btn("Download for Anki", async () =>
        download((await api("exportAnki")).text, "text/plain", "luludu-anki.txt"),
      ),
      btn("Clear list", () =>
        modal(
          head("h2", "Remove all words from the Anki list?"),
          btn(
            "Clear list",
            async () => {
              const close = closeLater();
              await api("clearSaved");
              close();
              if (page === "Vocabulary") await render();
            },
            "danger",
          ),
        ),
      ),
    ),
  );
}
function download(text, type, name) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = el("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let epoch = 0,
  audio = null,
  audioUrl = "",
  paused = false,
  utterance = null,
  // The reading now playing, and one that a word interrupted.
  reading = null,
  interrupted = null;
// One player for everything. Phone browsers may block sound from a new one that
// was not started by a tap.
const player = new Audio();
const deviceVoices = () =>
  (window.speechSynthesis?.getVoices() || []).filter(
    (v) =>
      v.localService !== false &&
      /^(?:zh$|zh[-_](?:CN|TW|SG|Hans|Hant|cmn)(?:[-_]|$)|cmn(?:[-_]|$))/i.test(
        v.lang,
      ) &&
      !/yue|cantonese|粤/i.test(v.name),
  );
// Sound started in one tab pauses a reading in the others.
const otherTabs = window.BroadcastChannel && new BroadcastChannel("luludu.sound");
if (otherTabs)
  otherTabs.onmessage = () => {
    if (reading) return paused || pause();
    // A word ends. The reading it interrupted can still be resumed.
    const before = interrupted;
    halt();
    interrupted = before;
  };
// A call or another app can pause the sound. Show that it can be resumed.
player.addEventListener("pause", () => {
  if (audio && reading && !paused && player.paused && !player.ended) pause();
});
function stop() {
  halt();
  showPlayer();
}
function halt() {
  epoch++;
  paused = false;
  reading = null;
  interrupted = null;
  window.speechSynthesis?.cancel();
  utterance = null;
  if (audio) {
    audio.pause();
    audio = null;
  }
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
    audioUrl = "";
  }
}
function speedSelector() {
  return select(
    [0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => [rate, rate + "×"]),
    p.speed,
    async (value) => {
      await save({ speed: Number(value) });
      if (audio) audio.playbackRate = p.speed;
      showPlayer();
    },
    "Speed",
  );
}
// Reads from the open sentence to the end.
function playReading() {
  const sentences = r.body.flat(),
    at = sentences.findIndex((s) => s.id === active);
  attempt(() => play(sentences, Math.max(0, at)));
}
// The player stays on screen while a reading plays or is paused.
function showPlayer() {
  const box = $("#player"),
    current = reading ?? interrupted,
    playing = !!reading && !paused;
  document.querySelector(".playing")?.classList.remove("playing");
  if (reading)
    document
      .getElementById(reading.sentences[reading.at].id)
      ?.classList.add("playing");
  box.hidden = !current;
  document.body.classList.toggle("with-player", !!current);
  if (!current) return box.replaceChildren();
  const { sentences, at } = current;
  if (!box.firstChild) {
    // These do not wait for the sound, so that Pause works while it loads.
    const skip = (by) => () => {
      const now = reading ?? interrupted;
      attempt(() => play(now.sentences, now.at + by));
    };
    const toggle = () => (reading && !paused ? pause() : resumeAudio());
    box.append(
      el("progress"),
      iconButton("previous", "Previous sentence", skip(-1)),
      iconButton("pause", "Pause", toggle, "primary"),
      iconButton("next", "Next sentence", skip(1)),
      el("span", "count"),
      speedSelector(),
      iconButton("close", "Stop", stop),
    );
    box.firstChild.setAttribute("aria-hidden", "true");
    box.setAttribute("aria-label", t("Play reading"));
  }
  const [previous, toggle, next] = box.querySelectorAll("button");
  previous.disabled = at === 0;
  next.disabled = at === sentences.length - 1;
  const label = t(playing ? "Pause" : "Resume");
  toggle.replaceChildren(icon(playing ? "pause" : "play"));
  toggle.setAttribute("aria-label", label);
  toggle.title = label;
  box.firstChild.max = sentences.length;
  box.firstChild.value = at + 1;
  box.querySelector("select").value = p.speed;
  box.querySelector(".count").textContent = at + 1 + " / " + sentences.length;
}
function pause() {
  paused = true;
  audio?.pause();
  window.speechSynthesis?.pause();
  showPlayer();
}
function resumeAudio() {
  if (interrupted) {
    const { sentences, at } = interrupted;
    attempt(() => play(sentences, at));
    return;
  }
  paused = false;
  otherTabs?.postMessage("");
  showPlayer();
  if (audio)
    audio.play().catch((err) => {
      if (err.name !== "AbortError") cannotPlay("Playback failed");
    });
  window.speechSynthesis?.resume();
}
// Leaves the reading at this sentence, so that Resume tries it again.
function cannotPlay(message) {
  notice(message);
  if (!reading) return;
  const stopped = reading;
  halt();
  interrupted = stopped;
  showPlayer();
}
async function speakDevice(text, selected, next) {
  const token = epoch;
  // The browser loads its voices after the first request for them.
  for (let i = 0; i < 10 && !window.speechSynthesis?.getVoices().length; i++)
    await new Promise((done) => setTimeout(done, 100));
  if (token !== epoch) return;
  const voices = deviceVoices(),
    voice = voices.find((v) => v.voiceURI === selected) || voices[0];
  if (!voice) {
    cannotPlay("Install a Mandarin speech voice in device settings.");
    return;
  }
  utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = p.speed;
  utterance.onend = next;
  utterance.onerror = (e) => {
    if (token === epoch && !["interrupted", "canceled"].includes(e.error))
      cannotPlay("Playback failed");
  };
  speechSynthesis.speak(utterance);
}
// Resume goes back to the start of the sentence that the word interrupted.
function playWord(w, py) {
  const before = reading ?? interrupted;
  play([{ zh: w, py }], 0).catch((e) => notice(e.message));
  // Playing a single sentence is over when a word interrupts it.
  interrupted = before?.sentences.length > 1 ? before : null;
  showPlayer();
}
async function play(sentences, start) {
  halt();
  otherTabs?.postMessage("");
  const token = epoch;
  const readingId = r?.id;
  const requests = new Map();
  function speech(i) {
    if (!requests.has(i)) {
      const { id, speaker, zh, py } = sentences[i];
      const request = id
        ? { id: readingId, speaker, text: zh }
        : { text: zh, py };
      requests.set(i, api("speech", request));
    }
    return requests.get(i);
  }
  async function at(i) {
    if (token !== epoch) return;
    if (i >= sentences.length) {
      if (reading) stop();
      return;
    }
    if (sentences[i].id) reading = { sentences, at: i };
    const s = sentences[i],
      next = () => at(i + 1).catch((e) => notice(e.message));
    // The last sound has ended. Resume must not play it again while this
    // sentence loads.
    audio = null;
    if (s.id) {
      showPlayer();
      // A place that is slow to save, or cannot be saved, must not stop the sound.
      position(s).catch(() => {});
      scrollActive();
    }
    let failed = false;
    function fallback() {
      if (token !== epoch || failed) return;
      failed = true;
      audio = null;
      speakDevice(s.zh, p.voice, next);
    }
    try {
      const blob = await speech(i);
      if (token !== epoch) return;
      requests.delete(i);
      // Request the next sentence now, so there is no gap before it. If this
      // fails, the error is handled when that sentence is due.
      if (i + 1 < sentences.length) speech(i + 1).catch(() => {});
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      audioUrl = URL.createObjectURL(blob);
      audio = player;
      audio.src = audioUrl;
      audio.playbackRate = p.speed;
      audio.onended = next;
      audio.onerror = fallback;
      if (!paused) await audio.play();
    } catch (err) {
      // Pausing while the sound starts ends the play request.
      if (err.name !== "AbortError") fallback();
    }
  }
  await at(start);
}
const preview = "今天天气很好，我们一起去公园吧。";
let providerChanging = false;
async function settings() {
  const v = ++visit;
  const group = (name, ...kids) =>
    el("fieldset", "", el("legend", "", t(name)), ...kids);
  const choose = (k, opts, name) =>
    field(
      name,
      select(opts, p[k], (v) => save({ [k]: k === "level" ? +v : v }), name),
    );
  // The other fields belong to the provider, so they wait until it is saved.
  async function changeProvider(provider) {
    providerChanging = true;
    providers.closest("fieldset").disabled = true;
    try {
      await save({ provider });
    } finally {
      providerChanging = false;
      if (page === "Settings") await render();
      if (document.activeElement === document.body) $(".provider")?.focus();
    }
  }
  const persist = (k, name) => {
    const e = input(p[k], name);
    return field(
      name,
      e,
      btn("Save", async () => {
        await save({ [k]: e.value.trim() });
        notice("Saved");
      }),
    );
  };
  function key(provider) {
    const e = input("", "API key", "password");
    e.autocomplete = "new-password";
    return field(
      "API key",
      e,
      btn("Save key", async () => {
        if (!e.value.trim())
          return modal(
            head("h2", "Remove the saved API key?"),
            btn(
              "Remove",
              async () => {
                const close = closeLater();
                await api("key", { provider, key: "" });
                close();
                notice("API key removed");
              },
              "danger",
            ),
          );
        await api("key", { provider, key: e.value });
        e.value = "";
        notice("Saved");
      }),
    );
  }
  const model = input(p.model, "Model ID"),
    modelList = el("datalist");
  modelList.id = "models";
  model.setAttribute("list", "models");
  const discovery = btn("Test connection and list models", async () => {
    const models = await api("models");
    modelList.replaceChildren(
      ...models.map((m) => {
        const o = el("option");
        o.value = m;
        return o;
      }),
    );
    notice("Connected. Choose a model under Model ID.");
    model.focus();
  });
  const voices = el("div", "row");
  function devices() {
    const list = deviceVoices();
    voices.replaceChildren(
      field(
        "Device voice",
        select(
          [
            ["", "Select a voice"],
            ...list.map((v) => [v.voiceURI, v.name + " · " + v.lang]),
          ],
          p.voice,
          async (v) => {
            stop();
            await save({ voice: v });
          },
          "Device voice",
        ),
      ),
    );
    if (!list.length)
      voices.append(
        head("small", "Install a Mandarin speech voice in device settings."),
      );
  }
  devices();
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = devices;
  const backup = btn("Export backup", async () =>
    download(
      JSON.stringify(await api("backup")),
      "application/json",
      "luludu-backup.json",
    ),
  );
  const providers = select(
    [
      "Ollama",
      ["OpenAI", "OpenAI / ChatGPT models"],
      ["Gemini", "Google Gemini"],
      ["Claude", "Anthropic Claude"],
    ],
    p.provider,
    changeProvider,
    "Provider",
  );
  providers.classList.add("provider");
  const services = el(
    "details",
    "",
    el("summary", "", t("AI services")),
    head(
      "p",
      "Optional. The library and its recordings work without these.",
    ),
    group(
      "Reading generation",
      head(
        "p",
        "Hosted models require API access. Charges may be separate from your subscription.",
      ),
      field("Provider", providers),
      p.provider === "Ollama"
        ? persist("ollama", "Ollama server URL")
        : key(p.provider),
      field(
        "Model ID",
        model,
        modelList,
        btn("Save model", async () => {
          // Another device may have changed the provider since.
          await save({ provider: p.provider, model: model.value.trim() });
          notice("Saved");
        }),
      ),
      discovery,
    ),
  );
  services.querySelector("fieldset").disabled = providerChanging;
  services.open = servicesOpen;
  services.ontoggle = () => (servicesOpen = services.open);
  const sections = [
    group(
      "Reading preferences",
      mascotSetting(),
      choose("level", levels, "Reading level"),
      choose("edition", editions, "HSK edition"),
      field("English / 中文", language()),
    ),
    group(
      "Mandarin audio",
      field("Speed", speedSelector()),
      voices,
      head("p", "Used when there is no recording."),
      row(
        btn("Preview voice", () => {
          stop();
          speakDevice(preview, p.voice, null);
        }),
        btn("Stop", stop),
      ),
    ),
    importAnki(group),
    group(
      "Learner backup",
      backup,
      fileButton("Restore backup", ".json", "Restore backup", (text) => {
        let data;
        try {
          data = JSON.parse(text);
        } catch {}
        if (data?.version !== 1) throw Error("Choose a backup file");
        modal(
          head("h2", "Replace readings and progress with this backup?"),
          btn(
            "Restore",
            async () => {
              const close = closeLater();
              await api("restore", data);
              close();
              await init();
              notice("Backup restored");
            },
            "danger",
          ),
        );
      }),
    ),
    login ? account(group) : null,
    login && user.owner ? await users(group) : null,
    user.owner ? services : null,
  ];
  if (v !== visit) return;
  const refocus = rememberFocus(main);
  main.replaceChildren(...sections.filter(Boolean));
  refocus();
}
// Counts chosen files. Only the last one may open a dialog.
let fileChoices = 0;
// Opens the file picker and passes on the text of the chosen file, and a
// function that tells if it is still wanted.
function fileButton(label, accept, name, use) {
  const file = input("", name, "file");
  file.accept = accept;
  file.onchange = () =>
    attempt(async () => {
      const [chosen] = file.files;
      if (!chosen) return;
      // An error about an earlier file does not belong to this one.
      clearNotice();
      const choice = ++fileChoices,
        v = visit,
        wanted = () => choice === fileChoices && v === visit;
      const text = await chosen.text();
      // The same file can then be chosen again.
      file.value = "";
      if (wanted()) await use(text, wanted);
    });
  return el("label", "button", t(label), file);
}
function importAnki(group) {
  const label = "Choose a text file exported from Anki";
  // The minus sign must stay with the search term.
  const steps = t(
    "In Anki, open Browse and search for your deck with -is:new, which leaves out cards you have not studied. Select all the cards, then choose Notes → Export Notes and Notes in Plain Text.",
  )
    .split(/(-is:new)/)
    .map((part) => (part === "-is:new" ? el("span", "group", part) : part));
  return group(
    "Import known words from Anki",
    el("p", "", ...steps),
    fileButton(label, ".txt", "Anki file", async (text, wanted) => {
      const x = await api("importAnki", { text });
      if (!wanted()) return;
      const count = (name, n) => el("p", "", withColon(name) + n);
      modal(
        el("h2", "", withColon("Words to mark as known") + x.added),
        ...Object.entries(x.levels).map(([level, n]) =>
          count(level === "0" ? "Outside this edition" : "HSK " + level, n),
        ),
        count("Already known", x.already),
        count("Not in the dictionary", x.missing),
        x.skipped ? count("Notes without a dictionary word", x.skipped) : null,
        x.added
          ? btn(
              "Mark as known",
              async () => {
                const close = closeLater();
                await api("importAnki", { text, apply: true });
                close();
                notice("Saved");
              },
              "primary",
            )
          : null,
      );
    }),
  );
}
// Shows a message only after the server accepts the change.
function account(group) {
  const name = input(user.name, "Username"),
    current = input("", "Current password", "password"),
    password = input("", "New password", "password");
  name.autocomplete = "username";
  current.autocomplete = "current-password";
  password.autocomplete = "new-password";
  return group(
    "Account",
    field(
      "Username",
      name,
      btn("Save", async () => {
        const wanted = name.value;
        await api("rename", { name: wanted });
        user.name = wanted.normalize("NFKC").trim();
        notice("Saved");
      }),
    ),
    field("Current password", current),
    field("New password", password),
    btn("Change password", async () => {
      await api("password", {
        current: current.value,
        password: password.value,
      });
      current.value = password.value = "";
      notice("Password changed. Your other devices are signed out.");
    }),
    btn("Sign out", async () => {
      await api("logout");
      // Without the address of this person's screen.
      location.assign(location.pathname);
    }),
  );
}
async function users(group) {
  const people = await api("users");
  const name = input("", "Username"),
    password = input("", "Password", "password");
  name.autocomplete = "off";
  password.autocomplete = "new-password";
  const list = people.map((person) => {
    const ai = el("input");
    ai.type = "checkbox";
    ai.checked = person.ai;
    ai.setAttribute("aria-label", t("Can use AI") + " " + person.name);
    ai.onchange = () =>
      api("changeUser", { id: person.id, ai: ai.checked }).catch((e) => {
        ai.checked = !ai.checked;
        notice(e.message);
      });
    const remove = () =>
      modal(
        el("h2", "", t("Remove this user?") + " · " + person.name),
        head("p", "Their progress and readings will be deleted."),
        btn(
          "Remove",
          async () => {
            const close = closeLater();
            await api("removeUser", { id: person.id });
            close();
            if (page === "Settings") await render();
          },
          "danger",
        ),
      );
    const line = row(
      el("span", "", person.name),
      field("Can use AI", ai),
      named(btn("Reset password", () => resetPassword(person)), person.name),
      named(btn("Remove", remove), person.name),
    );
    line.classList.add("person");
    return line;
  });
  return group(
    "Users",
    head("p", "Each person has their own settings and progress."),
    ...list,
    field("Username", name),
    field("Password", password),
    btn("Add user", async () => {
      await api("addUser", { name: name.value, password: password.value });
      await render();
      notice("Saved");
    }),
  );
}
function resetPassword(person) {
  const password = input("", "New password", "password");
  password.autocomplete = "new-password";
  modal(
    el("h2", "", t("Reset password") + " · " + person.name),
    field("New password", password),
    btn("Save", async () => {
      const close = closeLater();
      await api("changeUser", { id: person.id, password: password.value });
      close();
      notice("Password changed. Their devices are signed out.");
    }),
  );
}
async function init() {
  ({ p, editions, login, user, generation } = await api("settings"));
  // The first request for voices is often empty.
  window.speechSynthesis?.getVoices();
  await openAddress();
}
function start() {
  return init().catch((err) => {
    if (!err.signIn) failed(err, start);
  });
}
const loading = setTimeout(() => {
  if (!main.childElementCount) main.append(lulu("peek", true) ?? "");
}, 350);
start().finally(() => clearTimeout(loading));
