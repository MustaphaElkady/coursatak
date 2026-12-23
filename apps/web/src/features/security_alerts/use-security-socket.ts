'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { useToast } from '@/components/ui/primitives';
import { useLocale } from '@/localization/locale-context';

export interface LiveSecurityAlertEvent {
  alertId: string;
  studentId: string;
  studentName: string;
  studentCode: string | null;
  eventType: string;
  riskScore: number;
  deviceModel: string | null;
  platform: string | null;
  ipAddress: string;
  status: string;
  openAlertCount: number;
  createdAt: string;
}

/**
 * Connects to NestJS /ws/security using the authenticated short-lived token
 * fetched from /api/auth/ws-token, keeping pending alert counts & Security Center
 * synchronized in real time.
 */
export function useSecurityAlertsSocket(enabled: boolean) {
  const [connected, setConnected] = useState(false);
  const [liveOpenCount, setLiveOpenCount] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { t } = useLocale();

  useEffect(() => {
    if (!enabled) return;

    let socket: Socket | null = null;
    let active = true;

    async function connect() {
      try {
        const res = await fetch('/api/auth/ws-token', { credentials: 'include' });
        if (!res.ok) return;
        const json = await res.json();
        const token: string | undefined = json?.data?.token;
        if (!token || !active) return;

        const wsBase = (process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3000').replace(/\/$/, '');
        socket = io(`${wsBase}/ws/security`, {
          auth: { token },
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionDelay: 2000,
        });

        socket.on('connect', () => {
          if (active) setConnected(true);
        });
        socket.on('disconnect', () => {
          if (active) setConnected(false);
        });

        socket.on('security.alert.created', (event: LiveSecurityAlertEvent) => {
          if (!active) return;
          setLiveOpenCount(event.openAlertCount);
          pushToast({
            tone: 'warning',
            title: t.security.newAlertToast.replace('{name}', event.studentName),
            description: `${event.deviceModel ?? '—'} • ${event.ipAddress} • ${t.security.riskScore}: ${event.riskScore}`,
          });
          void queryClient.invalidateQueries({ queryKey: ['security-alerts'] });
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
        });

        socket.on('security.alert.resolved', (event: { openAlertCount?: number }) => {
          if (!active) return;
          if (typeof event.openAlertCount === 'number') {
            setLiveOpenCount(event.openAlertCount);
          }
          void queryClient.invalidateQueries({ queryKey: ['security-alerts'] });
          void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
        });
      } catch {
        // Silent retry handled by next mount / query polling fallback
      }
    }

    void connect();

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [enabled, pushToast, queryClient, t.security.newAlertToast, t.security.riskScore]);

  return { connected, liveOpenCount };
}
