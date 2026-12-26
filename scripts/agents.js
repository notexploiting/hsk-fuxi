// Runs one prompt on one agent and returns JSON that matches a schema.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const TIMEOUT = 10 * 60 * 1000;
const COOLDOWN = 15 * 60 * 1000;

function execute(command, args, input, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, timeout: TIMEOUT });
    let out = "",
      err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.stdin.on("error", () => {});
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(Error((err + out).slice(-600) || command + " timed out")),
    );
    child.stdin.end(input);
  });
}
// Each call runs in an empty folder without tools, so project instructions and
// files cannot affect the writing.
async function inEmptyFolder(run) {
  const folder = mkdtempSync(join(tmpdir(), "luludu-agent-"));
  try {
    return await run(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
const runners = {
  claude: (agent, prompt, schema) =>
    inEmptyFolder(async (cwd) => {
      const out = await execute(
        "claude",
        [
          "-p",
          "--safe-mode",
          "--no-session-persistence",
          "--tools",
          "",
          "--model",
          agent.model,
          "--effort",
          agent.effort,
          "--output-format",
          "json",
          "--json-schema",
          JSON.stringify(schema),
          "--system-prompt",
          "You are a professional editor of Mandarin reading material.",
        ],
        prompt,
        { cwd },
      );
      const result = JSON.parse(out);
      if (result.is_error || !result.structured_output)
        throw Error(String(result.result).slice(0, 600));
      return result.structured_output;
    }),
  codex: (agent, prompt, schema) =>
    inEmptyFolder(async (cwd) => {
      writeFileSync(join(cwd, "schema.json"), JSON.stringify(schema));
      await execute(
        "codex",
        [
          "exec",
          "--model",
          agent.model,
          "-c",
          "model_reasoning_effort=" + agent.effort,
          "--sandbox",
          "read-only",
          "--skip-git-repo-check",
          "--ephemeral",
          "--ignore-user-config",
          "--output-schema",
          "schema.json",
          "--output-last-message",
          "answer.json",
          "-",
        ],
        prompt,
        {
          cwd,
          env: {
            ...process.env,
            CODEX_HOME: agent.home.replace(/^~/, homedir()),
          },
        },
      );
      return JSON.parse(readFileSync(join(cwd, "answer.json"), "utf8"));
    }),
  ollama: (agent, prompt, schema) =>
    oneAtATime(() => askOllama(agent, prompt, schema)),
};
// A local server answers one request at a time. Waiting here keeps the wait out
// of the request's own time limit.
let lastLocal = Promise.resolve();
function oneAtATime(run) {
  const result = lastLocal.then(run);
  lastLocal = result.catch(() => {});
  return result;
}
async function askOllama(agent, prompt, schema) {
  const base = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
  const res = await fetch(base + "/api/chat", {
    method: "POST",
    body: JSON.stringify({
      model: agent.model,
      messages: [{ role: "user", content: prompt }],
      format: schema,
      // Without streaming, fetch gives up when an answer takes five minutes.
      stream: true,
      think: false,
      options: { temperature: 0.2, num_ctx: 16384 },
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw Error("Ollama HTTP " + res.status);
  const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
  const failed = lines.find((line) => line.error);
  if (failed) throw Error("Ollama: " + failed.error);
  return JSON.parse(lines.map((line) => line.message.content).join(""));
}

const restingUntil = new Map();
// Tries the named agents in order. An agent that fails twice rests for a while
// so that a usage limit on one account does not stop the run.
export function createAsk(agents, log = () => {}, run = runners) {
  return async function ask(names, prompt, schema, accept = (x) => x) {
    const errors = [];
    const rested = names.filter((n) => !(restingUntil.get(n) > Date.now()));
    for (const name of rested.length ? rested : names) {
      let failures = 0,
        feedback = "";
      for (let attempt = 1; attempt <= 2; attempt++) {
        let answer;
        try {
          answer = await run[agents[name].kind](
            agents[name],
            prompt + feedback,
            schema,
          );
        } catch (e) {
          failures++;
          errors.push(name + ": " + e.message);
          log(name + " failed: " + e.message.replace(/\s+/g, " ").slice(-200));
          continue;
        }
        try {
          return { name, answer: accept(answer) };
        } catch (e) {
          errors.push(name + ": " + e.message);
          log(name + " gave an unusable answer: " + e.message);
          feedback =
            "\n\nYour previous answer was refused: " +
            e.message +
            ". Correct this and answer again in full.";
        }
      }
      if (failures === 2) restingUntil.set(name, Date.now() + COOLDOWN);
    }
    throw Error("No agent completed the step. " + errors.at(-1));
  };
}
