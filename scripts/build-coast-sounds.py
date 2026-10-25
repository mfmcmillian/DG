# Builds the Drowned Coast's sounds, synthesised so nothing is borrowed:
#   the surf (src/sea.ts, sounds/coast_surf.wav): a seamless loop of sea against
#     rock, a slow swell of filtered noise, the hiss of spray over it, and
#     breakers that gather and crash on the swell's peaks;
#   the voices of its places (src/coastSet.ts COAST_VOICES, sounds/coast_*.mp3):
#     gulls over the landing and the rocks, a ship's timbers working in the
#     swell, water dripping in the cave, a bell buoy rolling out in the channel.
#     Each loop passes through silence at its seam, so the mp3's padding is
#     never heard; ffmpeg (on PATH) makes the mp3.
# Run from the repo root: py scripts/build-coast-sounds.py
import numpy as np
from scipy import signal
import os
import subprocess
import tempfile
import wave

RATE = 22050
rng = np.random.default_rng(88)


def write(path, data):
    data = np.clip(data, -1, 1)
    pcm = (data * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())
    print('wrote', path, f'{len(data) / RATE:.2f}s')


def write_mp3(path, data, kbps=64):
    tmp = os.path.join(tempfile.gettempdir(), 'coast-voice.wav')
    write(tmp, data)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-codec:a', 'libmp3lame', '-b:a', f'{kbps}k', path], check=True)
    os.remove(tmp)
    print('wrote', path, f'{os.path.getsize(path) // 1024} KB')


def lowpass(x, hz, order=4):
    b, a = signal.butter(order, hz / (RATE / 2))
    return signal.lfilter(b, a, x)


def highpass(x, hz, order=2):
    b, a = signal.butter(order, hz / (RATE / 2), btype='high')
    return signal.lfilter(b, a, x)


def bandpass(x, lo, hi, order=2):
    b, a = signal.butter(order, [lo / (RATE / 2), hi / (RATE / 2)], btype='band')
    return signal.lfilter(b, a, x)


def seamless(x, fade=1.0):
    """Cross-fade the tail into the head so the loop has no seam."""
    n = int(RATE * fade)
    ramp = np.linspace(0, 1, n)
    head = x[:n] * ramp + x[-n:] * (1 - ramp)
    return np.concatenate([head, x[n:-n]])


SECONDS = 24
t = np.arange(int(RATE * SECONDS)) / RATE
noise = rng.normal(size=t.size)

# The body of the sea: brown-ish noise with a swell every eight seconds or so,
# two swells beating against each other so no two peaks are alike.
swell = 0.55 + 0.25 * np.sin(2 * np.pi * t / 8.0) + 0.2 * np.sin(2 * np.pi * t / 5.3 + 1.1)
body = lowpass(noise, 650) * swell * 0.9
body += lowpass(noise, 180, order=2) * swell * 0.6

# Spray and wash: the high hiss, breathing a little faster than the swell.
hiss = highpass(bandpass(noise, 1800, 6500), 1500) * (0.12 + 0.08 * np.sin(2 * np.pi * t / 3.7 + 0.4))

# Breakers: a wave gathers (a rising rush) and crashes (a burst that rings down) on the big peaks.
breakers = np.zeros_like(t)
for at in (1.6, 9.4, 17.3):
    gather = np.exp(-((t - at + 0.9) / 0.55) ** 2) * 0.45
    crash = np.where(t >= at, np.exp(-(t - at) / 1.9), 0) * (1 - np.exp(-np.clip(t - at, 0, None) / 0.08))
    env = gather + crash
    breakers += bandpass(noise, 300, 3200) * env * 0.85 + lowpass(noise, 400) * crash * 0.5

mix = body + hiss + breakers
mix = seamless(mix, fade=1.5)
mix = mix / np.max(np.abs(mix)) * 0.8
write('sounds/coast_surf.wav', mix)


# --- the places' voices ----------------------------------------------------------------------

def env_adsr(n, attack, decay, sustain_level, release):
    """A shape over n samples: up in `attack` s, down to `sustain_level` in `decay`, out over the last `release` s."""
    t = np.arange(n) / RATE
    total = n / RATE
    e = np.minimum(1, t / max(attack, 1e-4))
    after = t > attack
    e[after] = sustain_level + (1 - sustain_level) * np.exp(-(t[after] - attack) / max(decay, 1e-4))
    tail = t > total - release
    e[tail] *= np.clip((total - t[tail]) / max(release, 1e-4), 0, 1)
    return e


def place(track, sound, at, gain=1.0):
    """Mix `sound` into `track` starting `at` seconds in (clipped to the track's end)."""
    i = int(at * RATE)
    n = min(len(sound), len(track) - i)
    if n > 0:
        track[i:i + n] += sound[:n] * gain


def echo(x, delays, gains, lowpass_hz=3000):
    """Repeats: the room answering."""
    out = x.copy()
    for d, g in zip(delays, gains):
        k = int(d * RATE)
        if k < len(x):
            out[k:] += lowpass(x[:-k], lowpass_hz) * g
    return out


def gull_cry(seconds, f0, shape, rasp, gain):
    """One cry: a pitch-swept tone with its harmonics, the throat's rasp laid over it as fast amplitude ripple."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    u = t / seconds
    # The sweep: 'down' is the long falling 'kyooow', 'bend' rises then falls ('ke-yah'), 'flat' barely moves (the chatter).
    if shape == 'down':
        f = f0 * (1.25 - 0.45 * u)
    elif shape == 'bend':
        f = f0 * (0.85 + 0.55 * np.sin(np.pi * np.minimum(1, u * 1.15)))
    else:
        f = f0 * (1 + 0.06 * np.sin(2 * np.pi * 9 * t))
    phase = 2 * np.pi * np.cumsum(f) / RATE
    tone = np.sin(phase) + 0.55 * np.sin(2 * phase) + 0.3 * np.sin(3 * phase) + 0.12 * np.sin(4 * phase)
    ripple = 1 - rasp * 0.5 * (1 + np.sin(2 * np.pi * (70 + 30 * u) * t))
    breath = bandpass(rng.normal(size=n), 1500, 5000) * 0.08
    cry = (tone * ripple + breath) * env_adsr(n, 0.02, seconds * 0.6, 0.5, seconds * 0.35)
    return bandpass(cry, 400, 6000) * gain


def gulls():
    """A score of seconds of gulls: a far one calling long, a pair answering, chatter, silence at the seam."""
    seconds = 20
    track = np.zeros(int(RATE * seconds))
    # (at, f0, shape, rasp, gain, length): the near ones louder and raspier; nothing in the last two seconds or the first half.
    for at, f0, shape, rasp, gain, length in [
        (0.6, 1150, 'down', 0.55, 0.55, 0.75), (1.5, 1250, 'down', 0.6, 0.5, 0.6),
        (4.2, 980, 'bend', 0.7, 0.8, 0.5), (4.9, 1020, 'bend', 0.7, 0.75, 0.45), (5.5, 1060, 'bend', 0.7, 0.7, 0.4),
        (8.8, 1300, 'down', 0.45, 0.35, 0.9),
        (11.4, 900, 'flat', 0.8, 0.5, 0.18), (11.65, 920, 'flat', 0.8, 0.5, 0.18), (11.9, 940, 'flat', 0.8, 0.5, 0.18), (12.15, 960, 'flat', 0.8, 0.45, 0.18),
        (14.6, 1100, 'down', 0.6, 0.65, 0.7), (15.4, 1180, 'bend', 0.65, 0.6, 0.5),
    ]:
        place(track, gull_cry(length, f0, shape, rasp, gain), at)
    # Far off, the air and the sea they are over: a faint wash so the loop is never dead silent between cries.
    track += bandpass(rng.normal(size=track.size), 900, 3500) * 0.012
    return track / np.max(np.abs(track)) * 0.85


def creak(seconds, f_lo, f_hi, gain):
    """A timber working: a stick-slip squeal, a narrow resonance sliding up as the hull leans, over a low groan."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    u = t / seconds
    centre = f_lo + (f_hi - f_lo) * (u ** 1.4)
    # The slip: noise through a sliding band, chopped at ~40 Hz as the fibres catch and let go.
    noise = rng.normal(size=n)
    out = np.zeros(n)
    hop = 256
    for i in range(0, n, hop):
        fc = float(centre[min(i, n - 1)])
        seg = noise[i:i + hop]
        out[i:i + hop] = bandpass(seg, fc * 0.92, fc * 1.08, order=2)
    catch = 0.6 + 0.4 * np.sign(np.sin(2 * np.pi * (38 + 12 * u) * t))
    squeal = out * catch
    groan = lowpass(noise, 140) * 0.6 * (1 - u)
    body = (squeal * 3.5 + groan) * env_adsr(n, 0.08, seconds * 0.5, 0.6, seconds * 0.3)
    return body / (np.max(np.abs(body)) + 1e-9) * gain


def timbers():
    """A ship's timbers in the swell: a creak every few seconds, long and short, the hull's low answer under them."""
    seconds = 18
    track = np.zeros(int(RATE * seconds))
    for at, lo, hi, gain, length in [
        (0.4, 220, 420, 0.6, 1.4), (3.1, 160, 260, 0.45, 2.0), (6.0, 300, 640, 0.5, 0.9), (6.9, 280, 380, 0.35, 0.7),
        (9.6, 190, 350, 0.55, 1.7), (12.8, 240, 520, 0.5, 1.1), (14.9, 150, 230, 0.4, 2.2),
    ]:
        place(track, creak(length, lo, hi, gain), at)
    # The hull: slow pressure under everything, tied to the same swell as the surf (an eight-second roll).
    t = np.arange(track.size) / RATE
    track += lowpass(rng.normal(size=track.size), 90) * 0.12 * (0.5 + 0.5 * np.sin(2 * np.pi * t / 8.0))
    return track / np.max(np.abs(track)) * 0.8


def drip(f, gain, deep):
    """One drop: a pitch-falling ping (the bubble's resonance), or a hollow plonk into deep water, each with the cave's answer."""
    n = int(0.09 * RATE) if not deep else int(0.16 * RATE)
    t = np.arange(n) / RATE
    if deep:
        freq = f * (1 + 0.6 * np.exp(-t / 0.02))
        tone = np.sin(2 * np.pi * np.cumsum(freq) / RATE) * np.exp(-t / 0.045)
        tone += lowpass(rng.normal(size=n), 900) * np.exp(-t / 0.012) * 0.4
    else:
        freq = f * (1 + 1.1 * np.exp(-t / 0.012))
        tone = np.sin(2 * np.pi * np.cumsum(freq) / RATE) * np.exp(-t / 0.022)
    tone = tone * gain
    # The cave answers: a cluster of echoes, duller each time.
    full = np.concatenate([tone, np.zeros(int(1.6 * RATE))])
    return echo(full, [0.071, 0.117, 0.183, 0.26, 0.37, 0.52, 0.7], [0.45, 0.35, 0.3, 0.22, 0.16, 0.1, 0.06], lowpass_hz=2200)


def cave():
    """Water in the dark: drops at their own uneven times, a run of fast ones, a deep plonk, and the cave's low breath."""
    seconds = 16
    track = np.zeros(int(RATE * seconds))
    for at, f, gain, deep in [
        (0.3, 2400, 0.5, False), (1.9, 1800, 0.4, False), (2.25, 2900, 0.3, False), (4.1, 520, 0.6, True),
        (5.7, 2100, 0.45, False), (7.4, 2600, 0.35, False), (7.6, 2300, 0.3, False), (7.85, 2700, 0.3, False),
        (9.9, 1600, 0.4, False), (11.2, 470, 0.55, True), (12.6, 2500, 0.45, False), (13.3, 2000, 0.3, False),
    ]:
        place(track, drip(f, gain, deep), at)
    t = np.arange(track.size) / RATE
    breath = lowpass(rng.normal(size=track.size), 120) * 0.08 * (0.6 + 0.4 * np.sin(2 * np.pi * t / 6.3))
    track += breath
    return track / np.max(np.abs(track)) * 0.8


def bell_strike(f, gain, seconds=4.5):
    """A bell: its partials at a bell's ratios, the high ones dying first, the hum last."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    out = np.zeros(n)
    for ratio, amp, decay in [(0.5, 0.5, 3.2), (1.0, 1.0, 2.4), (1.19, 0.35, 1.6), (1.56, 0.5, 1.3), (2.0, 0.45, 1.0), (2.51, 0.3, 0.7), (2.66, 0.25, 0.6), (3.01, 0.2, 0.45), (4.07, 0.12, 0.3)]:
        out += amp * np.sin(2 * np.pi * f * ratio * t + rng.uniform(0, 6.28)) * np.exp(-t / decay)
    clang = bandpass(rng.normal(size=n), 1500, 6000) * np.exp(-t / 0.012) * 0.5
    return (out + clang) * gain * (1 - np.exp(-t / 0.002))


def buoy():
    """A bell buoy out in the channel: the clapper swings with the roll, two or three knocks a swell, then the swell passes it by."""
    seconds = 24
    track = np.zeros(int(RATE * seconds))
    f = 392
    for at, gain in [(0.5, 0.55), (1.25, 0.4), (4.9, 0.5), (5.5, 0.45), (6.35, 0.3), (10.4, 0.5), (14.1, 0.45), (14.75, 0.5), (15.6, 0.3), (18.8, 0.4)]:
        place(track, bell_strike(f * rng.uniform(0.985, 1.015), gain), at)
    return track / np.max(np.abs(track)) * 0.75


# One gull put up off its perch (src/coastCritters.ts, through combatFx fxSound): a sharp two-note alarm.
alarm = np.zeros(int(RATE * 0.9))
place(alarm, gull_cry(0.32, 1250, 'bend', 0.75, 0.9), 0.02)
place(alarm, gull_cry(0.45, 1100, 'down', 0.7, 0.8), 0.38)
write('sounds/gull_cry.wav', alarm / np.max(np.abs(alarm)) * 0.7)

write_mp3('sounds/coast_gulls.mp3', gulls())
write_mp3('sounds/coast_timbers.mp3', timbers())
write_mp3('sounds/coast_cave.mp3', cave())
write_mp3('sounds/coast_buoy.mp3', buoy())
