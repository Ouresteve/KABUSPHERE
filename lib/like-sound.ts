type WindowWithWebkitAudioContext = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export function playLikeSound(): void {
  if (typeof window === 'undefined') return;

  const AudioContextConstructor =
    window.AudioContext || (window as WindowWithWebkitAudioContext).webkitAudioContext;
  if (!AudioContextConstructor) return;

  try {
    const audioContext = new AudioContextConstructor();
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.frequency.setValueAtTime(800, now);
    oscillator.frequency.exponentialRampToValueAtTime(1000, now + 0.1);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    oscillator.onended = () => {
      void audioContext.close().catch((error: unknown) => {
        console.warn('Could not close like sound audio context:', error);
      });
    };

    if (audioContext.state === 'suspended') {
      void audioContext.resume().catch((error: unknown) => {
        console.warn('Could not resume like sound audio context:', error);
      });
    }

    oscillator.start(now);
    oscillator.stop(now + 0.15);
  } catch (error) {
    console.warn('Like sound is unavailable:', error);
  }
}
