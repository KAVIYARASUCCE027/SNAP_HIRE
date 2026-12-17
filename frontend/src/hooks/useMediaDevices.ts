import { useEffect, useState } from 'react';

export interface MediaDeviceOption { deviceId: string; label: string }

const list = async (): Promise<{ cameras: MediaDeviceOption[]; microphones: MediaDeviceOption[] }> => {
  const devices = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  const pick = (kind: MediaDeviceKind, fallback: string) => devices
    .filter(d => d.kind === kind && d.deviceId)
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `${fallback} ${i + 1}` }));
  return { cameras: pick('videoinput', 'Camera'), microphones: pick('audioinput', 'Microphone') };
};

/**
 * The cameras and microphones on this device, for the pickers on the exam's device check. Browsers
 * only reveal their names once a permission was granted, so the list is read again whenever
 * `refreshKey` changes (pass something that changes when a device turns on) and when a device is
 * plugged in or out.
 */
export function useMediaDevices(refreshKey: unknown) {
  const [devices, setDevices] = useState<{ cameras: MediaDeviceOption[]; microphones: MediaDeviceOption[] }>({ cameras: [], microphones: [] });

  useEffect(() => {
    let cancelled = false;
    const refresh = () => { list().then(found => { if (!cancelled) setDevices(found); }).catch(() => undefined); };
    refresh();
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh);
    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener?.('devicechange', refresh);
    };
  }, [refreshKey]);

  return devices;
}
