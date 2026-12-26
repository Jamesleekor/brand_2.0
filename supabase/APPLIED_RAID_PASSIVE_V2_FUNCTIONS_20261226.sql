-- [기록용] Claude가 서버(Supabase)에 직접 적용하는 내용입니다. 다시 실행하지 마세요.
-- RAID_PASSIVE_V2_20261226 (1/2) 새 패시브 계산: 저장 칸 + 계산 함수
alter table public.raid_participants add column if not exists passive_state jsonb not null default '{}'::jsonb;
alter table public.character_raid_passives add column if not exists pvp_description text;
comment on column public.character_raid_passives.pvp_description is 'PVP 설명. 비어 있으면 PVE와 같음';

-- 상성 배율: 백모롱 약점 기록(유리한 상성 보너스 1.5배) · 지오 덧칠(불 속성은 어떤 보스에게도 상성 보너스의 절반)
create or replace function public.raid_squad_v1_char_bp_mod(p_character_id bigint, p_boss text, p_adv numeric, p_disadv numeric, p_record numeric, p_paint numeric)
 returns integer language plpgsql stable set search_path to 'public','pg_temp' as $f$
declare v_e jsonb; v_g numeric; v_m numeric; v_bp numeric;
begin
  if p_boss is null then return 10000; end if;
  begin
    v_e := public.raid_element_v1_from_character(p_character_id, p_boss);
    v_g := coalesce((v_e->>'grade_bonus_bp')::numeric, 0);
    v_m := coalesce((v_e->>'matchup_bonus_bp')::numeric, 0);
    v_bp := 10000 + v_g + case when v_m > 0 then v_m * p_adv * (1 + coalesce(p_record,0)) else v_m * p_disadv end;
    if coalesce(p_paint,0) > 0 and exists (select 1 from public.character_element_profiles ep where ep.character_id = p_character_id and ep.primary_element = 'FIRE') then
      v_e := public.raid_element_v1_from_character(p_character_id, 'WIND');
      v_bp := greatest(v_bp, 10000 + v_g + greatest(0, coalesce((v_e->>'matchup_bonus_bp')::numeric, 0)) * p_adv * p_paint);
    end if;
  exception when others then
    return 10000;
  end;
  return greatest(0, round(v_bp))::integer;
end;
$f$;
revoke all on function public.raid_squad_v1_char_bp_mod(bigint,text,numeric,numeric,numeric,numeric) from public, anon, authenticated;

create function pg_temp.r1(s text, a text, b text) returns text language plpgsql as $f$
begin
  if (length(s) - length(replace(s, a, ''))) / length(a) <> 1 then
    raise exception 'anchor % times: %', (length(s) - length(replace(s, a, ''))) / length(a), left(a, 120);
  end if;
  return replace(s, a, b);
end; $f$;

do $mig$
declare d text;
begin
  ---------------------------------------------------------------- 1) 편성 계산: 백모롱·지오
  d := pg_get_functiondef('public.raid_squad_v1_compute(integer,text,jsonb)'::regprocedure);
  d := pg_temp.r1(d, '  v_count integer;
begin', '  v_count integer;
  v_record numeric := 0; v_paint numeric := 0; /*PASSIVE_V2:element_mod_20261226*/
begin');
  d := pg_temp.r1(d, '  for v_i in 0 .. jsonb_array_length(v_squads) - 1 loop', '  /*PASSIVE_V2:element_mod_20261226*/ -- 내 스쿼드 어디에든 있으면 내 모든 스쿼드에 적용
  select coalesce(max((cp.params->>''bonus'')::numeric) filter (where cp.params->>''effect'' = ''WEAK_RECORD''), 0),
         coalesce(max((cp.params->>''ratio'')::numeric) filter (where cp.params->>''effect'' = ''FIRE_PAINT''), 0)
    into v_record, v_paint
  from public.character_raid_passives cp where cp.character_id = any(v_used) and cp.params->>''effect'' in (''WEAK_RECORD'',''FIRE_PAINT'');
  for v_i in 0 .. jsonb_array_length(v_squads) - 1 loop');
  d := pg_temp.r1(d, '    select coalesce(sum((m->>''effective_power'')::numeric),0),
           coalesce(jsonb_agg(m order by', '    /*PASSIVE_V2:element_mod_20261226*/
    if p_boss is not null and (v_record > 0 or v_paint > 0) then
      select coalesce(jsonb_agg(case when x.bp > (mm->>''element_bp'')::integer then mm || jsonb_build_object(
               ''element_bp'', x.bp,
               ''effective_power'', round(coalesce((mm->>''raid_power'')::numeric,0) * x.bp / 10000.0, 2),
               ''element_bp_base'', coalesce(mm->''element_bp_base'', mm->''element_bp'')) else mm end), ''[]''::jsonb)
        into v_members
      from jsonb_array_elements(v_members) mm
      cross join lateral (select public.raid_squad_v1_char_bp_mod((mm->>''character_id'')::bigint, p_boss,
                           (v_rules->>''adv_scale'')::numeric, (v_rules->>''disadv_scale'')::numeric, v_record, v_paint) bp) x;
    end if;

    select coalesce(sum((m->>''effective_power'')::numeric),0),
           coalesce(jsonb_agg(m order by');
  execute d;

  ---------------------------------------------------------------- 2) 프로필
  d := pg_get_functiondef('public.raid_passive_v1_profile(jsonb)'::regprocedure);
  d := pg_temp.r1(d, '    WHERE cp.params->>''effect'' = ''NARTAS_GREED'') INTO v_greed;', '    WHERE cp.params->>''effect'' = ''NARTAS_GREED'') INTO v_greed;
  /*PASSIVE_V2:profile_20261226*/ -- 종언의 재회: 라피네아와 바라카스가 같은 스쿼드
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_effect->''squads'') sq
     WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(sq->''members'',''[]''::jsonb)) a JOIN public.character_raid_passives cp ON cp.character_id = (a->>''character_id'')::bigint WHERE cp.params->>''effect'' = ''RAFINEA_UNSEAL'')
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(sq->''members'',''[]''::jsonb)) a JOIN public.character_raid_passives cp ON cp.character_id = (a->>''character_id'')::bigint WHERE cp.params->>''effect'' = ''BARAKAS_DRAW'')) INTO v_reunion;');
  d := pg_temp.r1(d, '  v_greed     boolean;', '  v_greed     boolean;
  v_reunion   boolean; /*PASSIVE_V2:profile_20261226*/
  v_x         record;');
  -- 버프: 유리(합 맞추기) · 운현(세 갈래 천기 가운데/뒷줄)
  d := pg_temp.r1(d, '       OR (s.code = ''B5'' AND s.r = 3 AND t.r = 1)
', '       OR (s.code = ''B5'' AND s.r = 3 AND t.r = 1)
    UNION ALL /*PASSIVE_V2:profile_20261226*/ -- 유리: 붙어 있는 동료 수만큼, 붙어 있는 동료 모두를 강화
    SELECT t.squad, t.slot, t.p, COALESCE((s.params->>''per_ally'')::numeric, 0.06)
             * (SELECT count(*) FROM m o WHERE o.squad = s.squad AND abs(o.r - s.r) + abs(o.c - s.c) = 1)
             * COALESCE((SELECT bm.mult FROM bm WHERE bm.squad = s.squad AND bm.gslot = s.slot AND bm.tslot = t.slot), 1)
      FROM s JOIN m t ON t.squad = s.squad AND abs(t.r - s.r) + abs(t.c - s.c) = 1
     WHERE s.params->>''effect'' = ''SYNC_ADJ''
    UNION ALL -- 운현: 가운데 줄이면 같은 줄 동료, 뒷줄이면 앞줄 동료
    SELECT t.squad, t.slot, t.p, (CASE WHEN s.r = 2 THEN COALESCE((s.params->>''mid'')::numeric, 0.25) ELSE COALESCE((s.params->>''back'')::numeric, 0.18) END)
             * COALESCE((SELECT bm.mult FROM bm WHERE bm.squad = s.squad AND bm.gslot = s.slot AND bm.tslot = t.slot), 1)
      FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot
     WHERE s.params->>''effect'' = ''THREE_STARS'' AND ((s.r = 2 AND t.r = 2) OR (s.r = 3 AND t.r = 1))
');
  -- 자기 강화: 바르칸 · 유스티나 · 드레이븐(레티시아와 함께)
  d := pg_temp.r1(d, '      WHEN s.code = ''M2'' THEN s.p * s.v * (', '      WHEN s.params->>''effect'' = ''ONE_ALLY'' THEN /*PASSIVE_V2:profile_20261226*/
        CASE WHEN (SELECT count(*) FROM m o WHERE o.squad = s.squad AND abs(o.r - s.r) + abs(o.c - s.c) = 1) = 1 THEN s.p * s.v ELSE 0 END
      WHEN s.params->>''effect'' = ''FOUR_ELEMENTS'' THEN
        CASE WHEN (SELECT count(DISTINCT o.pe) FROM m o WHERE o.squad = s.squad) >= COALESCE((s.params->>''need'')::int, 4) THEN s.p * s.v ELSE 0 END
      WHEN s.params->>''effect'' = ''CHAIR_ORDER'' THEN
        CASE WHEN EXISTS (SELECT 1 FROM m o WHERE o.squad = s.squad AND o.cid = (s.params->>''bond_cid'')::bigint) THEN s.p * s.v ELSE 0 END
      WHEN s.code = ''M2'' THEN s.p * s.v * (');
  d := pg_temp.r1(d, 'COALESCE((SELECT sum(pb * v) FROM s WHERE code = ''M7''), 0)                        AS enrage,',
    'COALESCE((SELECT sum(pb * v) FROM s WHERE code = ''M7''), 0)
      + COALESCE((SELECT sum(s.p * s.v) FROM s WHERE s.params->>''effect'' = ''CHAIR_ORDER''
                   AND NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = s.squad AND o.cid = (s.params->>''bond_cid'')::bigint)), 0) AS enrage, /*PASSIVE_V2:profile_20261226*/');
  -- 북소리: 렌은 비트 스트리트 동료 수만큼 길어짐
  d := pg_temp.r1(d, 'AND bm.tslot = t.slot WHERE x.code = ''B2''), 0) AS drum,', 'AND bm.tslot = t.slot WHERE x.code = ''B2'' AND x.params->>''bond_cids'' IS NULL), 0) AS drum,');
  d := pg_temp.r1(d, 'COALESCE((SELECT sum(COALESCE((params->>''crit_bp'')::int, 300)) FROM s WHERE code = ''S3''), 0)                    AS crit_bp,',
    'COALESCE((SELECT sum(COALESCE((params->>''crit_bp'')::int, 300)) FROM s WHERE code = ''S3''), 0)
      + COALESCE((SELECT sum(COALESCE((params->>''front_crit_bp'')::int, 600)) FROM s WHERE params->>''effect'' = ''THREE_STARS'' AND r = 1), 0) AS crit_bp, /*PASSIVE_V2:profile_20261226*/');
  -- 디버퍼: 균열 표식·낙인·약점 폭로는 이제 나의 스쿼드에만 (회복 봉인·균열 가속은 반 전체 그대로)
  d := pg_temp.r1(d, 'FROM s WHERE code IN (''D1'',''D2'',''D3'',''D4'',''D5'',''G1''', 'FROM s WHERE code IN (''D3'',''D4'',''G1''');
  d := pg_temp.r1(d, 'WHERE params->>''effect'' = ''BARAKAS_VERDICT'') c), ''[]''::jsonb) AS cls,', 'WHERE params->>''effect'' = ''BARAKAS_VERDICT''
       UNION ALL SELECT ''REUNION'', 1 WHERE v_reunion) c), ''[]''::jsonb) AS cls,
    COALESCE((SELECT jsonb_object_agg(z.k, z.v) FROM (
       SELECT CASE WHEN code = ''D2'' THEN ''D2:'' || (params->>''element'') ELSE code END k, max(v) v
         FROM s WHERE code IN (''D1'',''D2'',''D5'') GROUP BY 1) z), ''{}''::jsonb) AS own, /*PASSIVE_V2:profile_20261226*/
    COALESCE((SELECT jsonb_agg(jsonb_build_object(''amt'', round(z.a * v_k, 2), ''len'', z.len)) FROM (
       SELECT (SELECT sum(x.v * t.p * bm.mult) FROM m t JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE t.squad = x.squad) a,
              8 + COALESCE((x.params->>''extend_s'')::numeric, 4) * (SELECT count(*) FROM m o WHERE o.squad = x.squad AND x.params->''bond_cids'' @> to_jsonb(o.cid)) len
         FROM s x WHERE x.code = ''B2'' AND x.params->>''bond_cids'' IS NOT NULL) z), ''[]''::jsonb) AS drum_ex,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(''step'', z.step, ''rows'', z.rw)) FROM (
       SELECT COALESCE((x.params->>''step_s'')::numeric, 10) step,
              (SELECT jsonb_agg(round(COALESCE((SELECT sum(x.v * t.p * bm.mult) FROM m t JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot
                                                 WHERE t.squad = x.squad AND t.r = g.r), 0) * v_k, 2) ORDER BY g.r) FROM generate_series(1, 3) g(r)) rw
         FROM s x WHERE x.params->>''effect'' = ''OPEN_DOOR'') z), ''[]''::jsonb) AS door,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(''every'', (params->>''every'')::int, ''amt'', round(p * (params->>''mult'')::numeric * v_k, 2), ''key'', params->>''effect''))
                FROM s WHERE params->>''effect'' IN (''COUNT_STRIKE'',''PEARL_THROW'')), ''[]''::jsonb) AS bursts,
    COALESCE((SELECT sum(p * v) FROM s WHERE params->>''effect'' = ''BLOOD_FLOWER''), 0) AS flow,
    COALESCE((SELECT sum(p * v) FROM s WHERE params->>''effect'' = ''GAP_STRIKE''), 0) AS win,
    COALESCE((SELECT sum(p * v) FROM s WHERE params->>''effect'' = ''PATTERN_READ''), 0) AS patt,
    COALESCE((SELECT sum(p * v) FROM s WHERE params->>''effect'' = ''POWER_STEAL''), 0) AS steal,
    COALESCE((SELECT sum(p * v) FROM s WHERE params->>''effect'' = ''ONE_SHOT''), 0) AS once,
    COALESCE((SELECT max((params->>''pity_bp'')::int) FROM s WHERE params->>''effect'' = ''CAREFUL_CHECK''), 0) AS pity_bp,
    COALESCE((SELECT max(v) FROM s WHERE params->>''effect'' = ''FLAW_FIND''), 0) AS vstk,
    COALESCE((SELECT max(v) FROM s WHERE params->>''effect'' = ''JUDGEMENT''), 0) * COALESCE((SELECT sum(p) FROM m WHERE pe = ''LIGHT''), 0) AS judge,
    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.params->>''effect'' = ''BASKET''), 0) AS bask,
    COALESCE((SELECT sum(p * COALESCE((params->>''before'')::numeric, -0.5)) FROM s WHERE params->>''effect'' = ''FIRST_NOTE''), 0) AS note0,
    COALESCE((SELECT sum(p * v) FROM s WHERE params->>''effect'' = ''FIRST_NOTE''), 0) AS note1,');
  d := pg_temp.r1(d, '    ''chars'', v_r.chars);', '    ''chars'', v_r.chars,
    /*PASSIVE_V2:profile_20261226*/
    ''own'', v_r.own, ''drum_ex'', v_r.drum_ex, ''door'', v_r.door, ''bursts'', v_r.bursts,
    ''flow'', round(v_r.flow * v_k, 2), ''win'', round(v_r.win * v_k, 2), ''patt'', round(v_r.patt * v_k, 2),
    ''steal'', round(v_r.steal * v_k, 2), ''once'', round(v_r.once * v_k, 2), ''pity_bp'', v_r.pity_bp, ''vstk'', v_r.vstk,
    ''judge'', round(v_r.judge * v_k, 2), ''bask'', round(v_r.bask * v_k, 2),
    ''note0'', round(v_r.note0 * v_k, 2), ''note1'', round(v_r.note1 * v_k, 2), ''reunion'', v_reunion,
    ''v2'', v_r.drum_ex <> ''[]''::jsonb OR v_r.door <> ''[]''::jsonb OR v_r.win <> 0 OR v_r.patt <> 0 OR v_r.steal <> 0 OR v_r.vstk <> 0 OR v_r.judge <> 0 OR v_r.bask <> 0 OR v_r.note0 <> 0);');
  d := pg_temp.r1(d, '  v_x         record;', '');
  execute d;

  ---------------------------------------------------------------- 3) 공격 묶음 계산
  d := pg_get_functiondef('public.raid_passive_v1_batch(jsonb,jsonb,numeric,numeric,boolean,boolean,numeric)'::regprocedure);
  d := pg_temp.r1(d, '  v_verdict numeric := 0;
BEGIN', '  v_verdict numeric := 0;
  /*PASSIVE_V2:batch_20261226*/
  ov jsonb := CASE WHEN p_pv ? ''own'' THEN COALESCE(p_pv->''own'', ''{}''::jsonb) ELSE COALESCE(p_class->''v'', ''{}''::jsonb) END;
  cx jsonb := COALESCE(p_class->''ctx'', ''{}''::jsonb);
  v_reunion boolean := COALESCE((p_pv->>''reunion'')::boolean, false);
  v_shout numeric := 0;
BEGIN');
  d := pg_temp.r1(d, '  IF t >= 24 AND mod(t, 24) < 8 THEN v_add := v_add + COALESCE((p_pv->>''drum'')::numeric, 0); END IF;
  IF p_barrier_ratio IS NOT NULL AND p_barrier_ratio <= 0.50 THEN', '  IF t >= 24 AND mod(t, 24) < 8 THEN v_add := v_add + COALESCE((p_pv->>''drum'')::numeric, 0); END IF;
  /*PASSIVE_V2:batch_20261226*/
  IF COALESCE((p_pv->>''v2'')::boolean, false) THEN -- 새 효과가 하나라도 있는 모험가만 계산(서버 부담 줄이기)
  IF t >= 24 AND p_pv ? ''drum_ex'' THEN -- 렌: 동료 수만큼 길어지는 북소리
    v_add := v_add + COALESCE((SELECT sum((x->>''amt'')::numeric) FROM jsonb_array_elements(p_pv->''drum_ex'') x WHERE mod(t, 24) < (x->>''len'')::numeric), 0);
  END IF;
  IF p_pv ? ''door'' THEN -- 유이: 10초마다 앞줄 → 가운데 줄 → 뒷줄
    v_add := v_add + COALESCE((SELECT sum((x->''rows''->>(mod(floor(t / GREATEST(1, (x->>''step'')::numeric)), 3)::int))::numeric) FROM jsonb_array_elements(p_pv->''door'') x), 0);
  END IF;
  v_add := v_add + CASE WHEN t < 20 THEN COALESCE((p_pv->>''note0'')::numeric, 0) ELSE COALESCE((p_pv->>''note1'')::numeric, 0) END -- 엘레노아
    + COALESCE((p_pv->>''patt'')::numeric, 0) * LEAST(5, COALESCE((cx->>''pattern_ok'')::numeric, 0))                      -- 라피나
    + (COALESCE((p_pv->>''steal'')::numeric, 0) + COALESCE((p_pv->>''judge'')::numeric, 0)) * LEAST(10, COALESCE((cx->>''atk'')::numeric, 0)) -- 나르타스·해랑
    + COALESCE((p_pv->>''bask'')::numeric, 0) * LEAST(3, COALESCE((cx->>''groggy_ends'')::numeric, 0));                    -- 메리벨
  IF COALESCE((cx->>''since_atk'')::numeric, 999) < 3 THEN v_add := v_add + COALESCE((p_pv->>''win'')::numeric, 0); END IF; -- 제피르
  v_vuln := COALESCE((p_pv->>''vstk'')::numeric, 0) * LEAST(8, floor(COALESCE((cx->>''taps'')::numeric, 0) / 60)); -- 네리아
  END IF;
  IF p_barrier_ratio IS NOT NULL AND p_barrier_ratio <= (CASE WHEN v_reunion THEN 0.60 ELSE 0.50 END) THEN');
  d := pg_temp.r1(d, 'v_e.value::numeric * COALESCE((cv->>(''D2:'' || v_e.key))::numeric, 0);', 'v_e.value::numeric * COALESCE((ov->>(''D2:'' || v_e.key))::numeric, 0);');
  d := pg_temp.r1(d, 'v_vuln := v_vuln + COALESCE((cv->>''D1'')::numeric, 0);', 'v_vuln := v_vuln + COALESCE((ov->>''D1'')::numeric, 0);');
  d := pg_temp.r1(d, 'IF p_groggy THEN v_vuln := v_vuln + COALESCE((cv->>''D5'')::numeric, 0); END IF;', 'IF p_groggy THEN v_vuln := v_vuln + COALESCE((ov->>''D5'')::numeric, 0); END IF;');
  d := pg_temp.r1(d, '  IF v_used ? ''DRAW'' THEN
    v_add := v_add + COALESCE((p_pv->>''draw'')::numeric, 0);
', '  IF v_used ? ''DRAW'' OR (v_reunion AND v_used ? ''DRAW6'') THEN v_add := v_add + COALESCE((p_pv->>''draw'')::numeric, 0); END IF; /*PASSIVE_V2:reunion*/
  IF COALESCE((cx->>''shout'')::boolean, false) THEN v_shout := 0.15; END IF; -- 우리 반 함성
  IF v_used ? ''DRAW'' THEN
');
  d := pg_temp.r1(d, '1 + v_vuln + v_charm + v_encore + v_verdict,', '1 + v_vuln + v_charm + v_encore + v_verdict + v_shout,');
  d := pg_temp.r1(d, '''drawn'', v_used ? ''DRAW'');', '''drawn'', v_used ? ''DRAW'' OR (v_reunion AND v_used ? ''DRAW6''),
    ''bursts'', COALESCE(p_pv->''bursts'', ''[]''::jsonb), ''once'', COALESCE((p_pv->>''once'')::numeric, 0), ''pity_bp'', COALESCE((p_pv->>''pity_bp'')::integer, 0));');
  execute d;

  ---------------------------------------------------------------- 4) 공격 처리
  d := pg_get_functiondef('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure);
  d := pg_temp.r1(d, '  /*CLASH_V1:vars*/ v_clash_ctx jsonb', '  /*PASSIVE_V2:vars_20261226*/ v_pv_ctx jsonb:=''{}''::jsonb; v_pv_bursts jsonb:=''[]''::jsonb; v_pv_burst numeric; v_pv_once numeric:=0; v_pv_pity_bp integer:=0; v_pv_pity integer:=0; v_pv_state jsonb; v_shout_n integer; v_shout_on boolean:=false;
  /*CLASH_V1:vars*/ v_clash_ctx jsonb');
  d := pg_temp.r1(d, '  -- 앙코르: 그로기가 끝난 지 몇 초 지났는지', '  /*PASSIVE_V2:reunion_20261226*/ -- 종언의 재회: 라피네아와 바라카스를 함께 둔 모험가는 60%부터
  IF v_combat.passive_class IS NOT NULL AND (v_combat.passive_class->''v'') ? ''REUNION''
     AND NOT (COALESCE(v_combat.passive_class->''used'',''{}''::jsonb) ? ''DRAW6'')
     AND v_raid.max_hp>0 AND v_raid.current_hp::numeric/v_raid.max_hp::numeric<0.6 THEN
    v_combat.passive_class:=jsonb_set(v_combat.passive_class,''{used}'',COALESCE(v_combat.passive_class->''used'',''{}''::jsonb)||jsonb_build_object(''DRAW6'',v_now),true);
    UPDATE public.raid_combat_states SET passive_class=v_combat.passive_class WHERE raid_id=p_raid_id;
  END IF;
  /*PASSIVE_V2:shout_20261226*/ -- 우리 반 함성: 우리 반 치명타 1,000회마다 10초 동안 보스가 받는 피해 +15%
  IF v_combat.passive_class IS NOT NULL THEN
    SELECT floor(COALESCE(sum(rp.crit_count),0)/1000.0)::integer INTO v_shout_n FROM public.raid_participants rp WHERE rp.raid_id=p_raid_id;
    IF v_shout_n>COALESCE((v_combat.passive_class->''used''->''SHOUT''->>''n'')::integer,0) THEN
      v_combat.passive_class:=jsonb_set(v_combat.passive_class,''{used}'',COALESCE(v_combat.passive_class->''used'',''{}''::jsonb)||jsonb_build_object(''SHOUT'',jsonb_build_object(''n'',v_shout_n,''until'',v_now+interval ''10 seconds'')),true);
      UPDATE public.raid_combat_states SET passive_class=v_combat.passive_class WHERE raid_id=p_raid_id;
      INSERT INTO public.raid_combat_events(raid_id,event_type,amount,payload) VALUES (p_raid_id,''CLASS_SHOUT'',v_shout_n,jsonb_build_object(''until'',v_now+interval ''10 seconds''));
    END IF;
    v_shout_on:=COALESCE((v_combat.passive_class->''used''->''SHOUT''->>''until'')::timestamptz>v_now,false);
  END IF;
  -- 앙코르: 그로기가 끝난 지 몇 초 지났는지');
  d := pg_temp.r1(d, '    v_pvb:=public.raid_passive_v1_batch(
      v_participant.snapshot_passive, CASE WHEN v_pv_since_ge IS NULL THEN v_combat.passive_class ELSE v_combat.passive_class||jsonb_build_object(''ctx'',jsonb_build_object(''since_groggy_end'',v_pv_since_ge)) END,',
'    /*PASSIVE_V2:ctx_20261226*/
    v_pv_ctx:=jsonb_strip_nulls(jsonb_build_object(''since_groggy_end'',v_pv_since_ge,''atk'',v_combat.boss_attack_seq,''taps'',v_participant.accepted_tap_count,''shout'',v_shout_on,
      ''since_atk'',CASE WHEN v_combat.last_boss_attack_at IS NOT NULL THEN extract(epoch from (v_now-v_combat.last_boss_attack_at)) END));
    IF COALESCE((v_participant.snapshot_passive->>''patt'')::numeric,0)>0 THEN
      v_pv_ctx:=v_pv_ctx||jsonb_build_object(''pattern_ok'',(SELECT count(*) FROM public.raid_pattern_runs pr WHERE pr.raid_id=p_raid_id AND pr.status=''SUCCESS''));
    END IF;
    IF COALESCE((v_participant.snapshot_passive->>''bask'')::numeric,0)>0 THEN
      v_pv_ctx:=v_pv_ctx||jsonb_build_object(''groggy_ends'',(SELECT count(*) FROM public.raid_combat_events e WHERE e.raid_id=p_raid_id AND e.event_type=''GROGGY_ENDED''));
    END IF;
    v_pvb:=public.raid_passive_v1_batch(
      v_participant.snapshot_passive, COALESCE(v_combat.passive_class,''{}''::jsonb)||jsonb_build_object(''ctx'',v_pv_ctx),');
  d := pg_temp.r1(d, '    v_heal_ratio:=v_heal_ratio*(1-(v_pvb->>''heal_cut'')::numeric);', '    /*PASSIVE_V2:setup_20261226*/
    v_pv_state:=COALESCE(v_participant.passive_state,''{}''::jsonb); v_pv_bursts:=COALESCE(v_pvb->''bursts'',''[]''::jsonb); v_pv_pity_bp:=COALESCE((v_pvb->>''pity_bp'')::integer,0);
    v_pv_pity:=CASE WHEN v_pv_pity_bp>0 THEN COALESCE((v_pv_state->>''pity'')::integer,0) ELSE 0 END;
    v_pv_once:=CASE WHEN COALESCE((v_pv_state->>''once'')::boolean,false) THEN 0 ELSE COALESCE((v_pvb->>''once'')::numeric,0) END;
    v_heal_ratio:=v_heal_ratio*(1-(v_pvb->>''heal_cut'')::numeric);');
  d := pg_temp.r1(d, 'floor(random()*10000)::integer<v_participant.snapshot_final_crit_bp+v_pv_critbp;', 'floor(random()*10000)::integer<v_participant.snapshot_final_crit_bp+v_pv_critbp+v_pv_pity*v_pv_pity_bp;
    /*PASSIVE_V2:pity_20261226*/ IF v_pv_pity_bp>0 THEN v_pv_pity:=CASE WHEN v_is_crit THEN 0 ELSE v_pv_pity+1 END; END IF;');
  d := pg_temp.r1(d, '    /*SPECIAL_V1:ward*/ IF v_special_ward>0', '    /*PASSIVE_V2:burst_20261226*/ -- 알렉·해루: 공격 횟수마다 / 릴리스: 보스 체력이 처음 30% 이하가 됐을 때 한 번
    IF v_pv THEN
      v_pv_burst:=0;
      IF jsonb_array_length(v_pv_bursts)>0 THEN
        SELECT COALESCE(sum((b->>''amt'')::numeric),0) INTO v_pv_burst FROM jsonb_array_elements(v_pv_bursts) b WHERE v_pv_tapno%GREATEST(1,(b->>''every'')::integer)=0;
      END IF;
      IF v_pv_once>0 AND v_raid.max_hp>0 AND v_hp_working::numeric/v_raid.max_hp::numeric<=0.30 THEN v_pv_burst:=v_pv_burst+v_pv_once; v_pv_once:=0; v_pv_state:=v_pv_state||jsonb_build_object(''once'',true); END IF;
      IF v_pv_burst>0 THEN v_damage:=v_damage+ROUND(v_pv_burst*v_pv_vuln)::bigint; END IF;
    END IF;
    /*SPECIAL_V1:ward*/ IF v_special_ward>0');
  d := pg_temp.r1(d, '         elysia_petals=CASE WHEN v_pv AND v_pv_bloom', '         passive_state=CASE WHEN v_pv THEN v_pv_state||CASE WHEN v_pv_pity_bp>0 THEN jsonb_build_object(''pity'',v_pv_pity) ELSE ''{}''::jsonb END ELSE passive_state END, /*PASSIVE_V2:state_20261226*/
         elysia_petals=CASE WHEN v_pv AND v_pv_bloom');
  d := pg_temp.r1(d, '    /*CLASH_V1:result*/ ''clash_triggered'',', '    /*PASSIVE_V2:shout_20261226*/ ''class_shout_until'',CASE WHEN v_shout_on THEN v_combat.passive_class->''used''->''SHOUT''->''until'' END,
    /*CLASH_V1:result*/ ''clash_triggered'',');
  execute d;

  ---------------------------------------------------------------- 5) 보스가 공격할 때: 연화의 꽃
  d := pg_get_functiondef('public.raid_passive_v1_after_boss_attack(bigint)'::regprocedure);
  d := pg_temp.r1(d, 'THEN COALESCE((rp.snapshot_passive->>''ember'')::numeric, 0) ELSE 0 END AS dmg', 'THEN COALESCE((rp.snapshot_passive->>''ember'')::numeric, 0) ELSE 0 END
               + COALESCE((rp.snapshot_passive->>''flow'')::numeric, 0) * LEAST(10, GREATEST(0, rp.crit_count - COALESCE((rp.passive_state->>''fc'')::bigint, 0))) /*PASSIVE_V2:flower_20261226*/ AS dmg');
  d := pg_temp.r1(d, 'THEN COALESCE((rp.snapshot_passive->>''ember'')::numeric, 0) ELSE 0 END) * v_scale)::bigint AS dmg', 'THEN COALESCE((rp.snapshot_passive->>''ember'')::numeric, 0) ELSE 0 END
                  + COALESCE((rp.snapshot_passive->>''flow'')::numeric, 0) * LEAST(10, GREATEST(0, rp.crit_count - COALESCE((rp.passive_state->>''fc'')::bigint, 0))) /*PASSIVE_V2:flower_20261226*/) * v_scale)::bigint AS dmg');
  d := pg_temp.r1(d, 'SET total_damage = rp.total_damage + d.dmg, updated_at = now()', 'SET total_damage = rp.total_damage + d.dmg, updated_at = now(),
           passive_state = CASE WHEN COALESCE((rp.snapshot_passive->>''flow'')::numeric, 0) > 0 THEN rp.passive_state || jsonb_build_object(''fc'', rp.crit_count) ELSE rp.passive_state END');
  execute d;

  ---------------------------------------------------------------- 6) 반 전체 효과 판: 디버퍼 셋은 뺌
  d := pg_get_functiondef('public.student_get_class_passive_board()'::regprocedure);
  d := pg_temp.r1(d, 'WHERE cp.skill_code IN (''D1'',''D2'',''D3'',''D4'',''D5'',''G1''', 'WHERE cp.skill_code IN (''D3'',''D4'',''G1''');
  execute d;

  ---------------------------------------------------------------- 7) 목록: PVP 설명 추가
  d := pg_get_functiondef('public.get_raid_passive_catalog()'::regprocedure);
  d := pg_temp.r1(d, '''description'', p.description,', '''description'', p.description, ''pvp_description'', CASE WHEN v_teacher THEN p.pvp_description END,');
  d := pg_temp.r1(d, '    ''characters'', v_chars,', '    ''pvp_visible'', v_teacher, /*PASSIVE_V2:pvp_20261226*/ -- 대결을 열 때 학생에게도 true (위의 pvp_description 도 함께)
    ''characters'', v_chars,');
  execute d;
  ---------------------------------------------------------------- 8) 허수아비 대회 계산
  d := pg_get_functiondef('public._scarecrow_contest_simulate(integer,jsonb,text,bigint,integer)'::regprocedure);
  d := pg_temp.r1(d, '  p double precision; per_tap double precision;', '  /*PASSIVE_V2:contest_20261226*/
  v_record numeric := 0; v_paint numeric := 0; own jsonb; c_v2 boolean; c_reunion boolean; c_note0 double precision; c_note1 double precision; c_steal double precision; c_win double precision;
  c_vstk double precision; c_flow double precision; c_once double precision; c_pity double precision; c_burst double precision; atk integer; q double precision; ex double precision; u integer; drawn6 boolean := false;
  p double precision; per_tap double precision;');
  d := pg_temp.r1(d, '  select jsonb_agg(jsonb_build_object(''slot'', x.slot', '  select coalesce(max((cp.params->>''bonus'')::numeric) filter (where cp.params->>''effect'' = ''WEAK_RECORD''), 0),
         coalesce(max((cp.params->>''ratio'')::numeric) filter (where cp.params->>''effect'' = ''FIRE_PAINT''), 0)
    into v_record, v_paint
  from jsonb_array_elements(p_slots) s join public.character_raid_passives cp on cp.character_id = (s->>''character_id'')::bigint;
  select jsonb_agg(jsonb_build_object(''slot'', x.slot');
  d := pg_temp.r1(d, 'public.raid_squad_v1_char_bp(c.id, p_element, (v_rules->>''adv_scale'')::numeric, (v_rules->>''disadv_scale'')::numeric) bp) b', 'case when v_record > 0 or v_paint > 0 then public.raid_squad_v1_char_bp_mod(c.id, p_element, (v_rules->>''adv_scale'')::numeric, (v_rules->>''disadv_scale'')::numeric, v_record, v_paint)
      else public.raid_squad_v1_char_bp(c.id, p_element, (v_rules->>''adv_scale'')::numeric, (v_rules->>''disadv_scale'')::numeric) end bp) b');
  d := pg_temp.r1(d, '  c_d1 := coalesce((cv->>''D1'')::double precision, 0);', '  own := coalesce(pv->''own'', cv); c_v2 := coalesce((pv->>''v2'')::boolean, false); c_reunion := coalesce((pv->>''reunion'')::boolean, false);
  c_note0 := coalesce((pv->>''note0'')::double precision, 0); c_note1 := coalesce((pv->>''note1'')::double precision, 0);
  c_steal := coalesce((pv->>''steal'')::double precision, 0) + coalesce((pv->>''judge'')::double precision, 0); c_win := coalesce((pv->>''win'')::double precision, 0);
  c_vstk := coalesce((pv->>''vstk'')::double precision, 0); c_flow := coalesce((pv->>''flow'')::double precision, 0); c_once := coalesce((pv->>''once'')::double precision, 0);
  c_pity := coalesce((pv->>''pity_bp'')::double precision, 0) / 10000;
  c_d1 := coalesce((own->>''D1'')::double precision, 0);');
  d := pg_temp.r1(d, 'coalesce((cv->>(''D2:'' || e.key))::double precision, 0)', 'coalesce((own->>(''D2:'' || e.key))::double precision, 0)');
  d := pg_temp.r1(d, '    if barrier <= 0.5 then v_add := v_add + c_raf; end if;', '    if barrier <= (case when c_reunion then 0.6 else 0.5 end) then v_add := v_add + c_raf; end if;');
  d := pg_temp.r1(d, '    v_vuln := case when t >= 20 and t % 20 < 6 then least(0.3, c_d1) else 0 end;', '    v_vuln := case when t >= 20 and t % 20 < 6 then c_d1 else 0 end;
    atk := t / 9; -- 허수아비는 9초마다 공격
    if c_v2 then
      v_add := v_add + case when t < 20 then c_note0 else c_note1 end + c_steal * least(10, atk) + case when atk > 0 and t % 9 < 3 then c_win else 0 end;
      if t >= 24 then v_add := v_add + coalesce((select sum((x->>''amt'')::double precision) from jsonb_array_elements(pv->''drum_ex'') x where t % 24 < (x->>''len'')::numeric), 0); end if;
      v_add := v_add + coalesce((select sum((x->''rows''->>(floor(t / greatest(1, (x->>''step'')::numeric))::int % 3))::double precision) from jsonb_array_elements(pv->''door'') x), 0);
      v_vuln := v_vuln + c_vstk * least(8, tap_no / 60);
    end if;
    v_vuln := least(0.3, v_vuln);');
  d := pg_temp.r1(d, '    if drawn then v_add := v_add + c_draw; v_vuln :=', '    if c_reunion and hp_ratio < 0.6 then drawn6 := true; end if;
    if drawn or drawn6 then v_add := v_add + c_draw; end if;
    if drawn then v_vuln :=');
  d := pg_temp.r1(d, '    p := least(1, (c_critbp + v_extra) / 10000);', '    p := least(1, (c_critbp + v_extra) / 10000);
    if c_pity > 0 then -- 리쥬: 치명타가 안 터질수록 확률이 오름(평균값)
      q := 1; ex := 0; for u in 0..399 loop ex := ex + q; q := q * (1 - least(1, p + c_pity * u)); exit when q < 1e-9; end loop; p := 1 / ex;
    end if;');
  d := pg_temp.r1(d, '    if t % 9 = 8 then', '    select coalesce(sum((tap_no / (x->>''every'')::int - (tap_no - p_taps) / (x->>''every'')::int) * (x->>''amt'')::double precision), 0) into c_burst from jsonb_array_elements(coalesce(pv->''bursts'', ''[]''::jsonb)) x;
    dealt := dealt + c_burst * (1 + v_vuln);
    if c_once > 0 and hp_ratio <= 0.3 then dealt := dealt + c_once * (1 + v_vuln); c_once := 0; end if;
    if t % 9 = 8 then dealt := dealt + c_flow * least(10, 9 * p_taps * p); end if; -- 연화
    if t % 9 = 8 then');
  execute d;
end $mig$;
