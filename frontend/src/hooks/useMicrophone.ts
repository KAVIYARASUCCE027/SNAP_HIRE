import { useCallback, useEffect, useRef, useState } from 'react';

export type MicrophoneStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable' | 'ended';

/** Loudness is shown and judged on a decibel scale: this many dBFS reads as 0, and 0 dBFS as 1. */
const SILENCE_DBFS = -60;

/**
 * Owns the candidate's microphone for a proctored exam. The sound never leaves the browser: an
 * analyser measures how loud the voice band is (roughly 300 Hz – 3.4 kHz, like a phone line), and
 * that is all the exam page needs to notice sustained talking or noise.
 *
 * `getLevel()` reads the loudness on demand (0 = silence, 1 = very loud), so a meter or the noise
 * monitor can poll it as often as it likes without re-rendering anything.
 */
export function useMicrophone() {
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufferRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const [status, setStatus] = useState<MicrophoneStatus>('idle');
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);

  const release = useCallback(() => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    analyserRef.current = null;
    bufferRef.current = null;
    contextRef.current?.close().catch(() => undefined);
    contextRef.current = null;
  }, []);

  const stop = useCallback(() => {
    release();
    setStatus('idle');
  }, [release]);

  /** Turns the microphone on (a specific one when `preferredDeviceId` is given). */
  const start = useCallback(async (preferredDeviceId?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      return false;
    }
    setStatus('requesting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(preferredDeviceId ? { deviceId: { exact: preferredDeviceId } } : {}),
          // Automatic gain would turn a quiet room up until it sounds as loud as talking.
          autoGainControl: false,
        },
        video: false,
      });
      release();
      streamRef.current = media;

      const AudioContextClass = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        const context = new AudioContextClass();
        const voiceBand = context.createBiquadFilter();
        voiceBand.type = 'bandpass';
        voiceBand.frequency.value = 1000;
        voiceBand.Q.value = 0.7;
        const analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        context.createMediaStreamSource(media).connect(voiceBand).connect(analyser);
        contextRef.current = context;
        analyserRef.current = analyser;
        bufferRef.current = new Float32Array(analyser.fftSize);
        // Started by a click, so the browser lets it run; resume() covers one that starts suspended.
        if (context.state === 'suspended') context.resume().catch(() => undefined);
      }

      // Fires when the microphone is unplugged, or permission is revoked mid-exam.
      media.getAudioTracks().forEach(track => track.addEventListener('ended', () => {
        if (streamRef.current === media) setStatus('ended');
      }));
      setDeviceId(media.getAudioTracks()[0]?.getSettings?.().deviceId);
      setStatus('ready');
      return true;
    } catch (err) {
      const name = (err as DOMException)?.name;
      setStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
      return false;
    }
  }, [release]);

  /** Loudness right now: 0 (silence, below -60 dBFS) to 1 (0 dBFS). Normal speech reads about 0.5-0.8. */
  const getLevel = useCallback((): number => {
    const analyser = analyserRef.current;
    const buffer = bufferRef.current;
    if (!analyser || !buffer) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let sumOfSquares = 0;
    for (let i = 0; i < buffer.length; i++) sumOfSquares += buffer[i] * buffer[i];
    const rms = Math.sqrt(sumOfSquares / buffer.length);
    if (rms <= 0) return 0;
    const dbfs = 20 * Math.log10(rms);
    return Math.min(1, Math.max(0, (dbfs - SILENCE_DBFS) / -SILENCE_DBFS));
  }, []);

  useEffect(() => () => release(), [release]);

  return { status, deviceId, start, stop, getLevel };
}

export type Microphone = ReturnType<typeof useMicrophone>;
