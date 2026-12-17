import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMicrophone } from './useMicrophone';

/** A stand-in microphone track: records stop() and lets a test unplug it. */
const fakeTrack = () => {
  let onEnded: (() => void) | undefined;
  return {
    stop: vi.fn(),
    getSettings: () => ({ deviceId: 'mic-1' }),
    addEventListener: (type: string, handler: () => void) => { if (type === 'ended') onEnded = handler; },
    unplug: () => onEnded?.(),
  };
};

/** The Web Audio pieces useMicrophone touches; `amplitude` is what the "room" sounds like. */
let amplitude = 0;
let closed = 0;
class FakeAudioContext {
  state = 'running';
  createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect: (next: unknown) => next }; }
  createAnalyser() {
    return { fftSize: 0, getFloatTimeDomainData: (buf: Float32Array) => buf.fill(amplitude), connect: (next: unknown) => next };
  }
  createMediaStreamSource() { return { connect: (next: unknown) => next }; }
  resume() { return Promise.resolve(); }
  close() { closed++; return Promise.resolve(); }
}

describe('useMicrophone', () => {
  let track: ReturnType<typeof fakeTrack>;
  const getUserMedia = vi.fn();

  beforeEach(() => {
    amplitude = 0;
    closed = 0;
    track = fakeTrack();
    getUserMedia.mockReset().mockResolvedValue({ getAudioTracks: () => [track], getTracks: () => [track] });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
  });

  it('turns the microphone on, without automatic gain, and measures how loud the room is', async () => {
    const { result } = renderHook(() => useMicrophone());

    await act(async () => { await result.current.start(); });

    expect(result.current.status).toBe('ready');
    expect(result.current.deviceId).toBe('mic-1');
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { autoGainControl: false }, video: false });
    expect(result.current.getLevel()).toBe(0); // silence
    amplitude = 0.1; // -20 dBFS: talking close to the microphone
    expect(result.current.getLevel()).toBeCloseTo(2 / 3, 2);
    amplitude = 0.001; // -60 dBFS: a silent room
    expect(result.current.getLevel()).toBeCloseTo(0, 2);
  });

  it('uses the microphone the candidate picked', async () => {
    const { result } = renderHook(() => useMicrophone());

    await act(async () => { await result.current.start('usb-mic'); });

    expect(getUserMedia).toHaveBeenCalledWith({ audio: { deviceId: { exact: 'usb-mic' }, autoGainControl: false }, video: false });
  });

  it('says when permission was blocked', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    const { result } = renderHook(() => useMicrophone());

    await act(async () => { await result.current.start(); });

    expect(result.current.status).toBe('denied');
  });

  it('notices when the microphone is unplugged', async () => {
    const { result } = renderHook(() => useMicrophone());
    await act(async () => { await result.current.start(); });

    act(() => track.unplug());

    expect(result.current.status).toBe('ended');
  });

  it('turning it off releases the microphone and stops measuring', async () => {
    const { result } = renderHook(() => useMicrophone());
    await act(async () => { await result.current.start(); });
    amplitude = 0.1;

    act(() => result.current.stop());

    expect(result.current.status).toBe('idle');
    expect(track.stop).toHaveBeenCalled();
    expect(closed).toBe(1);
    expect(result.current.getLevel()).toBe(0);
  });
});
