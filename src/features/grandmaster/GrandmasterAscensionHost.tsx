// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터 전직 연출을 학생 전원 화면에 띄우는 장치
// GM_ASCENSION_CINEMATIC_20261221
//
// 신호: DB가 전직 순간에 이미 보내는 전역 알림
//       (global_alerts.related_source_type = 'GRANDMASTER_TRIAL', related_source_id = 시련 id)
//  · 그 순간 접속 중인 학생 → 실시간으로 바로 띄움
//  · 나중에 접속하는 학생 → 알림이 살아 있는 동안(72시간) 처음 접속할 때 1번 띄움
//  · 레이드·실시간 경매·아케이드·도구함 실시간 활동 중에는 기다렸다가, 그 화면을 벗어나면 띄움
// 본 기록: '건너뛰기'를 누르거나 피날레까지 보거나 닫으면 DB에 남긴다 → 다른 기기·새로고침에도 다시 안 뜬다
//          (GM_ASCENSION_SEEN_20261222 · 기기 저장소에도 함께 남겨 DB 응답 전에도 막는다)
// =====================================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import { useClassroomId, useStudentId } from '@/stores/auth_store';
import { grandmasterTrialRpc, type GmAscensionPayload } from '@/lib/rpc/grandmaster_trial_rpc';
import { GrandmasterAscension } from './GrandmasterAscension';

const SOURCE_TYPE = 'GRANDMASTER_TRIAL';
const ASCENSION_EMOJI = '🌌'; // _gm_promote가 보내는 전직 알림의 이모지 (시련 시작 알림은 ⚔️)
const BUSY_PATH_PREFIXES = ['/raid', '/market/auction', '/arcade', '/toolbox/live'];

interface QueuedAscension {
  alertId: number;
  trialId: number;
}

function seenKey(studentId: number, alertId: number) {
  return `brand:gm-ascension:seen:${studentId}:${alertId}`;
}

function hasSeen(studentId: number, alertId: number): boolean {
  try {
    return window.localStorage.getItem(seenKey(studentId, alertId)) === '1';
  } catch {
    return false;
  }
}

function markSeen(studentId: number, alertId: number) {
  try {
    window.localStorage.setItem(seenKey(studentId, alertId), '1');
  } catch {
    // 저장소를 쓸 수 없는 환경이면 다음 접속 때 한 번 더 보일 뿐이다.
  }
}

export function GrandmasterAscensionHost() {
  const studentId = useStudentId();
  const classroomId = useClassroomId();
  const location = useLocation();
  const navigate = useNavigate();
  const [queue, setQueue] = useState<QueuedAscension[]>([]);
  const [current, setCurrent] = useState<{ item: QueuedAscension; payload: GmAscensionPayload } | null>(null);
  const loadingRef = useRef(false);
  const seenTrialsRef = useRef<Set<number>>(new Set()); // DB에 '본 것'으로 기록된 시련 id

  const enqueue = useCallback((items: QueuedAscension[]) => {
    if (!studentId) return;
    setQueue((prev) => {
      const next = [...prev];
      for (const item of items) {
        if (!item.trialId || hasSeen(studentId, item.alertId) || seenTrialsRef.current.has(item.trialId)) continue;
        if (next.some((q) => q.alertId === item.alertId)) continue;
        next.push(item);
      }
      return next;
    });
  }, [studentId]);

  // 1) 접속할 때: 아직 살아 있는 전직 알림 중 이 기기에서 안 본 것
  useEffect(() => {
    if (!studentId || !classroomId) return;
    let cancelled = false;
    void (async () => {
      // DB에 남은 '본 기록'을 먼저 읽는다 (실패해도 기기 저장소 기록으로 계속)
      try {
        const seen = await grandmasterTrialRpc.seenAscensionTrials(supabase);
        (seen ?? []).forEach((id) => seenTrialsRef.current.add(Number(id)));
      } catch { /* 무시 */ }
      if (cancelled) return;
      const { data, error } = await supabase
        .from('global_alerts')
        .select('id, related_source_id, expires_at, emoji')
        .eq('classroom_id', classroomId)
        .eq('related_source_type', SOURCE_TYPE)
        .eq('status', 'ACTIVE')
        .gt('expires_at', new Date().toISOString())
        .order('id', { ascending: true });
      if (cancelled || error || !data) return;
      // 같은 출처의 '시련 시작'(⚔️) 알림은 제외하고 전직 알림(🌌)만
      enqueue(data.filter((row: { emoji?: string | null }) => row.emoji === ASCENSION_EMOJI).map((row: { id: number; related_source_id: number | null }) => ({
        alertId: Number(row.id),
        trialId: Number(row.related_source_id ?? 0),
      })));
    })();
    return () => { cancelled = true; };
  }, [studentId, classroomId, enqueue]);

  // 2) 접속 중일 때: 전직 순간 실시간 수신
  useEffect(() => {
    if (!studentId || !classroomId) return;
    const channel = supabase
      .channel(`gm-ascension:${studentId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'global_alerts', filter: `classroom_id=eq.${classroomId}`,
      }, (payload) => {
        const row = payload.new as { id?: number; related_source_type?: string | null; related_source_id?: number | null; emoji?: string | null };
        if (row.related_source_type !== SOURCE_TYPE || row.emoji !== ASCENSION_EMOJI) return;
        enqueue([{ alertId: Number(row.id), trialId: Number(row.related_source_id ?? 0) }]);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [studentId, classroomId, enqueue]);

  // 3) 차례대로 재생 (바쁜 화면에서는 대기)
  const busy = BUSY_PATH_PREFIXES.some((p) => location.pathname.startsWith(p));
  useEffect(() => {
    if (!studentId || current || busy || queue.length === 0 || loadingRef.current) return;
    const item = queue[0];
    loadingRef.current = true;
    void (async () => {
      try {
        const payload = await grandmasterTrialRpc.studentAscension(supabase, item.trialId);
        if (payload) {
          setCurrent({ item, payload });
        } else {
          // 같은 반의 전직이 아니거나 아직 확정 전 → 건너뜀
          markSeen(studentId, item.alertId);
          setQueue((prev) => prev.filter((q) => q.alertId !== item.alertId));
        }
      } catch {
        // 네트워크 오류: 다음 화면 이동 때 다시 시도
      } finally {
        loadingRef.current = false;
      }
    })();
  }, [studentId, current, busy, queue, location.pathname]);

  if (!current || !studentId) return null;

  // 본 것으로 기록 — 기기 저장소 + DB (건너뛰기·피날레 도달·닫기 때)
  const recordSeen = () => {
    markSeen(studentId, current.item.alertId);
    seenTrialsRef.current.add(current.item.trialId);
    void grandmasterTrialRpc.markAscensionSeen(supabase, current.item.trialId).catch(() => { /* 다음 기회에 다시 기록 */ });
  };

  const finish = () => {
    recordSeen();
    setQueue((prev) => prev.filter((q) => q.alertId !== current.item.alertId));
    setCurrent(null);
  };

  return (
    <GrandmasterAscension
      payload={current.payload}
      perspective={current.payload.student_id === studentId ? 'self' : 'witness'}
      onClose={finish}
      onOpenRecords={() => { finish(); navigate('/records'); }}
      onDismissed={recordSeen}
    />
  );
}
