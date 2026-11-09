import { soundItem } from "../ai/settings";

const chimeNotes = [880, 1320];
const noteSeconds = 0.15;
const chimeVolume = 0.15;
const closeAfterMilliseconds = 1000;

export async function playChime(): Promise<void> {
  if (!(await soundItem.getValue())) {
    return;
  }

  const audio = new AudioContext();
  const start = audio.currentTime;

  for (const [position, frequency] of chimeNotes.entries()) {
    const at = start + position * noteSeconds;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();

    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(chimeVolume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + noteSeconds);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + noteSeconds);
  }

  window.setTimeout(() => void audio.close(), closeAfterMilliseconds);
}
