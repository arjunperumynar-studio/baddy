"""
Cuts the game's sounds out of real recordings into public/sounds/*.mp3 and lists them in src/ui/clips.ts.

    python3 scripts/cut-sounds.py <folder for the downloads>      (needs numpy, ffmpeg and curl)

Every recording is CC0 (public domain) on freesound.org, by the people named in SOURCES; the footsteps
are Kenney's CC0 Impact Sounds, from the npm package game-sound-effects. Clip names end in a take
number; the game picks among the takes. Times are in seconds.
"""
import base64, os, re, subprocess, sys
import numpy as np

RATE = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sounds')
SOURCES = {
    379325: ('Badminton', '13FPanska_Marval_Lukas'), 499399: ('13_Badminton-01', '16GStepankovaS'), 497962: ('01_Badminton-6', '16HPanskaResatko_Matej'),
    418533: ('Badminton hit', '14FPanskaBubik_Lukas'), 324244: ('Badminton', 'PerMagnusLindborg'), 838769: ('SWSH_Badminton Racquet_Recording_03', 'JW_Audio'),
    585747: ('sonido-20-raqueta-contra-poste', 'apovedq'), 555240: ('cork_drops', 'DirectD3D'), 788265: ('Net Impact Tennis Ball Smacks Bounces', 'amsaenz03'),
    708443: ('Basketball & Shoes squeaking, Kempton Park Indoor courts', 'Nolosoelite'),
    506454: ('Sports Hall Ambience, Walla', 'Kinoton'), 858309: ('Small Crowd Applause', 'miuziqa'), 863035: ('Small Audience Cheer', 'Robo9418'),
    859009: ('Small Auditorium Crowd Applause and Cheering', 'ElevatorFan2020'), 324892: ('Crowd Cheer', 'deleted_user_2104797'), 264377: ('small crowd cheering', 'HowardV'),
    184416: ('Women and Girls Cheering', 'qubodup'), 264499: ('Crowd Ooohs and Ahhhs in Excitement', 'noah0189'), 870651: ('Group Ooh 2', 'CHallSmith'),
    488472: ('Small crowd reactions', 'IENBA'), 832122: ('Expressive Gibberish', 'dergraph'),
    801291: ('Joyful - Wouhouh', 'Sadiquecat'), 801292: ('Joyful - YAY', 'Sadiquecat'), 557125: ('MaleVoiceWoohoo', 'melisandepope'), 468898: ('woohoo', 'unfa'),
    879567: ('Short Woohoo', 'boynet'), 572603: ('VOXWoo01', 'melisandepope'), 323703: ('funny yay', 'Reitanna'), 235122: ('yay!', 'Reitanna'), 319335: ('jeej', 'Kurck'),
    734893: ('University indoor gymnasium (badminton area)', 'lastraindrop'), 459488: ('GARDEN - 1', 'SamuelGremaud'), 805466: ('Night Crickets 02', 'Vrymaa'),
    530603: ('Wind Chime Gentle', '_natiKatz'), 826043: ('Rooftop View', 'Ultra-Edward'), 201284: ('surf waves seagulls australia', 'moto_harmony'),
}
# Strokes, by where each hit is in its recording. The harder hits are smashes, the softest are net shots.
HITS = {
    'smash': [(379325, 6.30), (499399, 9.39), (379325, 4.97)], 'clear': [(499399, 10.10), (379325, 3.33), (379325, 7.27)],
    'lift': [(379325, 2.25), (499399, 6.88), (499399, 8.04)], 'drive': [(497962, 3.26), (497962, 10.00), (324244, 0.12)],
    'drop': [(499399, 3.13), (499399, 2.02), (379325, 0.28)], 'net': [(499399, 5.59), (499399, 0.86), (499399, 4.43)],
    'serve': [(418533, 0.69), (497962, 7.69), (497962, 12.20)],
}
# How a hard hit sounds from beside the court in a steel hall, measured by band: a crack that is over in a few
# hundredths of a second, then the hall ringing. Levels are dB: the first 10 ms, then the ring 60-200 ms later.
BANDS = [(150, 400), (400, 900), (900, 1800), (1800, 3500), (3500, 7000), (7000, 14000)]
# The crack leans higher than was measured, for tight strings and not a solid block.
CRACK = np.array([-17, -7, -1, 0, -4, -6])
RING = np.array([-23, -16, -13, -14, -17, -20])
RING_FOR = [0.9, 1.0, 1.1, 1.0, 0.8, 0.6]  # Seconds for each band to die away.
# How fast each band of the hit itself is damped, in seconds. The thud goes at once and the string bed sings a moment
# longer, but never long enough to be a note, or it is a plucked guitar.
DAMP = [0.006, 0.010, 0.026, 0.026, 0.016, 0.010]
# Each stroke's own colour on top of the crack, and where its strings sing, Hz.
# The powerful strokes sing highest.
COLOUR = {
    'smash': ([-14, -18, -13, 1, 5, 3], 3900), 'clear': ([-12, -16, -11, 2, 3, 1], 3500), 'lift': ([1, 1, 0, -4, -6, -7], 1250),
    'drive': ([-10, -14, -9, 1, 3, 2], 2500), 'drop': ([0, 0, -1, -5, -8, -10], 1150), 'net': ([0, 0, -2, -6, -9, -11], 1150), 'serve': ([0, 0, -1, -4, -6, -8], 1200),
    'mishit': ([6, 5, 0, -3, -5, -6], 950),
}
# Every stroke is tuned up again once shaped, the fast ones most: tight strings, struck hard. Their ring is
# damped less first, since speeding it up shortens it, and too short a ring is a click with no pitch to hear.
TIGHTER = {'smash': 1.8, 'drive': 2.15, 'clear': 1.55, 'lift': 1.5, 'serve': 1.5, 'drop': 1.5, 'net': 1.5, 'mishit': 1.3}
# The string bed: how high it sings for each stroke, Hz. Like a drum skin its tones are not in tune with each other,
# and they are gone in under a tenth of a second, so it is a racket and not a plucked guitar.
STRINGS = {'smash': 3500, 'drive': 3300, 'clear': 2950, 'lift': 1900, 'serve': 1900, 'drop': 1750, 'net': 1750}
TONES = [(1, 1, 0.024), (1.035, 0.7, 0.020), (1.59, 0.75, 0.019), (1.66, 0.45, 0.016), (2.14, 0.5, 0.014), (2.65, 0.35, 0.011)]  # Times that, how strong, seconds to fade.
STRING_LEVEL = 0.27  # Of the crack's peak.
SQUEAKS = [(8.25, 8.34), (9.29, 9.38), (15.57, 15.64), (27.27, 27.48), (34.26, 34.34), (38.0, 38.09)]
# Longer clips: recording, from, to, fade in, fade out.
CROWD = {
    'polite': [(858309, 0.3, 4.6, 0.05, 2.2), (863035, 0.4, 4.0, 0.05, 1.6)], 'warm': [(859009, 0.15, 5.4, 0.05, 2)],
    'roar': [(324892, 0.5, 6.2, 0.05, 2.6), (264377, 0, 5, 0.05, 2.6), (184416, 1, 6.6, 0.05, 2)],
    'gasp': [(264499, 0, 1.75, 0.03, 0.4), (264499, 2.2, 4.3, 0.03, 0.5), (264499, 6, 7.8, 0.03, 0.5), (870651, 0, 2.6, 0.03, 0.6)],
    'clapin': [(488472, 13, 20.6, 0.02, 0.4)],
}
# People in the stands: cheers, and shouts in no language at all.
CHEERS = [(801291, 0, 1), (801292, 0, 0.8), (557125, 0, 1), (468898, 0, 1.5), (879567, 0, 0.5), (572603, 0, 0.8), (323703, 0, 0.5), (235122, 0, 1.5), (319335, 0, 1.4)]
SHOUTS = [(832122, a, b) for a, b in [(0.16, 1.17), (11.53, 12.31), (14.06, 15.46), (17.59, 18.42), (18.79, 19.25), (22.22, 23.4), (24.18, 25.45), (27.5, 28.71)]]
BEDS = {'murmur': (506454, 20, 14), 'place-hall': (734893, 100, 14), 'place-glasshouse': (459488, 150, 14), 'place-lantern': (805466, 26, 14), 'place-rooftop': (826043, 20, 14), 'place-seaside': (201284, 4, 18)}
SPARE = 0.2  # Beds carry this much of their own loop at each end, since an MP3 gains a little silence.


def fetch(raw, id):
    path = os.path.join(raw, f'{id}.mp3')
    if not os.path.exists(path):
        page = subprocess.run(['curl', '-sL', f'https://freesound.org/embed/sound/iframe/{id}/simple/medium/'], capture_output=True, text=True).stdout
        url = re.search(r'https://cdn\.freesound\.org/previews/\d+/[\d_-]+-(?:hq|lq)\.mp3', page)[0].replace('-lq', '-hq')
        subprocess.run(['curl', '-s', '-o', path, url], check=True)
    return path


def load(raw, id, start=0.0, length=None):
    cut = ['-ss', str(start)] + (['-t', str(length)] if length else [])
    pcm = subprocess.run(['ffmpeg', '-v', 'error', *cut, '-i', fetch(raw, id), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(pcm, '<f4').astype(np.float64)


def band(x, low=0, high=RATE):
    """Keeps low..high Hz, with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    keep = (1 / (1 + (low / np.maximum(f, 1)) ** 6) if low else 1) * (1 / (1 + (f / high) ** 6))
    return np.fft.irfft(np.fft.rfft(x) * keep, len(x))


def fade(x, into, out):
    a, b = int(into * RATE), int(out * RATE)
    x = x.copy()
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b) ** 1.5
    return x


def level(x, rms=0.12, peak=0.9):
    """Evens clips out by loudness, never past `peak`."""
    loud = np.abs(x) > np.abs(x).max() * 0.05
    return x * min(rms / np.sqrt((x[loud] ** 2).mean()), peak / np.abs(x).max())


def save(name, x, rate='64k'):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-b:a', rate, os.path.join(OUT, name + '.mp3')],
                   input=x.astype('<f4').tobytes(), check=True)


def hit(raw, id, at):
    """From the instant of contact, found as the first jump near `at`, until the ring has died away."""
    x = band(load(raw, id, max(0, at - 0.06), 0.5), 110)
    start = max(0, int(np.argmax(np.abs(x[:int(0.14 * RATE)]) > np.abs(x[:int(0.14 * RATE)]).max() * 0.25)) - 60)
    x = x[start:start + int(0.32 * RATE)]
    t = np.arange(len(x)) / RATE
    x = x * np.exp(-np.maximum(0, t - 0.05) / 0.09)
    return fade(x / np.abs(x).max() * 0.9, 0.0005, 0.03)


def split(x):
    return [band(x, low, high) for low, high in BANDS]


def power(x, a, b):
    return 10 * np.log10((x[int(a * RATE):int(b * RATE)] ** 2).mean() + 1e-12)


def faster_by(x, times):
    """Plays x `times` as fast, so as much higher."""
    if times == 1: return x
    return np.interp(np.arange(0, len(x) - 1, times), np.arange(len(x)), band(x, high=20000 / times))


def strung(x, kind):
    """The recorded hit setting its own string bed ringing."""
    if kind not in STRINGS: return x
    x = np.pad(x, (0, int(0.17 * RATE) - len(x))) if len(x) < 0.17 * RATE else x
    t = np.arange(int(0.12 * RATE)) / RATE
    first = STRINGS[kind] * 2 ** ((pitch(x) % 100 - 50) / 1200)  # Each take a little apart from the others.
    bed = sum(loud * np.exp(-t / seconds) * np.sin(2 * np.pi * first * times * t) for times, loud, seconds in TONES)
    size = 2 * len(x)
    sung = np.fft.irfft(np.fft.rfft(x[:int(0.012 * RATE)], size) * np.fft.rfft(bed, size), size)[:len(x)]
    return x / np.abs(x).max() + sung / np.abs(sung).max() * STRING_LEVEL


def pitch(x):
    """The middle of where the strings sing just after contact, Hz."""
    w = x[int(0.01 * RATE):int(0.06 * RATE)]
    s = np.abs(np.fft.rfft(w * np.hanning(len(w)), 8192)) ** 2
    f = np.fft.rfftfreq(8192, 1 / RATE)
    on = (f > 450) & (f < 3000)
    return np.exp((np.log(f[on]) * s[on]).sum() / s[on].sum())


def crack(x, kind, tighter=0):
    """The recorded hit tuned up to tight strings, with its thud damped, and its bands moved towards the crack."""
    colour, sings = COLOUR[kind]
    faster = np.clip(sings / pitch(x), 1, 4.2)
    if faster > 1.85: x = band(x, high=20000 / faster)  # Or its highest tones would fold back down.
    x = np.interp(np.arange(0, len(x) - 1, faster), np.arange(len(x)), x)
    t = np.maximum(0, np.arange(len(x)) / RATE - 0.006)
    x = sum(b * np.exp(-t / (damp * (tighter or 1))) for b, damp in zip(split(x), DAMP))[:int(0.16 * RATE)]
    want = CRACK + np.array(colour)
    f = np.fft.rfftfreq(2 * len(x), 1 / RATE)
    mids = [np.log((low * high) ** 0.5) for low, high in BANDS]
    for _ in range(3):
        have = np.array([power(b, 0, 0.011) for b in split(x)])
        move = want - have
        move = np.clip(move - np.median(move), -8, 8)
        x = np.fft.irfft(np.fft.rfft(x, 2 * len(x)) * 10 ** (np.interp(np.log(np.maximum(f, 1)), mids, move) / 20), 2 * len(x))[:len(x)]
    if tighter: x = strung(faster_by(x, tighter), kind)
    return fade(x / np.abs(x).max() * 0.9, 0.0003, 0.03)


def tick(x):
    """The shuttle touching down: a feathery tick, without the cork's thud or its later bounces."""
    x = band(x, 700)[:int(0.07 * RATE)]
    x = x * np.exp(-np.arange(len(x)) / RATE / 0.016)
    return fade(x / np.abs(x).max() * 0.9, 0.0003, 0.02)


def ring(x, seed):
    """The hall answering the crack `x`, at the level that belongs under it."""
    rand = np.random.default_rng(seed)
    n = int(1.3 * RATE); t = np.arange(n) / RATE
    noise = rand.standard_normal(n)
    direct = max(power(b, 0, 0.011) for b in split(x))
    out = np.zeros(n)
    for b, want, seconds in zip(split(noise), RING, RING_FOR):
        b = b * np.exp(-6.9 * t / seconds) * np.clip((t - 0.008) / 0.02, 0, 1)
        out += b * 10 ** ((direct + want - power(b, 0.06, 0.2)) / 20)
    # Through the crack itself, so that the ring is made of the same sound.
    size = 2 * n
    spectrum = np.abs(np.fft.rfft(x, size)); spectrum /= np.sqrt((spectrum ** 2).mean())
    phase = np.fft.rfft(x, size) / np.maximum(np.abs(np.fft.rfft(x, size)), 1e-9)
    return fade(np.fft.irfft(np.fft.rfft(out, size) * phase * np.clip(spectrum, 0.7, 1.4), size)[:n], 0.002, 0.3)


def bed(x, seconds):
    """A loop: the end is folded over the start, and it carries on a little past both ends."""
    n, f = int(seconds * RATE), int(1.2 * RATE)
    x = x[:n + f]
    u = np.linspace(0, 1, f)
    out = x[:n].copy()
    out[:f] = x[:f] * np.sqrt(u) + x[n:n + f] * np.sqrt(1 - u)
    out *= min(0.05 / np.sqrt((out ** 2).mean()), 0.9 / np.abs(out).max())
    s = int(SPARE * RATE)
    return np.concatenate([out[-s:], out, out[:s]])


def main(raw):
    os.makedirs(raw, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        if old.endswith('.mp3'): os.remove(os.path.join(OUT, old))
    for kind, takes in HITS.items():
        for i, (id, at) in enumerate(takes): save(f'{kind}-{i}', crack(hit(raw, id, at), kind, TIGHTER.get(kind, 1)), '96k')
    for i, (id, at) in enumerate(HITS['smash']): save(f'ring-{i}', ring(crack(hit(raw, id, at), 'smash'), i))
    save('mishit-0', crack(hit(raw, 585747, first_knock(raw, 585747)), 'mishit', TIGHTER['mishit']), '96k')
    save('land-0', tick(hit(raw, 555240, 0.45))); save('cord-0', hit(raw, 788265, 0.64))
    save('swing-0', level(fade(load(raw, 838769), 0.01, 0.05)))
    for i, (a, b) in enumerate(SQUEAKS): save(f'squeak-{i}', level(fade(band(load(raw, 708443, a - 0.03, b - a + 0.13), 1800), 0.01, 0.06)))
    package = os.path.join(raw, 'steps')
    if not os.path.exists(package):
        os.makedirs(package)
        subprocess.run('curl -s https://registry.npmjs.org/game-sound-effects/-/game-sound-effects-0.2.6.tgz | tar xz -C ' + package, shell=True, check=True)
    for i in range(5):
        data = re.search(r'= "([^"]+)"', open(f'{package}/package/js/impact-sounds/footstep_wood_00{i}.js').read())[1]
        with open(f'{raw}/step{i}.mp3', 'wb') as f: f.write(base64.b64decode(data))
        save(f'step-{i}', level(load(raw, f'step{i}')))
    for kind, takes in CROWD.items():
        for i, (id, a, b, into, out) in enumerate(takes): save(f'{kind}-{i}', level(fade(band(load(raw, id, a, b - a), 120), into, out)))
    for kind, takes in (('cheer', CHEERS), ('shout', SHOUTS)):
        # From across the hall a voice loses its deepest and sharpest parts.
        for i, (id, a, b) in enumerate(takes): save(f'{kind}-{i}', level(fade(band(load(raw, id, max(0, a - 0.03), b - a + 0.1), 180, 5500), 0.01, 0.08)))
    for name, (id, a, seconds) in BEDS.items():
        x = band(load(raw, id, a, seconds + 1.3), 90)
        if name == 'place-lantern':
            chime = load(raw, 530603, 0, seconds + 1.3)
            x = x / np.sqrt((x ** 2).mean()) + 0.7 * band(chime, 300)[:len(x)] / np.sqrt((chime ** 2).mean())
        save(name, bed(x, seconds))
    names = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith('.mp3'))
    loops = {n: BEDS[n][2] for n in sorted(BEDS)}
    with open(os.path.join(OUT, '..', '..', 'src', 'ui', 'clips.ts'), 'w') as f:
        f.write('/** Written by scripts/cut-sounds.py: the recordings in public/sounds, and how long each bed loops for, in seconds. */\n')
        f.write('export const CLIPS = [\n' + ''.join(f"  '{n}',\n" for n in names) + '] as const;\n')
        f.write('export const LOOPS: Record<string, number> = {\n' + ''.join(f"  '{n}': {s},\n" for n, s in loops.items()) + '};\n')
        f.write(f'/** Each bed carries this much of its own loop at both ends. */\nexport const LOOP_SPARE = {SPARE};\n')
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Sound credits\n\nAll public domain (CC0). Cut by scripts/cut-sounds.py from recordings on freesound.org:\n\n')
        for id, (title, by) in sorted(SOURCES.items()): f.write(f'- {title}, by {by}: https://freesound.org/s/{id}/\n')
        f.write('\nFootsteps: Impact Sounds by Kenney, https://kenney.nl/assets/impact-sounds\n')


def first_knock(raw, id):
    x = np.abs(load(raw, id))
    return int(np.argmax(x > x.max() * 0.4)) / RATE


if __name__ == '__main__':
    main(sys.argv[1])
