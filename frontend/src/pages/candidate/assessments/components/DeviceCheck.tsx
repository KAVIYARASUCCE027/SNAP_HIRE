import React from 'react';
import { Camera, CameraOff, Mic, MicOff, type LucideIcon } from 'lucide-react';
import type { Webcam, WebcamStatus } from '../../../../hooks/useWebcam';
import type { Microphone, MicrophoneStatus } from '../../../../hooks/useMicrophone';
import { useMediaDevices, type MediaDeviceOption } from '../../../../hooks/useMediaDevices';
import MicLevelMeter from './MicLevelMeter';

type DeviceStatus = WebcamStatus | MicrophoneStatus;

const STATUS_TEXT: Record<DeviceStatus, string> = {
  idle: 'Off',
  requesting: 'Waiting for your permission…',
  ready: 'On',
  denied: "Blocked — allow it in your browser's site settings, then try again",
  unavailable: 'Not found on this device',
  ended: 'Disconnected',
};

interface RowProps {
  icon: LucideIcon;
  name: string;
  status: DeviceStatus;
  locked: boolean;
  options: MediaDeviceOption[];
  selected?: string;
  onStart: (deviceId?: string) => void;
  onStop: () => void;
  children?: React.ReactNode;
}

const DeviceRow: React.FC<RowProps> = ({ icon: Icon, name, status, locked, options, selected, onStart, onStop, children }) => {
  const on = status === 'ready';
  const tone = on ? 'on' : status === 'denied' || status === 'unavailable' || status === 'ended' ? 'problem' : 'off';
  const action = on ? 'Turn off' : status === 'idle' || status === 'requesting' ? 'Turn on' : 'Try again';
  return (
    <li className={`px-device ${tone}`}>
      <span className="px-device-icon"><Icon size={18} /></span>
      <div className="px-device-body">
        <div className="px-device-name">{name}</div>
        <div className="px-device-status">{STATUS_TEXT[status]}</div>
        {children}
        {on && options.length > 1 && (
          <select
            className="form-select px-device-select"
            aria-label={`${name} to use`}
            value={selected ?? ''}
            onChange={e => onStart(e.target.value)}
          >
            {options.map(o => <option key={o.deviceId} value={o.deviceId}>{o.label}</option>)}
          </select>
        )}
      </div>
      <button
        type="button"
        className={`btn btn-sm ${on ? 'btn-outline' : 'btn-primary'}`}
        disabled={locked || status === 'requesting'}
        aria-label={`${action} ${name.toLowerCase()}`}
        onClick={() => (on ? onStop() : onStart(selected))}
      >
        {action}
      </button>
    </li>
  );
};

interface Props {
  camera: Webcam;
  microphone: Microphone;
  /** Until the candidate agrees to be proctored, nothing can be turned on. */
  locked: boolean;
}

/**
 * The exam's device check: camera and microphone, each with its own on/off switch, its status and
 * — when there is more than one — a picker. The microphone row shows a live input meter so the
 * candidate can see it hears them.
 */
const DeviceCheck: React.FC<Props> = ({ camera, microphone, locked }) => {
  // Device names only become readable after a permission is granted: re-read when either turns on.
  const devices = useMediaDevices(`${camera.status}|${microphone.status}`);
  return (
    <ul className="px-devices" aria-label="Camera and microphone">
      <DeviceRow
        icon={camera.status === 'ready' ? Camera : CameraOff}
        name="Camera"
        status={camera.status}
        locked={locked}
        options={devices.cameras}
        selected={camera.deviceId}
        onStart={deviceId => { void camera.start(deviceId); }}
        onStop={camera.stop}
      />
      <DeviceRow
        icon={microphone.status === 'ready' ? Mic : MicOff}
        name="Microphone"
        status={microphone.status}
        locked={locked}
        options={devices.microphones}
        selected={microphone.deviceId}
        onStart={deviceId => { void microphone.start(deviceId); }}
        onStop={microphone.stop}
      >
        {microphone.status === 'ready' && (
          <div className="px-device-meter">
            <MicLevelMeter getLevel={microphone.getLevel} active />
            <span className="px-device-hint">Say something — the bar should move.</span>
          </div>
        )}
      </DeviceRow>
    </ul>
  );
};

export default DeviceCheck;
