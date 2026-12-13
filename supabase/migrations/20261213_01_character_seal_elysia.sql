-- ============================================================================
-- B.R.A.N.D 2.0 — 봉인 편린 V1 + 엘리제아 편린 등록 (2026-12-13)
--
-- 결정 사항
--   · 엘리제아 편린은 특별 경매 상품으로 내놓는다. 레이드 전리품은 다른 보스와 같다.
--   · 공개는 선생님이 버튼으로 한다(편린 Master의 [봉인 풀기], 또는 Master 활성 켜기).
--   · 낙찰 후 지급은 선생님이 기존 [편린 지급] 기능으로 직접 한다.
--   · 공개 전 학생 화면: 편린 도감에 검은 실루엣 카드(??? · 봉인된 편린)만.
--     이름·이미지·속성·공명력·이야기는 서버가 학생에게 주지 않는다.
--
-- 이 파일이 하는 일
--   1) character_seals 테이블 (봉인 정보, RPC 전용)
--   2) 엘리제아 편린 (CHAR-094, Master 비활성 = 학생에게 안 보임)
--      속성 암 10 · 공명력 9,600 · 치명타율 +2.0%(200bp) · 원정 특기 NATURE(공개 전 DRAFT)
--   3) 속성 프로필 읽기 정책: 비활성 편린 속성은 교사만 읽기 (지금까지는 누구나 읽기)
--   4) 공개 처리: 봉인 편린의 Master 활성이 켜지는 순간 봉인 해제 기록 + 원정 프로필 활성
--      (편린 Master 수정 화면에서 켜도, [봉인 풀기] 버튼을 눌러도 똑같이 처리)
--   5) 학생용 실루엣 목록 RPC, 교사용 봉인 목록·공개 RPC
--
-- 삭제 없음. 기존 편린·레이드·경매 동작은 그대로.
-- ============================================================================

BEGIN;

-- 1. 봉인 테이블 ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.character_seals (
  character_id         bigint PRIMARY KEY REFERENCES public.characters(id) ON DELETE RESTRICT,
  silhouette_image_url text   NOT NULL,
  teaser_label         text   NOT NULL DEFAULT '봉인된 편린',
  teaser_hint          text,
  revealed_at          timestamptz,
  revealed_reason      text,
  revealed_by          uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.character_seals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.character_seals FROM anon, authenticated;

-- 2. 엘리제아 편린 ---------------------------------------------------------------
DO $$
DECLARE
  v_id bigint;
  v_img text := 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/character/CHAR-094-Elisea.webp';
BEGIN
  SELECT id INTO v_id FROM public.characters WHERE character_uid = 'CHAR-094';
  IF v_id IS NULL THEN
    INSERT INTO public.characters(
      character_uid, name, epithet, description, resource_kind, resource_url,
      full_image_url, card_image_url, showcase_image_url_2, showcase_image_url_3,
      is_active, sort_order, raid_power, raid_crit_bonus_bp, metadata)
    VALUES (
      'CHAR-094', '엘리제아', '천 개의 마음을 꺾은 장미',
      '붉은 달이 가장 높이 뜨는 밤에만 문이 열리는 장미 정원의 여왕. 귀왕 염라대왕과 천광성수 아우렐칸에게 「주문 각인」의 힘을 나누어 준 「더 높은 존재」다. '
      || '수많은 이들이 그녀의 매혹 앞에 마음을 빼앗겼고, 그렇게 꺾인 천 개의 마음은 장미 꽃잎이 되어 가시 왕관을 이루었다. '
      || '오랜 잠에서 깨어나 아우렐칸을 쓰러뜨린 모험가들에게 흥미를 느낀 그녀는 직접 초대장을 보내 장미 정원으로 불러들였다. '
      || '자신을 꺾어 낸 이들이라면, 잠시 곁에서 그 힘을 빌려 주어도 괜찮다며 미소 짓는다.',
      'IMAGE', v_img, v_img, v_img,
      'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/character/CHAR-094-Elisea-Prestige-1.webp',
      'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/character/CHAR-094-Elisea-Prestige-2.webp',
      false, 94, 9600, 200,
      jsonb_build_object('rarity', 5, 'sealed', true, 'acquisition', 'SPECIAL_AUCTION',
                         'registration_key', 'CHARACTER_SEAL_ELYSIA_20261213'))
    RETURNING id INTO v_id;
  END IF;

  INSERT INTO public.character_element_profiles(
    character_id, element_budget, primary_element, primary_points, secondary_element, secondary_points)
  VALUES (v_id, 10, 'DARK', 10, NULL, 0)
  ON CONFLICT (character_id) DO NOTHING;

  INSERT INTO public.character_expedition_profiles(
    character_id, specialty_code, fragment_restore_cost, profile_status, profile_version, metadata)
  VALUES (v_id, 'NATURE', NULL, 'DRAFT', 'EXPEDITION_PROFILE_V1_4',
          jsonb_build_object('character_uid', 'CHAR-094', 'restore_eligibility', 'EXCLUDED',
                             'seed_version', 'CHARACTER_SEAL_ELYSIA_20261213'))
  ON CONFLICT (character_id) DO NOTHING;

  INSERT INTO public.character_seals(character_id, silhouette_image_url, teaser_label, teaser_hint)
  VALUES (v_id, 'sealed/sealed-094.webp', '봉인된 편린', '봉인이 풀리는 날, 모습을 드러냅니다')
  ON CONFLICT (character_id) DO NOTHING;
END $$;

-- 3. 속성 프로필 읽기 정책: 비활성(미공개) 편린은 교사만 ------------------------------
DROP POLICY IF EXISTS character_element_profiles_select ON public.character_element_profiles;
CREATE POLICY character_element_profiles_select ON public.character_element_profiles
  FOR SELECT USING (
    public.is_teacher_or_admin()
    OR EXISTS (SELECT 1 FROM public.characters c
               WHERE c.id = character_element_profiles.character_id AND c.is_active = true)
  );

-- 4. 공개 처리 --------------------------------------------------------------------
--   봉인 편린의 Master 활성이 false → true 로 바뀌는 순간 봉인 해제.
CREATE OR REPLACE FUNCTION public._character_seal_on_activate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.is_active AND NOT coalesce(OLD.is_active, false) THEN
    UPDATE public.character_seals
       SET revealed_at = now(),
           revealed_reason = coalesce(revealed_reason, 'MASTER_ACTIVATE'),
           revealed_by = coalesce(revealed_by, auth.uid()),
           updated_at = now()
     WHERE character_id = NEW.id AND revealed_at IS NULL;
    IF FOUND THEN
      UPDATE public.character_expedition_profiles
         SET profile_status = 'ACTIVE', updated_at = now()
       WHERE character_id = NEW.id AND profile_status = 'DRAFT';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_character_seal_on_activate ON public.characters;
CREATE TRIGGER trg_character_seal_on_activate
  AFTER UPDATE OF is_active ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public._character_seal_on_activate();

-- [봉인 풀기] 버튼
CREATE OR REPLACE FUNCTION public.teacher_reveal_sealed_character(p_character_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_seal public.character_seals%ROWTYPE;
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RAISE EXCEPTION '교사만 봉인을 풀 수 있습니다.' USING ERRCODE='P0S90';
  END IF;
  SELECT * INTO v_seal FROM public.character_seals WHERE character_id = p_character_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '봉인 편린이 아닙니다.' USING ERRCODE='P0S91';
  END IF;
  IF v_seal.revealed_at IS NOT NULL THEN
    RETURN jsonb_build_object('character_id', p_character_id, 'revealed_now', false);
  END IF;
  UPDATE public.character_seals
     SET revealed_reason = 'TEACHER_BUTTON', revealed_by = auth.uid(), updated_at = now()
   WHERE character_id = p_character_id;
  UPDATE public.characters
     SET is_active = true,
         metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('sealed', false, 'revealed_at', now())
   WHERE id = p_character_id;
  -- 이미 Master 활성이었던 경우(트리거가 안 도는 경우)도 봉인 해제로 기록
  UPDATE public.character_seals
     SET revealed_at = coalesce(revealed_at, now()), updated_at = now()
   WHERE character_id = p_character_id;
  UPDATE public.character_expedition_profiles
     SET profile_status = 'ACTIVE', updated_at = now()
   WHERE character_id = p_character_id AND profile_status = 'DRAFT';
  RETURN jsonb_build_object('character_id', p_character_id, 'revealed_now', true);
END;
$function$;
REVOKE ALL ON FUNCTION public.teacher_reveal_sealed_character(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_reveal_sealed_character(bigint) TO authenticated;

-- 5. 목록 RPC ---------------------------------------------------------------------
--   학생용: 이름·편린 번호·이미지·속성·공명력은 내보내지 않는다.
CREATE OR REPLACE FUNCTION public.student_get_sealed_characters()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'seal_key', 'SEAL-' || x.rn,
           'silhouette_image_url', x.silhouette_image_url,
           'teaser_label', x.teaser_label,
           'teaser_hint', x.teaser_hint,
           'sort_order', x.sort_order) ORDER BY x.rn), '[]'::jsonb)
    FROM (
      SELECT s.silhouette_image_url, s.teaser_label, s.teaser_hint, c.sort_order,
             row_number() OVER (ORDER BY c.sort_order, c.id) AS rn
        FROM public.character_seals s
        JOIN public.characters c ON c.id = s.character_id
       WHERE s.revealed_at IS NULL
         AND c.is_active = false
         AND auth.uid() IS NOT NULL
    ) x;
$function$;
REVOKE ALL ON FUNCTION public.student_get_sealed_characters() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_get_sealed_characters() TO authenticated;

CREATE OR REPLACE FUNCTION public.teacher_get_sealed_characters()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RAISE EXCEPTION '교사만 볼 수 있습니다.' USING ERRCODE='P0S90';
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'character_id', c.id, 'character_uid', c.character_uid, 'name', c.name,
            'epithet', c.epithet, 'image_url', coalesce(c.card_image_url, c.full_image_url, c.resource_url),
            'is_active', c.is_active, 'revealed_at', s.revealed_at,
            'revealed_reason', s.revealed_reason)
            ORDER BY c.sort_order), '[]'::jsonb)
          FROM public.character_seals s JOIN public.characters c ON c.id = s.character_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.teacher_get_sealed_characters() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_get_sealed_characters() TO authenticated;

COMMIT;
