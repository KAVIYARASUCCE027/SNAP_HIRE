import { useCallback, useEffect, useRef, useState } from 'react';

export type WebcamStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable' | 'ended';

/**
 * Owns the candidate's camera stream for a proctored exam. Any number of <video> previews can show
 * the same stream (pass `attachVideo` as their ref); frames are captured from whichever preview is
 * currently mounted, so a still is exactly what the candidate sees — minus the CSS mirroring,
 * which is display-only.
 */
export function useWebcam() {
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<WebcamStatus>('idle');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setStream(null);
    setStatus('idle');
  }, []);

  /** Turns the camera on (a specific one when `preferredDeviceId` is given). */
  const start = useCallback(async (preferredDeviceId?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      return false;
    }
    setStatus('requesting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: preferredDeviceId
          ? { deviceId: { exact: preferredDeviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
          : { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = media;
      // Fires when the camera is unplugged, or permission is revoked mid-exam.
      media.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (streamRef.current === media) setStatus('ended');
      }));
      setStream(media);
      setDeviceId(media.getVideoTracks()[0]?.getSettings?.().deviceId);
      setStatus('ready');
      return true;
    } catch (err) {
      const name = (err as DOMException)?.name;
      setStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
      return false;
    }
  }, []);

  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    if (el) {
      videoRef.current = el;
      if (el.srcObject !== streamRef.current) el.srcObject = streamRef.current;
    } else if (videoRef.current && !videoRef.current.isConnected) {
      videoRef.current = null;
    }
  }, []);

  // Re-attach when the stream changes (e.g. the camera was re-enabled after disconnecting).
  useEffect(() => {
    if (videoRef.current && videoRef.current.srcObject !== stream) videoRef.current.srcObject = stream;
  }, [stream]);

  /** JPEG data URL of the current frame, or null if no frame is available yet. */
  const capture = useCallback((maxWidth = 640, quality = 0.72): string | null => {
    const video = videoRef.current;
    if (!video || !streamRef.current || video.readyState < 2 || !video.videoWidth) return null;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = canvasRef.current ?? (canvasRef.current = document.createElement('canvas'));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  }, []);

  useEffect(() => () => streamRef.current?.getTracks().forEach(track => track.stop()), []);

  return { status, stream, deviceId, start, stop, capture, attachVideo };
}

export type Webcam = ReturnType<typeof useWebcam>;
