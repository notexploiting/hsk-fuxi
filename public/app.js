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
  head = (tag, s) => el(tag, "", t(s));
// Runs an action and shows its error, if any.
const attempt = (fn) =>
  Promise.resolve()
    .then(fn)
    .catch((err) => {
      if (!err.signIn) notice(err.message);
    });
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
  const at = same().indexOf(old),
    caret = [old.selectionStart, old.selectionEnd];
  return () => {
    if (parent.contains(document.activeElement)) return;
    const e = same()[at];
    e?.focus({ preventScroll: true });
    if (e?.type === "search") e.setSelectionRange(...caret);
  };
}
// This preference also applies before anyone signs in.
let showLulu = true;
try {
  showLulu = localStorage.getItem("luludu.mascot") !== "off";
} catch {
  // Storage may be blocked in private browsing.
}
function lulu(pose) {
  if (!showLulu) return null;
  const art = el("span", "lulu " + pose);
  art.setAttribute("aria-hidden", "true");
  return art;
}
function mascotSetting() {
  const toggle = el("input");
  toggle.type = "checkbox";
  toggle.checked = showLulu;
  toggle.onchange = () => {
    showLulu = toggle.checked;
    try {
      localStorage.setItem("luludu.mascot", showLulu ? "on" : "off");
    } catch {
      notice("Mascot setting only applies until reload");
    }
  };
  return field("Show Lulu in this browser", toggle);
}
function notice(s) {
  clearTimeout(noticeTimer);
  noticeText = t(s);
  showNotice();
  noticeTimer = setTimeout(() => {
    noticeText = "";
    showNotice();
  }, 6500);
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
  panel.replaceChildren(
    heading,
    ...kids.filter((x) => x != null),
    el("hr"),
    btn("Close", () => dialog.close()),
  );
  dialog.setAttribute("aria-label", heading.textContent);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  heading.tabIndex = -1;
  heading.focus();
  showNotice();
}
// The subject tells apart controls that repeat in a list.
function select(values, value, change, label, subject) {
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
      try {
        await change(e.value);
        value = e.value;
      } catch (err) {
        // The choice was not saved, so do not show it.
        e.value = value;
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
  $("#lang").replaceChildren();
  const name = input("", "Username"),
    password = input("", "Password", "password");
  name.autocomplete = "username";
  name.autocapitalize = "none";
  password.autocomplete = "current-password";
  const form = el(
    "form",
    "",
    lulu(matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "reading"),
    head("h1", "Sign in"),
    field("Username", name),
    field("Password", password),
    el("button", "", t("Sign in")),
  );
  form.id = "signin";
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("login", { name: name.value, password: password.value });
      await init();
    } catch (err) {
      notice(err.message);
    }
  };
  main.replaceChildren(form);
  name.focus();
}
async function save(v) {
  p = await api("save", v);
  if (user.owner) generation = !!p.model;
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
  $("nav").replaceChildren(
    ...["Library", "Vocabulary", "Settings"].map((s) =>
      btn(s, () => go(s), page === s ? "active" : ""),
    ),
  );
  $("#lang").replaceChildren("English / 中文 ", language());
}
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
  leavePage();
  if (dialog.open) dialog.close();
  page = s;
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
  main.replaceChildren(head("p", err.message), btn("Try again", again));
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
    return openRead(decodeURIComponent(id)).catch(async (err) => {
      if (err.signIn) return;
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
  // Keep what was typed while the list was loading.
  const q = input(
    $("#filters input")?.value ?? query,
    kind === "Library" ? "Search title or text" : "Hanzi, pinyin or English",
  );
  q.type = "search";
  const apply = () => {
    // Phone keyboards add a space after a word.
    query = q.value.trim();
    pageNo = 0;
    return render();
  };
  q.onkeydown = (e) => {
    // Enter can also accept a suggestion of a Chinese keyboard.
    if (e.key === "Enter" && !e.isComposing) attempt(apply);
  };
  const change = async (v) => {
    filterLevel = Number(v);
    // The Library opens at this level next time.
    if (filterLevel && kind === "Library") await save({ level: filterLevel });
    await apply();
  };
  const bar = row(
    q,
    btn("Search", apply),
    select([[0, "All levels"], ...levels], filterLevel, change, "Level"),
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
const kinds = ["Reading", "Dialogues", "Songs"];
// The counts follow the search, level and state, so a match in another tab shows.
function kindTabs(counts) {
  const tabs = row(
    ...kinds.map((k) => {
      const tab = btn(
        k,
        () => {
          kind = k;
          pageNo = 0;
          return render();
        },
        k === kind ? "active" : "",
      );
      tab.append(" (" + (counts[k] ?? 0) + ")");
      tab.setAttribute("aria-pressed", String(k === kind));
      return tab;
    }),
  );
  tabs.classList.add("tabs");
  return tabs;
}
let finishedReading = false;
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
  const refocus = rememberFocus(main),
    search = filters("Library");
  main.replaceChildren(
    el(
      "div",
      "row spread",
      head("h1", "Library"),
      generation ? btn("Generate readings", generate, "primary") : null,
    ),
  );
  const first = resume ?? rows[0];
  if (first)
    main.append(
      el(
        "section",
        "card continue",
        rows.length ? lulu(finishedReading ? "finished" : resume ? "books" : "hello") : null,
        head("h3", resume ? "Continue reading" : "Start reading"),
        hanzi("h2", first.title),
        el("p", "muted", first.en),
        btn(
          resume ? "Continue reading" : "Open reading",
          () => openRead(first.id),
          "primary",
        ),
      ),
    );
  finishedReading = false;
  main.append(kindTabs(counts), search);
  for (const x of rows.slice(0, 25))
    main.append(
      el(
        "div",
        "card row spread",
        el(
          "div",
          "",
          el(
            "small",
            "",
            ["HSK " + x.level, t(x.status), x.characters + " " + t("characters")].join(" · "),
          ),
          hanzi("h2", x.title),
          el("div", "muted", x.en),
        ),
        row(
          btn("Open reading", () => openRead(x.id)),
          select(
            statuses,
            x.status,
            async (status) => {
              await api("status", { id: x.id, status });
              await render();
            },
            "Reading status",
            x.title,
          ),
        ),
      ),
    );
  if (!rows.length) {
    const pose = query ? "puzzled" : filter === "Unread" ? "nap" : "books";
    main.append(row(lulu(pose), head("p", "No matching readings")));
  }
  main.append(pages(rows));
  const box = el("section");
  main.append(box);
  refocus();
  attempt(() => updateJobs(box));
}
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
    "card",
    el(
      "summary",
      "",
      t("Generation history") +
        " · " +
        jobs.filter((j) => j.status === "Saved").length +
        " " +
        t("Saved"),
    ),
  );
  summary.open = before ?? jobs.some((j) => j.status !== "Saved");
  box.append(summary);
  for (const [index, j] of jobs.entries()) {
    const line = row(el("small", "", String(index + 1) + ". " + t(j.status)));
    if (j.status === "Saved") line.append(btn(j.title, () => openRead(j.id)));
    else if (["Failed", "Cancelled"].includes(j.status))
      line.append(
        el("span", "", t(j.error)),
        btn("Retry", async () => {
          await api("retry", { id: j.id });
          await updateJobs(box);
        }),
      );
    else
      line.append(
        btn("Cancel batch", async () => {
          await api("cancel", { batch: j.batch });
          await updateJobs(box);
        }),
      );
    summary.append(line);
  }
  if (jobs.some((j) => ["Generating", "Queued"].includes(j.status))) {
    if (showLulu) summary.firstChild.after(lulu("thinking"));
    jobTimer = setTimeout(() => updateJobs(box), 1500);
  }
  refocus();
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
    el(
      "fieldset",
      "",
      field("Level", level),
      field("Quantity", qty),
      field("Length", length),
      field("Optional topic", topic),
      btn(
        "Generate",
        async () => {
          await api("generate", {
            level: +level.value,
            quantity: +qty.value,
            topic: topic.value,
            length: +length.value,
          });
          dialog.close();
          await render();
        },
        "primary",
      ),
    ),
  );
}
async function openRead(id) {
  const v = ++visit;
  if (page === "Library" && !r) libraryScroll = window.scrollY;
  stop();
  const next = await api("read", { id });
  if (v !== visit) return;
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
async function position(s) {
  if (!r) return;
  active = s.id;
  document.querySelector(".current")?.classList.remove("current");
  document.getElementById(active)?.classList.add("current");
  await api("position", { id: r.id, position: active });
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
  closeGloss();
  document.body.className = "";
  document.title = siteTitle;
}
const siteTitle = document.title;
let scrollTimer;
function drawReader() {
  if (p.view === "Page") return drawPage();
  leavePage();
  const refocus = rememberFocus(main);
  main.replaceChildren(
    row(
      btn("Back to library", backToLibrary),
      btn("Page view", () => pref("view", "Page")),
    ),
    el(
      "div",
      "card",
      el(
        "small",
        "",
        "HSK " + r.edition + " · HSK " + r.level + " · " + t(r.status),
      ),
      hanzi("h1", r.title),
      el("p", "muted", r.en),
      el(
        "small",
        "",
        t("Level coverage") +
          " " +
          r.inside +
          "/" +
          r.total +
          " (" +
          Math.round((100 * r.inside) / r.total) +
          "%)",
      ),
    ),
  );
  main.append(
    row(
      field(
        "Pinyin",
        select(
          [
            ["All", "All words"],
            ["Unfamiliar", "New or unfamiliar words"],
            ["Off", "Off"],
          ],
          p.pinyin,
          (v) => pref("pinyin", v),
          "Pinyin",
        ),
      ),
      field(
        "English translation",
        select(
          ["Hidden", "On demand", "Shown"],
          p.translation,
          (v) => pref("translation", v),
          "English translation",
        ),
      ),
    ),
    btn("Play reading", playReading),
  );
  for (const para of r.body) {
    const article = el("article");
    for (const s of para) {
      const line = el("div", "han");
      line.lang = "zh-CN";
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
            await position(s);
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
      const section = el(
        "section",
        "sentence" + (active === s.id ? " current" : ""),
        s.speaker ? el("small", "", s.speaker) : null,
        line,
        row(
          btn("Play sentence", () => play([s], 0)),
          p.translation === "On demand"
            ? btn(
                reveals.has(s.id) ? "Hide translation" : "Show translation",
                async () => {
                  await position(s);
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
        "card",
        head("summary", "Notes"),
        ...r.notes.map((note) => el("p", "", note.zh + " · " + note.en)),
      ),
    );
  main.append(
    btn(
      "Mark as read",
      async () => {
        const finished = r;
        await api("status", { id: finished.id, status: "Read" });
        finishedReading = true;
        finished.status = "Read";
        if (r !== finished) return;
        drawReader();
        notice("Read");
      },
      "primary",
    ),
  );
  showPlayer();
  refocus();
}
// Page view. Nothing on the page shows that it is study material. Its few
// controls have Chinese text, with labels for screen readers in the chosen
// language.
function quiet(zh, label, fn) {
  const b = btn("", fn, "quiet");
  b.textContent = zh;
  b.setAttribute("aria-label", t(label));
  return b;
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
  const article = el(
    "article",
    "",
    el("h1", "", r.title),
    // Native adults read about 300 to 500 characters a minute.
    el(
      "p",
      "byline",
      "全文约 " + length + " 字 · " + Math.ceil(length / 400) + " 分钟",
    ),
  );
  article.lang = "zh-CN";
  for (const para of r.body) {
    let block = null,
      open = false;
    // Some texts have straight quotes. Print them as Chinese ones.
    const quotes = (text) =>
      text.replaceAll('"', () => ((open = !open) ? "“" : "”"));
    for (const s of para) {
      // Each spoken line and the text after it start a paragraph. Other
      // sentences run together.
      if (!block || s.speaker || block.className === "speech") {
        block = el("p", s.speaker ? "speech" : "");
        article.append(block);
      }
      if (s.speaker) block.append(el("span", "speaker", s.speaker + "："));
      const sentence = el("span", "line");
      sentence.id = s.id;
      for (const token of s.tokens) {
        if (!token.word) {
          sentence.append(quotes(token.w));
          continue;
        }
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
        sentence.append(w);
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
  const bar = row(
    quiet("返回", "Back to library", backToLibrary),
    row(
      quiet("听", "Play reading", playReading),
      quiet("版式", "Text and view", pageMenu),
    ),
  );
  bar.id = "bar";
  bar.classList.add("spread");
  main.replaceChildren(
    bar,
    article,
    row(quiet(r.status === "Read" ? "下一篇" : "读完", "Finish", finish)),
  );
  main.lastChild.classList.add("ending");
  const after = before && document.getElementById(before.id);
  if (after) {
    window.scrollBy(0, after.getBoundingClientRect().top - top);
    placed = window.scrollY;
  }
  showPlayer();
  refocus();
}
// The first sentence on screen in Page view.
const topLine = () =>
  [...document.querySelectorAll(".page .line")].find(
    (e) => e.getBoundingClientRect().bottom > barBottom() + 4,
  );
async function finish() {
  const v = visit,
    finished = r;
  if (finished.status !== "Read")
    await api("status", { id: finished.id, status: "Read" });
  finished.status = "Read";
  const { rows } = await api("library", {
    kind: finished.kind,
    q: "",
    level: finished.level,
    status: "Unread",
    page: 0,
  });
  if (v !== visit) return;
  if (!rows.length) {
    finishedReading = true;
    return go("Library");
  }
  await openRead(rows[0].id);
}
function pageMenu() {
  closeGloss();
  returnFocus = () =>
    [...document.querySelectorAll("#bar button")].at(-1);
  const option = (k, values, name) =>
    field(
      name,
      select(values, p[k], (v) => pref(k, v), name),
    );
  modal(
    head("h2", "Text and view"),
    option(
      "textSize",
      ["Small", "Medium", "Large", "Extra large"],
      "Text size",
    ),
    option("theme", ["Light", "Paper", "Dark"], "Background"),
    field("Speed", speedSelector()),
    btn("Study view", async () => {
      dialog.close();
      await pref("view", "Study");
    }),
  );
}
// A small note at the bottom of the screen for the selected word.
async function gloss(target, token, s) {
  if (target.classList.contains("selected")) return closeGloss();
  closeGloss();
  target.classList.add("selected");
  playWord(token.w, token.py);
  const [x] = await Promise.all([
    api("word", { w: token.w, context: s.zh, exposure: true }),
    position(s),
  ]).catch((err) => {
    // Otherwise the next tap would only clear the selection.
    if (target.classList.contains("selected")) closeGloss();
    throw err;
  });
  if (!target.classList.contains("selected")) return;
  const [form] = likelyFirst(x.forms, token.py);
  const found = inSentence(token, s);
  const common = form && t("Common meanings") + ": " + commonMeaning(form);
  const box = $("#gloss");
  const english = el("p", "", s.en);
  english.hidden = true;
  const translation = quiet("译", "Show translation", () => {
    english.hidden = !english.hidden;
    translation.setAttribute("aria-pressed", String(!english.hidden));
    uncover();
  });
  translation.setAttribute("aria-pressed", "false");
  const save = quiet("", "Save for Anki", async () => {
    await toggleSaved(x, form, token.py, s.zh, found);
    showSaved();
  });
  const showSaved = () => {
    save.textContent = x.saved ? "已存" : "存";
    save.setAttribute("aria-pressed", x.saved);
  };
  showSaved();
  box.replaceChildren(
    el(
      "p",
      "",
      hanzi("strong", token.w),
      " " + (token.py || form?.[0] || "") + " ",
      found.en ?? common ?? t("No dictionary entry"),
    ),
    ...phraseLines(found),
    ...otherReadings(x.forms, token.py).map((other) =>
      el(
        "p",
        "",
        t("Also") + " " + other[0] + " · " + commonMeaning(other) + " ",
        listen(token.w, other[0]),
      ),
    ),
    english,
    row(
      quiet("听", "Play word", () => playWord(token.w, token.py)),
      translation,
      save,
      quiet("更多", "Word details", () => {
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
    const covered =
      target.getBoundingClientRect().bottom - box.getBoundingClientRect().top;
    if (covered > 0) window.scrollBy(0, covered + 16);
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
window.addEventListener("scroll", () => {
  clearTimeout(scrollTimer);
  if (!document.body.classList.contains("page")) return;
  scrollTimer = setTimeout(() => {
    if (placed !== null && Math.abs(window.scrollY - placed) < 4) return;
    placed = null;
    // A playing reading saves its own place.
    if (reading && !paused) return;
    const s = r?.body.flat().find((s) => s.id === topLine()?.id);
    if (s && s.id !== active) attempt(() => position(s));
  }, 800);
});
// The server sends the usual entry first. Put those with the pinyin of the
// sentence before the others.
const likelyFirst = (forms, py) =>
  [...forms].sort((a, b) => (b[0] === py) - (a[0] === py));
// Plays one reading of a word that has several.
function listen(w, py) {
  const b = quiet("听", "Play word", () => playWord(w, py));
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
// What a library reading says about a word in its sentence.
const inSentence = (token, s) => ({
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
    .map((form) => {
      const line = el("p", "", form[0] + " · ");
      form[1].forEach((s, i) => {
        if (i) line.append(" / ");
        line.append(form === used && s === sense ? el("mark", "", s) : s);
      });
      line.append(" ", listen(w, form[0]));
      return line;
    });
}
async function word(w, context = "", py = "", exposure = true, found = {}) {
  const opening = ++dialogs;
  const x = await api("word", { w, context, exposure }),
    s = x.familiarity || "New";
  if (opening !== dialogs) return;
  const forms = likelyFirst(x.forms, py);
  async function refresh() {
    const shown = dialogs,
      place = dialog.scrollTop,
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
  const senses = el(
    "details",
    "",
    head("summary", "All readings and senses"),
    ...senseList(w, forms, found.sense),
  );
  senses.open = !!found.en;
  modal(
    hanzi("h2", w),
    py ? el("b", "", py + " ") : null,
    el(
      "small",
      "",
      x.level
        ? "HSK " + p.edition + " · " + x.level
        : t("Outside this edition"),
    ),
    found.en ? el("p", "", t("In this sentence") + ": " + found.en) : null,
    ...phraseLines(found),
    forms.length && !found.en
      ? el(
          "p",
          "",
          t("Common meanings") + ": ",
          el("b", "", forms[0][0]),
          " · " + forms[0][1].slice(0, 3).join(" / "),
        )
      : null,
    forms.length > 1 || forms[0]?.[1].length > (found.en ? 0 : 3) ? senses : null,
    !forms.length ? head("p", "No dictionary entry") : null,
    hanzi("p", context || x.context || ""),
    btn("Play word", () => playWord(w, py || forms[0]?.[0])),
    row(
      ...[...new Set(w)].map((c) =>
        btn(c, () => character(c, () => word(w, context, py, false, found))),
      ),
    ),
    el("hr"),
    el("p", "", t(s)),
    el(
      "small",
      "",
      t("Encounters") + " " + (x.encounters || 0),
      x.seen
        ? " · " + t("Last seen") + " " + new Date(x.seen).toLocaleString()
        : null,
    ),
    row(
      btn(s === "Known" ? "Undo known" : "I know this word", async () => {
        await api("known", { w, known: s !== "Known" });
        await refresh();
      }),
      btn(x.saved ? "Remove from Anki list" : "Save for Anki", async () => {
        await toggleSaved(x, forms[0], py, context, found);
        await refresh();
      }),
    ),
  );
}
async function character(c, back) {
  const opening = ++dialogs;
  const x = await api("character", { c });
  if (opening !== dialogs) return;
  modal(
    hanzi("h2", c),
    head("p", "Character familiarity"),
    ...x.forms.map(([py, senses]) =>
      el("p", "", py + " · " + senses.join(", ") + " ", listen(c, py)),
    ),
    btn(x.known ? "Undo known" : "I know this character", async () => {
      const shown = dialogs;
      await api("charKnow", { c, known: !x.known });
      if (page === "Vocabulary" && !r) await render();
      if (shown === dialogs) await character(c, back);
    }),
    head("h3", "Words containing this character"),
    row(...x.words.map((x) => btn(x.w + " · " + x.level, () => word(x.w)))),
    btn("Back", back),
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
  const refocus = rememberFocus(main);
  main.replaceChildren(
    head("h1", "Vocabulary"),
    el(
      "p",
      "muted",
      t("Familiar words") +
        " " +
        d.known +
        " / " +
        d.words +
        " · " +
        t("Known characters") +
        " " +
        d.charKnown +
        " / " +
        d.chars,
    ),
    ...(d.saved.length ? [savedWords(d.saved)] : []),
    filters("Vocabulary"),
  );
  const list = el("div", "list bar");
  for (const x of d.rows.slice(0, 25)) {
    const b = btn("", () => word(x.w, "", x.form?.[0]), "entry");
    b.append(
      hanzi("b", x.w),
      el(
        "span",
        "",
        x.form?.[0] || "",
        " · ",
        x.form?.[1]?.slice(0, 2).join(", ") || "",
      ),
      el("small", "", "HSK " + x.level + " · " + t(x.familiarity)),
    );
    list.append(b);
  }
  main.append(list, pages(d.rows));
  if (!d.rows.length)
    main.append(row(lulu(query ? "puzzled" : "nap"), head("p", "No matching words")));
  refocus();
}
function savedWords(saved) {
  return el(
    "details",
    "",
    el("summary", "", t("Saved for Anki") + " · " + saved.length),
    ...saved.map((x) =>
      row(
        el("span", "", [x.w, x.py, x.en, x.zh].filter(Boolean).join(" · ")),
        btn("Remove", async () => {
          await api("unsaveWord", { w: x.w });
          await render();
          main.querySelector("details")?.setAttribute("open", "");
        }),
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
          btn("Clear list", async () => {
            await api("clearSaved");
            dialog.close();
            await render();
          }),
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
    box.append(
      btn("Previous sentence", skip(-1)),
      btn("", () => (reading && !paused ? pause() : resumeAudio()), "toggle"),
      btn("Next sentence", skip(1)),
      el("span", "count"),
      speedSelector(),
      btn("Stop", stop),
    );
    box.setAttribute("aria-label", t("Play reading"));
  }
  const [previous, toggle, next] = box.querySelectorAll("button");
  previous.disabled = at === 0;
  next.disabled = at === sentences.length - 1;
  toggle.textContent = t(playing ? "Pause" : "Resume");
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
  showPlayer();
  if (audio) audio.play().catch(() => notice("Playback failed"));
  window.speechSynthesis?.resume();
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
    notice("Install a Mandarin speech voice in device settings.");
    return;
  }
  utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = p.speed;
  utterance.onend = next;
  utterance.onerror = (e) => {
    if (!["interrupted", "canceled"].includes(e.error))
      notice("Playback failed");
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
    if (s.id) {
      showPlayer();
      // A place that cannot be saved must not stop the sound.
      await position(s).catch(() => {});
      if (token !== epoch) return;
      scrollActive();
    }
    if (token !== epoch) return;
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
async function settings() {
  const v = ++visit;
  const group = (name, ...kids) =>
    el("fieldset", "", el("legend", "", t(name)), ...kids);
  const choose = (k, opts, name) =>
    field(
      name,
      select(
        opts,
        p[k],
        async (v) => {
          await save({ [k]: k === "level" ? +v : v });
          // Only the provider changes which fields are shown.
          if (k === "provider") await render();
        },
        name,
      ),
    );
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
    notice("Connection successful");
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
  const file = input("", "Restore backup", "file");
  file.accept = ".json";
  const backup = btn("Export backup", async () =>
    download(
      JSON.stringify(await api("backup")),
      "application/json",
      "luludu-backup.json",
    ),
  );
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
      choose(
        "provider",
        [
          "Ollama",
          ["OpenAI", "OpenAI / ChatGPT models"],
          ["Gemini", "Google Gemini"],
          ["Claude", "Anthropic Claude"],
        ],
        "Provider",
      ),
      p.provider === "Ollama"
        ? persist("ollama", "Ollama server URL")
        : key(p.provider),
      field(
        "Model ID",
        model,
        modelList,
        btn("Save model", async () => {
          await save({ model: model.value.trim() });
          notice("Saved");
        }),
      ),
      discovery,
    ),
  );
  services.open = servicesOpen;
  services.ontoggle = () => (servicesOpen = services.open);
  const sections = [
    head("h1", "Settings"),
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
      head("small", "Used when there is no recording."),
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
      file,
      btn("Restore backup", () => {
        if (!file.files.length) return notice("Choose a backup file");
        modal(
          head("h2", "Replace readings and progress with this backup?"),
          btn("Restore", async () => {
            await api("restore", JSON.parse(await file.files[0].text()));
            dialog.close();
            await init();
          }),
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
function importAnki(group) {
  const file = input("", "Anki file", "file");
  file.accept = ".txt";
  return group(
    "Import known words from Anki",
    head(
      "p",
      "In Anki, open Browse and search for your deck with -is:new, which leaves out cards you have not studied. Select all the cards, then choose Notes → Export Notes and Notes in Plain Text.",
    ),
    file,
    btn("Import", async () => {
      if (!file.files.length)
        return notice("Choose a text file exported from Anki");
      const text = await file.files[0].text();
      const x = await api("importAnki", { text });
      const count = (name, n) => el("p", "", t(name) + ": " + n);
      modal(
        el("h2", "", t("Words to mark as known") + ": " + x.added),
        ...Object.entries(x.levels).map(([level, n]) =>
          count(level === "0" ? "Outside this edition" : "HSK " + level, n),
        ),
        count("Already known", x.already),
        count("Not in the dictionary", x.missing),
        x.added
          ? btn("Mark as known", async () => {
              await api("importAnki", { text, apply: true });
              dialog.close();
              file.value = "";
              notice("Saved");
            })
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
        await api("rename", { name: name.value });
        user.name = name.value.trim();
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
    return row(
      el("span", "", person.name),
      field("Can use AI", ai),
      btn("Reset password", () => resetPassword(person)),
      btn("Remove", () =>
        modal(
          el("h2", "", t("Remove this person?") + " " + person.name),
          head("p", "Their progress and readings will be deleted."),
          btn("Remove", async () => {
            await api("removeUser", { id: person.id });
            dialog.close();
            await render();
          }),
        ),
      ),
    );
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
      await api("changeUser", { id: person.id, password: password.value });
      dialog.close();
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
  if (showLulu && !main.childElementCount) main.append(lulu("peek"));
}, 350);
start().finally(() => clearTimeout(loading));
