"""Runs on the recording computer: record.py jobs.json out

Qwen3-TTS reads each job in several takes. Qwen3-ASR writes down what it hears,
and that must have the same sounds as the text. For a single character the pitch
must also fit the tone, because the written answer cannot show it. Each take is
brought to the pace in job["phrases"] before these checks, and the best one is
saved. A finished file is never recorded again, so a stopped run can continue.
"""
import json, os, re, subprocess, sys, tempfile, time, unicodedata
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np

RATE = 24000
# Jobs in a batch, takes in each round, and rounds.
PLAN = {"sentence": (12, 1, 4), "word": (32, 1, 4), "character": (12, 4, 3)}
# A take this much faster or slower than wanted is made again. A little less or
# more is corrected without a new take, up to the second value.
PACE_GOOD, PACE_LIMIT = 1.15, 1.35
LONGEST_PAUSE = .6
# A stop such as t takes up to .15 s. A longer gap in a word is a fault.
LONGEST_GAP = .18
NUMBERS = r"[0-9零〇一二两三四五六七八九十百千万点:：%]"


def sounds(text):
    """The possible syllables of each character, without tones."""
    from pypinyin import pinyin, Style
    chars = re.findall(r"[\u3400-\u9fff]", text)
    return [set(pinyin(c, style=Style.NORMAL, heteronym=True)[0]) for c in chars]


def usual_sound(char):
    from pypinyin import lazy_pinyin
    return set(lazy_pinyin(char))


def wrong_tones(job, heard):
    """Whether a word was heard as another word with the same sounds but other tones."""
    from pypinyin import lazy_pinyin, Style
    heard = "".join(re.findall(r"[\u3400-\u9fff]", heard))
    if job["kind"] != "word" or heard == job["word"]:
        return False
    wanted = [tone_of(s) for s in job["syllables"]]
    got = [tone_of(s) for s in lazy_pinyin(heard, style=Style.TONE)]
    # A neutral tone has no certain pitch, and a third tone rises before another.
    after = wanted[1:] + [0]
    same = lambda a, b, c: a == b or 5 in (a, b) or ({a, b} == {2, 3} and c == 3)
    return len(got) == len(wanted) and not all(map(same, wanted, got, after))


def last_syllable(audio):
    """Cuts a word of two syllables at the quietest point near its middle."""
    parts = speech_parts(audio)
    if not parts:
        return audio
    a, b = parts[0][0], parts[-1][1]
    step = RATE // 100
    starts = range(a + (b - a) * 3 // 10, a + (b - a) * 6 // 10, step // 2)
    return audio[min(starts, key=lambda i: (audio[i:i + step] ** 2).sum(), default=a):]


def has_gap(audio):
    parts = speech_parts(audio)
    return any(b[0] - a[1] > LONGEST_GAP * RATE for a, b in zip(parts, parts[1:]))


def difference(job, heard):
    """How many syllables differ. Numbers may be written in digits, so they are left out then."""
    if job["kind"] == "character":
        letters = unicodedata.normalize("NFD", job["py"]).replace("u\u0308", "v")
        wanted = re.sub(r"[^a-z]", "", letters)
        # It writes bī and pī as the letters B and P.
        heard = re.sub("[Bb]", "逼", re.sub("[Pp]", "批", heard))
        got = sounds(heard)
        # Hearing 色 does not show that it was read shǎi and not sè.
        if len(got) == 1 and not job.get("ending") and job["word"] in job["say"] and job["word"] in heard:
            got = [usual_sound(job["word"])]
        return int(len(got) != 1 or wanted not in got[0]), 1
    said = job["say"]
    # The written answer often leaves out the 儿 of 个头儿, which is not a syllable.
    if "ér" not in job.get("py", "") and said.count("儿") != heard.count("儿"):
        said, heard = said.replace("儿", ""), heard.replace("儿", "")
    said, heard = (unicodedata.normalize("NFKC", t) for t in (said, heard))
    if re.search(r"[0-9]", said + heard):
        said, heard = (re.sub(NUMBERS, "", t) for t in (said, heard))
    # Laughter and 啊 or 呀 at the end of a phrase are written in different ways.
    if job["kind"] == "sentence":
        said, heard = (re.sub("[哈啊呀]", "", t) for t in (said, heard))
    # It also writes 啦 as 了 and 哟 as 呦.
    a, b = (sounds(t.replace("啦", "了").replace("呦", "哟")) for t in (said, heard))
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (not x & y))
    return row[-1], max(1, len(a))


def tone_of(py):
    marks = unicodedata.normalize("NFD", py)
    return next((i for i, m in enumerate("\u0304\u0301\u030c\u0300", 1) if m in marks), 5)


def tone_fit(job):
    """How well the pitch fits the tone. Above 0 is acceptable."""
    import librosa
    audio, py = job
    audio = librosa.resample(audio, orig_sr=RATE, target_sr=16000)
    f, voiced, _ = librosa.pyin(audio, fmin=90, fmax=600, sr=16000, frame_length=1024, hop_length=160)
    f = f[voiced]
    if len(f) < 8:
        return -99.0
    pitch = 12 * np.log2(f / 200)
    start, second, middle, fourth, end = (
        float(np.median(part)) for part in np.array_split(pitch[len(pitch) // 12:], 5))
    low = min(second, middle)
    # A voice far outside its usual range is a shout or a broken take.
    if max(start, middle, end) > 13:
        return -50.0
    return {
        1: 3.0 - (max(start, second, middle, fourth, end) - min(start, second, middle, fourth, end)),
        2: min(end - low, 8) - 2 * max(0, start - low - 1.5) - 2.5,
        3: -(low + middle) / 2 + min(end - low, 4) / 2 - 1.5,
        4: min(start - end, 9) - 3,
        5: 1.0,
    }[tone_of(py)]


def speech_parts(audio):
    """Start and end of each stretch of speech between pauses, in samples."""
    step = RATE // 100
    count = len(audio) // step
    if not count:
        return []
    frames = audio[:count * step].reshape(count, step)
    loud = 20 * np.log10(np.sqrt((frames ** 2).mean(1)) + 1e-6)
    parts = []
    for i in np.flatnonzero(loud > loud.max() - 35):
        # Shorter silences belong to consonants such as t and k.
        if parts and i - parts[-1][1] < 12:
            parts[-1][1] = i + 1
        else:
            parts.append([i, i + 1])
    return [(a * step, b * step) for a, b in parts]


def pace(audio, phrases):
    """The parts, how much too slow each one is, and the average deviation."""
    parts = speech_parts(audio)
    lengths = [(b - a) / RATE for a, b in parts]
    if not parts:
        return [], [], 9.0
    if len(parts) == len(phrases):
        factors = [length / wanted for length, wanted in zip(lengths, phrases)]
    else:
        factors = [sum(lengths) / sum(phrases)] * len(parts)
    away = sum(n * abs(np.log(f)) for n, f in zip(lengths, factors)) / sum(lengths)
    return parts, factors, float(np.exp(away))


def set_pace(audio, phrases):
    """Changes the speed of each part but not its pitch, and shortens long pauses."""
    from pedalboard import time_stretch
    parts, factors, _ = pace(audio, phrases)
    margin, pieces, end = int(.03 * RATE), [], 0
    for (a, b), factor in zip(parts, factors):
        a, b = max(end, a - margin), min(len(audio), b + margin)
        pause = audio[end:a]
        spare = len(pause) - int(LONGEST_PAUSE * RATE)
        if pieces and spare > 0:
            half = (len(pause) - spare) // 2
            pause = np.concatenate([pause[:half], pause[-half:]])
        factor = min(max(factor, 1 / PACE_LIMIT), PACE_LIMIT)
        part = audio[a:b]
        if abs(factor - 1) > .02:
            part = time_stretch(part.astype(np.float32), RATE, stretch_factor=factor)[0]
        pieces += [pause, part]
        end = b
    return np.concatenate(pieces + [audio[end:]])


def tidy(audio, sentence):
    """Trims silence and gives every recording the same loudness."""
    import librosa
    _, (a, b) = librosa.effects.trim(audio, top_db=38, frame_length=1024, hop_length=256)
    audio = audio[max(0, a - int(.03 * RATE)): b + int((.25 if sentence else .1) * RATE)].copy()
    n = int(.01 * RATE)
    if len(audio) > 2 * n:
        audio[:n] *= np.linspace(0, 1, n)
        audio[-n:] *= np.linspace(1, 0, n)
    loud = np.sqrt((audio ** 2).mean()) or 1
    return audio * min(.09 / loud, .95 / (abs(audio).max() or 1))


def write(path, audio, sentence):
    import soundfile as sf
    with tempfile.TemporaryDirectory() as folder:
        wav, m4a = folder + "/a.wav", path + ".part"
        sf.write(wav, tidy(audio, sentence), RATE)
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "48000", wav, m4a], check=True)
    os.replace(m4a, path)


def main():
    import torch
    from qwen_tts import Qwen3TTSModel
    from qwen_asr import Qwen3ASRModel
    jobs, out = json.load(open(sys.argv[1])), sys.argv[2]
    os.makedirs(out, exist_ok=True)
    jobs = [j for j in jobs if not os.path.exists(f"{out}/{j['file']}")]
    tts = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
        device_map="mps", dtype=torch.float32, attn_implementation="sdpa")
    # Dylan speaks Beijing dialect by default. Learners need the standard language.
    dialects = tts.model.config.talker_config.spk_is_dialect
    for name in dialects:
        dialects[name] = False
    asr = Qwen3ASRModel.from_pretrained("Qwen/Qwen3-ASR-1.7B", device_map="mps",
        dtype=torch.float16, max_inference_batch_size=32, max_new_tokens=256)
    report = open("report.jsonl", "a")
    pitch, files = ProcessPoolExecutor(4), ThreadPoolExecutor(4)
    begun, done, seconds = time.time(), 0, 0.0
    for kind, (size, takes, rounds) in PLAN.items():
        todo = [j for j in jobs if j["kind"] == kind]
        # Texts of similar length in one batch waste no time waiting for the longest.
        if kind == "sentence":
            todo.sort(key=lambda j: len(j["say"]))
        # Failed jobs return in later batches with whatever comes next.
        waiting = [dict(j, tries=0, best=None) for j in todo]
        while waiting:
            now, waiting = waiting[:size], waiting[size:]
            batch = [j for j in now for _ in range(takes)]
            longest = max(len(j["say"]) for j in batch)
            wavs, _ = tts.generate_custom_voice(text=[j["say"] for j in batch],
                language=["Chinese"] * len(batch), speaker=[j["voice"] for j in batch],
                instruct=[j["style"] for j in batch],
                max_new_tokens=36 if kind == "character" else int(30 + longest * 6))
            wavs = [np.asarray(w, dtype=np.float32) for w in wavs]
            wavs = [last_syllable(w) if j.get("ending") else w for w, j in zip(wavs, batch)]
            aways = [pace(w, j["phrases"])[2] for w, j in zip(wavs, batch)]
            # The checks hear what will be saved, because a change of speed can blur a sound.
            wavs = [set_pace(w, j["phrases"]) for w, j in zip(wavs, batch)]
            heard = [r.text for r in asr.transcribe(audio=[(w, RATE) for w in wavs],
                language=["Chinese"] * len(wavs))]
            fits = list(pitch.map(tone_fit, [(w, j["py"]) for w, j in zip(wavs, batch)])) \
                if kind == "character" else [1.0] * len(wavs)
            # A weak consonant is often heard correctly only without noise.
            noisy = heard
            if kind == "character":
                noise = np.random.default_rng(0)
                noisy = [r.text for r in asr.transcribe(audio=[(
                    (w + noise.normal(0, .02 * (abs(w).max() + 1e-6), len(w))).astype(np.float32), RATE)
                    for w in wavs], language=["Chinese"] * len(wavs))]
            for j, w, h, n, fit, away in zip(batch, wavs, heard, noisy, fits, aways):
                wrong, length = difference(j, h)
                faults = wrong_tones(j, h) + (kind != "sentence" and has_gap(w)) \
                    + (difference(j, n)[0] > 0 if kind == "character" else 0)
                score = fit - 100 * wrong / length - 20 * max(0, np.log(away / PACE_GOOD)) - 10 * faults
                if j["best"] is None or score > j["best"][0]:
                    j["best"] = (score, w, h, wrong / length, fit, away, faults)
            again = []
            for j in now:
                j["tries"] += 1
                score, w, h, wrong, fit, away, faults = j["best"]
                good = wrong == 0 and fit > 0 and away <= PACE_GOOD and not faults
                if not good and j["tries"] < rounds:
                    again.append(j)
                    continue
                # A doubtful sentence or word is close enough to use. A wrong
                # character is not, and the app then uses the device voice.
                usable = good or (wrong <= .1 if kind == "sentence" else wrong == 0 and fit > -2)
                # A take too far from the pace is broken, and set_pace cannot correct it.
                usable = usable and away <= PACE_LIMIT * PACE_GOOD
                # Nor is a word with other tones or a gap.
                usable = usable and not wrong_tones(j, h) and (kind == "sentence" or not has_gap(w))
                if usable:
                    files.submit(write, f"{out}/{j['file']}", w, kind == "sentence").add_done_callback(
                        lambda f: f.exception() and print("write failed", f.exception(), flush=True))
                    seconds += len(w) / RATE
                report.write(json.dumps(dict(file=j["file"], kind=kind, say=j["say"], word=j.get("word"),
                    py=j.get("py"), heard=h, wrong=round(wrong, 3), fit=round(float(fit), 1),
                    pace=round(away, 2), faults=int(faults), tries=j["tries"], result="good" if good else "doubtful" if usable else "failed"),
                    ensure_ascii=False) + "\n")
                done += 1
            report.flush()
            torch.mps.empty_cache()
            waiting = waiting[:size * 4] + again + waiting[size * 4:]
            print(f"{kind} {done}/{len(jobs)} after {(time.time() - begun) / 60:.1f} min, "
                  f"{seconds / 60:.1f} min of audio", flush=True)
    files.shutdown()
    print("FINISHED", flush=True)


if __name__ == "__main__":
    main()
