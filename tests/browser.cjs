const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  { readFileSync } = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    headless: true,
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.spoken = [];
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
    await page.goto(process.env.READER_URL || "http://127.0.0.1:3000");
    const button = (s) =>
        page.getByRole("button", { name: s, exact: true }).first(),
      sel = (s) => page.getByRole("combobox", { name: s, exact: true }).first();
    if (process.argv.includes("--login")) {
      const text = (s) =>
        page.locator("#signin").getByRole("textbox", { name: s, exact: true });
      const signIn = async (name, password) => {
        await text("Username").fill(name);
        await text("Password").fill(password);
        await button("Sign in").click();
      };
      const owner = process.env.READER_PASSWORD;
      await signIn("Owner", "not the password");
      await page.getByText("Wrong username or password").waitFor();
      await signIn("Owner", owner);
      await button("Open reading").waitFor();
      await page.reload();
      await button("Settings").click();
      await page.getByText("AI and speech services").waitFor();
      const account = page.locator("fieldset", { hasText: "Change password" });
      await account.getByRole("textbox", { name: "Username" }).fill("Boss");
      await account.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText("Saved", { exact: true }).waitFor();
      await page.getByText("AI and speech services").click();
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
      await button("Sign out").click();

      await signIn("friend", "friend password");
      await button("Open reading").waitFor();
      assert.equal(await button("Generate readings").count(), 0);
      await button("Settings").click();
      await button("Change password").waitFor();
      assert.equal(await page.getByText("AI and speech services").count(), 0);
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
      await button("Open reading").click();
      assert.equal(
        await page.locator(".current").getAttribute("id"),
        "starter-3.2",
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
    await button("Open reading").waitFor();
    await sel("Level").selectOption("3");
    await page.getByText("HSK 3 · Unread").first().waitFor();
    await page
      .getByRole("textbox", { name: "Search title or text" })
      .fill("library cat");
    await button("Search").click();
    await page.waitForFunction(
      () => document.querySelectorAll("main .card.spread").length === 1,
    );
    await button("Open reading").click();
    await page.locator("article .word").first().waitFor();
    // The page itself has no pinyin, English or study labels.
    assert.doesNotMatch(await page.locator("main").innerText(), /[a-zāáǎà]/i);
    assert.equal(await page.locator("header").isVisible(), false);
    await page.locator("article .word").nth(3).click();
    await page.locator("#gloss strong").waitFor();
    await page
      .locator("#gloss")
      .getByRole("button", { name: "Show translation" })
      .click();
    await page
      .locator("#gloss")
      .getByRole("button", { name: "Word details" })
      .click();
    await button("I know this word").waitFor();
    await button("Close").click();
    await button("Text and view").click();
    await sel("Background").selectOption("Dark");
    await page.locator("body.theme-dark").waitFor();
    await button("Study view").click();
    await button("Page view").waitFor();
    assert.equal(await page.locator("body.page").count(), 0);
    await button("Page view").click();
    await button("Back to library").click();
    // 闻 means smell here. Its first dictionary senses are "to hear" and "news".
    await page
      .getByRole("textbox", { name: "Search title or text" })
      .fill("闻起来很香");
    await button("Search").click();
    await page
      .locator(".card.spread", { hasText: "女儿六岁生日" })
      .getByRole("button", { name: "Open reading" })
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
    const save = smell.getByRole("button", { name: "Save for Anki" });
    await save.click();
    await smell.getByText("已存").waitFor();
    await smell.getByRole("button", { name: "Word details" }).click();
    await button("Remove from Anki list").waitFor();
    assert.equal(await page.locator("dialog mark").innerText(), "to smell");
    await button("Close").click();
    await button("Text and view").click();
    await button("Study view").click();
    await button("Back to library").click();
    await page.getByRole("textbox", { name: "Search title or text" }).fill("");
    await button("Search").click();
    await page.getByRole("button", { name: /^Dialogues/ }).click();
    await page
      .locator(".card.spread", { hasText: "Have you eaten?" })
      .getByRole("button", { name: "Open reading" })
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
    await page.getByRole("button", { name: /^Reading/ }).click();
    await page
      .locator('button[aria-pressed="true"]', { hasText: "Reading" })
      .waitFor();
    await page
      .getByRole("textbox", { name: "Search title or text" })
      .fill("borrowed bicycle");
    await button("Search").click();
    await page.waitForFunction(
      () => document.querySelectorAll("main .card.spread").length === 1,
    );
    await page.getByText("The borrowed bicycle").first().waitFor();
    await button("Open reading").click();
    for (const v of ["All", "Off", "Unfamiliar"]) {
      await sel("Pinyin").selectOption(v);
      await page.waitForFunction(
        (v) =>
          (document.querySelectorAll("ruby").length === 0) === (v === "Off"),
        v,
      );
    }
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
    await page.waitForFunction(() => window.spoken.length === 1);
    await button("Back to library").click();
    await button("Continue reading").click();
    assert.equal(
      await page.locator(".current").getAttribute("id"),
      "starter-3.2",
    );
    await button("Mark as read").click();
    await page.getByText("HSK 3 · Read").waitFor();
    await button("Vocabulary").click();
    assert.equal(await button("Review").count(), 0);
    await page.getByText("Saved for Anki · 1").click();
    const downloading = page.waitForEvent("download");
    await button("Download for Anki").click();
    const cards = readFileSync(await (await downloading).path(), "utf8");
    assert.match(cards, /^闻\twén<br>to smell<br>.*闻起来很香.*<br>.+$/m);
    await button("Settings").click();
    await page.locator('input[aria-label="Anki file"]').setInputFiles({
      name: "deck.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("#separator:tab\n#html:true\n司机\tdriver\n"),
    });
    await button("Import").click();
    await page.getByText("Words to mark as known: 1").waitFor();
    await button("Mark as known").click();
    await page.getByText("Saved", { exact: true }).waitFor();
    await sel("Voice").selectOption("other");
    await button("Preview voice").click();
    await page.waitForFunction(() => window.selected.at(-1) === "other");
    await page.getByText("AI and speech services").click();
    await sel("Speech engine").selectOption("Azure");
    await button("Preview voice").click();
    await page.waitForFunction(() => window.selected.at(-1) === "fixture");
    await page
      .getByText("Azure unavailable. Playing a device voice.")
      .waitFor();
    await sel("Speech engine").selectOption("Device");
    await sel("Voice").waitFor();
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
