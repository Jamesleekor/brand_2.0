-- RAID_SQUAD_BENCH_BONUS_20261212
-- 보유 보너스(출전하지 않은 편린 1명당 보너스) 상향: 1명당 +1% / 최대 +30%  →  1명당 +1.5% / 최대 +60%
-- 목적: 편린 60~65개 학생이 2번 스쿼드까지 제대로 편성하면 예전(보유 편린 전체 합산)보다 확실히 강해지도록.
--   (실제 학생 데이터, 보스 속성 6종 평균: 61~65개 보유 + 2개 스쿼드 → 예전 대비 +14% ~ +28%)

insert into brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5, captured_at)
select 'RAID_SQUAD_BENCH_BONUS_20261212:before', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid)), now()
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('raid_squad_v1_rules', 'teacher_set_raid_squad_rules');

create or replace function public.raid_squad_v1_rules(p_metadata jsonb)
returns jsonb
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case
    when coalesce(p_metadata->'squad_rules'->>'version','') = 'SQUAD_V1' then
      jsonb_build_object(
        'enabled', true,
        'version', 'SQUAD_V1',
        'coef_scale', coalesce(nullif(p_metadata->'squad_rules'->>'coef_scale','')::numeric, 2.0),
        'adv_scale', coalesce(nullif(p_metadata->'squad_rules'->>'adv_scale','')::numeric, 3.0),
        'disadv_scale', coalesce(nullif(p_metadata->'squad_rules'->>'disadv_scale','')::numeric, 1.5),
        'bench_bonus_per', coalesce(nullif(p_metadata->'squad_rules'->>'bench_bonus_per','')::numeric, 0.015),
        'bench_bonus_cap', coalesce(nullif(p_metadata->'squad_rules'->>'bench_bonus_cap','')::numeric, 0.60))
    else jsonb_build_object('enabled', false)
  end;
$function$;

create or replace function public.teacher_set_raid_squad_rules(p_raid_id bigint, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare v_raid public.raids%rowtype;
begin
  select * into v_raid from public.raids where id = p_raid_id for update;
  if not found then raise exception 'Raid not found' using errcode = 'P0202'; end if;
  perform public.raid_teacher_require_classroom(v_raid.classroom_id);
  if v_raid.status not in ('DRAFT','LOBBY_OPEN') then
    raise exception '시작한 레이드는 스쿼드 규칙을 바꿀 수 없습니다.' using errcode = 'P0215';
  end if;
  update public.raids
     set metadata = case when p_enabled
           then coalesce(metadata,'{}'::jsonb) || jsonb_build_object('squad_rules', jsonb_build_object(
                  'version','SQUAD_V1','coef_scale',2.0,'adv_scale',3.0,'disadv_scale',1.5,
                  'bench_bonus_per',0.015,'bench_bonus_cap',0.60,'set_at',now()))
           else coalesce(metadata,'{}'::jsonb) - 'squad_rules' end,
         updated_at = now()
   where id = p_raid_id;
  return public.raid_squad_v1_rules((select metadata from public.raids where id = p_raid_id));
end;
$function$;

-- 아직 시작하지 않은 레이드 중 스쿼드 규칙이 켜진 것은 새 값으로
update public.raids
   set metadata = jsonb_set(jsonb_set(metadata, '{squad_rules,bench_bonus_per}', '0.015'::jsonb), '{squad_rules,bench_bonus_cap}', '0.60'::jsonb),
       updated_at = now()
 where status in ('DRAFT','LOBBY_OPEN')
   and metadata->'squad_rules'->>'version' = 'SQUAD_V1';
