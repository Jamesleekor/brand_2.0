// GM_ASCENSION_BROADCAST_WINDOW_20261222
// 그랜드마스터 전직 연출 — 교실 TV용 '중계 창'
//  · 교사 운영 패널에서 [⚡ 전직 실행]을 누르면 이 페이지가 새 창으로 열린다 (운영 패널은 학생에게 보이지 않게)
//  · 주소: #/teacher/grandmaster/:trialId/screen   (?wait=1 이면 전직이 확정될 때까지 잠시 기다렸다가 연출을 띄운다)
//  · 창을 교실 TV(확장 모니터)로 옮기고 F11(전체 화면) → [목격하기]를 누르면 소리와 함께 시작
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import { grandmasterTrialRpc, type GmAscensionPayload } from '@/lib/rpc/grandmaster_trial_rpc';
import { GrandmasterAscension } from './GrandmasterAscension';

const WAIT_TRIES = 40; // 전직 확정을 기다리는 횟수 (1초 간격)

/** 운영 패널에서 중계 창 주소를 만든다 (HashRouter 기준) */
export function grandmasterBroadcastUrl(trialId: number, wait = false): string {
  const base = window.location.href.split('#')[0];
  return `${base}#/teacher/grandmaster/${trialId}/screen${wait ? '?wait=1' : ''}`;
}

export default function GrandmasterBroadcastPage() {
  const { trialId } = useParams();
  const [params] = useSearchParams();
  const wait = params.get('wait') === '1';
  const id = Number(trialId);
  const [payload, setPayload] = useState<GmAscensionPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0) { setError('잘못된 주소입니다.'); return; }
    let alive = true;
    let tries = 0;
    let timer = 0;
    const load = async () => {
      tries += 1;
      try {
        const p = await grandmasterTrialRpc.teacherPreviewAscension(supabase, id);
        if (!alive) return;
        // 전직 실행 직후에는 확정(promoted_at)이 될 때까지 기다린다
        if (p && (!wait || p.promoted_at)) { setPayload(p); return; }
        if (tries >= WAIT_TRIES) { setError('전직이 확정되지 않았습니다. 운영 패널의 안내 메시지를 확인해 주세요.'); return; }
      } catch (e) {
        if (!alive) return;
        if (tries >= WAIT_TRIES) { setError(`연출 정보를 불러오지 못했습니다: ${(e as Error).message}`); return; }
      }
      timer = window.setTimeout(() => { void load(); }, 1000);
    };
    void load();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [id, wait]);

  const close = () => {
    window.close(); // 운영 패널이 연 창이면 닫힌다
    setClosed(true); // 직접 연 창이라 닫히지 않으면 안내만 남긴다
  };

  if (payload && !closed) {
    return <GrandmasterAscension payload={payload} perspective="witness" onClose={close} />;
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: '#05040a', color: '#f4d488',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14,
      fontWeight: 800, textAlign: 'center', padding: 24, letterSpacing: '0.02em',
    }}>
      {closed ? (
        <div style={{ fontSize: 18 }}>연출이 끝났습니다. 이 창은 닫아도 됩니다.</div>
      ) : error ? (
        <div style={{ fontSize: 16, color: '#ffb4b4' }}>{error}</div>
      ) : (
        <>
          <div style={{ fontSize: 22 }}>🌌 전직의 의식을 준비하는 중…</div>
          <div style={{ fontSize: 13, color: '#c9c3b4', fontWeight: 700 }}>
            이 창을 교실 TV 화면으로 옮기고 F11(전체 화면)을 눌러 두세요.
          </div>
        </>
      )}
    </div>
  );
}
