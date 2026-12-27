// PVP_LEAGUE_V2_20261227 — 운영 화면에서 중계 창을 조종하는 통로. 같은 컴퓨터의 같은 브라우저 안에서만 오간다
import { useCallback, useEffect, useRef, useState } from 'react';

const CHANNEL = 'brand-pvp-remote';
export type RemoteCommand = 'START' | 'PAUSE' | 'SKIP' | 'RESTART' | 'RATE' | 'MUTE' | 'AUTO' | 'VOL_DOWN' | 'VOL_UP';
export interface ScreenStatus {
  event: number | null;
  /** 중계 창에서 '중계 준비 완료'를 눌렀는지 */
  ready: boolean;
  playing: number | null; paused: boolean; rate: number; mute: boolean; auto: boolean;
  /** 소리 크기 20~100 */
  vol: number;
  /** 연속 중계: 다음 경기까지 남은 초 */
  count: number | null;
}
type Message = { ask: true } | { command: RemoteCommand } | { status: ScreenStatus };

/** 중계 창 쪽: 명령을 받고, 지금 상태를 알린다 */
export function useRemoteScreen(status: ScreenStatus, onCommand: (c: RemoteCommand) => void) {
  const latest = useRef({ status, onCommand });
  latest.current = { status, onCommand };
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = (e: MessageEvent<Message>) => {
      if ('command' in e.data) latest.current.onCommand(e.data.command);
      if ('ask' in e.data) c.postMessage({ status: latest.current.status });
    };
    channel.current = c;
    return () => { c.close(); channel.current = null; };
  }, []);
  const key = JSON.stringify(status);
  useEffect(() => { channel.current?.postMessage({ status: latest.current.status }); }, [key]);
}

/** 운영 화면 쪽: 중계 창이 5초 동안 답하지 않으면 닫힌 것으로 본다 */
export function useRemotePanel(): { status: ScreenStatus | null; command: (c: RemoteCommand) => void } {
  const [status, setStatus] = useState<ScreenStatus | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const c = new BroadcastChannel(CHANNEL);
    let seen = 0;
    c.onmessage = (e: MessageEvent<Message>) => { if ('status' in e.data) { seen = Date.now(); setStatus(e.data.status); } };
    channel.current = c;
    const ask = () => { c.postMessage({ ask: true }); if (Date.now() - seen > 5000) setStatus(null); };
    ask();
    const t = window.setInterval(ask, 1500);
    return () => { window.clearInterval(t); c.close(); channel.current = null; };
  }, []);
  const command = useCallback((c: RemoteCommand) => channel.current?.postMessage({ command: c }), []);
  return { status, command };
}
