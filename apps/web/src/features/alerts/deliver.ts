import type { AlertSound } from '@sentinel/core';

/** Sons synthétisés et notifications système : aucun fichier, aucun service extérieur. */

let audio: AudioContext | null = null;

/** Faux tant que le navigateur attend un clic ou une touche pour autoriser le son. */
export async function unlockAudio(): Promise<boolean> {
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') {
      // Sans geste de l'utilisateur, `resume` peut rester en attente sans fin.
      await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 400))]);
    }
    return audio.state === 'running';
  } catch {
    return false;
  }
}

type Note = readonly [frequency: number, start: number, length: number];
const TUNES: Record<Exclude<AlertSound, 'none'>, readonly Note[]> = {
  soft: [[587, 0, 0.35]],
  double: [
    [659, 0, 0.18],
    [880, 0.2, 0.32],
  ],
  alarm: [0, 1, 2].flatMap((i): Note[] => [
    [988, i * 0.44, 0.2],
    [740, i * 0.44 + 0.22, 0.2],
  ]),
};

export async function playSound(sound: AlertSound, volume: number): Promise<boolean> {
  if (sound === 'none') return true;
  if (!(await unlockAudio()) || !audio) return false;
  const start = audio.currentTime + 0.02;
  for (const [frequency, offset, length] of TUNES[sound]) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const at = start + offset;
    tone.type = 'triangle';
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume * 0.5, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + length);
  }
  return true;
}

export type NotificationState = NotificationPermission | 'unsupported';
export const notificationState = (): NotificationState =>
  'Notification' in window ? Notification.permission : 'unsupported';

export async function notify(title: string, body: string, tag: string): Promise<boolean> {
  if (notificationState() !== 'granted') return false;
  const options: NotificationOptions = { body, tag, icon: '/pwa-192.png', lang: 'fr' };
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    // iPhone et Android : seul le service worker de l'application installée peut notifier.
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return false;
      await registration.showNotification(title, options);
      return true;
    } catch {
      return false;
    }
  }
}
