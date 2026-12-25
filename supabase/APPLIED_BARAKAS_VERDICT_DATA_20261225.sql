-- 이미 적용됨 (2026-12-25). 다시 실행하지 마세요. 기록용.
-- 바라카스(105) 2번 스킬: 근위기사의 맹세 → 종언의 선고 (데이터만 변경, 레이드 엔진 구현은 아직)
--
-- [변경 전]
--   skill_name/display_name: 근위기사의 맹세
--   params: {"bonus":0.15,"effect":"BARAKAS_OATH"}
--   range_spec: {"kind":"CLASS","note":"반 평균보다 공격력이 낮은 친구들에게 적용"}
--   description: (반 전체 효과) 무너진 제국의 근위기사는 아직 맹세를 잊지 않았습니다. 전투가 시작될 때, 최종 공격력이 반 평균보다 낮은 친구들의 공명력이 15% 증가합니다.

update character_raid_passives
set skill_name='종언의 선고', display_name='종언의 선고',
    params='{"effect":"BARAKAS_VERDICT","trigger":"DRAW","threshold":0.5,"class_bonus":0.10,"owner_bonus":0.20}'::jsonb,
    range_spec='{"kind":"CLASS","note":"검을 뽑은 순간부터 끝까지 · 반 친구 모두 +10% · 바라카스의 모험가는 +20% 더"}'::jsonb,
    description='(반 전체 효과) 무너진 제국의 마지막 근위기사가 검을 뽑는 순간, 종언이 선고됩니다. 보스 체력이 처음으로 50% 아래로 떨어진 때부터 전투가 끝날 때까지, 반 친구 모두가 보스에게 주는 피해가 10% 증가합니다. 바라카스를 가진 모험가는 보스에게 주는 피해가 20% 더 증가합니다.',
    updated_at=now()
where character_id=105 and slot_no=2;
