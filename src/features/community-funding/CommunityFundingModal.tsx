// =====================================================================
// B.R.A.N.D 2.0 — 공동 펀딩 「연합의 등불」 학생 창
// COMMUNITY_FUNDING_V1_20261212
// =====================================================================
// - 열린 문 + 지금 도전 중인 문 하나만 보인다. (다음 문은 이 문을 열어야 보임)
// - 보유 GOLD보다 많이 낼 수 없다. (화면에서 막고, 서버에서도 다시 검증)
// - 반 전체 누적액과 참여 인원만 공개, 다른 학생의 개인 금액은 공개하지 않는다.
// =====================================================================

import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal, LoadingSpinner } from "@/components/shared/components";
import type { Wallet } from "@/hooks/useWallet";
import { useClassroomId, useStudentId } from "@/stores/auth_store";
import { useToastStore } from "@/stores/ui_store";
import { formatNumber } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import {
  contributeToFunding,
  fetchStudentFundingBoard,
  type FundingStage,
} from "./communityFundingApi";

const MAX_FUNDING_AMOUNT = 1_000_000;

export function CommunityFundingModal({
  wallet,
  onClose,
}: {
  wallet: Wallet;
  onClose: () => void;
}) {
  const studentId = useStudentId();
  const classroomId = useClassroomId();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.show);
  const [amount, setAmount] = useState(100);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const boardQuery = useQuery({
    queryKey: ["community-funding", "student", classroomId],
    queryFn: fetchStudentFundingBoard,
    enabled: classroomId !== null,
    refetchInterval: 15_000,
  });

  const board = boardQuery.data;
  const campaign = board?.campaign ?? null;
  const total = board?.total ?? 0;
  const opened = board?.opened_stages ?? [];
  const current = board?.current_stage ?? null;
  const isOpen = campaign?.status === "OPEN";

  const isValid =
    Number.isInteger(amount) &&
    amount > 0 &&
    amount <= wallet.gold &&
    amount <= MAX_FUNDING_AMOUNT;

  const submit = async () => {
    if (!isValid || submitting) return;
    setSubmitting(true);
    try {
      const result = await contributeToFunding(amount);
      showToast({
        variant: "success",
        title: "등불에 불을 보탰어요",
        description: `${formatNumber(amount)} GOLD를 공동 펀딩에 보탰습니다.`,
      });
      result.newly_unlocked.forEach((stage) => {
        showToast({
          variant: "success",
          title: `🏮 ${stage.stage_no}번째 문이 열렸습니다!`,
          description: `보상: ${stage.reward_title}`,
        });
      });
      setConfirming(false);
      setAmount(100);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community-funding"] }),
        queryClient.invalidateQueries({ queryKey: ["wallet", studentId] }),
        queryClient.invalidateQueries({ queryKey: ["transactions", studentId] }),
        queryClient.invalidateQueries({ queryKey: ["teacher-dashboard"] }),
      ]);
    } catch (error) {
      showToast({
        variant: "error",
        title: "펀딩에 참여하지 못했어요",
        description: error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={campaign?.title ?? "연합의 등불"} emoji="🏮" size="md">
      {boardQuery.isLoading ? (
        <div className="py-10 flex justify-center">
          <LoadingSpinner />
        </div>
      ) : boardQuery.isError ? (
        <Notice tone="danger">
          공동 펀딩 정보를 불러오지 못했습니다.
          {boardQuery.error instanceof Error ? ` (${boardQuery.error.message})` : ""}
        </Notice>
      ) : !campaign ? (
        <Notice tone="muted">아직 공동 펀딩이 시작되지 않았어요.</Notice>
      ) : confirming ? (
        <div className="space-y-4">
          <div className="text-center">
            <div className="text-3xl mb-2">🏮</div>
            <h3 className="font-display text-base text-text-primary">펀딩 내용 확인</h3>
          </div>
          <div className="bg-bg-deep border border-line rounded-card-md divide-y divide-line">
            {(
              [
                ["보탤 금액", `${formatNumber(amount)} GOLD`],
                ["참여 후 내 GOLD", `${formatNumber(wallet.gold - amount)} GOLD`],
                ["참여 후 반 전체 누적", `${formatNumber(total + amount)} GOLD`],
                current
                  ? ["지금 도전 중인 문", `${current.stage_no}번째 문 · 목표 ${formatNumber(current.target_total)} GOLD`]
                  : ["지금 도전 중인 문", "모든 문이 열렸어요"],
              ] as Array<[string, string]>
            ).map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-4 px-3 py-2.5">
                <span className="text-xs font-bold text-text-muted flex-shrink-0">{label}</span>
                <span className="text-xs font-extrabold text-text-primary text-right break-words">{value}</span>
              </div>
            ))}
          </div>
          <Notice tone="warning">펀딩에 보탠 GOLD는 돌려받을 수 없습니다.</Notice>
          <div className="flex gap-2">
            <button onClick={() => setConfirming(false)} disabled={submitting} className="btn-secondary flex-1">
              수정
            </button>
            <button onClick={submit} disabled={submitting || !isValid} className="btn-primary flex-1">
              {submitting ? "처리 중..." : "펀딩 확정"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 반 전체 누적 */}
          <div className="rounded-card-md border border-gold/30 bg-gold/10 p-4 text-center">
            <div className="text-2xs font-black tracking-wide text-text-muted">반 전체가 모은 GOLD</div>
            <div className="font-display text-3xl text-gold mt-1">{formatNumber(total)}</div>
            <div className="mt-1 text-xs font-bold text-text-secondary">
              참여 {formatNumber(board?.participant_count ?? 0)}명 · 내가 보탠 GOLD {formatNumber(board?.my_total ?? 0)}
            </div>
          </div>

          {/* 열린 문 */}
          {opened.length > 0 && (
            <div className="space-y-1.5">
              {opened.map((stage) => (
                <OpenedDoor key={stage.stage_no} stage={stage} />
              ))}
            </div>
          )}

          {/* 지금 도전 중인 문 */}
          {current ? (
            <CurrentDoor stage={current} total={total} />
          ) : (
            <Notice tone="success">모든 문이 열렸습니다. 함께해 준 모두에게 고마워요!</Notice>
          )}

          {current && (
            <div className="rounded-card-md border border-dashed border-line px-3 py-2.5 text-center text-xs font-bold text-text-muted">
              🔒 다음 문은 이 문을 열어야 보입니다
            </div>
          )}

          {/* 참여 */}
          {isOpen ? (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <MiniStat label="내 GOLD" value={wallet.gold} />
                <MiniStat label="보탤 금액" value={amount} />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1.5">펀딩 금액</label>
                <input
                  type="number"
                  value={amount}
                  min={1}
                  max={Math.max(wallet.gold, 1)}
                  step={1}
                  onChange={(event) => setAmount(Math.floor(Number(event.target.value) || 0))}
                  className="login-input"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[100, 500, 1000, 3000].map((quick) => (
                    <QuickButton key={quick} onClick={() => setAmount(quick)}>
                      {formatNumber(quick)}
                    </QuickButton>
                  ))}
                  <QuickButton onClick={() => setAmount(wallet.gold)}>전액</QuickButton>
                </div>
              </div>
              {amount > wallet.gold && <Notice tone="warning">현재 GOLD보다 많이 보탤 수 없습니다.</Notice>}
              <div className="flex gap-2">
                <button onClick={onClose} className="btn-secondary flex-1">
                  닫기
                </button>
                <button onClick={() => setConfirming(true)} disabled={!isValid} className="btn-primary flex-1">
                  내용 확인
                </button>
              </div>
            </div>
          ) : (
            <Notice tone="muted">공동 펀딩이 마감되었습니다.</Notice>
          )}
        </div>
      )}
    </Modal>
  );
}

function OpenedDoor({ stage }: { stage: FundingStage }) {
  return (
    <div className="flex items-center gap-3 rounded-card-md border border-success/30 bg-success-bg px-3 py-2.5">
      <div className="text-lg">🚪</div>
      <div className="min-w-0 flex-1">
        <div className="text-2xs font-black text-success">{stage.stage_no}번째 문 · 열림</div>
        <div className="text-sm font-black text-text-primary break-keep">{stage.reward_title}</div>
      </div>
      <div className="text-2xs font-bold text-text-muted whitespace-nowrap">{formatNumber(stage.target_total)} G</div>
    </div>
  );
}

function CurrentDoor({ stage, total }: { stage: FundingStage; total: number }) {
  const percent = Math.min(100, Math.round((total / Math.max(stage.target_total, 1)) * 100));
  const remain = Math.max(0, stage.target_total - total);
  return (
    <div className="rounded-card-md border border-line-brand bg-brand-primary/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-black text-brand-glow">🏮 {stage.stage_no}번째 문</div>
        <div className="text-2xs font-bold text-text-muted">목표 {formatNumber(stage.target_total)} GOLD</div>
      </div>
      <div className="mt-1.5 text-lg font-black text-text-primary break-keep">{stage.reward_title}</div>
      {stage.reward_description && (
        <div className="mt-0.5 text-xs font-bold text-text-secondary break-keep">{stage.reward_description}</div>
      )}
      <div className="mt-3 h-2.5 w-full overflow-hidden rounded-pill bg-bg-deep">
        <div
          className="h-full rounded-pill bg-gradient-to-r from-brand-primary to-gold transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-2xs font-bold text-text-muted">
        <span>{percent}%</span>
        <span>문이 열리기까지 {formatNumber(remain)} GOLD</span>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-card-md border border-gold/30 bg-gold/10 p-2.5">
      <div className="text-2xs font-black text-text-muted">{label}</div>
      <div className="font-display text-lg text-gold">{formatNumber(value)}</div>
    </div>
  );
}

function QuickButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-2.5 py-1.5 rounded-pill bg-bg-deep border border-line text-2xs font-black text-text-secondary hover:text-text-primary"
    >
      {children}
    </button>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: "warning" | "danger" | "success" | "muted";
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-card-md border px-3 py-2.5 text-xs font-bold break-keep",
        tone === "warning" && "bg-warning-bg border-warning/30 text-warning",
        tone === "danger" && "bg-danger-bg border-danger/40 text-danger",
        tone === "success" && "bg-success-bg border-success/30 text-success",
        tone === "muted" && "bg-bg-deep border-line text-text-secondary text-center py-6",
      )}
    >
      {children}
    </div>
  );
}
