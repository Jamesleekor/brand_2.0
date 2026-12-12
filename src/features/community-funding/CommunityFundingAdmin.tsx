// =====================================================================
// B.R.A.N.D 2.0 — 공동 펀딩 「연합의 등불」 교사 운영 페이지
// COMMUNITY_FUNDING_V1_20261212
// =====================================================================
// - 펀딩 만들기 (기본 4단계 미리 채움)
// - 단계별 목표 금액·보상 수정 / 단계 추가 (열린 단계는 보상 문구만 수정)
// - 마감 / 다시 열기
// - 학생별 참여 금액, 최근 참여 기록 (교사만 볼 수 있음)
// =====================================================================

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoadingSpinner } from "@/components/shared/components";
import { TeacherShell } from "@/components/teacher/TeacherShell";
import { useToastStore } from "@/stores/ui_store";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import {
  DEFAULT_FUNDING_STAGES,
  createFunding,
  fetchTeacherFundingBoard,
  saveFundingStage,
  setFundingStatus,
  type FundingStage,
  type FundingStageDraft,
} from "./communityFundingApi";

const QUERY_KEY = ["community-funding", "teacher"];

export default function CommunityFundingAdmin() {
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.show);
  const [creatingNew, setCreatingNew] = useState(false);
  const [busy, setBusy] = useState(false);

  const boardQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchTeacherFundingBoard,
    refetchInterval: 10_000,
  });

  const board = boardQuery.data;
  const campaign = board?.campaign ?? null;
  const stages = board?.stages ?? [];
  const total = board?.total ?? 0;
  const currentStage = stages.find((s) => !s.unlocked_at) ?? null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["community-funding"] });

  const toggleStatus = async () => {
    if (!campaign) return;
    const next = campaign.status === "OPEN" ? "CLOSED" : "OPEN";
    const ok = window.confirm(
      next === "CLOSED"
        ? "공동 펀딩을 마감할까요? 마감하면 학생이 더 이상 참여할 수 없습니다."
        : "공동 펀딩을 다시 열까요?",
    );
    if (!ok) return;
    setBusy(true);
    try {
      await setFundingStatus(next);
      showToast({ variant: "success", title: next === "CLOSED" ? "펀딩을 마감했어요" : "펀딩을 다시 열었어요" });
      await refresh();
    } catch (error) {
      showToast({ variant: "error", title: "상태를 바꾸지 못했어요", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <TeacherShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl text-brand-gradient tracking-tight mb-1">🏮 공동 펀딩 「연합의 등불」</h1>
            <p className="text-sm text-text-secondary font-bold">
              반 전체가 GOLD를 모아 단계별 문을 엽니다. 누적액이 목표에 닿으면 문이 자동으로 열립니다.
            </p>
          </div>
          <Link to="/teacher/control" className="btn-secondary self-start text-xs sm:self-auto">
            ← 경제 현황으로
          </Link>
        </div>

        {boardQuery.isLoading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : boardQuery.isError ? (
          <div className="rounded-card-lg border border-danger/40 bg-danger-bg p-5 text-sm font-bold text-danger">
            공동 펀딩 정보를 불러오지 못했습니다. ({errorText(boardQuery.error)})
            <div className="mt-1 text-xs text-text-secondary">
              DB에 공동 펀딩 SQL(APPLY_COMMUNITY_FUNDING_V1.sql)을 먼저 적용했는지 확인해 주세요.
            </div>
          </div>
        ) : !campaign || creatingNew ? (
          <CreateFundingForm
            onCancel={campaign ? () => setCreatingNew(false) : undefined}
            onCreated={async () => {
              setCreatingNew(false);
              await refresh();
            }}
          />
        ) : (
          <>
            {/* 요약 */}
            <section className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <SummaryCard label="반 전체 누적" value={`${formatNumber(total)} G`} accent="gold" />
              <SummaryCard label="참여 학생" value={`${formatNumber(board?.participant_count ?? 0)}명`} />
              <SummaryCard
                label="지금 도전 중인 문"
                value={currentStage ? `${currentStage.stage_no}번째 문` : "모두 열림"}
                sub={currentStage ? `${formatNumber(Math.max(0, currentStage.target_total - total))} G 남음` : undefined}
              />
              <div className="rounded-card-lg border border-line bg-bg-card p-4">
                <div className="text-2xs font-black text-text-muted">펀딩 상태</div>
                <div
                  className={cn(
                    "mt-1 font-display text-xl",
                    campaign.status === "OPEN" ? "text-success" : "text-text-secondary",
                  )}
                >
                  {campaign.status === "OPEN" ? "진행 중" : "마감됨"}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={toggleStatus} disabled={busy} className="btn-secondary text-xs">
                    {campaign.status === "OPEN" ? "마감하기" : "다시 열기"}
                  </button>
                  {campaign.status === "CLOSED" && (
                    <button onClick={() => setCreatingNew(true)} className="btn-primary text-xs">
                      새 펀딩 만들기
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* 단계 */}
            <StageEditor stages={stages} total={total} editable={campaign.status === "OPEN"} onSaved={refresh} />

            {/* 학생별 참여 */}
            <section className="rounded-card-lg border border-line bg-bg-card p-4">
              <h2 className="font-display text-base text-text-primary mb-1">학생별 참여 (교사만 보임)</h2>
              <p className="text-xs font-bold text-text-muted mb-3">학생 화면에는 반 전체 누적액과 참여 인원만 보입니다.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-2xs font-black text-text-muted border-b border-line">
                      <th className="py-2 pr-3">학생</th>
                      <th className="py-2 pr-3 text-right">현재 GOLD</th>
                      <th className="py-2 pr-3 text-right">펀딩 합계</th>
                      <th className="py-2 pr-3 text-right">참여 횟수</th>
                      <th className="py-2 text-right">마지막 참여</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(board?.students ?? []).map((student) => (
                      <tr key={student.student_id} className="border-b border-line/60">
                        <td className="py-2 pr-3 font-bold text-text-primary">
                          {student.student_name}
                          {student.brand_name && (
                            <span className="ml-1 text-2xs text-text-muted">({student.brand_name})</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right text-text-secondary">{formatNumber(student.current_gold)}</td>
                        <td
                          className={cn(
                            "py-2 pr-3 text-right font-black",
                            student.funded_total > 0 ? "text-gold" : "text-text-muted",
                          )}
                        >
                          {formatNumber(student.funded_total)}
                        </td>
                        <td className="py-2 pr-3 text-right text-text-secondary">{student.funded_count}</td>
                        <td className="py-2 text-right text-2xs text-text-muted">
                          {student.last_funded_at ? formatDateTime(student.last_funded_at) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 최근 기록 */}
            <section className="rounded-card-lg border border-line bg-bg-card p-4">
              <h2 className="font-display text-base text-text-primary mb-3">최근 참여 기록</h2>
              {(board?.recent ?? []).length === 0 ? (
                <div className="text-xs font-bold text-text-muted">아직 참여 기록이 없습니다.</div>
              ) : (
                <div className="divide-y divide-line">
                  {(board?.recent ?? []).map((row) => (
                    <div key={row.id} className="flex items-center justify-between py-2 text-sm">
                      <span className="font-bold text-text-primary">{row.student_name}</span>
                      <span className="flex items-center gap-3">
                        <span className="font-black text-gold">+{formatNumber(row.amount)} G</span>
                        <span className="text-2xs text-text-muted">{formatDateTime(row.created_at)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </TeacherShell>
  );
}

// ---------------------------------------------------------------------
// 펀딩 만들기
// ---------------------------------------------------------------------
function CreateFundingForm({
  onCreated,
  onCancel,
}: {
  onCreated: () => void | Promise<void>;
  onCancel?: () => void;
}) {
  const showToast = useToastStore((state) => state.show);
  const [title, setTitle] = useState("연합의 등불");
  const [drafts, setDrafts] = useState<FundingStageDraft[]>(DEFAULT_FUNDING_STAGES.map((s) => ({ ...s })));
  const [busy, setBusy] = useState(false);

  const update = (index: number, patch: Partial<FundingStageDraft>) =>
    setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));

  const submit = async () => {
    setBusy(true);
    try {
      await createFunding(title, drafts);
      showToast({ variant: "success", title: "공동 펀딩을 시작했어요" });
      await onCreated();
    } catch (error) {
      showToast({ variant: "error", title: "펀딩을 만들지 못했어요", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-card-lg border border-line bg-bg-card p-4 space-y-4">
      <div>
        <h2 className="font-display text-base text-text-primary">새 공동 펀딩 만들기</h2>
        <p className="text-xs font-bold text-text-muted mt-1">
          목표 금액은 누적 기준입니다. 학생은 열린 문과 지금 도전 중인 문 하나만 볼 수 있습니다.
        </p>
      </div>
      <div>
        <label className="block text-xs font-bold text-text-secondary mb-1.5">펀딩 이름</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="login-input" maxLength={40} />
      </div>
      <div className="space-y-2">
        {drafts.map((draft, index) => (
          <StageFields
            key={index}
            stageNo={index + 1}
            draft={draft}
            onChange={(patch) => update(index, patch)}
            onRemove={drafts.length > 1 ? () => setDrafts((prev) => prev.filter((_, i) => i !== index)) : undefined}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() =>
            setDrafts((prev) => [
              ...prev,
              { target_total: (prev.at(-1)?.target_total ?? 0) + 10000, reward_title: "", reward_description: "" },
            ])
          }
          className="btn-secondary text-xs"
        >
          + 단계 추가
        </button>
        <div className="flex-1" />
        {onCancel && (
          <button onClick={onCancel} className="btn-secondary text-xs" disabled={busy}>
            취소
          </button>
        )}
        <button onClick={submit} className="btn-primary text-xs" disabled={busy}>
          {busy ? "만드는 중..." : "펀딩 시작"}
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------
// 단계 수정
// ---------------------------------------------------------------------
function StageEditor({
  stages,
  total,
  editable,
  onSaved,
}: {
  stages: FundingStage[];
  total: number;
  editable: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const showToast = useToastStore((state) => state.show);
  const initial = useMemo(
    () =>
      stages.map((s) => ({
        target_total: s.target_total,
        reward_title: s.reward_title,
        reward_description: s.reward_description ?? "",
      })),
    [stages],
  );
  const [drafts, setDrafts] = useState<FundingStageDraft[]>(initial);
  const [savingNo, setSavingNo] = useState<number | null>(null);

  useEffect(() => {
    setDrafts((prev) => (prev.length > initial.length ? [...initial, ...prev.slice(initial.length)] : initial));
  }, [initial]);

  const save = async (index: number) => {
    const draft = drafts[index];
    if (!draft) return;
    setSavingNo(index + 1);
    try {
      const result = await saveFundingStage(index + 1, draft);
      showToast({ variant: "success", title: `${index + 1}단계를 저장했어요` });
      (result.newly_unlocked ?? []).forEach((s) =>
        showToast({ variant: "success", title: `🏮 ${s.stage_no}번째 문이 열렸습니다`, description: s.reward_title }),
      );
      await onSaved();
    } catch (error) {
      showToast({ variant: "error", title: "저장하지 못했어요", description: errorText(error) });
    } finally {
      setSavingNo(null);
    }
  };

  return (
    <section className="rounded-card-lg border border-line bg-bg-card p-4 space-y-3">
      <div>
        <h2 className="font-display text-base text-text-primary">단계별 문</h2>
        <p className="text-xs font-bold text-text-muted mt-1">
          열린 문은 보상 문구만 고칠 수 있습니다. 목표 금액을 현재 누적액({formatNumber(total)} G) 이하로 낮추면 저장하는 즉시 열립니다.
        </p>
      </div>
      {drafts.map((draft, index) => {
        const stage = stages[index];
        const unlocked = Boolean(stage?.unlocked_at);
        return (
          <div
            key={index}
            className={cn(
              "rounded-card-md border p-3",
              unlocked ? "border-success/30 bg-success-bg" : "border-line bg-bg-deep",
            )}
          >
            <StageFields
              stageNo={index + 1}
              draft={draft}
              targetLocked={unlocked}
              disabled={!editable}
              badge={
                unlocked
                  ? `열림 · ${formatDateTime(stage?.unlocked_at ?? "")}`
                  : stage
                    ? `잠김 · ${Math.min(100, Math.round((total / Math.max(draft.target_total, 1)) * 100))}%`
                    : "새 단계 (저장 전)"
              }
              onChange={(patch) => setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)))}
              bare
            />
            {editable && (
              <div className="mt-2 flex justify-end">
                <button onClick={() => save(index)} disabled={savingNo !== null} className="btn-primary text-xs">
                  {savingNo === index + 1 ? "저장 중..." : "저장"}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {editable && drafts.length === stages.length && (
        <button
          type="button"
          onClick={() =>
            setDrafts((prev) => [
              ...prev,
              { target_total: (prev.at(-1)?.target_total ?? 0) + 10000, reward_title: "", reward_description: "" },
            ])
          }
          className="btn-secondary text-xs"
        >
          + 단계 추가
        </button>
      )}
    </section>
  );
}

function StageFields({
  stageNo,
  draft,
  onChange,
  onRemove,
  targetLocked = false,
  disabled = false,
  badge,
  bare = false,
}: {
  stageNo: number;
  draft: FundingStageDraft;
  onChange: (patch: Partial<FundingStageDraft>) => void;
  onRemove?: () => void;
  targetLocked?: boolean;
  disabled?: boolean;
  badge?: string;
  bare?: boolean;
}) {
  return (
    <div className={cn(!bare && "rounded-card-md border border-line bg-bg-deep p-3")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-xs font-black text-brand-glow">🚪 {stageNo}번째 문</div>
        <div className="flex items-center gap-2">
          {badge && <span className="text-2xs font-bold text-text-muted">{badge}</span>}
          {onRemove && (
            <button type="button" onClick={onRemove} className="text-2xs font-black text-danger">
              삭제
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-[160px_1fr_1.4fr]">
        <div>
          <label className="block text-2xs font-bold text-text-muted mb-1">누적 목표 (GOLD)</label>
          <input
            type="number"
            min={1}
            step={1}
            value={draft.target_total}
            disabled={disabled || targetLocked}
            onChange={(e) => onChange({ target_total: Math.floor(Number(e.target.value) || 0) })}
            className="login-input"
          />
        </div>
        <div>
          <label className="block text-2xs font-bold text-text-muted mb-1">보상 이름</label>
          <input
            value={draft.reward_title}
            disabled={disabled}
            maxLength={40}
            onChange={(e) => onChange({ reward_title: e.target.value })}
            className="login-input"
          />
        </div>
        <div>
          <label className="block text-2xs font-bold text-text-muted mb-1">설명 (학생에게 보임)</label>
          <input
            value={draft.reward_description}
            disabled={disabled}
            maxLength={120}
            onChange={(e) => onChange({ reward_description: e.target.value })}
            className="login-input"
          />
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "gold";
}) {
  return (
    <div className="rounded-card-lg border border-line bg-bg-card p-4">
      <div className="text-2xs font-black text-text-muted">{label}</div>
      <div className={cn("mt-1 font-display text-xl", accent === "gold" ? "text-gold" : "text-text-primary")}>{value}</div>
      {sub && <div className="mt-1 text-xs font-bold text-text-secondary">{sub}</div>}
    </div>
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "알 수 없는 오류";
}
