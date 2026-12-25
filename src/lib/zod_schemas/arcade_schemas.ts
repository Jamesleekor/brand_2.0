import { z } from 'zod';

const PositiveId = z.number().int('정수여야 합니다.').positive('양수여야 합니다.');
const YearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, '월 형식은 YYYY-MM이어야 합니다.');
const IsoDateTime = z.string().datetime({ offset: true, message: '시간 형식이 올바르지 않습니다.' });

export const TeacherArcadePeriodRecordsSchema = z.object({ p_period_id: PositiveId });
export type TeacherArcadePeriodRecordsInput = z.infer<typeof TeacherArcadePeriodRecordsSchema>;
export const ArcadePeriodRecordsResultSchema = z.object({
  period_id: PositiveId,
  period_name: z.string(),
  period_status: z.enum(['DRAFT', 'ACTIVE', 'VERIFICATION', 'READY_TO_FINALIZE', 'FINALIZED']),
  starts_at: z.string(),
  ends_at_exclusive: z.string(),
  rows: z.array(z.object({
    student_id: PositiveId,
    student_name: z.string(),
    brand_name: z.string().nullable(),
    game_code: z.enum(['focus_reaction_01', 'pure_reaction_02', 'rakaruka_03', 'starlink_04', 'cheongong_05', 'bigcatch_06']),
    play_count: z.number().int().nonnegative(),
    completed_count: z.number().int().nonnegative(),
    rejected_count: z.number().int().nonnegative(),
    general_best_score: z.number().nullable(),
    average_reaction_ms_x10: z.number().nullable(),
    official_score: z.number().nullable(),
    current_rank: z.number().int().positive().nullable(),
    clear_level: z.number().int().nonnegative(),
    official_difficulty: z.number().int().nullable(),
    official_status: z.string().nullable(),
    wins: z.number().int().nonnegative(),
    losses: z.number().int().nonnegative(),
    draws: z.number().int().nonnegative(),
    last_played_at: z.string().nullable(),
  })),
});
export type ArcadePeriodRecordsResult = z.infer<typeof ArcadePeriodRecordsResultSchema>;
const FishingCount = z.number().int().nonnegative();
export const BigcatchPeriodStatsResultSchema = z.object({
  period_id: PositiveId,
  rows: z.array(z.object({
    student_id: PositiveId,
    voyages: FishingCount,
    casts: FishingCount,
    caught: FishingCount,
    lost: FishingCount,
    species: FishingCount,
    sea_casts: z.array(FishingCount).length(3),
    sea_caught: z.array(FishingCount).length(3),
    last_cast_at: z.string().nullable(),
  })),
});
export type BigcatchPeriodStatsResult = z.infer<typeof BigcatchPeriodStatsResultSchema>;

export const ArcadeGameCodeSchema = z.string()
  .regex(/^[a-z][a-z0-9_]{2,63}$/, '게임 코드 형식이 올바르지 않습니다.');

export const StudentCreateArcadeRunSchema = z.object({
  p_game_code: ArcadeGameCodeSchema,
});
export type StudentCreateArcadeRunInput = z.infer<typeof StudentCreateArcadeRunSchema>;

export const StudentArcadeGameAccessSchema = z.object({
  p_game_code: ArcadeGameCodeSchema,
});
export type StudentArcadeGameAccessInput = z.infer<typeof StudentArcadeGameAccessSchema>;

export const StudentBeginArcadeRunSchema = z.object({
  p_run_id: PositiveId,
});
export type StudentBeginArcadeRunInput = z.infer<typeof StudentBeginArcadeRunSchema>;

export const ArcadeInputEventSchema = z.object({
  elapsed_ms: z.number().int().min(0).max(3_600_000),
  lane: z.number().int().min(0).max(3),
}).strict();
export type ArcadeInputEvent = z.infer<typeof ArcadeInputEventSchema>;

export const StudentSubmitFocusReactionRunSchema = z.object({
  p_run_id: PositiveId,
  p_input_events: z.array(ArcadeInputEventSchema).max(20_000, '입력 기록이 너무 많습니다.'),
  p_client_game_over_elapsed_ms: z.number().int().min(0).max(3_600_000),
});
export type StudentSubmitFocusReactionRunInput = z.infer<typeof StudentSubmitFocusReactionRunSchema>;


export const PureReactionInputEventSchema = z.object({
  elapsed_ms: z.number().int().min(0).max(3_600_000),
  source: z.enum(['SPACE', 'POINTER']),
}).strict();
export type PureReactionInputEvent = z.infer<typeof PureReactionInputEventSchema>;

export const StudentSubmitPureReactionRunSchema = z.object({
  p_run_id: PositiveId,
  p_input_events: z.array(PureReactionInputEventSchema).max(5, '순수 반응속도 입력 기록은 최대 5개입니다.'),
  p_client_game_over_elapsed_ms: z.number().int().min(0).max(60_000),
});
export type StudentSubmitPureReactionRunInput = z.infer<typeof StudentSubmitPureReactionRunSchema>;

// GAME 4 Starlink — logical input events only (server replays them). spec v0.3 §35.
const StarlinkWallMs = z.number().int().min(0).max(180_000);
const StarlinkCell = z.number().int().min(0).max(48);
export const StarlinkInputEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('PATH_START'), elapsed_ms: StarlinkWallMs, cell: StarlinkCell }).strict(),
  z.object({ type: z.literal('CELL_ENTER'), elapsed_ms: StarlinkWallMs, cell: StarlinkCell }).strict(),
  z.object({ type: z.literal('PATH_RELEASE'), elapsed_ms: StarlinkWallMs }).strict(),
  z.object({ type: z.literal('PATH_CANCEL'), elapsed_ms: StarlinkWallMs }).strict(),
]);
export type StarlinkInputEventInput = z.infer<typeof StarlinkInputEventSchema>;

export const StudentSubmitStarlinkRunSchema = z.object({
  p_run_id: PositiveId,
  p_run_nonce: z.string().uuid('실행 식별값이 올바르지 않습니다.'),
  p_input_events: z.array(StarlinkInputEventSchema).max(5_000, '스타링크 입력 기록은 최대 5,000개입니다.'),
  p_client_end_wall_ms: StarlinkWallMs,
}).strict();
export type StudentSubmitStarlinkRunInput = z.infer<typeof StudentSubmitStarlinkRunSchema>;

export const ArcadeLeaderboardSchema = z.object({
  p_game_code: ArcadeGameCodeSchema,
  p_period_id: PositiveId,
});
export type ArcadeLeaderboardInput = z.infer<typeof ArcadeLeaderboardSchema>;

export const StudentArcadeRunResultSchema = z.object({
  p_run_id: PositiveId,
});
export type StudentArcadeRunResultInput = z.infer<typeof StudentArcadeRunResultSchema>;

const RankingPeriodFieldsSchema = z.object({
  p_period_kind: z.enum(['MONTHLY', 'SEASON']),
  p_display_name: z.string().trim().min(1, '기간 이름을 입력해주세요.').max(120),
  p_guild_season_id: PositiveId.nullable(),
  p_contribution_year_month: YearMonth.nullable(),
  p_starts_at: IsoDateTime,
  p_ends_at_exclusive: IsoDateTime,
});

function validateRankingPeriodFields(value: z.infer<typeof RankingPeriodFieldsSchema>, ctx: z.RefinementCtx) {
  if (value.p_period_kind === 'MONTHLY' && !value.p_contribution_year_month) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['p_contribution_year_month'], message: '월간 기간에는 기여월이 필요합니다.' });
  }
  if (value.p_period_kind === 'SEASON' && value.p_contribution_year_month) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['p_contribution_year_month'], message: '시즌 기간에는 기여월을 입력하지 않습니다.' });
  }
  if (new Date(value.p_ends_at_exclusive).getTime() <= new Date(value.p_starts_at).getTime()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['p_ends_at_exclusive'], message: '종료 시각은 시작 시각 뒤여야 합니다.' });
  }
}

export const TeacherCreateArcadeRankingPeriodSchema = RankingPeriodFieldsSchema.superRefine(validateRankingPeriodFields);
export type TeacherCreateArcadeRankingPeriodInput = z.infer<typeof TeacherCreateArcadeRankingPeriodSchema>;

export const TeacherUpdateArcadeRankingPeriodSchema = z.object({
  p_period_id: PositiveId,
  p_display_name: z.string().trim().min(1, '기간 이름을 입력해주세요.').max(120),
  p_guild_season_id: PositiveId.nullable(),
  p_contribution_year_month: YearMonth.nullable(),
  p_starts_at: IsoDateTime,
  p_ends_at_exclusive: IsoDateTime,
  p_status: z.enum(['DRAFT', 'ACTIVE']),
}).superRefine((value, ctx) => {
  if (new Date(value.p_ends_at_exclusive).getTime() <= new Date(value.p_starts_at).getTime()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['p_ends_at_exclusive'], message: '종료 시각은 시작 시각 뒤여야 합니다.' });
  }
});
export type TeacherUpdateArcadeRankingPeriodInput = z.infer<typeof TeacherUpdateArcadeRankingPeriodSchema>;

export const TeacherEndArcadeRankingPeriodNowSchema = z.object({
  p_period_id: PositiveId,
});
export type TeacherEndArcadeRankingPeriodNowInput = z.infer<typeof TeacherEndArcadeRankingPeriodNowSchema>;

export const TeacherFinalizeArcadeMonthlySnapshotSchema = z.object({
  p_period_id: PositiveId,
});
export type TeacherFinalizeArcadeMonthlySnapshotInput = z.infer<typeof TeacherFinalizeArcadeMonthlySnapshotSchema>;

export const TeacherArcadeRunAuditSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
});
export type TeacherArcadeRunAuditInput = z.infer<typeof TeacherArcadeRunAuditSchema>;

export const TeacherInvalidateArcadeRunSchema = z.object({
  p_run_id: PositiveId,
  p_reason: z.string().trim().min(2, '무효화 사유는 2자 이상이어야 합니다.').max(300),
  p_idempotency_key: z.string().uuid('요청 식별값 형식이 올바르지 않습니다.'),
});
export type TeacherInvalidateArcadeRunInput = z.infer<typeof TeacherInvalidateArcadeRunSchema>;

export const TeacherSetArcadePrereleaseTestAccessSchema = z.object({
  p_student_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
  p_enabled: z.boolean(),
});
export type TeacherSetArcadePrereleaseTestAccessInput = z.infer<typeof TeacherSetArcadePrereleaseTestAccessSchema>;

export const TeacherListArcadePrereleaseTestAccessSchema = z.object({
  p_game_code: ArcadeGameCodeSchema,
});
export type TeacherListArcadePrereleaseTestAccessInput = z.infer<typeof TeacherListArcadePrereleaseTestAccessSchema>;

export const TeacherArcadePrereleaseTestLeaderboardSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
});
export type TeacherArcadePrereleaseTestLeaderboardInput = z.infer<typeof TeacherArcadePrereleaseTestLeaderboardSchema>;

export const TeacherFreezeArcadeMonthlyPeriodSchema = z.object({
  p_period_id: PositiveId,
});
export type TeacherFreezeArcadeMonthlyPeriodInput = z.infer<typeof TeacherFreezeArcadeMonthlyPeriodSchema>;

export const TeacherArcadeVerificationOverviewSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
});
export type TeacherArcadeVerificationOverviewInput = z.infer<typeof TeacherArcadeVerificationOverviewSchema>;
// 공인 인증 1·2·3차 기록 조회 (업적 ARC-003 / ARC-010 / ARC-018 확인용, 읽기 전용)
export const TeacherArcadeVerificationHistorySchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
});
export type TeacherArcadeVerificationHistoryInput = z.infer<typeof TeacherArcadeVerificationHistorySchema>;
const VerificationHistoryAttemptSchema = z.object({
  attempt_id: PositiveId,
  issue_number: z.number().int(),
  opportunity_number: z.number().int(),
  run_id: z.number().int().nullable(),
  status: z.string(),
  consumed: z.boolean(),
  valid_run: z.boolean(),
  terminal_outcome: z.string().nullable(),
  official_score: z.number().nullable(),
  issued_at: z.string().nullable(),
  terminal_at: z.string().nullable(),
  meets_threshold: z.boolean(),
  beats_provisional: z.boolean(),
});
const VerificationHistorySessionSchema = z.object({
  session_id: PositiveId,
  status: z.string(),
  result_status: z.string().nullable(),
  is_decisive: z.boolean(),
  provisional_score: z.number().nullable(),
  verification_threshold: z.number().nullable(),
  threshold_percent: z.number().int(),
  max_attempts: z.number().int(),
  success_achieved: z.boolean(),
  activated_at: z.string().nullable(),
  ended_at: z.string().nullable(),
  best_verification_score: z.number().nullable(),
  first_success_opportunity: z.number().int().nullable(),
  arc003_first_try_success: z.boolean(),
  arc010_beat_provisional: z.boolean(),
  arc018_third_try_success: z.boolean(),
  attempts: z.array(VerificationHistoryAttemptSchema),
});
export const ArcadeVerificationHistoryResultSchema = z.object({
  period_id: PositiveId,
  period_name: z.string(),
  period_status: z.string(),
  game_code: z.string(),
  students: z.array(z.object({
    student_id: PositiveId,
    student_name: z.string(),
    brand_name: z.string().nullable(),
    decision_kind: z.string().nullable(),
    official_score: z.number().nullable(),
    ranking_eligible: z.boolean().nullable(),
    sessions: z.array(VerificationHistorySessionSchema),
  })),
});
export type ArcadeVerificationHistoryResult = z.infer<typeof ArcadeVerificationHistoryResultSchema>;

export const TeacherForceCloseArcadeGameVerificationSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
  p_reason: z.string().trim().min(2, '강제 종료 사유는 2자 이상이어야 합니다.').max(500),
});
export type TeacherForceCloseArcadeGameVerificationInput = z.infer<typeof TeacherForceCloseArcadeGameVerificationSchema>;

// Period-wide force finalize (preview + atomic execute). 2026-10-30.
export const TeacherArcadeForceFinalizePreviewSchema = z.object({ p_period_id: PositiveId }).strict();
export type TeacherArcadeForceFinalizePreviewInput = z.infer<typeof TeacherArcadeForceFinalizePreviewSchema>;
export const TeacherForceFinalizeArcadePeriodSchema = z.object({
  p_period_id: PositiveId,
  p_reason: z.string().trim().min(2, '확정 사유는 2자 이상이어야 합니다.').max(500, '확정 사유는 500자 이하여야 합니다.'),
  p_end_running_period: z.boolean(),
}).strict();
export type TeacherForceFinalizeArcadePeriodInput = z.infer<typeof TeacherForceFinalizeArcadePeriodSchema>;

export const TeacherStartArcadeVerificationSessionSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
  p_student_id: PositiveId,
});
export type TeacherStartArcadeVerificationSessionInput = z.infer<typeof TeacherStartArcadeVerificationSessionSchema>;

// 한 게임의 공인 도전을 공식 참여 학생 전원에게 한 번에 열기
export const TeacherStartAllArcadeVerificationSessionsSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
});
export type TeacherStartAllArcadeVerificationSessionsInput = z.infer<typeof TeacherStartAllArcadeVerificationSessionsSchema>;

export const TeacherEndArcadeVerificationSessionSchema = z.object({
  p_session_id: PositiveId,
});
export type TeacherEndArcadeVerificationSessionInput = z.infer<typeof TeacherEndArcadeVerificationSessionSchema>;

export const TeacherCancelArcadeVerificationRunSchema = z.object({
  p_run_id: PositiveId,
  p_reason: z.string().trim().min(2, '기술 취소 사유는 2자 이상이어야 합니다.').max(500),
});
export type TeacherCancelArcadeVerificationRunInput = z.infer<typeof TeacherCancelArcadeVerificationRunSchema>;

export const TeacherRestoreArcadeVerificationAttemptSchema = z.object({
  p_attempt_id: PositiveId,
  p_reason: z.string().trim().min(2, '복구 사유는 2자 이상이어야 합니다.').max(500),
});
export type TeacherRestoreArcadeVerificationAttemptInput = z.infer<typeof TeacherRestoreArcadeVerificationAttemptSchema>;

export const TeacherResetArcadeVerificationSessionSchema = z.object({
  p_session_id: PositiveId,
  p_reason: z.string().trim().min(2, '초기화 사유는 2자 이상이어야 합니다.').max(500),
});
export type TeacherResetArcadeVerificationSessionInput = z.infer<typeof TeacherResetArcadeVerificationSessionSchema>;

export const TeacherSetArcadeVerificationCorrectionSchema = z.object({
  p_period_id: PositiveId,
  p_game_code: ArcadeGameCodeSchema,
  p_student_id: PositiveId,
  p_source_run_id: PositiveId.nullable(),
  p_reason: z.string().trim().min(2, '보정 사유는 2자 이상이어야 합니다.').max(500),
});
export type TeacherSetArcadeVerificationCorrectionInput = z.infer<typeof TeacherSetArcadeVerificationCorrectionSchema>;

export const StudentArcadeVerificationStateSchema = z.object({
  p_game_code: ArcadeGameCodeSchema,
});
export type StudentArcadeVerificationStateInput = z.infer<typeof StudentArcadeVerificationStateSchema>;

export const StudentCreateArcadeVerificationRunSchema = z.object({
  p_session_id: PositiveId,
  p_idempotency_key: z.string().uuid('요청 식별값 형식이 올바르지 않습니다.'),
});
export type StudentCreateArcadeVerificationRunInput = z.infer<typeof StudentCreateArcadeVerificationRunSchema>;
