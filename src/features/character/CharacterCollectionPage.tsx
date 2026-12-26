import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';

import { PageHeader, LoadingSpinner, EmptyState, useRpcCall } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import {
  characterC2Rpc,
  type StudentCharacterCollectionRow,
} from '@/lib/rpc/character_c2_rpc';
import { StudentCharacterCollectionsPanel } from './StudentCharacterCollectionsPanel';
import ExpeditionChroniclePanel from './ExpeditionChroniclePanel';
import { characterS1Rpc, type StudentCharacterRecruitmentRow } from '@/lib/rpc/character_s1_rpc';
import { expeditionRpc } from '@/lib/rpc/expedition_rpc';
import { useWallet } from '@/hooks/useWallet';
import {
  getEquippedCharacterImageUrl,
  useMyEquippedCharacter,
  type EquippedCharacterIdentity,
} from '@/hooks/useEquippedCharacters';
import { resolveAssetUrl } from '@/lib/assets/asset_urls';
import { homePersonalizationRpc } from '@/lib/rpc/home_personalization_rpc';
import { cn } from '@/lib/utils/cn';
import { characterSealRpc, resolveSealImageUrl, type SealedCharacterTeaser } from '@/lib/rpc/character_seal_rpc';
import { EXPEDITION_ASSETS } from './expedition/expeditionAssets';
// CHARACTER_DETAIL_PASSIVE_20261216 — 편린 영입 창에 레이드 패시브 표시 (B안: 패시브 버튼 + 상세 한 칸)
import { ATTACK_TYPE_META, PASSIVE_ROLE_META, PassiveModeSwitch, PassiveRangeGrid, PvpDiffBadge, attackTypeOf, passiveText, useRaidPassiveCatalog, type PassiveMode } from '@/features/raid/squad/RaidPassiveView';

// =====================================================================
// B.R.A.N.D 2.0 — Character Collection C2 + C4-C + S1 + E1-A
// 학생 편린 도감 / 직접 영입 / 콜렉션 진행도 / 활성 버프 / 장착 / 편린 속성
// Primary viewport: 1366x768 Chromebook
// =====================================================================

type FilterKey = 'ALL' | 'OWNED' | 'UNOWNED' | 'ELIGIBLE';

type ElementCode = 'WATER' | 'FIRE' | 'WIND' | 'EARTH' | 'LIGHT' | 'DARK';
type ElementFilterKey = 'ALL' | ElementCode;
type TendencyKey = 'PURE' | 'EXTREME' | 'SPECIALIZED' | 'BALANCED';
type TendencyFilterKey = 'ALL' | TendencyKey;
type TierFilterKey = 'ALL' | '8' | '9' | '10';

type CharacterElementProfile = {
  character_id: number;
  element_budget: number;
  primary_element: ElementCode;
  primary_points: number;
  secondary_element: ElementCode | null;
  secondary_points: number;
};

type ExpeditionSpecialtyCode = 'RUINS' | 'NATURE' | 'SANCTUARY';

type CharacterExpeditionProfile = {
  character_id: number;
  specialty_code: ExpeditionSpecialtyCode;
  profile_status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
};

type CharacterProfileVisualOption = {
  no: 1 | 2 | 3;
  label: string;
  url: string | null;
  locked: boolean;
  luxury: boolean;
};

const EXPEDITION_SPECIALTY_META: Record<ExpeditionSpecialtyCode, { label: string; asset: string; className: string }> = {
  RUINS: {
    label: '유적',
    asset: EXPEDITION_ASSETS.specialty.RUINS,
    className: 'border-[#D6A56B]/45 bg-[#5A3A20]/55 text-[#FFD9A3]',
  },
  NATURE: {
    label: '자연',
    asset: EXPEDITION_ASSETS.specialty.NATURE,
    className: 'border-[#7DCE87]/45 bg-[#1E4A2B]/55 text-[#BDF5C5]',
  },
  SANCTUARY: {
    label: '성소',
    asset: EXPEDITION_ASSETS.specialty.SANCTUARY,
    className: 'border-[#CFA8FF]/45 bg-[#432664]/55 text-[#E8CFFF]',
  },
};

const FILTERS: Array<{ key: FilterKey; label: string; icon: string }> = [
  { key: 'ALL', label: '전체', icon: '✦' },
  { key: 'OWNED', label: '보유', icon: '✓' },
  { key: 'UNOWNED', label: '미보유', icon: '◇' },
  { key: 'ELIGIBLE', label: '영입 가능', icon: '★' },
];

type ElementVisualMeta = {
  label: string;
  icon: string;
  asset: string;
  barGradient: string;
  textColor: string;
  chipBackground: string;
  chipBorder: string;
  glow: string;
  textShadow: string;
  rare?: boolean;
};

const ELEMENT_META: Record<ElementCode, ElementVisualMeta> = {
  FIRE: {
    label: '화', icon: '🔥', asset: EXPEDITION_ASSETS.element.FIRE,
    barGradient: 'linear-gradient(90deg, #ff7a63 0%, #ef4444 48%, #b91c1c 100%)',
    textColor: '#FF9A88', chipBackground: 'rgba(94, 29, 24, 0.72)', chipBorder: 'rgba(255, 122, 99, 0.58)',
    glow: '0 0 8px rgba(239, 68, 68, 0.24)', textShadow: '0 0 8px rgba(255, 90, 72, 0.18)',
  },
  WATER: {
    label: '수', icon: '💧', asset: EXPEDITION_ASSETS.element.WATER,
    barGradient: 'linear-gradient(90deg, #67d4ff 0%, #3b82f6 52%, #1d4ed8 100%)',
    textColor: '#86D9FF', chipBackground: 'rgba(22, 52, 92, 0.74)', chipBorder: 'rgba(83, 181, 255, 0.60)',
    glow: '0 0 8px rgba(59, 130, 246, 0.24)', textShadow: '0 0 8px rgba(80, 180, 255, 0.20)',
  },
  EARTH: {
    label: '지', icon: '🪨', asset: EXPEDITION_ASSETS.element.EARTH,
    barGradient: 'linear-gradient(90deg, #c9905b 0%, #9a6438 52%, #6f4528 100%)',
    textColor: '#E5B982', chipBackground: 'rgba(74, 48, 30, 0.78)', chipBorder: 'rgba(201, 144, 91, 0.58)',
    glow: '0 0 8px rgba(154, 100, 56, 0.22)', textShadow: '0 0 8px rgba(201, 144, 91, 0.18)',
  },
  WIND: {
    label: '풍', icon: '💫', asset: EXPEDITION_ASSETS.element.WIND,
    barGradient: 'linear-gradient(90deg, #fff59d 0%, #facc15 48%, #eab308 100%)',
    textColor: '#FFF27A', chipBackground: 'rgba(84, 70, 15, 0.74)', chipBorder: 'rgba(250, 204, 21, 0.60)',
    glow: '0 0 8px rgba(250, 204, 21, 0.24)', textShadow: '0 0 8px rgba(255, 230, 80, 0.18)',
  },
  DARK: {
    label: '암', icon: '☾', asset: EXPEDITION_ASSETS.element.DARK,
    barGradient: 'linear-gradient(90deg, #2e1065 0%, #6d28d9 32%, #c084fc 50%, #7c3aed 68%, #24103f 100%)',
    textColor: '#D8B4FE', chipBackground: 'linear-gradient(135deg, rgba(49, 20, 85, 0.94), rgba(91, 33, 182, 0.52))', chipBorder: 'rgba(192, 132, 252, 0.78)',
    glow: '0 0 12px rgba(147, 51, 234, 0.42), inset 0 0 10px rgba(216, 180, 254, 0.08)',
    textShadow: '0 0 10px rgba(192, 132, 252, 0.58)', rare: true,
  },
  LIGHT: {
    label: '광', icon: '✦', asset: EXPEDITION_ASSETS.element.LIGHT,
    barGradient: 'linear-gradient(90deg, #b7791f 0%, #f6c453 24%, #fff3b0 48%, #ffffff 52%, #f6d365 68%, #c58b22 100%)',
    textColor: '#FFE58A', chipBackground: 'linear-gradient(135deg, rgba(103, 72, 14, 0.92), rgba(225, 174, 55, 0.38))', chipBorder: 'rgba(255, 226, 123, 0.84)',
    glow: '0 0 12px rgba(255, 211, 90, 0.48), inset 0 0 10px rgba(255, 255, 255, 0.12)',
    textShadow: '0 0 10px rgba(255, 229, 138, 0.62)', rare: true,
  },
};
const ELEMENT_FILTERS: Array<{ key: ElementFilterKey; label: string; asset?: string }> = [
  { key: 'ALL', label: '속성 전체' },
  { key: 'FIRE', label: '화', asset: EXPEDITION_ASSETS.element.FIRE },
  { key: 'WATER', label: '수', asset: EXPEDITION_ASSETS.element.WATER },
  { key: 'WIND', label: '풍', asset: EXPEDITION_ASSETS.element.WIND },
  { key: 'EARTH', label: '지', asset: EXPEDITION_ASSETS.element.EARTH },
  { key: 'LIGHT', label: '광', asset: EXPEDITION_ASSETS.element.LIGHT },
  { key: 'DARK', label: '암', asset: EXPEDITION_ASSETS.element.DARK },
];
const TENDENCY_FILTERS: Array<{ key: TendencyFilterKey; label: string }> = [
  { key: 'ALL', label: '성향 전체' },
  { key: 'PURE', label: '순수' },
  { key: 'EXTREME', label: '극특화' },
  { key: 'SPECIALIZED', label: '특화' },
  { key: 'BALANCED', label: '균형' },
];

const TIER_FILTERS: Array<{ key: TierFilterKey; label: string }> = [
  { key: 'ALL', label: '전체 체급' },
  { key: '8', label: '일반형' },
  { key: '9', label: '상급형' },
  { key: '10', label: '최고급형' },
];

type CharacterPageTab = 'LIBRARY' | 'COLLECTIONS' | 'EXPEDITION';

const PAGE_TABS: Array<{ key: CharacterPageTab; label: string; icon: string; description: string }> = [
  { key: 'LIBRARY', label: '편린 도감', icon: '✦', description: '편린 보유·직접 영입·장착' },
  { key: 'COLLECTIONS', label: '콜렉션', icon: '🧩', description: '조합 진행도·완성 효과·활성 버프' },
  { key: 'EXPEDITION', label: '원정 연대기', icon: '🧭', description: '이번 주 탐사·원정대 편성·흔적 기록' },
];

export default function CharacterCollectionPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<CharacterPageTab>(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'collections') return 'COLLECTIONS';
    if (requestedTab === 'expedition') return 'EXPEDITION';
    return 'LIBRARY';
  });

  const changeTab = (nextTab: CharacterPageTab) => {
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'LIBRARY') nextParams.delete('tab');
    else if (nextTab === 'COLLECTIONS') nextParams.set('tab', 'collections');
    else nextParams.set('tab', 'expedition');
    setSearchParams(nextParams, { replace: true });
  };
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [elementFilter, setElementFilter] = useState<ElementFilterKey>('ALL');
  const [tendencyFilter, setTendencyFilter] = useState<TendencyFilterKey>('ALL');
  const [tierFilter, setTierFilter] = useState<TierFilterKey>('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<StudentCharacterCollectionRow | null>(null);

  const collectionQuery = useCharacterCollection();
  const recruitmentQuery = useCharacterRecruitmentStore();
  const elementQuery = useCharacterElementProfiles();
  const expeditionProfileQuery = useCharacterExpeditionProfiles();
  const equippedCharacterQuery = useMyEquippedCharacter();
  const expeditionBoardQuery = useQuery({
    queryKey: ['expedition-board'],
    queryFn: async () => {
      const result = await expeditionRpc.board(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5_000,
    refetchOnWindowFocus: true,
  });
  const showExpeditionTab = expeditionBoardQuery.data?.enabled === true;
  // CHARACTER_SEAL_V1_20261213: 봉인 편린(획득식 전까지 실루엣만)
  const sealedQuery = useQuery<SealedCharacterTeaser[]>({
    queryKey: ['character-sealed-teasers'],
    queryFn: async () => {
      const result = await characterSealRpc.studentSealed(supabase);
      if (result.success === false) return [];
      return result.data ?? [];
    },
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
  const characters = collectionQuery.data ?? [];
  const recruitmentById = useMemo(
    () => new Map((recruitmentQuery.data ?? []).map((row) => [row.character_id, row])),
    [recruitmentQuery.data],
  );
  const elementById = useMemo(
    () => new Map((elementQuery.data ?? []).map((row) => [row.character_id, row])),
    [elementQuery.data],
  );
  const expeditionProfileById = useMemo(
    () => new Map((expeditionProfileQuery.data ?? []).map((row) => [row.character_id, row])),
    [expeditionProfileQuery.data],
  );

  const ownedCount = useMemo(
    () => characters.filter((character) => character.is_owned).length,
    [characters],
  );
  const eligibleCount = useMemo(
    () => characters.filter((character) => recruitmentById.get(character.character_id)?.can_self_recruit).length,
    [characters, recruitmentById],
  );
  const equipped = useMemo(
    () => characters.find((character) => character.is_equipped) ?? null,
    [characters],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('ko-KR');

    return characters.filter((character) => {
      if (filter === 'OWNED' && !character.is_owned) return false;
      if (filter === 'UNOWNED' && character.is_owned) return false;
      if (
        filter === 'ELIGIBLE' &&
        !recruitmentById.get(character.character_id)?.can_self_recruit
      ) return false;

      const profile = elementById.get(character.character_id) ?? null;
      if (elementFilter !== 'ALL') {
        if (!profile || !profileHasElement(profile, elementFilter)) return false;
      }
      if (tendencyFilter !== 'ALL') {
        if (!profile || getElementTendency(profile) !== tendencyFilter) return false;
      }
      if (tierFilter !== 'ALL') {
        if (!profile || String(profile.element_budget) !== tierFilter) return false;
      }

      if (!needle) return true;
      return [character.name, character.epithet, character.character_uid]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase('ko-KR').includes(needle));
    });
  }, [
    characters,
    elementById,
    elementFilter,
    filter,
    recruitmentById,
    search,
    tendencyFilter,
    tierFilter,
  ]);

  const characterById = useMemo(
    () => new Map(characters.map((character) => [character.character_id, character])),
    [characters],
  );

  const visibleSealed = (
    (filter === 'ALL' || filter === 'UNOWNED')
    && elementFilter === 'ALL'
    && tendencyFilter === 'ALL'
    && tierFilter === 'ALL'
    && !search.trim()
  ) ? (sealedQuery.data ?? []) : [];

  return (
    <>
      <PageHeader title="편린" emoji="✦" />

      <main className="px-4 pt-4 lg:px-5 lg:pt-5">
        <CharacterPageTabs tab={tab} onChange={changeTab} showExpedition={showExpeditionTab} />

        {tab === 'LIBRARY' ? (
          <>
            <CharacterLibrarySummary
              ownedCount={ownedCount}
              totalCount={characters.length}
              eligibleCount={eligibleCount}
              equipped={equipped}
              equippedImageUrl={getEquippedCharacterImageUrl(equippedCharacterQuery.character, 'card')}
              onEquippedClick={() => equipped && setSelected(equipped)}
            />

            {recruitmentQuery.isError && (
              <div className="mt-3 rounded-card-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-bold text-warning">
                영입 가격/경로 정보를 불러오지 못했습니다. 새로고침 후 다시 확인해주세요.
              </div>
            )}

            {elementQuery.isError && (
              <div className="mt-3 rounded-card-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-bold text-warning">
                편린 속성 정보를 불러오지 못했습니다. 속성 필터와 표시는 잠시 사용할 수 없습니다.
              </div>
            )}

            {expeditionProfileQuery.isError && (
              <div className="mt-3 rounded-card-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-bold text-warning">
                원정 특기 정보를 불러오지 못했습니다. 특기 표시는 잠시 사용할 수 없습니다.
              </div>
            )}

            <div className="mt-4 rounded-card-lg border border-line bg-bg-card/90 p-3 backdrop-blur-card lg:p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
                  {FILTERS.map((item) => (
                    <button
                      key={item.key}
                      onClick={() => setFilter(item.key)}
                      className={cn(
                        'flex flex-shrink-0 items-center gap-1.5 rounded-pill border px-3 py-2 text-xs font-black transition-all',
                        filter === item.key
                          ? 'border-brand-primary/50 bg-brand-primary/20 text-white shadow-brand-sm'
                          : 'border-line bg-bg-deep/70 text-text-secondary hover:border-brand-primary/40 hover:text-text-primary',
                      )}
                    >
                      <span className="text-[11px]">{item.icon}</span>
                      {item.label}
                    </button>
                  ))}
                </div>

                <label className="relative block w-full lg:w-[240px]">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-text-muted">⌕</span>
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="편린 이름 검색"
                    className="w-full rounded-pill border border-line bg-bg-deep/80 py-2 pl-9 pr-3 text-sm font-bold text-text-primary outline-none transition focus:border-brand-primary/60"
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                <ElementFilterGroup<ElementFilterKey>
                  items={ELEMENT_FILTERS}
                  value={elementFilter}
                  onChange={setElementFilter}
                />
                <ElementFilterGroup<TendencyFilterKey>
                  items={TENDENCY_FILTERS}
                  value={tendencyFilter}
                  onChange={setTendencyFilter}
                />
                <ElementFilterGroup<TierFilterKey>
                  items={TIER_FILTERS}
                  value={tierFilter}
                  onChange={setTierFilter}
                />
              </div>
            </div>

            {collectionQuery.isLoading ? (
              <div className="flex min-h-[320px] items-center justify-center">
                <LoadingSpinner size="lg" />
              </div>
            ) : collectionQuery.isError ? (
              <div className="mt-4 rounded-card-lg border border-danger/40 bg-danger-bg p-5 text-center">
                <div className="mb-2 text-3xl">⚠️</div>
                <p className="text-sm font-black text-text-primary">편린 정보를 불러오지 못했어요.</p>
                <p className="mt-1 text-xs text-text-secondary">잠시 뒤 다시 시도해주세요.</p>
                <button
                  onClick={() => void collectionQuery.refetch()}
                  className="mt-4 rounded-pill border border-danger/40 bg-bg-deep px-4 py-2 text-xs font-black text-text-primary"
                >
                  다시 불러오기
                </button>
              </div>
            ) : filtered.length === 0 && visibleSealed.length === 0 ? (
              <EmptyState
                emoji="✦"
                title="조건에 맞는 편린이 없어요"
                description={search ? '검색어나 필터를 바꿔보세요.' : '다른 필터를 선택해보세요.'}
              />
            ) : (
              <section className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5">
                {filtered.map((character) => (
                  <CharacterCard
                    key={character.character_id}
                    character={character}
                    recruitment={recruitmentById.get(character.character_id) ?? null}
                    elementProfile={elementById.get(character.character_id) ?? null}
                    expeditionProfile={expeditionProfileById.get(character.character_id) ?? null}
                    onClick={() => setSelected(character)}
                  />
                ))}
                {visibleSealed.map((sealed) => (
                  <SealedCharacterCard key={sealed.seal_key} sealed={sealed} />
                ))}
              </section>
            )}
          </>
        ) : tab === 'COLLECTIONS' ? (
          <StudentCharacterCollectionsPanel
            characterById={characterById}
            onCharacterClick={(characterId) => {
              const character = characterById.get(characterId);
              if (character) setSelected(character);
            }}
          />
        ) : (
          <ExpeditionChroniclePanel />
        )}
      </main>

      <CharacterDetailModal
        character={selected}
        recruitment={selected ? recruitmentById.get(selected.character_id) ?? null : null}
        elementProfile={selected ? elementById.get(selected.character_id) ?? null : null}
        expeditionProfile={selected ? expeditionProfileById.get(selected.character_id) ?? null : null}
        equippedIdentity={equippedCharacterQuery.character}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

function ElementFilterGroup<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ key: T; label: string; asset?: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex max-w-full gap-1 overflow-x-auto rounded-pill border border-line bg-bg-deep/50 p-1 scrollbar-hide">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onChange(item.key)}
          className={cn(
            'inline-flex flex-shrink-0 items-center gap-1 rounded-pill px-2.5 py-1.5 text-[10px] font-black transition-all',
            value === item.key
              ? 'bg-brand-primary/20 text-white shadow-brand-sm'
              : 'text-text-secondary hover:bg-bg-card hover:text-text-primary',
          )}
        >
          {item.asset && (
            <img src={item.asset} alt="" className="h-[18px] w-[18px] flex-none object-contain" loading="lazy" decoding="async" />
          )}
          {item.label}
        </button>
      ))}
    </div>
  );
}

function CharacterPageTabs({
  tab,
  onChange,
  showExpedition,
}: {
  tab: CharacterPageTab;
  onChange: (tab: CharacterPageTab) => void;
  showExpedition: boolean;
}) {
  const visibleTabs = showExpedition
    ? PAGE_TABS
    : PAGE_TABS.filter((item) => item.key !== 'EXPEDITION');

  return (
    <div className={cn(
      'mb-4 grid gap-2 rounded-card-lg border border-line bg-bg-card/90 p-1.5 shadow-card',
      showExpedition ? 'grid-cols-3' : 'grid-cols-2',
    )}>
      {visibleTabs.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onChange(item.key)}
          className={cn(
            'min-w-0 rounded-card-md border px-1.5 py-3 text-left transition-all sm:px-4',
            tab === item.key
              ? 'border-brand-primary/45 bg-brand-primary/15 shadow-brand-sm'
              : 'border-transparent bg-bg-deep/45 hover:border-line-strong hover:bg-bg-deep/70',
          )}
        >
          <div className="flex min-w-0 items-center justify-center gap-1.5 sm:justify-start sm:gap-2">
            <span className="flex-none text-sm sm:text-base">{item.icon}</span>
            <span className={cn('whitespace-nowrap text-[13px] font-black leading-none sm:text-sm', tab === item.key ? 'text-white' : 'text-[#D8D0E6]')}>
              {item.label}
            </span>
          </div>
          <div className="mt-1 hidden truncate pl-7 text-[11px] font-bold text-text-muted sm:block">
            {item.description}
          </div>
        </button>
      ))}
    </div>
  );
}

function CharacterLibrarySummary({
  ownedCount,
  totalCount,
  eligibleCount,
  equipped,
  equippedImageUrl,
  onEquippedClick,
}: {
  ownedCount: number;
  totalCount: number;
  eligibleCount: number;
  equipped: StudentCharacterCollectionRow | null;
  equippedImageUrl: string | null;
  onEquippedClick: () => void;
}) {
  const completion = totalCount > 0 ? Math.round((ownedCount / totalCount) * 100) : 0;

  return (
    <section className="overflow-hidden rounded-card-xl border border-brand-primary/25 bg-gradient-to-br from-bg-card via-bg-card to-brand-primary/10 shadow-card">
      <div className="grid gap-3 p-4 md:grid-cols-[1fr_auto] md:items-center lg:p-5">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-display text-xl text-text-primary lg:text-2xl">나의 편린 도감</h2>
            <span className="text-xs font-black text-brand-primary">수집률 {completion}%</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-text-secondary">
            아직 영입하지 않은 편린도 이름은 공개됩니다. 새로운 동료를 찾아 콜렉션을 채워보세요.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <SummaryPill label="보유" value={`${ownedCount} / ${totalCount}`} emphasis />
            <SummaryPill label="지금 영입 가능" value={`${eligibleCount}종`} />
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-pill bg-bg-deep">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${completion}%` }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="h-full rounded-pill bg-gradient-to-r from-brand-primary to-gold"
            />
          </div>
        </div>

        <button
          onClick={onEquippedClick}
          disabled={!equipped}
          className={cn(
            'flex min-w-[220px] items-center gap-3 rounded-card-lg border p-3 text-left transition-all',
            equipped
              ? 'border-gold/35 bg-bg-deep/75 hover:border-gold/60 hover:shadow-brand-sm'
              : 'cursor-default border-line bg-bg-deep/40',
          )}
        >
          <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-card-md border border-line bg-bg-base">
            {equipped ? (
              equippedImageUrl ? (
                <img
                  src={equippedImageUrl}
                  alt={equipped.name}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <CharacterArtwork character={equipped} compact />
              )
            ) : (
              <div className="flex h-full w-full items-center justify-center text-2xl opacity-40">✦</div>
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-[0.12em] text-gold">현재 장착</div>
            <div className="mt-0.5 truncate text-sm font-black text-text-primary">
              {equipped?.name ?? '장착한 편린 없음'}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-semibold text-text-secondary">
              {equipped?.epithet ?? '보유 편린을 선택해 장착할 수 있어요.'}
            </div>
          </div>
        </button>
      </div>
    </section>
  );
}

function SummaryPill({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="rounded-pill border border-line bg-bg-deep/65 px-3 py-1.5">
      <span className="mr-1.5 text-[10px] font-black text-text-muted">{label}</span>
      <span className={cn('text-xs font-black', emphasis ? 'text-gold' : 'text-text-primary')}>{value}</span>
    </div>
  );
}

function CharacterCard({
  character,
  recruitment,
  elementProfile,
  expeditionProfile,
  onClick,
}: {
  character: StudentCharacterCollectionRow;
  recruitment: StudentCharacterRecruitmentRow | null;
  elementProfile: CharacterElementProfile | null;
  expeditionProfile: CharacterExpeditionProfile | null;
  onClick: () => void;
}) {
  const state = getCharacterState(character, recruitment);

  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={cn(
        'group overflow-hidden rounded-card-lg border bg-bg-card text-left shadow-card transition-all hover:-translate-y-0.5',
        character.is_equipped
          ? 'border-gold/60 shadow-brand-sm'
          : character.is_owned
            ? 'border-success/35 hover:border-success/60'
            : character.is_eligible && character.is_recruitable
              ? 'border-brand-primary/35 hover:border-brand-primary/65'
              : 'border-line hover:border-line-strong',
      )}
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-bg-deep">
        <div className={cn(
          'h-full w-full transition duration-300 group-hover:scale-[1.015]',
          !character.is_owned && 'grayscale brightness-[0.48] saturate-[0.55]',
        )}>
          <CharacterArtwork character={character} />
        </div>

        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-bg-base/95 to-transparent" />

        <div className="absolute left-2 top-2">
          <StateBadge state={state} />
        </div>

        <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
          {elementProfile && <TierBadge budget={elementProfile.element_budget} />}
          {character.is_equipped && (
            <div className="rounded-pill border border-gold/50 bg-bg-base/90 px-2 py-1 text-[9px] font-black text-gold shadow-brand-sm">
              ✦ 장착중
            </div>
          )}
        </div>

        {!character.is_owned && (
          <div className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/55 text-sm text-white/75 backdrop-blur-sm">
            ◇
          </div>
        )}
      </div>

      <div className="min-h-[132px] p-2.5 lg:p-3">
        <p className="truncate text-[10px] font-bold text-text-secondary">
          {character.epithet || 'B.R.A.N.D 편린'}
        </p>
        <h3 className="mt-0.5 truncate text-sm font-black text-text-primary lg:text-[15px]">
          {character.name}
        </h3>
        <p className={cn('mt-2 truncate text-[10px] font-bold', state.textClass)}>
          {state.detail}
        </p>
        {elementProfile && (
          <CharacterElementLine profile={elementProfile} expeditionProfile={expeditionProfile} />
        )}
      </div>
    </motion.button>
  );
}

// CHARACTER_SEAL_V1_20261213: 봉인 편린 카드 — 실루엣·??? 만 보여 준다(누를 수 없음)
function SealedCharacterCard({ sealed }: { sealed: SealedCharacterTeaser }) {
  const src = resolveSealImageUrl(sealed.silhouette_image_url);
  return (
    <div className="group relative overflow-hidden rounded-card-lg border border-rose-400/35 bg-bg-card text-left shadow-card">
      <div className="relative aspect-[4/5] overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,rgba(150,40,90,0.35),rgba(20,10,28,0.95)_70%)]">
        {src ? (
          <img
            src={src}
            alt="봉인된 편린"
            draggable={false}
            className="pointer-events-none h-full w-full select-none object-contain object-center"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-5xl text-rose-200/40">?</div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-bg-base/95 to-transparent" />
        <div className="absolute left-2 top-2 rounded-pill border border-rose-300/50 bg-black/70 px-2 py-1 text-[10px] font-black text-rose-100">
          🔒 봉인
        </div>
        <div className="absolute right-2 top-2 rounded-pill border border-white/15 bg-black/60 px-2 py-1 text-[10px] font-black text-white/70">
          ???
        </div>
      </div>
      <div className="min-h-[132px] p-2.5 lg:p-3">
        <p className="truncate text-[10px] font-bold text-rose-200/80">{sealed.teaser_label}</p>
        <h3 className="mt-0.5 truncate text-sm font-black tracking-[0.3em] text-text-primary lg:text-[15px]">???</h3>
        <p className="mt-2 line-clamp-2 text-[10px] font-bold leading-4 text-rose-100/80">
          {sealed.teaser_hint ?? '아직 봉인이 풀리지 않았어요'}
        </p>
        <p className="mt-2 text-[10px] font-bold text-text-muted">속성 ??? · 공명력 ???</p>
      </div>
    </div>
  );
}

function TierBadge({ budget }: { budget: number }) {
  return (
    <span className="rounded-pill border border-white/15 bg-bg-base/90 px-2 py-1 text-[9px] font-black text-text-primary backdrop-blur-sm">
      {getTierLabel(budget)}
    </span>
  );
}

function CharacterElementLine({
  profile,
  expeditionProfile,
}: {
  profile: CharacterElementProfile;
  expeditionProfile: CharacterExpeditionProfile | null;
}) {
  const primary = ELEMENT_META[profile.primary_element];
  const secondary = profile.secondary_element ? ELEMENT_META[profile.secondary_element] : null;
  const specialty = expeditionProfile ? EXPEDITION_SPECIALTY_META[expeditionProfile.specialty_code] : null;

  return (
    <div className="mt-2 flex min-w-0 flex-col gap-1.5 text-[10px] font-black text-text-primary">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="inline-flex flex-shrink-0 items-center gap-1">
          <img src={primary.asset} alt="" className="h-4 w-4 object-contain" loading="lazy" decoding="async" />
          {profile.primary_points}
        </span>
        {secondary && profile.secondary_element && profile.secondary_points > 0 && (
          <span className="inline-flex flex-shrink-0 items-center gap-1">
            <img src={secondary.asset} alt="" className="h-4 w-4 object-contain" loading="lazy" decoding="async" />
            {profile.secondary_points}
          </span>
        )}
        <span className="whitespace-nowrap rounded-pill border border-line bg-bg-deep/70 px-1.5 py-0.5 text-[9px] text-[#F5E9D4]">
          {getTendencyShortLabel(getElementTendency(profile))}
        </span>
      </div>
      {specialty && (
        <div className="flex min-w-0 justify-end">
          <span className={cn(
            'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-pill border px-1.5 py-0.5 text-[9px]',
            specialty.className,
          )}>
            <img src={specialty.asset} alt="" className="h-4 w-4 flex-none object-contain" loading="lazy" decoding="async" />
            <span>원정 · {specialty.label}</span>
          </span>
        </div>
      )}
    </div>
  );
}

type CharacterState = {
  label: string;
  detail: string;
  badgeClass: string;
  textClass: string;
};

function getCharacterState(
  character: StudentCharacterCollectionRow,
  recruitment: StudentCharacterRecruitmentRow | null,
): CharacterState {
  if (character.is_equipped) {
    return {
      label: '장착',
      detail: '현재 함께하는 편린',
      badgeClass: 'border-gold/50 bg-gold/20 text-gold',
      textClass: 'text-gold',
    };
  }
  if (character.is_owned) {
    return {
      label: '보유',
      detail: '영입 완료',
      badgeClass: 'border-success/50 bg-success/20 text-success',
      textClass: 'text-success',
    };
  }

  if (recruitment?.can_self_recruit) {
    const basePrice = Number(recruitment.base_price_crystal ?? 0);
    const promotionPrice = Number(recruitment.promotion_price_crystal ?? basePrice);
    const effectivePrice = Number(recruitment.effective_price_crystal ?? promotionPrice);
    const periodDiscountActive = recruitment.acquisition_mode === 'CRYSTAL'
      && recruitment.discount_status === 'ACTIVE'
      && recruitment.discount_rate > 0;
    const hasCollectionDiscount = recruitment.acquisition_mode === 'CRYSTAL' && promotionPrice > effectivePrice;
    const detail = recruitment.acquisition_mode === 'FREE'
      ? '무료로 지금 영입 가능'
      : periodDiscountActive
        ? `${formatGold(effectivePrice)} 크리스탈 · ${recruitment.discount_rate}% 할인 중`
        : hasCollectionDiscount
          ? `${formatGold(effectivePrice)} 크리스탈 · 콜렉션 할인 적용`
          : `${formatGold(effectivePrice)} 크리스탈로 영입 가능`;
    return {
      label: '영입 가능',
      detail,
      badgeClass: 'border-brand-primary/50 bg-brand-primary/20 text-brand-primary',
      textClass: 'text-brand-primary',
    };
  }

  if (recruitment?.availability_code === 'TEACHER_ONLY') {
    return {
      label: '특별 영입',
      detail: '운영국 지급 전용',
      badgeClass: 'border-crystal/45 bg-crystal/15 text-crystal',
      textClass: 'text-crystal',
    };
  }
  if (recruitment?.availability_code === 'EVENT_ONLY') {
    return {
      label: '이벤트',
      detail: '이벤트 전용 영입',
      badgeClass: 'border-gold/45 bg-gold/15 text-gold',
      textClass: 'text-gold',
    };
  }

  if (
    !recruitment
    || ['OFFER_NOT_CONFIGURED','OFFER_INACTIVE','UNAVAILABLE','POLICY_UNAVAILABLE','INVALID_PRICE'].includes(recruitment.availability_code)
    || character.policy_status === 'DRAFT'
    || !character.is_recruitable
  ) {
    return {
      label: '준비 중',
      detail: '영입 경로 준비 중',
      badgeClass: 'border-line-strong bg-bg-base/85 text-text-secondary',
      textClass: 'text-text-secondary',
    };
  }

  return {
    label: '미보유',
    detail: character.source_condition_text || '영입 조건을 더 달성해보세요',
    badgeClass: 'border-white/10 bg-bg-base/80 text-text-secondary',
    textClass: 'text-text-secondary',
  };
}

function StateBadge({ state }: { state: CharacterState }) {
  return (
    <span className={cn(
      'inline-flex rounded-pill border px-2 py-1 text-[9px] font-black backdrop-blur-sm',
      state.badgeClass,
    )}>
      {state.label}
    </span>
  );
}

function CharacterArtwork({
  character,
  compact = false,
}: {
  character: StudentCharacterCollectionRow;
  compact?: boolean;
}) {
  if (character.resource_kind === 'EMOJI') {
    return (
      <div className={cn(
        'flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-primary/10 to-gold/10',
        compact ? 'text-3xl' : 'text-6xl lg:text-7xl',
      )}>
        {character.emoji || '✦'}
      </div>
    );
  }

  const src = compact
    ? character.avatar_image_url || character.card_image_url || character.resource_url
    : character.card_image_url || character.full_image_url || character.resource_url;

  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center text-4xl text-text-muted">✦</div>
    );
  }

  return (
    <img
      src={src}
      alt={character.name}
      className="h-full w-full object-contain object-center"
      loading={compact ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}

function CharacterDetailModal({
  character,
  recruitment,
  elementProfile,
  expeditionProfile,
  equippedIdentity,
  onClose,
}: {
  character: StudentCharacterCollectionRow | null;
  recruitment: StudentCharacterRecruitmentRow | null;
  elementProfile: CharacterElementProfile | null;
  expeditionProfile: CharacterExpeditionProfile | null;
  equippedIdentity: EquippedCharacterIdentity | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { call, isLoading } = useRpcCall();
  const { wallet } = useWallet();
  const [recruitConfirmOpen, setRecruitConfirmOpen] = useState(false);
  const [selectedVisualVariant, setSelectedVisualVariant] = useState<1 | 2 | 3>(1);

  const profileVisualQuery = useQuery<CharacterProfileVisualOption[]>({
    queryKey: ['character-profile-visuals', character?.character_id],
    enabled: Boolean(character?.is_owned),
    staleTime: 20_000,
    queryFn: async () => {
      if (!character) return [];

      const [visualRes, entitlementResult] = await Promise.all([
        supabase
          .from('characters')
          .select('showcase_image_url_2,showcase_image_url_3')
          .eq('id', character.character_id)
          .single(),
        homePersonalizationRpc.visualEntitlements(supabase),
      ]);

      if (visualRes.error) {
        throw new Error(`[Character profile visuals] ${visualRes.error.message}`);
      }
      if (entitlementResult.success === false) {
        throw new Error(`[Character profile entitlements] ${entitlementResult.error}`);
      }

      const entitlement = (entitlementResult.data ?? [])
        .find((row) => row.character_id === character.character_id);
      const unlocked = new Set<1 | 2 | 3>(entitlement?.unlocked_visual_variants ?? [1]);
      const labels = entitlement?.visual_variant_labels ?? {};
      const baseUrl = character.full_image_url
        ?? character.card_image_url
        ?? character.avatar_image_url
        ?? character.resource_url;

      const options: CharacterProfileVisualOption[] = [{
        no: 1,
        label: '기본 이미지',
        url: baseUrl,
        locked: false,
        luxury: false,
      }];

      if (visualRes.data.showcase_image_url_2) {
        options.push({
          no: 2,
          label: labels['2'] || '스페셜 이미지 2',
          url: visualRes.data.showcase_image_url_2,
          locked: !unlocked.has(2),
          luxury: Boolean(labels['2']),
        });
      }
      if (visualRes.data.showcase_image_url_3) {
        options.push({
          no: 3,
          label: labels['3'] || '스페셜 이미지 3',
          url: visualRes.data.showcase_image_url_3,
          locked: !unlocked.has(3),
          luxury: Boolean(labels['3']),
        });
      }

      return options;
    },
  });

  const currentVisualVariant: 1 | 2 | 3 = character?.is_equipped
    && equippedIdentity?.characterId === character.character_id
    ? equippedIdentity.visualVariantNo
    : 1;

  useEffect(() => {
    setSelectedVisualVariant(currentVisualVariant);
  }, [character?.character_id, currentVisualVariant]);

  if (typeof document === 'undefined') return null;

  const closeDetail = () => {
    setRecruitConfirmOpen(false);
    onClose();
  };

  const handleEquip = async (
    nextCharacterId: number | null,
    visualVariantNo: 1 | 2 | 3 = 1,
  ) => {
    await call(
      () => characterC2Rpc.equip(supabase, nextCharacterId, visualVariantNo),
      {
        successTitle: nextCharacterId === null
          ? '편린 장착을 해제했어요'
          : `${character?.name ?? '편린'} 프로필 적용 완료`,
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: ['character-collection'] });
          void queryClient.invalidateQueries({ queryKey: ['equipped-characters'] });
          closeDetail();
        },
      },
    );
  };

  return createPortal(
    <AnimatePresence>
      {character && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5"
          onClick={closeDetail}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="flex h-[calc(100dvh-24px)] w-full max-w-[860px] flex-col overflow-hidden rounded-card-xl border border-line-strong bg-bg-base shadow-2xl sm:h-[calc(100dvh-40px)] md:grid md:max-h-[760px] md:grid-cols-[minmax(300px,0.92fr)_minmax(320px,1.08fr)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex h-[320px] min-h-[320px] flex-none flex-col bg-bg-deep sm:h-[360px] sm:min-h-[360px] md:h-auto md:min-h-0">
              <div className="relative min-h-0 flex-1">
                <div className="absolute inset-0">
                  <CharacterDetailArtwork character={character} />
                </div>
                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-bg-deep to-transparent md:hidden" />
                <div className="absolute left-3 top-3">
                  <StateBadge state={getCharacterState(character, recruitment)} />
                </div>
              </div>
              {elementProfile && (
                <CharacterElementPanel
                  profile={elementProfile}
                  expeditionProfile={expeditionProfile}
                />
              )}

              <CharacterRaidAbilityPanel character={character} />
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex items-start justify-between border-b border-line p-4 lg:p-5">
                <div className="min-w-0 pr-3">
                  <p className="text-xs font-black text-brand-primary">
                    {character.epithet || 'B.R.A.N.D 편린'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl text-text-primary lg:text-3xl">
                      {character.name}
                    </h2>
                    {(() => {
                      const pill = detailStatusPill(character, recruitment);
                      return (
                        <span className={cn('rounded-pill border px-2.5 py-0.5 text-[12px] font-black', pill.tone)}>
                          {pill.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <button
                  onClick={closeDetail}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-line bg-bg-deep text-text-secondary transition hover:text-text-primary"
                  aria-label="닫기"
                >
                  ✕
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-5">
                {/* CHARACTER_DETAIL_PASSIVE_20261216: 상태 카드 대신 이름 옆 표시 · 영입 조건 한 줄 · 패시브 · 소개(3줄 + 더 보기) */}
                {!character.is_owned && (
                  <div className="flex items-center gap-3 rounded-card-lg border border-line bg-bg-card px-4 py-2.5">
                    <span className="flex-none text-[12px] font-black text-[#D9CBB7]">영입 조건</span>
                    <span className="min-w-0 flex-1 text-[14px] font-black leading-5 text-[#FFF7ED]">
                      {character.policy_status === 'DRAFT'
                        ? '영입 조건 준비 중'
                        : character.source_condition_text || '조건 없음'}
                    </span>
                    {character.policy_status === 'ACTIVE' && (
                      <span className={cn('flex-none text-[12px] font-black', character.is_eligible ? 'text-success' : 'text-text-secondary')}>
                        {character.is_eligible ? '✓ 달성' : '아직 못 해요'}
                      </span>
                    )}
                  </div>
                )}

                <CharacterPassivePanel characterId={character.character_id} />

                <CharacterIntroPanel key={character.character_id} text={character.description?.trim() || '아직 등록된 소개가 없습니다.'} />

                {character.is_owned && (
                  <CharacterProfileVisualSelector
                    character={character}
                    options={profileVisualQuery.data ?? []}
                    selectedVariant={selectedVisualVariant}
                    currentVariant={currentVisualVariant}
                    isLoading={profileVisualQuery.isLoading}
                    isError={profileVisualQuery.isError}
                    onSelect={setSelectedVisualVariant}
                    onRetry={() => void profileVisualQuery.refetch()}
                  />
                )}

                {!character.is_owned && (
                  <RecruitmentOfferPanel
                    character={character}
                    recruitment={recruitment}
                    walletCrystal={wallet?.crystal ?? null}
                    isLoading={isLoading}
                    onRecruit={() => {
                      if (!recruitment?.can_self_recruit) return;
                      setRecruitConfirmOpen(true);
                    }}
                  />
                )}
              </div>

              {character.is_owned && (
                <div className="flex-none border-t border-line bg-bg-card/95 p-4 backdrop-blur-sm lg:p-5">
                  {character.is_equipped ? (
                    <div className="grid grid-cols-[0.72fr_1.28fr] gap-2">
                      <button
                        onClick={() => void handleEquip(null)}
                        disabled={isLoading}
                        className="rounded-card-md border border-line-strong bg-bg-deep py-3 text-sm font-black text-[#FFF7ED] transition hover:border-brand-primary/50 disabled:opacity-50"
                      >
                        {isLoading ? '처리 중...' : '장착 해제'}
                      </button>
                      <button
                        onClick={() => void handleEquip(character.character_id, selectedVisualVariant)}
                        disabled={isLoading || selectedVisualVariant === currentVisualVariant}
                        className="btn-primary py-3 text-sm disabled:cursor-default disabled:opacity-50"
                      >
                        {isLoading
                          ? '적용 중...'
                          : selectedVisualVariant === currentVisualVariant
                            ? '현재 대표 이미지'
                            : '선택 이미지로 변경'}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => void handleEquip(character.character_id, selectedVisualVariant)}
                      disabled={isLoading}
                      className="btn-primary w-full py-3 text-sm"
                    >
                      {isLoading ? '장착 중...' : '✦ 선택 이미지로 프로필 장착'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}

      {character && recruitConfirmOpen && recruitment?.can_self_recruit && (
        <RecruitmentConfirmModal
          character={character}
          recruitment={recruitment}
          isLoading={isLoading}
          onCancel={() => setRecruitConfirmOpen(false)}
          onConfirm={async () => {
            await call(
              () => characterS1Rpc.recruit(supabase, character.character_id),
              {
                successTitle: `${character.name} 영입 완료`,
                onSuccess: () => {
                  void queryClient.invalidateQueries({ queryKey: ['character-collection'] });
                  void queryClient.invalidateQueries({ queryKey: ['character-s1-store'] });
                  void queryClient.invalidateQueries({ queryKey: ['wallet'] });
                  void queryClient.invalidateQueries({ queryKey: ['transactions'] });
                  void queryClient.invalidateQueries({ queryKey: ['character-collection-progress'] });
                  void queryClient.invalidateQueries({ queryKey: ['character-active-buffs'] });
                  setRecruitConfirmOpen(false);
                  closeDetail();
                },
              },
            );
          }}
        />
      )}
    </AnimatePresence>,
    document.body,
  );
}

function CharacterProfileVisualSelector({
  character,
  options,
  selectedVariant,
  currentVariant,
  isLoading,
  isError,
  onSelect,
  onRetry,
}: {
  character: StudentCharacterCollectionRow;
  options: CharacterProfileVisualOption[];
  selectedVariant: 1 | 2 | 3;
  currentVariant: 1 | 2 | 3;
  isLoading: boolean;
  isError: boolean;
  onSelect: (variant: 1 | 2 | 3) => void;
  onRetry: () => void;
}) {
  if (!isLoading && !isError && options.length <= 1) return null;

  return (
    <section className="mt-3 overflow-hidden rounded-card-lg border border-[#E9C46A]/30 bg-gradient-to-br from-[#231B32] via-[#171321] to-[#2A1D31] p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[14px] font-black uppercase tracking-[0.13em] text-[#FFD58A]">
            프로필 대표 이미지
          </div>
          <p className="mt-1 text-xs font-bold leading-5 text-[#FFF7ED]">
            친구들이 랭킹·길드·프로필에서 보게 될 모습을 선택하세요.
          </p>
        </div>
        <span className="rounded-pill border border-[#E9C46A]/35 bg-[#E9C46A]/10 px-2 py-1 text-[10px] font-black text-[#FFE3A3]">
          PROFILE
        </span>
      </div>

      {isLoading ? (
        <div className="mt-3 flex items-center justify-center gap-2 rounded-card-md border border-white/10 bg-black/20 px-3 py-7 text-xs font-bold text-[#FFF7ED]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#FFD58A] border-t-transparent" />
          선택 가능한 이미지를 확인하는 중...
        </div>
      ) : isError ? (
        <div className="mt-3 rounded-card-md border border-danger/35 bg-danger-bg/80 p-3 text-center">
          <p className="text-xs font-black text-[#FFF7ED]">대표 이미지 정보를 불러오지 못했어요.</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 rounded-pill border border-white/20 bg-black/20 px-3 py-1.5 text-xs font-black text-white"
          >
            다시 불러오기
          </button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {options.map((option) => {
            const selected = selectedVariant === option.no;
            const current = character.is_equipped && currentVariant === option.no;

            return (
              <button
                key={option.no}
                type="button"
                disabled={option.locked}
                onClick={() => onSelect(option.no)}
                className={cn(
                  'group relative overflow-hidden rounded-card-md border text-left transition-all',
                  selected
                    ? 'border-[#FFD58A] bg-[#FFD58A]/12 shadow-[0_0_18px_rgba(255,213,138,0.16)]'
                    : 'border-white/10 bg-black/20 hover:border-[#FFD58A]/45',
                  option.locked && 'cursor-not-allowed opacity-65',
                )}
              >
                <div className="relative aspect-[4/5] overflow-hidden bg-[#0F0C16]">
                  {option.url ? (
                    <img
                      src={resolveAssetUrl(option.url, 'character')}
                      alt={option.label}
                      className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-4xl">
                      {character.emoji || '✦'}
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 to-transparent" />
                  {option.locked && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 px-2 text-center backdrop-blur-[2px]">
                      <span className="text-xl">◇</span>
                      <span className="mt-1 text-[10px] font-black leading-4 text-[#FFE3A3]">명품관 구매 후 해금</span>
                    </div>
                  )}
                  {current && !option.locked && (
                    <span className="absolute left-2 top-2 rounded-pill border border-[#FFE3A3]/50 bg-black/75 px-2 py-1 text-[9px] font-black text-[#FFE3A3]">
                      현재 적용
                    </span>
                  )}
                  {option.luxury && !option.locked && (
                    <span className="absolute right-2 top-2 rounded-pill border border-[#D7B8FF]/45 bg-[#3B2457]/85 px-2 py-1 text-[9px] font-black text-[#F0DDFF]">
                      A CLASS
                    </span>
                  )}
                </div>
                <div className="min-h-[50px] px-2.5 py-2">
                  <div className="line-clamp-2 text-[11px] font-black leading-4 text-[#FFF7ED]">{option.label}</div>
                  <div className={cn(
                    'mt-1 text-[9px] font-black',
                    selected ? 'text-[#FFD58A]' : 'text-[#D9CFE7]',
                  )}>
                    {selected ? '선택됨' : option.locked ? '잠김' : '선택 가능'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CharacterRaidAbilityPanel({ character }: { character: StudentCharacterCollectionRow }) {
  const resonancePower = Math.max(0, Number(character.raid_power ?? 0));
  const critBonusBp = Math.max(0, Number(character.raid_crit_bonus_bp ?? 0));

  return (
    <div className="flex-none border-t border-line bg-[#120D1B]/98 p-4 backdrop-blur-sm">
      <div className="text-[14px] font-black uppercase tracking-[0.13em] text-[#FFF0D6]">편린 능력</div>
      <div className="mt-2.5 grid grid-cols-2 gap-3">
        <div className="rounded-card-md border border-[#FF9A4D]/50 bg-[#3A211D]/88 px-3.5 py-3">
          <div className="text-[13px] font-black text-[#FFD7A3]">✦ 공명력</div>
          <div className="mt-1 text-[20px] font-black text-[#FF9A4D]">{formatGold(resonancePower)}</div>
        </div>
        <div className="rounded-card-md border border-[#FFD84D]/50 bg-[#342A16]/88 px-3.5 py-3">
          <div className="text-[13px] font-black text-[#FFF1A8]">🎯 치명타율</div>
          <div className="mt-1 text-[20px] font-black text-[#FFD84D]">+{formatCritBonus(critBonusBp)}</div>
        </div>
      </div>
      <div className="mt-2 text-[13px] font-bold leading-5 text-[#F1DDB8]">보유 시 레이드 능력치에 자동 합산됩니다.</div>
    </div>
  );
}
function CharacterElementPanel({
  profile,
  expeditionProfile,
}: {
  profile: CharacterElementProfile;
  expeditionProfile: CharacterExpeditionProfile | null;
}) {
  const primary = ELEMENT_META[profile.primary_element];
  const secondary = profile.secondary_element ? ELEMENT_META[profile.secondary_element] : null;
  const specialty = expeditionProfile ? EXPEDITION_SPECIALTY_META[expeditionProfile.specialty_code] : null;
  const primaryPercent = profile.element_budget > 0
    ? Math.max(0, Math.min(100, (profile.primary_points / profile.element_budget) * 100))
    : 0;
  const secondaryPercent = Math.max(0, 100 - primaryPercent);

  const elementChipStyle = (meta: ElementVisualMeta) => ({
    color: meta.textColor,
    background: meta.chipBackground,
    borderColor: meta.chipBorder,
    boxShadow: meta.glow,
    textShadow: meta.textShadow,
  });

  return (
    <div className="flex-none border-t border-line bg-[#120D1B]/98 p-4 backdrop-blur-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[14px] font-black uppercase tracking-[0.13em] text-[#FFF0D6]">편린 속성</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[15px] font-black">
            <span className="text-[#FFF7ED]">{getTierLabel(profile.element_budget)} · {profile.element_budget}</span>
            <span className="text-[#E7CFA4]">·</span>
            <span className="text-[#FFB56B]">{getTendencyFullLabel(getElementTendency(profile))}</span>
            {specialty && (
              <>
                <span className="text-[#E7CFA4]">·</span>
                <span className={cn(
                  'inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-[12px]',
                  specialty.className,
                )}>
                  <img src={specialty.asset} alt="" className="h-5 w-5 flex-none object-contain" loading="lazy" decoding="async" />
                  원정 특기 · {specialty.label}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 text-[16px] font-black">
          <span
            className="inline-flex items-center gap-1 rounded-pill border px-2.5 py-1"
            style={elementChipStyle(primary)}
          >
            <span className="inline-flex items-center gap-1.5">
              <img src={primary.asset} alt="" className="h-5 w-5 object-contain" loading="lazy" decoding="async" />
              {primary.label} {profile.primary_points}
            </span>
          </span>
          {secondary && profile.secondary_points > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-pill border px-2.5 py-1"
              style={elementChipStyle(secondary)}
            >
              <span className="inline-flex items-center gap-1.5">
                <img src={secondary.asset} alt="" className="h-5 w-5 object-contain" loading="lazy" decoding="async" />
                {secondary.label} {profile.secondary_points}
              </span>
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex h-3.5 overflow-hidden rounded-pill bg-[#241B31] ring-1 ring-white/10">
        <div
          className="h-full"
          style={{
            width: `${primaryPercent}%`,
            background: primary.barGradient,
            boxShadow: primary.rare ? primary.glow : 'none',
          }}
          title={`${primary.label} ${profile.primary_points}`}
        />
        {secondary && profile.secondary_points > 0 && (
          <div
            className="h-full"
            style={{
              width: `${secondaryPercent}%`,
              background: secondary.barGradient,
              boxShadow: secondary.rare ? secondary.glow : 'none',
            }}
            title={`${secondary.label} ${profile.secondary_points}`}
          />
        )}
      </div>
    </div>
  );
}
function CharacterDetailArtwork({ character }: { character: StudentCharacterCollectionRow }) {
  if (character.resource_kind === 'EMOJI') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-primary/10 via-bg-deep to-gold/10 text-8xl">
        {character.emoji || '✦'}
      </div>
    );
  }

  const src = character.full_image_url || character.card_image_url || character.resource_url;
  if (!src) return <div className="flex h-full items-center justify-center text-7xl text-text-muted">✦</div>;

  return (
    <img
      src={src}
      alt={character.name}
      className="h-full w-full object-contain object-center"
      decoding="async"
    />
  );
}

function DetailStatusPanel({
  character,
  recruitment,
}: {
  character: StudentCharacterCollectionRow;
  recruitment: StudentCharacterRecruitmentRow | null;
}) {
  if (character.is_equipped) {
    return (
      <div className="rounded-card-lg border border-gold/35 bg-gold/10 p-4">
        <p className="text-sm font-black text-gold">✦ 현재 장착 중</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">현재 당신을 대표하는 편린입니다.</p>
      </div>
    );
  }
  if (character.is_owned) {
    return (
      <div className="rounded-card-lg border border-success/35 bg-success-bg p-4">
        <p className="text-sm font-black text-success">✓ 영입 완료</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">보유 중인 편린입니다. 원하는 편린 하나를 장착할 수 있어요.</p>
      </div>
    );
  }
  if (recruitment?.can_self_recruit) {
    return (
      <div className="rounded-card-lg border border-brand-primary/35 bg-brand-primary/10 p-4">
        <p className="text-sm font-black text-brand-primary">★ 지금 영입할 수 있어요</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">
          영입 조건과 판매 설정이 모두 열려 있습니다.
        </p>
      </div>
    );
  }
  if (recruitment?.availability_code === 'TEACHER_ONLY') {
    return (
      <div className="rounded-card-lg border border-crystal/35 bg-crystal/10 p-4">
        <p className="text-sm font-black text-crystal">✦ 운영국 지급 전용 편린</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">학생이 직접 구매하지 않고 운영국을 통해 획득하는 편린입니다.</p>
      </div>
    );
  }
  if (recruitment?.availability_code === 'EVENT_ONLY') {
    return (
      <div className="rounded-card-lg border border-gold/35 bg-gold/10 p-4">
        <p className="text-sm font-black text-gold">🎟 이벤트 전용 편린</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">특별 이벤트에서 획득 기회가 열립니다.</p>
      </div>
    );
  }
  if (recruitment?.availability_code === 'REVOKED_TEACHER_RESTORE_REQUIRED') {
    return (
      <div className="rounded-card-lg border border-warning/35 bg-warning/10 p-4">
        <p className="text-sm font-black text-warning">복원 확인 필요</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">회수 이력이 있어 운영국에서 복원해야 다시 보유할 수 있습니다.</p>
      </div>
    );
  }
  if (recruitment?.availability_code === 'REQUIREMENT_NOT_MET') {
    return (
      <div className="rounded-card-lg border border-line bg-bg-card p-4">
        <p className="text-sm font-black text-text-primary">◇ 아직 만나지 못한 편린</p>
        <p className="mt-1 text-xs font-semibold text-[#F2EADB]">영입 조건을 달성하면 직접 영입 버튼이 열립니다.</p>
      </div>
    );
  }
  return (
    <div className="rounded-card-lg border border-line bg-bg-card p-4">
      <p className="text-sm font-black text-text-primary">◇ 영입 경로 준비 중</p>
      <p className="mt-1 text-xs font-semibold text-[#F2EADB]">편린의 이름은 공개되지만 아직 Season 2 영입 경로가 열리지 않았습니다.</p>
    </div>
  );
}

// ── CHARACTER_DETAIL_PASSIVE_20261216 ─────────────────────────────
function detailStatusPill(
  character: StudentCharacterCollectionRow,
  recruitment: StudentCharacterRecruitmentRow | null,
): { label: string; tone: string } {
  if (character.is_equipped) return { label: '✦ 장착 중', tone: 'border-gold/50 bg-gold/10 text-gold' };
  if (character.is_owned) return { label: '✓ 보유 중', tone: 'border-success/50 bg-success-bg text-success' };
  if (recruitment?.can_self_recruit) return { label: '현재 영입 가능', tone: 'border-success/50 bg-success/10 text-success' };
  switch (recruitment?.availability_code) {
    case 'TEACHER_ONLY': return { label: '운영국 지급 전용', tone: 'border-crystal/45 bg-crystal/10 text-crystal' };
    case 'EVENT_ONLY': return { label: '이벤트 전용', tone: 'border-gold/50 bg-gold/10 text-gold' };
    case 'REVOKED_TEACHER_RESTORE_REQUIRED': return { label: '복원 확인 필요', tone: 'border-warning/50 bg-warning/10 text-warning' };
    case 'REQUIREMENT_NOT_MET': return { label: '조건 미달성', tone: 'border-line-strong bg-bg-deep text-text-secondary' };
    default: return { label: '영입 경로 준비 중', tone: 'border-line-strong bg-bg-deep text-text-secondary' };
  }
}

function CharacterPassivePanel({ characterId }: { characterId: number }) {
  const catalogQuery = useRaidPassiveCatalog();
  const passives = catalogQuery.data?.characters?.[String(characterId)] ?? [];
  const [sel, setSel] = useState(0);
  useEffect(() => { setSel(0); }, [characterId]);
  // RAID_PASSIVE_V2_20261226 — PVE(레이드)·PVP(대결) 설명 전환. 대결이 열리기 전에는 선생님 화면에만 보인다
  const pvpVisible = catalogQuery.data?.pvp_visible === true;
  const [modePick, setMode] = useState<PassiveMode>('PVE');
  const mode: PassiveMode = pvpVisible ? modePick : 'PVE';

  if (catalogQuery.isLoading) {
    return <div className="mt-3 rounded-card-lg border border-line bg-bg-card p-4 text-xs font-bold text-text-secondary">패시브 효과를 불러오는 중...</div>;
  }
  if (passives.length === 0) return null;

  const cur = passives[Math.min(sel, passives.length - 1)];
  const role = PASSIVE_ROLE_META[cur.role];
  const atk = attackTypeOf(passives);
  return (
    <div className="mt-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[14px] font-black text-[#FFD58A]">패시브 효과 {passives.length}</span>
        {atk && <span className="text-[12px] font-bold text-[#D9CBB7]">{ATTACK_TYPE_META[atk].icon} {atk === 'PHYSICAL' ? '물리' : '마법'} 대미지</span>}
        {pvpVisible && <PassiveModeSwitch mode={mode} onChange={setMode} className="ml-auto" />}
      </div>
      {passives.length > 1 && (
        <div role="tablist" className="mb-2 flex gap-1.5">
          {passives.map((p, i) => {
            const on = i === Math.min(sel, passives.length - 1);
            return (
              <button
                key={p.slot_no}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setSel(i)}
                className={cn(
                  'flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 rounded-card-md border px-2.5 text-[13px] font-black transition',
                  on ? 'border-gold bg-gold/15 text-[#FFF3D0]' : 'border-line bg-bg-card text-[#CFC6DE] hover:border-line-strong',
                )}
              >
                <span className={cn('flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px]', on ? 'bg-gold text-[#241500]' : 'bg-bg-deep text-[#E7E0F0]')}>{i + 1}</span>
                <span className="truncate">{p.skill_name || p.display_name}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="flex gap-4 rounded-card-lg border border-gold/40 bg-bg-card p-4 md:h-[214px]">
        {/* CHARACTER_DETAIL_PASSIVE_RANGE_20261216: 왼쪽은 범위 그림만(폭 고정), 범위 설명은 오른쪽 설명 아래 흰 글씨로 */}
        <div className="flex w-[88px] flex-none flex-col items-center">
          {cur.range.kind === 'CLASS' ? (
            <div className="flex h-[84px] w-[84px] flex-col items-center justify-center gap-1 rounded-card-md border border-cyan-300/50 bg-cyan-500/15 text-cyan-50">
              <span className="text-[26px] leading-none">🌐</span>
              <span className="text-[12px] font-black">반 전체</span>
            </div>
          ) : (
            <PassiveRangeGrid range={{ ...cur.range, note: undefined }} size={26} />
          )}
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[17px] font-black text-white">{cur.skill_name || cur.display_name}</span>
            {cur.tier && <span className="rounded border border-gold/50 px-1.5 text-[11px] font-black text-[#F5D48B]">{cur.tier}</span>}
            {role && <span className={cn('rounded border px-1.5 text-[11px] font-black', role.chip)}>{role.icon} {role.label}</span>}
            {cur.class_wide && <span className="rounded border border-violet-300/55 bg-violet-500/20 px-1.5 text-[11px] font-black text-violet-50">🌐 반 전체</span>}
            {pvpVisible && cur.pvp_description && <PvpDiffBadge />}
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-[14px] font-semibold leading-6 text-[#F3EEFB]">{passiveText(cur, mode)}</p>
          {mode === 'PVE' && cur.range.note && (
            <p className="mt-2 text-[12px] font-bold leading-5 text-white">📍 적용 범위 · {cur.range.note}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function CharacterIntroPanel({ text }: { text: string }) {
  const [more, setMore] = useState(false);
  return (
    <div className="mt-3 rounded-card-lg border border-line bg-bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12px] font-black text-[#D9CBB7]">편린 소개</div>
        <button
          type="button"
          onClick={() => setMore((v) => !v)}
          className="rounded-card-md border border-line px-2 py-0.5 text-[12px] font-black text-[#FFD58A]"
        >{more ? '접기' : '더 보기'}</button>
      </div>
      <p className={cn('mt-2 whitespace-pre-wrap break-words text-[15px] font-semibold leading-7 text-[#FFF7ED]', !more && 'line-clamp-3')}>
        {text}
      </p>
    </div>
  );
}

function RecruitmentConfirmModal({
  character,
  recruitment,
  isLoading,
  onCancel,
  onConfirm,
}: {
  character: StudentCharacterCollectionRow;
  recruitment: StudentCharacterRecruitmentRow;
  isLoading: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const free = recruitment.acquisition_mode === 'FREE';
  const basePrice = Number(recruitment.base_price_crystal ?? 0);
  const promotionPrice = Number(recruitment.promotion_price_crystal ?? basePrice);
  const finalPrice = Number(recruitment.effective_price_crystal ?? promotionPrice);
  const periodDiscountActive = !free
    && recruitment.discount_status === 'ACTIVE'
    && recruitment.discount_rate > 0;
  const hasCollectionDiscount = !free && promotionPrice > finalPrice;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.97 }}
        className="w-full max-w-md overflow-hidden rounded-card-xl border border-brand-primary/40 bg-bg-base shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-line bg-bg-deep/80 px-5 py-4">
          <div className="text-[11px] font-black uppercase tracking-[0.14em] text-[#FFD58A]">영입 최종 확인</div>
          <h3 className="mt-1 font-display text-xl text-[#FFF7ED]">{character.name}</h3>
        </div>

        <div className="space-y-3 p-5">
          {free ? (
            <div className="rounded-card-lg border border-success/30 bg-success/10 p-4 text-center">
              <div className="text-sm font-black text-success">무료 영입</div>
              <div className="mt-1 text-xs font-bold text-[#F2EADB]">크리스탈이 차감되지 않습니다.</div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-card-lg border border-line bg-bg-card">
              <ConfirmPriceRow label="정가" value={`💎 ${formatGold(basePrice)} 크리스탈`} />
              <ConfirmPriceRow
                label="할인율"
                value={periodDiscountActive ? `${recruitment.discount_rate}%` : '0%'}
                emphasis={periodDiscountActive}
              />
              {periodDiscountActive && (
                <ConfirmPriceRow label="기간 할인가" value={`💎 ${formatGold(promotionPrice)} 크리스탈`} />
              )}
              {hasCollectionDiscount && (
                <ConfirmPriceRow label="콜렉션 할인" value="추가 적용" emphasis />
              )}
              <ConfirmPriceRow label="최종 가격" value={`💎 ${formatGold(finalPrice)} 크리스탈`} strong />
            </div>
          )}

          {periodDiscountActive && recruitment.discount_end_at && (
            <div className="rounded-card-md border border-crystal/30 bg-crystal/10 px-3 py-2 text-xs font-black text-crystal">
              {recruitment.discount_rate}% 할인 중 · {formatRecruitmentDateTime(recruitment.discount_end_at)}까지
            </div>
          )}

          <p className="text-[11px] font-bold leading-relaxed text-[#F2EADB]">
            영입 버튼을 누르는 순간 서버가 보유 여부, 영입 조건, 할인 기간, 최종 가격과 크리스탈 잔액을 다시 확인합니다.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-line bg-bg-deep/60 p-4">
          <button type="button" onClick={onCancel} disabled={isLoading} className="btn-secondary py-3 disabled:opacity-50">
            취소
          </button>
          <button type="button" onClick={() => void onConfirm()} disabled={isLoading} className="btn-primary py-3 disabled:opacity-50">
            {isLoading ? '영입 처리 중...' : free ? '무료 영입하기' : `💎 ${formatGold(finalPrice)} 영입`}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ConfirmPriceRow({
  label,
  value,
  emphasis = false,
  strong = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
  strong?: boolean;
}) {
  return (
    <div className={cn(
      'flex items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0',
      strong && 'bg-brand-primary/10',
    )}>
      <span className="text-xs font-black text-[#F2EADB]">{label}</span>
      <span className={cn(
        'text-sm font-black text-[#FFF7ED]',
        emphasis && 'text-crystal',
        strong && 'text-base text-crystal',
      )}>
        {value}
      </span>
    </div>
  );
}

function formatRecruitmentDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function RecruitmentOfferPanel({
  character,
  recruitment,
  walletCrystal,
  isLoading,
  onRecruit,
}: {
  character: StudentCharacterCollectionRow;
  recruitment: StudentCharacterRecruitmentRow | null;
  walletCrystal: number | null;
  isLoading: boolean;
  onRecruit: () => void;
}) {
  if (!recruitment || !recruitment.can_self_recruit) {
    const routeText =
      recruitment?.availability_code === 'TEACHER_ONLY' ? '운영국 지급 전용'
      : recruitment?.availability_code === 'EVENT_ONLY' ? '이벤트 전용'
      : recruitment?.availability_code === 'REQUIREMENT_NOT_MET' ? '영입 조건 미달성'
      : recruitment?.availability_code === 'REVOKED_TEACHER_RESTORE_REQUIRED' ? '운영국 복원 필요'
      : '영입 경로 준비 중';

    return (
      <div className="mt-3 rounded-card-lg border border-line bg-bg-card p-4">
        <div className="text-[10px] font-black uppercase tracking-[0.13em] text-[#D9CBB7]">영입 경로</div>
        <p className="mt-1.5 text-sm font-black text-[#FFF7ED]">{routeText}</p>
      </div>
    );
  }

  const free = recruitment.acquisition_mode === 'FREE';
  const basePrice = Number(recruitment.base_price_crystal ?? 0);
  const promotionPrice = Number(recruitment.promotion_price_crystal ?? basePrice);
  const price = Number(recruitment.effective_price_crystal ?? promotionPrice);
  const periodDiscountActive = !free
    && recruitment.discount_status === 'ACTIVE'
    && recruitment.discount_rate > 0;
  const periodDiscountScheduled = !free
    && recruitment.discount_status === 'SCHEDULED'
    && recruitment.discount_rate > 0;
  const hasCollectionDiscount = !free && promotionPrice > price;
  const enoughCrystal = free || (walletCrystal !== null && walletCrystal >= price);

  return (
    <div className="mt-3 overflow-hidden rounded-card-lg border border-brand-primary/30 bg-brand-primary/5">
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <div>
          <div className="text-[10px] font-black uppercase tracking-[0.13em] text-[#D9CBB7]">영입 비용</div>
          <div className={cn('mt-1 text-xl font-black', free ? 'text-success' : 'text-crystal')}>
            {free ? '무료' : `💎 ${formatGold(price)} 크리스탈`}
          </div>

          {periodDiscountActive && (
            <div className="mt-1.5 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                <span className="text-[#D9CBB7] line-through">정가 {formatGold(basePrice)} 크리스탈</span>
                <span className="rounded-pill border border-crystal/40 bg-crystal/15 px-1.5 py-0.5 text-crystal">
                  {recruitment.discount_rate}% 할인 중
                </span>
              </div>
              {recruitment.discount_end_at && (
                <div className="text-[10px] font-black text-[#FFF0D6]">
                  {formatRecruitmentDateTime(recruitment.discount_end_at)}까지
                </div>
              )}
            </div>
          )}

          {periodDiscountScheduled && recruitment.discount_start_at && recruitment.discount_end_at && (
            <div className="mt-1.5 rounded-card-md border border-crystal/25 bg-crystal/10 px-2 py-1.5 text-[10px] font-black text-crystal">
              {recruitment.discount_rate}% 할인 예정 · {formatRecruitmentDateTime(recruitment.discount_start_at)} ~ {formatRecruitmentDateTime(recruitment.discount_end_at)}
            </div>
          )}

          {hasCollectionDiscount && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
              <span className="rounded-pill border border-success/30 bg-success/10 px-1.5 py-0.5 text-success">콜렉션 할인 추가 적용</span>
            </div>
          )}
          {!free && (
            <div className="mt-1 text-[11px] font-bold text-[#F2EADB]">
              내 크리스탈 {walletCrystal === null ? '—' : formatGold(walletCrystal)}
            </div>
          )}
        </div>
        <div className="flex items-end">
          <button
            type="button"
            onClick={onRecruit}
            disabled={isLoading || !enoughCrystal}
            className="btn-primary w-full py-3 text-sm disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isLoading
              ? '영입 처리 중...'
              : !enoughCrystal
                ? '크리스탈이 부족해요'
                : free
                  ? `✦ ${character.name} 무료 영입`
                  : `✦ ${formatGold(price)} 크리스탈로 영입`}
          </button>
        </div>
      </div>
      <div className="border-t border-brand-primary/15 bg-bg-deep/45 px-4 py-2 text-[10px] font-bold text-[#D9CBB7]">
        {periodDiscountActive || hasCollectionDiscount
          ? '표시된 금액은 현재 기간 할인과 콜렉션 버프를 반영한 서버 계산값입니다. 영입 직전 다시 검증합니다.'
          : '영입 직전 서버에서 조건·보유 여부·가격·크리스탈 잔액을 다시 확인합니다.'}
      </div>
    </div>
  );
}

function useCharacterCollection() {
  return useQuery<StudentCharacterCollectionRow[]>({
    queryKey: ['character-collection'],
    queryFn: async () => {
      const result = await characterC2Rpc.myCollection(supabase);
      if (result.success === false) {
        throw new Error(result.error);
      }
      const rows = result.data ?? [];
      const characterIds = rows
        .map((row) => Number(row.character_id))
        .filter((id) => Number.isFinite(id) && id > 0);
      const descriptionById = new Map<number, string | null>();

      const raidPowerById = new Map<number, number>();

      const raidCritById = new Map<number, number>();

      if (characterIds.length > 0) {
        const { data: masters, error } = await supabase
          .from('characters')
          .select('id,description,raid_power,raid_crit_bonus_bp')
          .in('id', characterIds);

        if (!error) {
          (masters ?? []).forEach((master) => {
            descriptionById.set(Number(master.id), master.description ?? null);

            raidPowerById.set(Number(master.id), Number(master.raid_power ?? 0));

            raidCritById.set(Number(master.id), Number(master.raid_crit_bonus_bp ?? 0));
          });
        }
      }

      return rows
        .map((row) => ({
          ...row,
          description: descriptionById.get(Number(row.character_id)) ?? row.description ?? null,

          raid_power: raidPowerById.get(Number(row.character_id)) ?? 0,

          raid_crit_bonus_bp: raidCritById.get(Number(row.character_id)) ?? 0,
        }))
        .sort((a, b) => a.sort_order - b.sort_order || a.character_uid.localeCompare(b.character_uid));
    },
    staleTime: 20_000,
  });
}

function useCharacterElementProfiles() {
  return useQuery<CharacterElementProfile[]>({
    queryKey: ['character-element-profiles'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('character_element_profiles')
        .select('character_id,element_budget,primary_element,primary_points,secondary_element,secondary_points');

      if (error) throw error;

      return (data ?? []).map((row) => ({
        character_id: Number(row.character_id),
        element_budget: Number(row.element_budget),
        primary_element: row.primary_element as ElementCode,
        primary_points: Number(row.primary_points),
        secondary_element: row.secondary_element ? row.secondary_element as ElementCode : null,
        secondary_points: Number(row.secondary_points ?? 0),
      }));
    },
    staleTime: 5 * 60_000,
  });
}

function useCharacterExpeditionProfiles() {
  return useQuery<CharacterExpeditionProfile[]>({
    queryKey: ['character-expedition-profiles'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('character_expedition_profiles')
        .select('character_id,specialty_code,profile_status')
        .eq('profile_status', 'ACTIVE');

      if (error) throw error;

      return (data ?? []).map((row) => ({
        character_id: Number(row.character_id),
        specialty_code: row.specialty_code as ExpeditionSpecialtyCode,
        profile_status: row.profile_status as CharacterExpeditionProfile['profile_status'],
      }));
    },
    staleTime: 5 * 60_000,
  });
}

function useCharacterRecruitmentStore() {
  return useQuery<StudentCharacterRecruitmentRow[]>({
    queryKey: ['character-s1-store'],
    queryFn: async () => {
      const result = await characterS1Rpc.myStore(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data ?? [];
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });
}

function profileHasElement(profile: CharacterElementProfile, element: ElementCode) {
  return profile.primary_element === element
    || (profile.secondary_element === element && profile.secondary_points > 0);
}

function getElementTendency(profile: CharacterElementProfile): TendencyKey {
  if (!profile.secondary_element || profile.secondary_points <= 0) return 'PURE';
  const ratio = profile.element_budget > 0 ? profile.primary_points / profile.element_budget : 0;
  if (ratio >= 0.8) return 'EXTREME';
  if (ratio >= 0.6) return 'SPECIALIZED';
  return 'BALANCED';
}

function getTendencyShortLabel(tendency: TendencyKey) {
  switch (tendency) {
    case 'PURE': return '순수';
    case 'EXTREME': return '극특화';
    case 'SPECIALIZED': return '특화';
    case 'BALANCED': return '균형';
  }
}

function getTendencyFullLabel(tendency: TendencyKey) {
  switch (tendency) {
    case 'PURE': return '순수형';
    case 'EXTREME': return '극특화';
    case 'SPECIALIZED': return '특화';
    case 'BALANCED': return '균형형';
  }
}

function getTierLabel(budget: number) {
  if (budget >= 10) return '최고급형';
  if (budget === 9) return '상급형';
  return '일반형';
}

function formatCritBonus(valueBp: number) {
  return `${(Number(valueBp) / 100).toLocaleString('ko-KR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function formatGold(value: number) {
  return Number(value).toLocaleString('ko-KR');
}
