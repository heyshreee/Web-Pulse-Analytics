import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { getSocketUrl, isSocketEnabled } from '../utils/api';

const SOCKET_URL = getSocketUrl();

export default function useProjectSocket(projectId, onUpdate, refreshSeconds) {
  useEffect(() => {
    if (!projectId || !onUpdate) return;

    let socket;
    let refresh;
    
    if (isSocketEnabled()) {
      socket = io(SOCKET_URL, {
        withCredentials: true,
        transports: ['websocket'],
        reconnectionDelayMax: 10000,
        reconnectionDelay: 2000,
        timeout: 10000,
      });

      socket.on('connect', () => socket.emit('join_project', projectId));
      socket.on('visitor_update', (data) => {
        if (data.project_id && data.project_id !== projectId) return;
        // Fetch canonical counts. A visitor can send multiple views and events.
        if (refresh || document.hidden) return;
        refresh = setTimeout(() => {
          refresh = undefined;
          onUpdate(projectId);
        }, 1000);
      });

      socket.on('connect_error', (err) => {
        if (import.meta.env.DEV) {
          console.debug('useProjectSocket notice:', err.message);
        }
      });
    }

    const interval = setInterval(() => {
      if (!document.hidden) onUpdate(projectId);
    }, Math.max(10, Number(refreshSeconds) || 60) * 1000);

    return () => {
      if (socket) socket.disconnect();
      clearTimeout(refresh);
      clearInterval(interval);
    };
  }, [projectId, onUpdate, refreshSeconds]);
}
