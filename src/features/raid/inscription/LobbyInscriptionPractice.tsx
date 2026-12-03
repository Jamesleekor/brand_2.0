// RAID_INSCRIPTION_LOBBY_PRACTICE_20261119 — 레이드 로비 안에서만 여는 「주문 각인 연습」
// 선생님이 로비를 열었을 때(LOBBY_OPEN)만 로비 화면에 버튼이 보인다. 전투가 시작되면 로비 쪽에서 이 컴포넌트를
// 더 이상 그리지 않으므로 연습 창도 저절로 닫힌다. 서버에는 아무것도 보내지 않는다(기록은 이 기기에만).
import { useEffect, useState } from 'react';

import InscriptionPractice from './InscriptionPractice';

export default function LobbyInscriptionPractice() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    // 채팅 입력칸에 커서가 남아 있으면 키가 연습으로 가지 않으므로 커서를 빼 준다.
    const active = document.activeElement as HTMLElement | null;
    active?.blur?.();
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.currentTarget.blur();
          setOpen(true);
        }}
        className="absolute bottom-4 right-4 z-20 rounded-card-md border border-violet-300/50 bg-[#1b1430]/90 px-4 py-2.5 text-left backdrop-blur transition hover:border-yellow-200/60"
      >
        <div className="text-[10px] font-black uppercase tracking-[0.16em] text-violet-200">Practice</div>
        <div className="text-sm font-black text-white">✒ 주문 각인 연습</div>
        <div className="text-[11px] font-bold text-violet-100/80">전투 전에 키보드로 미리 연습해요</div>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-[#05040c]/90 px-4 py-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="주문 각인 연습"
        >
          <div className="w-full max-w-5xl rounded-[16px] border border-violet-300/30 bg-[#0d0b1c]/95 p-5 shadow-[0_0_60px_rgba(124,58,237,0.25)]">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-black tracking-[0.2em] text-[#d4b6ff]">PRACTICE · 주문 각인</div>
                <div className="mt-1 text-2xl font-black text-white" style={{ fontFamily: "'Noto Serif KR', 'Nanum Myeongjo', serif" }}>
                  주문 각인 연습
                </div>
                <p className="mt-1 max-w-2xl text-sm font-bold leading-6 text-[#e6d9ff]">
                  보스가 「주문 각인」을 쓰면 뽑힌 모험가가 화면의 알파벳을 <b className="text-white">20초 안에</b> 순서대로 쳐야 해요.
                  모두 성공하면 보스에게 큰 피해, 실패하면 몇 명이 「타락」해요. 전투가 시작되면 이 창은 저절로 닫혀요.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-card-md border border-white/20 bg-black/40 px-3 py-2 text-sm font-black text-white hover:bg-white/10"
              >
                닫기 (Esc)
              </button>
            </div>
            <InscriptionPractice />
          </div>
        </div>
      )}
    </>
  );
}
