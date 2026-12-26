const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  { readFileSync } = require("node:fs");
// One second of silence.
function silence() {
  const wav = Buffer.alloc(44 + 16000);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(16000, 40);
  return wav;
}
const home = process.env.READER_URL || "http://127.0.0.1:3000";
// Plays the open reading with stand-ins for the recordings.
async function recordedPlayback(page, button) {
  const open = async () => {
    await page.goto(home);
    await page.locator(".continue", { hasText: "Continue reading" }).click();
    await page.locator(".sentence").first().waitFor();
  };
  const requests = [];
  await page.route("**/api/speech", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ contentType: "audio/wav", body: silence() });
  });
  const until = async (n) => {
    for (let i = 0; i < 100 && requests.length < n; i++)
      await page.waitForTimeout(20);
    assert.ok(requests.length >= n, "Speech request " + n + " is missing");
  };
  await open();
  const sentences = page.locator(".sentence");
  const playing = (id) => page.locator(".playing[id='" + id + "']").waitFor();
  const [one, two] = [
    await sentences.nth(0).getAttribute("id"),
    await sentences.nth(1).getAttribute("id"),
  ];
  await sentences.nth(0).click({ position: { x: 2, y: 2 } });
  await button("Play reading").click();
  // The second sentence is requested while the first is still playing.
  await until(2);
  await playing(one);
  await page.locator("#player select").selectOption("0.75");
  await page.waitForFunction(() => window.player.playbackRate === 0.75);
  await playing(two);
  // A word interrupts the reading. Resume returns to the same sentence.
  await sentences.nth(1).locator(".token").first().click();
  await page.waitForFunction(() => !document.querySelector(".playing"));
  await button("Close").click();
  assert.ok(requests.some((x) => !x.id && x.py));
  await button("Resume").click();
  await playing(two);
  await button("Pause").click();
  await button("Resume").waitFor();
  await button("Stop").click();
  assert.equal(await page.locator(".playing").count(), 0);
  assert.equal(await page.locator("#player").isVisible(), false);
  await sentences.nth(1).click({ position: { x: 2, y: 2 } });
  await page.unroute("**/api/speech");
  await open();
}
// A phone reader leaves, returns, loses the connection and taps twice.
async function navigation(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(5000);
  const button = (s) => page.getByRole("button", { name: s, exact: true }).first();
  const call = (action, body = {}) =>
    page.evaluate(
      async ([action, body]) =>
        (
          await fetch("/api/" + action, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).json(),
      [action, body],
    );
  await page.goto(home);
  const before = (await call("settings")).p;
  await call("save", { view: "Page", theme: "Light", textSize: "Medium" });
  const all = { kind: "Reading", q: "", level: 0, status: "Unread", page: 0 };
  const { rows } = await call("library", all);
  const { id, title } = rows.sort((a, b) => b.characters - a.characters)[0];
  const ids = (await call("read", { id })).body.flat().map((s) => s.id);
  const saved = async () => ids.indexOf((await call("read", { id })).position);
  // Opening a reading again and again does not move the saved place.
  const place = Math.floor(ids.length / 2);
  await call("position", { id, position: ids[place] });
  for (let i = 0; i < 3; i++) {
    await page.goto(home);
    await page.locator(".continue", { hasText: "Continue reading" }).click();
    await page.locator(".line").first().waitFor();
    await page.waitForTimeout(1000);
    assert.equal(await saved(), place);
  }
  // Neither does a larger text size, a reload or Study view.
  const top = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll(".line")].find(
          (e) => e.getBoundingClientRect().bottom > 64,
        ).id,
    );
  const line = await top();
  await button("Text and view").click();
  await page.getByRole("radio", { name: "Extra large" }).click();
  await page.locator(".text-extra-large").waitFor();
  assert.ok(Math.abs(ids.indexOf(await top()) - ids.indexOf(line)) <= 1);
  await page.getByRole("radio", { name: "Study view" }).click();
  await page.locator(".sentence").first().waitFor();
  await page.reload();
  await button("Text and view").click();
  await page.getByRole("radio", { name: "Page view" }).click();
  await page.locator(".line").first().waitFor();
  assert.ok(await page.evaluate(() => scrollY > 0));
  assert.equal(await saved(), place);
  await call("save", { textSize: "Medium" });
  // The player and the way back are on screen in the middle of a reading.
  await page.route("**/api/speech", (route) =>
    route.fulfill({ contentType: "audio/wav", body: silence() }),
  );
  await button("Play reading").click();
  await button("Pause").click();
  await button("Stop").click();
  await page.locator("#player").waitFor({ state: "hidden" });
  // Back closes the word note, then the reading, and keeps the search.
  await button("Back to library").click();
  const search = page.getByRole("searchbox", { name: "Search title or text" });
  await page.getByRole("radio", { name: "All levels" }).click();
  await search.fill(title + " ");
  await search.press("Enter");
  await page.waitForFunction(
    () => document.querySelectorAll("main .item").length === 1,
  );
  await page.locator(".item .open").click();
  await page.locator(".word").first().waitFor();
  assert.match(page.url(), /#read\//);
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator(".word").nth(2).click();
  await page.locator("#gloss strong").waitFor();
  await page.goBack();
  await page.locator("#gloss").waitFor({ state: "hidden" });
  assert.match(page.url(), /#read\//);
  await page.goBack();
  await search.waitFor();
  assert.equal(await search.inputValue(), title);
  assert.ok(await page.getByRole("radio", { name: "All levels" }).isChecked());
  await page.goForward();
  await page.locator(".word").first().waitFor();
  await button("Back to library").click();
  await search.waitFor();
  // Text typed while the list loads stays.
  await page.route("**/api/library", async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.continue();
  });
  await page.getByRole("combobox", { name: "State", exact: true }).selectOption("Read");
  await search.fill("typed later");
  await page.waitForFunction(() => !document.querySelector("main .item"));
  assert.equal(await search.inputValue(), "typed later");
  await page.unroute("**/api/library");
  // The keyboard opens the note, reaches its buttons and returns to the word.
  await page.goto(home + "/#read/" + id);
  await page.locator(".word").first().focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.closest("#gloss"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.activeElement === document.querySelectorAll(".word")[1],
  );
  // The note does not cover the word on a phone held sideways.
  await page.setViewportSize({ width: 844, height: 390 });
  for (const n of [10, 40]) {
    await page.locator(".word").nth(n).click();
    await page.locator("#gloss strong").waitFor();
    await page.waitForTimeout(250);
    const [word, note] = await page.evaluate(() =>
      [".word.selected", "#gloss"].map((s) =>
        document.querySelector(s).getBoundingClientRect().toJSON(),
      ),
    );
    assert.ok(word.bottom <= note.top, "The note covers word " + n);
    await page.locator("#gloss").getByRole("button", { name: "Close" }).click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // A late answer does not replace the screen opened after it.
  await page.goto(home);
  await page.locator(".item").first().waitFor();
  await page.route("**/api/vocab", async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await button("Vocabulary").click();
  await button("Library").click();
  await page.waitForTimeout(700);
  assert.equal(await page.locator("h1").innerText(), "Library");
  // A failed screen says so and can be tried again.
  await page.unroute("**/api/vocab");
  await page.route("**/api/vocab", (route) => route.abort());
  await button("Vocabulary").click();
  await page.getByText("Cannot reach the server").first().waitFor();
  await page.unroute("**/api/vocab");
  await button("Try again").click();
  await page.locator(".entry").first().waitFor();
  // Two quick presses turn one page.
  await button("Next").evaluate((b) => (b.click(), b.click()));
  await button("Previous").waitFor();
  const second = (await call("vocab", { q: "", level: before.level, state: "", page: 1 })).rows[0];
  assert.equal(await page.locator(".entry strong").first().innerText(), second.w);
  // Nothing is wider than a small phone.
  await page.setViewportSize({ width: 320, height: 568 });
  await button("Settings").click();
  await page.getByText("AI services").click();
  assert.deepEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll("main *")]
        .filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5)
        .map((e) => e.outerHTML.slice(0, 80)),
    ),
    [],
  );
  await call("save", before);
  await call("status", { id, status: "Unread" });
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    headless: true,
    args: ["--no-sandbox"],
  });
  try {
    if (process.argv.includes("--navigation")) {
      await navigation(browser);
      console.log("Navigation passed.");
      return;
    }
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.spoken = [];
      window.Audio = class extends Audio {
        constructor() {
          super();
          window.player = this;
        }
      };
      window.selected = [];
      const voices = [
        { name: "Fixture Mandarin", voiceURI: "fixture", lang: "zh-CN" },
        { name: "Other Mandarin", voiceURI: "other", lang: "zh-TW" },
      ];
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () => voices,
          cancel() {},
          pause() {},
          resume() {},
          speak(u) {
            window.spoken.push(u.text);
            window.selected.push(u.voice.voiceURI);
            setTimeout(() => u.onend?.(), 5);
          },
        },
      });
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
    });
    await page.goto(home);
    assert.equal(await page.title(), "LuluDu · 鹿鹿读");
    assert.equal((await page.locator(".brand").textContent()).trim(), "LuluDu · 鹿鹿读");
    assert.ok(await page.locator(".brand img").evaluate((img) => img.naturalWidth > 0));
    const mascot = page.getByRole("combobox", { name: "Show Lulu in this browser" });
    const button = (s) =>
        page.getByRole("button", { name: s, exact: true }).first(),
      sel = (s) => page.getByRole("combobox", { name: s, exact: true }).first(),
      pick = (s) => page.getByRole("radio", { name: s, exact: true }).click(),
      // Chooses a setting of the open reading.
      view = async (s) => {
        await button("Text and view").click();
        await pick(s);
      },
      openFirst = () => page.locator(".item .open").first().click();
    if (process.argv.includes("--login")) {
      const text = (s) =>
        page.locator("#signin").getByRole("textbox", { name: s, exact: true });
      const signIn = async (name, password) => {
        await text("Username").fill(name);
        await text("Password").fill(password);
        await button("Sign in").click();
      };
      const owner = process.env.READER_PASSWORD;
      await page.setViewportSize({ width: 375, height: 667 });
      await page.locator("#signin .lulu.reading").waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.reload();
      await page.locator("#signin .lulu.night").waitFor();
      await signIn("Owner", "not the password");
      await page.getByText("Wrong username or password").waitFor();
      await signIn("Owner", owner);
      await page.locator(".item").first().waitFor();
      await page.reload();
      await button("Settings").click();
      await page.getByText("AI services").waitFor();
      const account = page.locator("fieldset", { hasText: "Change password" });
      await account.getByRole("textbox", { name: "Username" }).fill("Boss");
      await account.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText("Saved", { exact: true }).waitFor();
      await page.getByText("AI services").click();
      await page.locator('input[aria-label="Model ID"]').fill("test-model");
      await button("Save model").click();
      await sel("Provider").selectOption("OpenAI");
      await button("Save key").waitFor();
      const users = page.locator("fieldset", { hasText: "Add user" });
      await users
        .getByRole("textbox", { name: "Username", exact: true })
        .fill("Friend");
      await users
        .getByRole("textbox", { name: "Password", exact: true })
        .fill("friend password");
      await button("Add user").click();
      await button("Reset password").waitFor();
      await mascot.selectOption("never");
      await button("Sign out").click();
      await page.locator("#signin").waitFor();
      assert.equal(await page.locator(".lulu").count(), 0);

      await signIn("friend", "friend password");
      await page.locator(".item").first().waitFor();
      assert.equal(await button("Generate readings").count(), 0);
      await button("Settings").click();
      await button("Change password").waitFor();
      assert.equal(await page.getByText("AI services").count(), 0);
      assert.equal(await button("Add user").count(), 0);
      await button("Sign out").click();

      await signIn("boss", owner);
      await button("Settings").click();
      await button("Remove").click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Remove", exact: true })
        .click();
      await button("Reset password").waitFor({ state: "detached" });
      await button("Sign out").click();
      await text("Password").waitFor();
      await page.reload();
      await text("Password").waitFor();
      assert.deepEqual(errors, []);
      console.log("Sign-in UI passed.");
      return;
    }
    if (process.argv.includes("--after-restart")) {
      await page.getByText("The borrowed bicycle").first().waitFor();
      await openFirst();
      assert.equal(
        await page.locator(".current").getAttribute("id"),
        "starter-3.1",
      );
      assert.match(
        await page.locator("main small").first().innerText(),
        /Read/,
      );
      const restored = await page.evaluate(async () => {
        const res = await fetch("/api/backup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        return res.json();
      });
      assert.equal(
        restored.learning.find((x) => x.w === "司机").known,
        1,
      );
      assert.deepEqual(
        restored.saved.map((x) => x.w),
        ["闻"],
      );
      assert.equal(restored.characters.find((x) => x.c === "可").known, 1);
      assert.equal(
        JSON.parse(restored.settings.find((x) => x.k === "immersion").v),
        "2",
      );
      console.log("Verified browser state after restart and replacement");
      return;
    }
    await page.locator(".continue .lulu.hello").waitFor();
    await button("Settings").click();
    await mascot.selectOption("never");
    // A reload stays on the same screen.
    await page.reload();
    await mascot.waitFor();
    await button("Library").click();
    await page.locator(".item").first().waitFor();
    assert.equal(await page.locator(".lulu").count(), 0);
    assert.ok(await page.locator(".brand img").isVisible());
    await button("Settings").click();
    assert.equal(await mascot.inputValue(), "never");
    // Version 0.11 saved "off" and "on".
    for (const [saved, shown] of [["off", "never"], ["on", "often"]]) {
      await page.evaluate((v) => localStorage.setItem("luludu.mascot", v), saved);
      await page.reload();
      await mascot.waitFor();
      assert.equal(await mascot.inputValue(), shown);
    }
    await mascot.selectOption("sometimes");
    await button("Library").click();
    await page.locator(".lulu.hello").waitFor();
    await pick("HSK 3");
    await page.locator(".item", { hasText: "The borrowed bicycle" }).waitFor();
    await page
      .getByRole("searchbox", { name: "Search title or text" })
      .fill("library cat");
    await page.waitForFunction(
      () => document.querySelectorAll("main .item").length === 1,
    );
    await openFirst();
    await page.locator("article .word").first().waitFor();
    assert.equal(await page.locator(".lulu").count(), 0);
    // The page itself has no pinyin, English or study labels.
    assert.doesNotMatch(await page.locator("main").innerText(), /[a-zāáǎà]/i);
    assert.equal(await page.locator("header").isVisible(), false);
    await page.locator("article .word").nth(3).click();
    await page.locator("#gloss strong").waitFor();
    // Selecting a word says it, with the device voice when it has no recording.
    await page.waitForFunction(
      () =>
        window.spoken.join() ===
        document.querySelector("#gloss strong").textContent,
    );
    await page
      .locator("#gloss")
      .getByRole("button", { name: "Translate" })
      .click();
    await page
      .locator("#gloss")
      .getByRole("button", { name: "More" })
      .click();
    await button("I know this word").waitFor();
    await button("Close").click();
    await button("Text and view").click();
    await pick("Dark");
    await page.locator("body.theme-dark").waitFor();
    await pick("Study view");
    await page.locator(".sentence").first().waitFor();
    assert.equal(await page.locator("body.page").count(), 0);
    await view("Page view");
    await page.locator("body.page").waitFor();
    // Finishing offers the next reading. Lulu is there only for Often.
    await button("Finish").click();
    await page.getByText("已读").waitFor();
    assert.equal(await page.locator(".lulu").count(), 0);
    await button("Back to library").click();
    await button("Settings").click();
    await mascot.selectOption("often");
    await button("Library").click();
    // 闻 means smell here. Its first dictionary senses are "to hear" and "news".
    await page
      .getByRole("searchbox", { name: "Search title or text" })
      .fill("闻起来很香");
    await page
      .locator(".item", { hasText: "女儿六岁生日" })
      .locator(".open")
      .click();
    await page
      .locator(".line", { hasText: "闻起来" })
      .locator(".word", { hasText: "闻" })
      .click();
    const smell = page.locator("#gloss");
    await smell.getByText("闻起来 = ").waitFor();
    const word = await page.locator(".word.selected").boundingBox();
    assert.ok(word.y + word.height <= (await smell.boundingBox()).y);
    assert.match(await smell.locator("p").first().innerText(), /smell/);
    assert.doesNotMatch(await smell.innerText(), /news/);
    // 还 is hái here. The lookup also gives huán.
    await page
      .locator(".word")
      .filter({ hasText: /^还$/ })
      .first()
      .click();
    await smell.getByText("Also pronounced").waitFor();
    await smell.getByRole("button", { name: "Play word huán" }).click();
    await page
      .locator(".line", { hasText: "闻起来" })
      .locator(".word", { hasText: "闻" })
      .click();
    await smell.getByText("闻起来 = ").waitFor();
    const save = smell.getByRole("button", { name: "Save" });
    await save.click();
    await smell.getByText("Saved").waitFor();
    await smell.getByRole("button", { name: "More" }).click();
    await button("Remove from Anki list").waitFor();
    assert.equal(await page.locator("dialog mark").innerText(), "to smell");
    await button("Close").click();
    await view("Study view");
    await button("Back to library").click();
    await page.getByRole("searchbox", { name: "Search title or text" }).fill("");
    await page.getByRole("button", { name: /^Dialogues/ }).click();
    await page
      .locator(".item", { hasText: "Have you eaten?" })
      .locator(".open")
      .click();
    await page
      .locator(".sentence small", { hasText: "妈妈" })
      .first()
      .waitFor();
    await page.getByText("Notes", { exact: true }).click();
    await page.locator("details p").first().waitFor();
    await button("Back to library").click();
    await page
      .locator('button[aria-pressed="true"]', { hasText: "Dialogues" })
      .waitFor();
    await page.getByRole("button", { name: /^Prose/ }).click();
    await page
      .locator('button[aria-pressed="true"]', { hasText: "Prose" })
      .waitFor();
    await page
      .getByRole("searchbox", { name: "Search title or text" })
      .fill("borrowed bicycle");
    await page.waitForFunction(
      () => document.querySelectorAll("main .item").length === 1,
    );
    await page.getByText("The borrowed bicycle").first().waitFor();
    await openFirst();
    await button("Text and view").click();
    for (const [v, name] of [
      ["All", "All words"],
      ["Off", "Off"],
      ["Unfamiliar", "New words"],
    ]) {
      await pick(name);
      await page.waitForFunction(
        (v) =>
          (document.querySelectorAll("ruby").length === 0) === (v === "Off"),
        v,
      );
    }
    await button("Close").click();
    const second = page.locator(".sentence").nth(1);
    await second.getByRole("button", { name: "Show translation" }).click();
    await page.getByText("But my bicycle is broken.").waitFor();
    await second.locator(".token").first().click();
    await button("I know this word").click();
    await button("Undo known").waitFor();
    await button("Undo known").click();
    // The dialog is drawn again. Opening a character before that would be undone.
    await button("I know this word").waitFor();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "可", exact: true })
      .click();
    await button("I know this character").click();
    await button("Undo known").waitFor();
    await button("Close").click();
    await second.getByRole("button", { name: "Play sentence" }).click();
    await page.waitForFunction(() => window.spoken.at(-1).includes("自行车"));
    await recordedPlayback(page, button);
    await button("Back to library").click();
    await page.locator(".continue", { hasText: "Continue reading" }).click();
    assert.equal(
      await page.locator(".current").getAttribute("id"),
      "starter-3.2",
    );
    await button("Mark as read").click();
    await page.getByText("HSK 3 · Read").waitFor();
    await button("Back to library").click();
    await page.locator(".lulu.finished").waitFor();
    await button("Vocabulary").click();
    assert.equal(await button("Review").count(), 0);
    await page.getByText("Saved for Anki · 1").click();
    const downloading = page.waitForEvent("download");
    await button("Download for Anki").click();
    const download = await downloading;
    assert.equal(download.suggestedFilename(), "luludu-anki.txt");
    const cards = readFileSync(await download.path(), "utf8");
    assert.match(cards, /^闻\twén<br>to smell<br>.*闻起来很香.*<br>.+$/m);
    await button("Settings").click();
    await page.locator('input[aria-label="Anki file"]').setInputFiles({
      name: "deck.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("#separator:tab\n#html:true\n司机\tdriver\n"),
    });
    await page.getByText("Words to mark as known: 1").waitFor();
    await button("Mark as known").click();
    await page.getByText("Saved", { exact: true }).waitFor();
    await sel("Device voice").selectOption("other");
    await button("Preview voice").click();
    await page.waitForFunction(() => window.selected.at(-1) === "other");
    await page.evaluate(() => {
      speechSynthesis.getVoices = () => [];
      speechSynthesis.onvoiceschanged();
    });
    await page
      .getByText("Install a Mandarin speech voice in device settings.")
      .first()
      .waitFor();
    await sel("English / 中文").selectOption("2");
    await page.getByRole("button", { name: "我的书" }).waitFor();
    console.log("Reader UI passed, speech invocation verified with fixture.");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
