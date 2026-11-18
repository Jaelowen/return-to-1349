"""Reproducible, non-destructive PCM edits. Requires local ffmpeg, Python stdlib only."""
from pathlib import Path
import array, hashlib, json, math, subprocess, wave

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'art-source/audio'
OUTPUT = ROOT / 'character-miniprogram/src/sub-pack-2/roam/static/audio'
RATE = 22050
OUTPUT.mkdir(parents=True, exist_ok=True)

def decode(name, start, duration, highpass, lowpass):
    return array.array('f', subprocess.check_output([
        'ffmpeg', '-nostdin', '-v', 'error', '-ss', str(start), '-i', str(SOURCE / name),
        '-t', str(duration), '-map', '0:a:0', '-af', f'highpass=f={highpass},lowpass=f={lowpass}',
        '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-']))

def save(name, samples, target_rms=None):
    if target_rms:
        # A quiet zero crossing gives native loop players a clean file boundary too.
        cut=min(range(1,min(len(samples),RATE)),key=lambda i:abs(samples[i])+abs(samples[i-1])+abs(samples[i]-samples[i-1]))
        samples=samples[cut:]+samples[:cut]
    rms = math.sqrt(sum(x*x for x in samples)/len(samples))
    gain = min(.65/max(abs(x) for x in samples), (10**(target_rms/20)/rms) if target_rms else 99)
    pcm = array.array('h', (round(max(-1, min(1, x*gain))*32767) for x in samples))
    with wave.open(str(OUTPUT / name), 'wb') as w:
        w.setparams((1, 2, RATE, 0, 'NONE', 'not compressed')); w.writeframes(pcm.tobytes())
    return dict(file=name, seconds=len(pcm)/RATE, bytes=(OUTPUT/name).stat().st_size,
                rmsDb=20*math.log10(rms*gain), peak=max(abs(x) for x in pcm)/32768,
                seamDelta=abs(pcm[0]-pcm[-1])/32768, sha256=hashlib.sha256((OUTPUT/name).read_bytes()).hexdigest())

report = dict(format='mono PCM s16le WAV, 22050 Hz; no codec priming or MP3 padding', sources={}, edits=[])
for path in sorted(SOURCE.iterdir()):
    if path.is_file() and not path.name.startswith('.'): report['sources'][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()

for name, start, duration, overlap, hp, lp, rms in [
    ('sfx-rain-light-ambience-loop.mp3', 2, 13, 1, 70, 8500, -27),
    ('sfx-rain-on-umbrella-loop.wav', 8, 4.8, .8, 170, 6500, -29),
]:
    source = decode(name, start, duration, hp, lp); n = round(overlap*RATE)
    # Rotate the seam into a one-second equal-power tail/head crossfade. The file
    # boundary joins head[n-1] to head[n], maintaining the original waveform continuity.
    blend = [source[-n+i]*math.cos(i/(n-1)*math.pi/2)+source[i]*math.sin(i/(n-1)*math.pi/2) for i in range(n)]
    samples = source[n:-n] + array.array('f', blend)
    edit = save(Path(name).stem+'.wav', samples, rms)
    edit.update(source=name, start=start, duration=duration, circularCrossfadeSeconds=overlap)
    report['edits'].append(edit)

# Isolated impacts in the regular walking section; no adjacent landing in these ranges.
for i, (start, end) in enumerate([(8.73,9.03),(9.995,10.325),(12.59,12.92),(14.46,14.78)], 1):
    samples=decode('sfx-footstep-wet-stone.wav',start,end-start,95,7500)
    for j in range(len(samples)):
        samples[j] *= min(1, j/(RATE*.004), (len(samples)-1-j)/(RATE*.045))
    edit=save(f'sfx-footstep-wet-stone-{i:02d}.wav',samples)
    edit.update(source='sfx-footstep-wet-stone.wav', start=start,end=end,fadeIn=.004,fadeOut=.045)
    report['edits'].append(edit)

out = ROOT / 'character-miniprogram/validation/night-audio-edits.json'
out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False,indent=2))
