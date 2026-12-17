import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import useAuthStore from '../store/authStore';
import type { Job } from '../api/jobService';
import { normalizeJob } from '../api/jobService';
import { GATEWAY_URL } from '../api/client';

/** The notification-service Socket.IO endpoint via API Gateway */
const NOTIFICATION_SERVICE_URL = GATEWAY_URL;
const SOCKET_PATH = '/ws/notifications/socket.io';

interface UseJobSocketOptions {
  /** Called whenever a new job is broadcast by the server */
  onNewJob?: (job: Job) => void;
  /** Whether to enable the socket connection (default: true) */
  enabled?: boolean;
}

interface UseJobSocketReturn {
  /** true while the socket is connected */
  isConnected: boolean;
  /** The most recently received job (useful for simple single-consumer cases) */
  latestJob: Job | null;
}

/**
 * Connects to the notification-service via Socket.IO and listens for
 * `new_job_posted` events so candidates see new jobs appear instantly.
 *
 * The socket joins the `candidates` room automatically (based on JWT role).
 * Connection is torn down cleanly on component unmount.
 */
const useJobSocket = ({ onNewJob, enabled = true }: UseJobSocketOptions = {}): UseJobSocketReturn => {
  const { token, user } = useAuthStore();
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [latestJob, setLatestJob] = useState<Job | null>(null);

  // Keep callback stable across renders
  const onNewJobRef = useRef(onNewJob);
  useEffect(() => { onNewJobRef.current = onNewJob; }, [onNewJob]);

  const connect = useCallback(() => {
    if (!token || !enabled) return;

    // Only candidates receive new-job broadcasts
    if (user?.role !== 'CANDIDATE') return;

    if (socketRef.current?.connected) return; // Already connected

    const socket = io(NOTIFICATION_SERVICE_URL, {
      path: SOCKET_PATH,
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
      setIsConnected(true);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('connect_error', (err) => {
      console.warn('[useJobSocket] Connection error:', err.message);
      setIsConnected(false);
    });

    /** Real-time: a recruiter just posted a job */
    socket.on('new_job_posted', (rawJob: any) => {
      const job = normalizeJob(rawJob) as Job;
      setLatestJob(job);
      onNewJobRef.current?.(job);
    });

    socketRef.current = socket;
  }, [token, user?.role, enabled]);

  useEffect(() => {
    connect();

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setIsConnected(false);
      }
    };
  }, [connect]);

  return { isConnected, latestJob };
};

export default useJobSocket;
