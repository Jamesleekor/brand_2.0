-- B.R.A.N.D 2.0 — 레이드 중계 화면 로비 (2026-12-11)
-- 로비가 열려 있고 아직 전투가 시작되지 않았을 때, 중계 화면에 보스 대신 「모험가 집결」 로비를 보여 주기 위한 읽기 전용 함수.
-- 학생 로비와 같은 기준(최근 15초 안에 로비 화면을 본 학생 = 입장)으로 명단을 돌려준다. 쓰기는 하지 않는다.

CREATE OR REPLACE FUNCTION public.teacher_get_raid_broadcast_lobby(p_raid_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  v_classroom_id integer;
  v_result jsonb;
BEGIN
  v_classroom_id := public.raid_teacher_require_raid(p_raid_id);

  SELECT jsonb_build_object(
    'server_now', clock_timestamp(),
    'raid', jsonb_build_object('id', r.id, 'title', r.title, 'boss_name', r.boss_name, 'status', r.status, 'lobby_open_at', r.lobby_open_at),
    'roster', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'student_id', s.id,
               'name', s.name,
               'brand_name', s.brand_name,
               'character_image_url', COALESCE(c.avatar_image_url, c.card_image_url, c.full_image_url, c.resource_url),
               'guild_id', g.id,
               'guild_name', g.name,
               'guild_logo_url', g.logo_url,
               'present', COALESCE(p.last_seen_at >= now() - interval '15 seconds', false),
               'joined_at', p.joined_at)
             ORDER BY COALESCE(g.name::text, 'ㅎ'), s.id)
        FROM public.students s
        LEFT JOIN public.student_character_profiles sp ON sp.student_id = s.id
        LEFT JOIN public.characters c ON c.id = sp.equipped_character_id
        LEFT JOIN public.guild_members gm ON gm.student_id = s.id AND gm.left_at IS NULL
        LEFT JOIN public.guilds g ON g.id = gm.guild_id
        LEFT JOIN public.raid_lobby_presence p ON p.raid_id = r.id AND p.student_id = s.id
       WHERE s.classroom_id = r.classroom_id
         AND s.transferred_at IS NULL
         AND s.role::text = 'STUDENT'
         AND (r.include_test_accounts OR NOT s.is_test_account)
    ), '[]'::jsonb),
    'messages', COALESCE((
      SELECT jsonb_agg(m ORDER BY m.created_at)
        FROM (
          SELECT lm.id, lm.student_id, COALESCE(NULLIF(s.brand_name::text, ''), s.name::text) AS student_name, lm.message, lm.created_at
            FROM public.raid_lobby_messages lm
            JOIN public.students s ON s.id = lm.student_id
           WHERE lm.raid_id = r.id AND lm.is_deleted = false
           ORDER BY lm.created_at DESC, lm.id DESC
           LIMIT 8
        ) m
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM public.raids r
  WHERE r.id = p_raid_id AND r.classroom_id = v_classroom_id;

  IF v_result IS NULL THEN
    RAISE EXCEPTION 'Raid not found' USING ERRCODE = 'P0202';
  END IF;
  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.teacher_get_raid_broadcast_lobby(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_get_raid_broadcast_lobby(bigint) TO authenticated;
