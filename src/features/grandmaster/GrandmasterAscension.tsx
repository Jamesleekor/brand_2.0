// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터 전직 공통 연출 「N번째 각인」
// GM_ASCENSION_CINEMATIC_20261221
//
// 누가 그랜드마스터가 되든 같은 연출을 쓴다. 이름·몇 번째·선대 계보·각인 업적은
// 모두 DB 데이터(GmAscensionPayload)로 채워진다.
//
//  문(목격하기) → ① 선대 계보의 별자리 → ② 세 개의 시련이 빈자리로 모임
//  → 섬광 → ③ 전직(휘장, 이름은 봉인) → ④ 세계에 새겨지는 업적 → 피날레·찬가
//  → ⑤ 이름 공개: 한 글자씩 쾅·쾅·쾅 (GM_NAME_LAST_20261230 — 이름은 맨 마지막에만 드러난다)
//
// perspective: 'witness' = 다른 학생 화면, 'self' = 주인공 본인 화면
// =====================================================================
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { GmAscensionPayload, GmAscensionVoice } from '@/lib/rpc/grandmaster_trial_rpc';
import { grandmasterIconForYear } from '@/features/feature4/records_hall_assets';
import styles from './grandmasterAscension.module.css';

export type GmAscensionPerspective = 'witness' | 'self';
type Phase = 'gate' | 'lineage' | 'trials' | 'inherit' | 'flash' | 'crown' | 'inscription' | 'finale';

const BG_URL = `${import.meta.env.BASE_URL}records/Hall01_Pioneer_Grand-Master-History-bg.webp`;

// 고유어 서수·수량 (일곱 번째 / 여섯 명)
const ORDINAL_WORD = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯', '열일곱', '열여덟', '열아홉', '스무'];
const COUNT_WORD = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯', '열일곱', '열여덟', '열아홉', '스무'];
const ordinalWord = (n: number) => ORDINAL_WORD[n] ?? String(n);
const countWord = (n: number) => COUNT_WORD[n] ?? String(n);

const TRIALS = [
  // rgb: 시련마다 고유한 빛깔 (기억=달빛 은청, 각인=자수정, 정점=태양 금빛)
  { numeral: 'Ⅰ', name: '기억의 시련', epithet: '이 세계의 역사를 기억한 자', from: { x: 6, y: 104 }, rgb: [176, 208, 255] },
  { numeral: 'Ⅱ', name: '각인의 시련', epithet: '자신의 이름을 이 세계에 설계한 자', from: { x: 50, y: 108 }, rgb: [200, 158, 255] },
  { numeral: 'Ⅲ', name: '정점의 시련', epithet: '마지막 일주일, 모두의 위에 선 자', from: { x: 94, y: 104 }, rgb: [255, 212, 112] },
] as const;

// 선대가 한 명씩 강림하는 간격 (초)
const LINEAGE_FIRST_S = 1.3;
const LINEAGE_STEP_S = 0.6;
const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];
const romanNumeral = (n: number) => ROMAN[n] ?? String(n);

// =====================================================================
// 피날레 찬가 — 문구를 바꾸려면 여기만 고치면 된다. {N} 자리에 '일곱' 같은 서수가 들어간다.
// 넓은 화면: 왼쪽 기둥(HYMN_LEFT) → 오른쪽 기둥(HYMN_RIGHT) 순서로 한 줄씩 새겨진다.
// 좁은 화면(휴대폰): 같은 문장이 가운데에서 한 줄씩 차례로 떠올랐다 사라지고, 마지막 줄이 남는다.
// =====================================================================
const HYMN_LEFT = [
  '시간이 흘러 이 세계의 문이 닫히고,',
  '쌓아 온 모든 것이 바래어 간다 해도,',
  '단 하나 —',
  '그대의 이름만은 영원토록',
  '이 세계에 머물며 울려 퍼지리라',
];
const HYMN_RIGHT = [
  '선대의 빛을 계승하는 자여,',
  '유일한 {N} 번째 별이여',
  '그대에게 무한한 경의를',
  '오직 그대에게, 불멸의 찬가를',
];

// GM_ASCENSION_VOICE_20261222 — 찬가 목소리 버전 4종 (버전마다 문구가 조금씩 다르다)
//   sage(중후한 남성·부희주) = 위의 원래 찬가 / knight(젊은 기사왕) / goddess(여신) / mercy(자애로운 여성)
//   두 번째부터는 '같은 해에 먼저 깨어난 별'이 있으므로 오른쪽 첫 줄이 바뀐다.
//   '\n' = 화면에서 줄바꿈만 한다 (목소리 파일은 한 줄 그대로)
const HYMN_PEER_FIRST = '선대의 빛을 잇고,\n먼저 깨어난 별 곁에 나란히 빛나는 자여,';
interface HymnSet {
  left: string[];
  right: string[];
  /** GM_ASCENSION_VOICE_20261223 — 줄 사이 여백(ms). 버전마다 찬가 전체가 약 47초가 되도록 맞춘 값 */
  pacing?: { afterVoiceMs: number; columnGapMs: number; finalGapMs: number };
}
const HYMN_SETS: Record<GmAscensionVoice, HymnSet> = {
  sage: { left: HYMN_LEFT, right: HYMN_RIGHT },
  knight: {
    left: [
      '계절이 바뀌고 이 땅의 길이 끝난다 해도,',
      '그대가 걸어온 발자취는 지워지지 않으리니,',
      '기억하라\u00a0—',
      '그대가 이곳에서 이룬 모든 것은',
      '오래도록 이 세계의 노래가 되리라',
    ],
    right: [HYMN_PEER_FIRST, '유일한 {N} 번째 별이여', '그대의 길에 다함 없는 경의를', '오직 그대를 위해, 꺼지지 않는 찬가를'],
    pacing: { afterVoiceMs: 1120, columnGapMs: 1370, finalGapMs: 1900 }, // 찬가 약 47.5초
  },
  goddess: {
    left: [
      '흐르는 시간이 이 세계를 고요히 덮고,',
      '모든 빛이 저물어 간다 해도,',
      '오직 하나\u00a0—',
      '그대가 이곳에 새긴 이름과 위업은',
      '별빛이 되어 오래도록 기억되리라',
    ],
    right: [HYMN_PEER_FIRST, '유일한 {N} 번째 별이여', '그대에게 영원한 경의를', '오직 그대에게, 시들지 않는 찬가를'],
    pacing: { afterVoiceMs: 1080, columnGapMs: 1350, finalGapMs: 1860 }, // 찬가 약 47.5초
  },
  mercy: {
    left: [
      '세월이 흘러 이 세계의 등불이 하나둘 잠든다 해도,',
      '그대가 밝힌 빛만은 꺼지지 않으리니,',
      '부디\u00a0—',
      '그대가 이곳에서 쌓아 올린 날들이',
      '오래도록 이 세계에 남아 빛나기를',
    ],
    right: [HYMN_PEER_FIRST, '유일한 {N} 번째 별이여', '그대에게 끝없는 경의를', '오직 그대에게, 잠들지 않는 찬가를'],
  },
  // 고독한 검사 — 원래 게임의 찬가 짜임(부르는 말 → 영원 → 호칭 → 경의·찬가)을 따른 버전
  blade: {
    left: [
      '꺾이지 않는 검으로 끝내 정점에 올라',
      '선대의 별들 곁에 나란히 선 자여,',
      '모든 것이 바래져 잊힌다 해도,',
      '단 하나, 그대가 걸어온 길만은',
      '영원토록 이 세계에 새겨져 남으리라',
    ],
    right: ['나와 같은 강자여,', '유일한 {N} 번째 별이여', '그대에게 다함 없는 경의를', '오직 그대에게, 꺾이지 않는 찬가를'],
    pacing: { afterVoiceMs: 1470, columnGapMs: 1580, finalGapMs: 2180 }, // 찬가 약 47.5초
  },
};
const VOICE_LABEL: Record<GmAscensionVoice, string> = {
  sage: '중후한 남성 (7번째 · 부희주)',
  goddess: '여신 (8번째 전용)',
  knight: '젊은 기사왕 (9번째 전용)',
  blade: '고독한 검사 (10번째 전용)',
  mercy: '자애로운 여성 (녹음 없음)',
};
/** 전직 순서별 기본 목소리 (DB의 기본 배정과 같다) */
export const defaultVoiceForOrdinal = (n: number): GmAscensionVoice =>
  n === 8 ? 'goddess' : n === 9 ? 'knight' : n === 10 ? 'blade' : 'sage';
export const GM_ASCENSION_VOICES: Array<{ id: GmAscensionVoice; label: string }> =
  (Object.keys(VOICE_LABEL) as GmAscensionVoice[]).map((id) => ({ id, label: VOICE_LABEL[id] }));
const isVoice = (v: unknown): v is GmAscensionVoice => typeof v === 'string' && v in HYMN_SETS;
// 시간 배치: 피날레 2:46 → 찬가 아홉 줄이 음악 위에서 이어지고, 마지막 줄 '오직 그대에게, 불멸의 찬가를'이 3:23쯤
// 늘인 으뜸화음 위에서 울린 뒤 음악이 더 남았다가 사라진다 (3:49).
const HYMN_START_S = 1.2; // 피날레 시작 후 찬가가 시작되는 시점 (새 별이 켜진 뒤)
const HYMN_RISE_S = 2.6; // 한 줄이 아래에서 떠오르는 시간
const HYMN_VOICE_DELAY_MS = 350; // 글자가 떠오르기 시작한 뒤 목소리가 나오기까지
const HYMN_MIN_LINE_MS = 2400; // 내레이션이 없을 때 줄 사이 간격
const HYMN_AFTER_VOICE_MS = 350; // 말소리가 끝난 뒤 다음 줄까지 (그 사이를 앞 줄의 잔향이 채운다)
const HYMN_COLUMN_GAP_MS = 700; // 왼쪽 기둥 → 오른쪽 기둥
const HYMN_FINAL_GAP_MS = 1000; // 마지막 줄 앞의 한 박자

// =====================================================================
// 소리 — 모두 앱에 함께 들어 있다 (public/sounds/gm-ascension) · 파일이 없으면 소리만 빠지고 연출은 그대로
//   theme.mp3 / pearl.mp3 / impact.mp3 : 배경 음악·효과음
//   hymn/hymn-01.mp3 ~ hymn-09.mp3      : 찬가 내레이션 (한 줄에 한 파일, 대성당 잔향을 미리 입힌 파일)
//   {N}이 들어간 줄                      : hymn/hymn-07-7.mp3(일곱), hymn-07-8.mp3(여덟) … 처럼 서수 번호를 붙인다
//   목소리 버전                          : sage(중후한 남성)는 hymn/ 바로 아래, 나머지는 hymn/knight/ · hymn/goddess/ · hymn/mercy/
//   ※ 찬가 파일은 '말소리 + 약 3.4초 잔향 꼬리' 구조 → 말소리가 끝나면 잔향이 울리는 사이 다음 줄이 시작된다
// =====================================================================
const SOUND_ROOT = `${import.meta.env.BASE_URL}sounds/gm-ascension/`;
const HYMN_ROOT = `${SOUND_ROOT}hymn/`;
const HYMN_VOICE_TAIL_S = 3.35; // 찬가 파일 끝에 붙어 있는 잔향 꼬리 길이 (이만큼 남으면 '말소리 끝'으로 본다)
const BGM_URL = `${SOUND_ROOT}theme.mp3`; // Silians Theme (약 3분 33초) — 연출 전체가 이 음악의 재생 위치에 맞춰 진행된다
const SFX_PEARL_URL = `${SOUND_ROOT}pearl.mp3`; // 시련의 빛이 새 그랜드마스터의 자리에 꽂힐 때
const SFX_IMPACT_URL = `${SOUND_ROOT}impact.mp3`; // 선대 그랜드마스터가 강림할 때
const SFX_PEARL_VOLUME = 0.9;
const SFX_IMPACT_VOLUME = 0.85;
const BGM_VOLUME = 0.75;
const BGM_DUCK_VOLUME = 0.28; // 내레이션이 나오는 동안
const VOICE_VOLUME = 1;
const SOUND_PREF_KEY = 'brand:gm-ascension:sound';
const hymnVoiceUrl = (lineIndex: number, ordinal: number, voice: GmAscensionVoice = 'sage'): string => {
  const set = HYMN_SETS[voice] ?? HYMN_SETS.sage;
  const all = [...set.left, ...set.right];
  const no = String(lineIndex + 1).padStart(2, '0');
  const root = voice === 'sage' ? HYMN_ROOT : `${HYMN_ROOT}${voice}/`;
  return all[lineIndex]?.includes('{N}') ? `${root}hymn-${no}-${ordinal}.mp3` : `${root}hymn-${no}.mp3`;
};

// =====================================================================
// GM_NAME_LAST_20261230 — 이름은 찬가가 끝난 뒤 맨 마지막에 한 글자씩 박힌다
//   name-reveal.mp3 (약 33초): 고조 → 쾅(5.00) 쾅(6.25) 쾅(7.50, 음악의 가장 큰 박) → 절정 → 여운
//   그 전까지 화면에 나오는 이름(각인 업적 이름 속 이름 포함)은 모두 봉인(◆)으로 가린다
// =====================================================================
const REVEAL_URL = `${SOUND_ROOT}name-reveal.mp3`;
const REVEAL_HITS = [5.0, 6.25, 7.5]; // 음원 속 '쾅'의 위치 (초)
const REVEAL_DROP_S = 0.15; // 글자가 떨어지기 시작해 박히기까지
const REVEAL_BRAND_S = 9.4; // 브랜드 이름
const REVEAL_SETTLE_S = 13.4; // 큰 이름이 피날레 자리로 내려앉는 때
const REVEAL_SKIP_FROM_S = 2.6; // 찬가를 건너뛴 경우 음원을 시작하는 위치
const SEAL = '◆';
/** 문장 속 학생 이름(성을 뺀 이름 포함)을 봉인 문양으로 바꾼다 */
function sealName(text: string, fullName: string): string {
  const chars = Array.from(fullName);
  const given = chars.length >= 3 ? chars.slice(1).join('') : '';
  let out = text.split(fullName).join(SEAL.repeat(chars.length));
  if (given) out = out.split(given).join(SEAL.repeat(chars.length - 1));
  return out;
}
/** 글자 i가 몇 번째 '쾅'에 박히는가 (세 글자면 하나씩, 길면 앞 글자들이 첫 쾅에 함께) */
const hitIndexOf = (i: number, length: number) => Math.max(0, REVEAL_HITS.length - length + i);

const TRIAL_STEP_MS = 1500;

// =====================================================================
// 음악 큐 시트 (초) — 연출용으로 편집한 Silians Theme (theme.mp3, 약 3:42) 기준
//  편집 내용 (2026-12-22):
//   · 자막만 나오는 구간 5곳에서 음악을 한 마디(약 2.5초)씩 잘라 냄 → 클라이맥스 박자는 그대로 맞는다
//     (도입부 1.5초, '세 개의 시련', '하나의 빛으로', '정점의 문은', '선대의 빛이' 구간)
//   · 마지막 F# 으뜸화음을 길게 늘여, 찬가 마지막 줄 뒤에도 음악이 약 10초 남았다가 사라진다
//  0:00 고요한 도입 → 0:11.7~0:35 첫 상승(선대 강림) → 0:54~1:10 첫 클라이맥스(세 시련, 1:10.1 최강박)
//  → 정적의 골짜기(선대가 바라봄) → 1:57 재진입(계승) → 2:21.9 최대 클라이맥스(섬광·전직)
//  → 2:34 각인 → 2:46 피날레·찬가 → 3:15부터 늘인 으뜸화음 → 3:49 음악 끝 (2026-12-23: 여운 약 8초 늘림)
// =====================================================================
const CUE = {
  prologueCaption: 3.4,
  prologueCaptionOff: 10.9,
  arrivalsStart: 11.7,
  arrivalsSpan: 15.0, // (이전 값) 첫 강림 ~ 마지막 강림 (3초 간격)
  arrivalsSpanFast: 11.0, // GM_PEER_CONSTELLATION_20261222: 선대 강림을 조금 빠르게 (약 2.2초 간격)
  peerCaption: 23.9, // '그리고 2026년, 먼저 깨어난 별이 하나 있습니다.'
  peerArrive: 25.4, // 같은 해에 먼저 깨어난 별이 떠오름 (여럿이면 2초 간격)
  peerArriveGap: 2.0,
  peerCaptionOff: 33.2,
  slotOpen: 35.3,
  slotCaptionOff: 41.9,
  trialsIntro: 43.1,
  trialsIntroOff: 53.39,
  trials: [ // 카드 등장 → 빛 출발 (도착 = 출발 + 1.6초, PEARL)
    { card: 54.39, launch: 55.99 },
    { card: 60.39, launch: 62.05 }, // 1:03.65 강박에 도착
    { card: 66.59, launch: 68.53 }, // 1:10.13 최강박에 도착
  ],
  trialsOff: 71.99,
  unityCaption: 72.59,
  unityCaptionOff: 83.51,
  doorCaption: 85.51,
  doorCaptionOff: 96.85,
  valleyCaption: 99.45,
  awakenStart: 100.85,
  awakenSpan: 12.0, // (이전 값)
  awakenSpanFast: 7.5, // GM_PEER_CONSTELLATION_20261222: 선대에게 빛이 켜지는 장면을 조금 빠르게 (1.5초 간격)
  peerAwaken: 109.6, // 동시대 별에 새벽빛이 켜짐
  valleyCaptionOff: 115.85,
  inherit: 117.25, // 재진입
  threadsStart: 117.85,
  threadsSpan: 10.0, // 선대의 빛 6줄기 (2초 간격)
  threadsSpanWithPeers: 8.0, // 동시대 별이 있으면 선대의 빛을 조금 당기고
  greetCaption: 125.4, // '먼저 깨어난 별이, 그대를 맞이합니다.'
  peerThread: 127.3, // 동시대 별에서 마중 나오는 빛
  inheritCaption: 118.25,
  inheritCaptionOff: 131.56,
  dawnCaption: 133.16,
  tremble: 136.16,
  flash: 141.86, // 최대 클라이맥스 시작
  crown: 142.56,
  inscription: 154.16,
  finale: 166.16,
} as const;
const CROWN_NAME_START_S = 2.8; // 전직 화면에서 이름 첫 글자가 떠오르기 시작하는 때 (마지막 글자가 2:39.5 최강박 부근)
const CROWN_NAME_GAP_S = 1.0;
const spreadTimes = (start: number, span: number, n: number, maxGap: number): number[] => {
  if (n <= 0) return [];
  const gap = n <= 1 ? 0 : Math.min(maxGap, span / (n - 1));
  return Array.from({ length: n }, (_, i) => start + i * gap);
};
const FLASH_MS = 700;
const CROWN_MS = 5600;
const INSCRIPTION_MS = 7600;

/** 각인 글자를 단어별로 묶되, 글자마다 전체 순서(index)를 유지해 한 글자씩 새겨지게 한다 */
function engraveWords(text: string): Array<{ chars: Array<{ ch: string; index: number }> }> {
  let index = 0;
  return text.split(/\s+/).filter(Boolean).map((word) => ({
    chars: Array.from(word).map((ch) => ({ ch, index: index++ })),
  }));
}

function slotPosition(index: number, total: number, narrow = false): { x: number; y: number } {
  const t = total <= 1 ? 0.5 : index / (total - 1);
  // 좁은 세로 화면(휴대폰)에서는 위아래로 엇갈려 배치해 이름이 겹치지 않게 한다
  if (narrow) return { x: 9 + 82 * t, y: 17 - Math.sin(Math.PI * t) * 4 + (index % 2 === 1 ? 8 : 0) };
  return { x: 9 + 82 * t, y: 23 - Math.sin(Math.PI * t) * 9 };
}

// =====================================================================
// GM_PEER_CONSTELLATION_20261222 — 같은 해의 그랜드마스터 = 「올해의 별자리」
//  · 선대(다른 해)는 위쪽 금빛 계보, 같은 해에 먼저 깨어난 별(동시대)은 따로 은빛·새벽빛 별자리를 이룬다
//  · 새 그랜드마스터는 올해 별자리의 다음 자리에 들어가고, 네 번째 별이 들어오면 별자리가 완성된다
// =====================================================================
const PEER_CONSTELLATION_NAME = '새벽의 별자리'; // 올해 별자리가 네 별로 완성될 때 붙는 이름 (바꾸려면 여기만)
const PEER_CONSTELLATION_SIZE = 4;
const PEER_RGB = [196, 222, 255] as const; // 동시대 별의 빛깔 (은빛·새벽빛)
const PEER_NEW_RGB = [236, 246, 255] as const;
// 올해 별자리의 네 자리 (화면 %), 1 → 2 → 3 → 4 순서로 채워지고 4 → 1로 닫힌다
 // 피날레에서 네 번째 별이 들어와 별자리가 닫히는 시간 (초): 새 연결 0.5~1.6 → 닫는 빛 2.2~3.5 → 이름 3.8
const PEER_COMPLETE_TITLE_S = 3.8;
const PEER_COMPLETE_HYMN_DELAY_S = 3.6; // 완성 장면이 있으면 찬가를 그만큼 늦게 시작
const PEER_SLOTS_WIDE = [{ x: 73, y: 11 }, { x: 86, y: 8.5 }, { x: 93, y: 21.5 }, { x: 80, y: 25.5 }];
const PEER_SLOTS_NARROW = [{ x: 17, y: 34.5 }, { x: 39, y: 40 }, { x: 61, y: 34.5 }, { x: 83, y: 40 }];

/** 선대(위쪽 계보) 자리 — 동시대 별이 있으면 오른쪽을 비워 둔다 */
function elderPosition(index: number, total: number, narrow: boolean, withPeers: boolean): { x: number; y: number } {
  const t = total <= 1 ? 0.5 : index / (total - 1);
  if (narrow) return { x: 12 + 76 * t, y: 11.5 + (index % 2 === 1 ? 8 : 0) };
  if (!withPeers) return slotPosition(index, total + 1, false);
  return { x: 7 + 56 * t, y: 23 - Math.sin(Math.PI * t) * 9 };
}
function peerPosition(index: number, narrow: boolean): { x: number; y: number } {
  const slots = narrow ? PEER_SLOTS_NARROW : PEER_SLOTS_WIDE;
  return slots[Math.min(index, slots.length - 1)];
}

function yearOf(payload: GmAscensionPayload): number {
  const source = payload.promoted_at ? new Date(payload.promoted_at) : new Date();
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(source));
}

function useViewportSize(): { w: number; h: number } {
  const read = () => ({
    w: typeof window === 'undefined' ? 1366 : window.innerWidth,
    h: typeof window === 'undefined' ? 768 : window.innerHeight,
  });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

interface GrandmasterAscensionProps {
  payload: GmAscensionPayload;
  perspective: GmAscensionPerspective;
  /** 교사 미리보기 — 상단에 미리보기 바가 붙는다 */
  preview?: boolean;
  onClose: () => void;
  onOpenRecords?: () => void;
  onPerspectiveChange?: (next: GmAscensionPerspective) => void;
  /** GM_ASCENSION_SEEN_20261222 — '건너뛰기'를 누르거나 피날레까지 본 순간 한 번 호출 (학생 화면: 다시 안 뜨게 기록) */
  onDismissed?: () => void;
}

export function GrandmasterAscension(props: GrandmasterAscensionProps) {
  // 처음부터 다시 보기 = key를 바꿔 새로 마운트
  const [runKey, setRunKey] = useState(0);
  return <AscensionRun key={`${runKey}:${props.perspective}`} {...props} onReplay={() => setRunKey((k) => k + 1)} />;
}

function AscensionRun({
  payload, perspective, preview = false, onClose, onOpenRecords, onPerspectiveChange, onReplay, onDismissed,
}: GrandmasterAscensionProps & { onReplay: () => void }) {
  // GM_ASCENSION_SEEN_20261222 — '본 것' 기록은 한 번만
  const dismissedRef = useRef(false);
  const dismissOnce = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    onDismissed?.();
  };
  const reduced = usePrefersReducedMotion();
  const viewport = useViewportSize();
  const [phase, setPhase] = useState<Phase>('gate');
  // 피날레까지 왔으면 본 것으로 기록 (GM_ASCENSION_SEEN_20261222)
  useEffect(() => {
    if (phase === 'finale') dismissOnce();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  const [trialStep, setTrialStep] = useState(-1); // 화면에 보이는 시련 카드 (0~2)
  const [launched, setLaunched] = useState(0); // 출발한 시련의 빛 수
  const [charge, setCharge] = useState(0); // 빈자리에 모인 빛 (0~3)
  const [shake, setShake] = useState(false);
  const [tremble, setTremble] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [arrived, setArrived] = useState(0); // 강림한 선대 수
  const [slotOpen, setSlotOpen] = useState(false); // 일곱 번째 자리가 깨어났는가
  const [awakened, setAwakened] = useState(0); // 새 자리를 바라보는 선대 수 (정적의 골짜기)
  const [threads, setThreads] = useState(0); // 이어진 선대의 빛 수 (계승)
  const [caption, setCaption] = useState<{ id: string; lines: string[] } | null>(null);
  // GM_NAME_LAST_20261230 — 이름 공개
  const [revealing, setRevealing] = useState(false); // 공개 장면이 화면에 떠 있는가
  const [dropped, setDropped] = useState(0); // 떨어진 타격 수 (0~3)
  const [slam, setSlam] = useState(0); // 화면을 흔드는 타격 (0 = 없음)
  const [brandShown, setBrandShown] = useState(false);
  const [named, setNamed] = useState(false); // 이름이 밝혀졌는가 → 그 전까지는 모두 봉인
  const [canSkipHymn, setCanSkipHymn] = useState(false);
  const revealStarted = useRef(false);
  const revealAudioRef = useRef<HTMLAudioElement | null>(null);
  const revealRaf = useRef(0);
  const timers = useRef<number[]>([]);

  const isSelf = perspective === 'self';
  const selfHint = isSelf && named; // 이름이 밝혀지기 전에는 주인공 화면도 다른 학생과 같은 문구를 쓴다
  const name = payload.student_name;
  const ordinal = payload.ordinal;
  const lineage = useMemo(
    () => [...(payload.lineage ?? [])].filter((e) => e.order < ordinal).sort((a, b) => a.order - b.order),
    [payload.lineage, ordinal],
  );
  const narrow = viewport.w < 640;
  const year = payload.year ?? yearOf(payload);
  // GM_PEER_CONSTELLATION_20261222 — 선대(다른 해) / 동시대(같은 해) 나누기. 순서: 선대 → 동시대
  const elders = useMemo(() => lineage.filter((e) => (e.year ?? 2023) !== year), [lineage, year]);
  const peers = useMemo(() => lineage.filter((e) => (e.year ?? 2023) === year), [lineage, year]);
  const ordered = useMemo(() => [...elders, ...peers], [elders, peers]);
  const withPeers = peers.length > 0;
  // 이번 전직으로 올해 별자리가 완성되는가 (네 번째 별)
  const completes = withPeers && peers.length + 1 === PEER_CONSTELLATION_SIZE;
  const posOf = (k: number) => (k < elders.length
    ? elderPosition(k, elders.length, narrow, withPeers)
    : peerPosition(k - elders.length, narrow));
  const newSlot = withPeers
    ? peerPosition(peers.length, narrow)
    : narrow ? { x: 50, y: 33 } : slotPosition(elders.length, elders.length + 1, false);
  const voice: GmAscensionVoice = isVoice(payload.voice) ? payload.voice : 'sage';
  const hymnSet = HYMN_SETS[voice];
  const emblemUrl = grandmasterIconForYear(year);
  const veil = (text: string | null) => (text && !named ? sealName(text, name) : text);
  const achievementName = veil(payload.inscription?.name?.replace(/[「」]/g, '').trim() || null);
  const quote = veil(payload.inscription?.origin_quote?.trim() || null);
  const condition = veil(payload.inscription?.condition?.trim() || null);

  // 휘장 이미지를 문 화면에서 미리 받아 둔다 (선대가 강림할 때 빈칸으로 보이지 않게)
  useEffect(() => {
    const urls = new Set([emblemUrl, ...lineage.map((e) => grandmasterIconForYear(e.year ?? 2023))]);
    urls.forEach((url) => { const img = new Image(); img.src = url; });
  }, [emblemUrl, lineage]);

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  // ---------------- 소리 (배경 음악 + 찬가 내레이션) ----------------
  const [soundOn, setSoundOn] = useState<boolean>(() => {
    try { return window.localStorage.getItem(SOUND_PREF_KEY) !== 'off'; } catch { return true; }
  });
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;
  const bgmRef = useRef<HTMLAudioElement | null>(null);
  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const voiceCache = useRef(new Map<string, HTMLAudioElement>());
  const rampRef = useRef<number | null>(null);

  const rampBgm = useCallback((target: number, ms: number) => {
    const bgm = bgmRef.current;
    if (!bgm) return;
    if (rampRef.current) window.clearInterval(rampRef.current);
    const from = bgm.volume;
    const steps = Math.max(1, Math.round(ms / 50));
    let n = 0;
    rampRef.current = window.setInterval(() => {
      n += 1;
      const v = from + (target - from) * (n / steps);
      try { bgm.volume = Math.max(0, Math.min(1, v)); } catch { /* 일부 기기는 음량 조절 불가 */ }
      if (n >= steps && rampRef.current) { window.clearInterval(rampRef.current); rampRef.current = null; }
    }, 50);
  }, []);

  const startSound = (onMusicFail: () => void) => {
    // '목격하기'를 누른 순간에 시작해야 브라우저가 소리를 허용한다
    // 소리를 꺼 둔 경우에도 음악은 '음소거 상태로' 재생해서 연출의 시계로 쓴다
    try {
      const bgm = new Audio(BGM_URL);
      bgm.loop = false;
      bgm.preload = 'auto';
      bgm.volume = 0;
      bgm.muted = !soundOnRef.current;
      bgm.onerror = () => onMusicFail();
      bgmRef.current = bgm;
      void bgm.play().then(() => rampBgm(BGM_VOLUME, 1800)).catch(() => onMusicFail());
    } catch { onMusicFail(); }
    // 효과음 미리 받아 두기
    [SFX_PEARL_URL, SFX_IMPACT_URL].forEach((url) => {
      try { const a = new Audio(); a.preload = 'auto'; a.src = url; } catch { /* noop */ }
    });
    // 이름 공개 음원 미리 받아 두기 (GM_NAME_LAST_20261230)
    try {
      const a = new Audio();
      a.preload = 'auto';
      a.src = REVEAL_URL;
      revealAudioRef.current = a;
    } catch { /* noop */ }
    // 찬가 내레이션 미리 받아 두기
    [...hymnSet.left, ...hymnSet.right].forEach((_, i) => {
      const url = hymnVoiceUrl(i, ordinal, voice);
      if (voiceCache.current.has(url)) return;
      try {
        const a = new Audio();
        a.preload = 'auto';
        a.src = url;
        voiceCache.current.set(url, a);
      } catch { /* noop */ }
    });
  };

  // 찬가 한 줄 재생 — '말소리가 끝난 순간' 다음 줄로 넘어가고, 잔향 꼬리는 그대로 울리게 둔다.
  // 배경 음악은 마지막 줄의 잔향까지 완전히 끝난 뒤에만 다시 올린다 (줄마다 음악이 출렁이지 않게).
  const playVoice = useCallback((url: string) => new Promise<void>((resolve) => {
    if (!soundOnRef.current) { resolve(); return; }
    let finished = false;
    let poll = 0;
    const audio = voiceCache.current.get(url) ?? new Audio(url);
    const speechDone = () => {
      if (finished) return;
      finished = true;
      if (poll) window.clearInterval(poll);
      resolve();
    };
    const fullyEnded = () => {
      audio.onended = null;
      audio.onerror = null;
      speechDone();
      if (voiceRef.current === audio) {
        voiceRef.current = null;
        if (!revealStarted.current) rampBgm(BGM_VOLUME, 1400); // 이름 공개가 시작됐으면 음악을 다시 올리지 않는다
      }
    };
    try {
      voiceRef.current = audio;
      audio.currentTime = 0;
      audio.volume = VOICE_VOLUME;
      audio.muted = !soundOnRef.current;
      audio.onended = fullyEnded;
      audio.onerror = fullyEnded;
      rampBgm(BGM_DUCK_VOLUME, 500);
      void audio.play().catch(fullyEnded);
      poll = window.setInterval(() => {
        const d = audio.duration;
        if (Number.isFinite(d) && d > HYMN_VOICE_TAIL_S + 0.3 && audio.currentTime >= d - HYMN_VOICE_TAIL_S) speechDone();
      }, 40);
      window.setTimeout(fullyEnded, 20000); // 안전장치
    } catch {
      fullyEnded();
    }
  }), [rampBgm]);

  const hymnAudio = useMemo(() => ({
    voiceUrl: (lineIndex: number) => hymnVoiceUrl(lineIndex, ordinal, voice),
    playVoice,
  }), [ordinal, voice, playVoice]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try { window.localStorage.setItem(SOUND_PREF_KEY, next ? 'on' : 'off'); } catch { /* noop */ }
    if (bgmRef.current) bgmRef.current.muted = !next;
    if (voiceRef.current) voiceRef.current.muted = !next;
    if (revealAudioRef.current) revealAudioRef.current.muted = !next;
    voiceCache.current.forEach((a) => { a.muted = !next; }); // 앞 줄의 잔향 꼬리까지 함께
  };

  // 화면을 닫으면 소리를 모두 멈춘다
  useEffect(() => () => {
    if (rampRef.current) window.clearInterval(rampRef.current);
    try { bgmRef.current?.pause(); } catch { /* noop */ }
    try { voiceRef.current?.pause(); } catch { /* noop */ }
    window.cancelAnimationFrame(revealRaf.current);
    try { revealAudioRef.current?.pause(); } catch { /* noop */ }
    voiceCache.current.forEach((a) => { try { a.pause(); a.src = ''; } catch { /* noop */ } });
  }, []);

  const at = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  // ---------------- 음악 위치에 맞춘 진행 (큐 엔진) ----------------
  // 기본은 음악의 재생 위치(currentTime)를 시계로 쓴다 → 음악이 버퍼링으로 멈추면 화면도 같이 기다린다.
  // 음악을 못 불러오면 그 순간부터 일반 시계로 같은 속도로 이어 간다.
  const clockRef = useRef({ mode: 'music' as 'music' | 'wall', wallStart: 0, wallOffset: 0, last: 0, lastAdvance: 0 });
  const cuesRef = useRef<Array<{ t: number; fn: () => void; done: boolean }>>([]);
  const rafRef = useRef(0);
  const switchToWall = useCallback(() => {
    const c = clockRef.current;
    if (c.mode === 'wall') return;
    c.mode = 'wall';
    c.wallOffset = c.last;
    c.wallStart = performance.now();
  }, []);
  const nowSec = useCallback(() => {
    const c = clockRef.current;
    const bgm = bgmRef.current;
    if (c.mode === 'music' && bgm) {
      const t = bgm.currentTime;
      if (t > c.last + 0.001) { c.last = t; c.lastAdvance = performance.now(); }
      else if (!bgm.ended && performance.now() - c.lastAdvance > 6000) switchToWall(); // 6초 넘게 멈춰 있으면
      if (bgm.ended) { c.mode = 'wall'; c.wallOffset = c.last; c.wallStart = performance.now(); }
      return c.mode === 'music' ? c.last : c.wallOffset + (performance.now() - c.wallStart) / 1000;
    }
    return c.wallOffset + (performance.now() - c.wallStart) / 1000;
  }, [switchToWall]);
  useEffect(() => () => window.cancelAnimationFrame(rafRef.current), []);

  // GM_PEER_CONSTELLATION_20261222 — 선대 강림·각성을 조금 빠르게, 그 뒤에 '같은 해에 먼저 깨어난 별'이 이어진다
  const lineageTimes = useMemo(() => [
    ...spreadTimes(CUE.arrivalsStart, CUE.arrivalsSpanFast, elders.length, 2.2),
    ...peers.map((_, j) => CUE.peerArrive + j * CUE.peerArriveGap),
  ], [elders.length, peers]);
  const awakenTimes = useMemo(() => [
    ...spreadTimes(CUE.awakenStart, CUE.awakenSpanFast, elders.length, 1.5),
    ...peers.map((_, j) => CUE.peerAwaken + j * 1.4),
  ], [elders.length, peers]);
  const threadTimes = useMemo(() => [
    ...spreadTimes(CUE.threadsStart, withPeers ? CUE.threadsSpanWithPeers : CUE.threadsSpan, elders.length, 2.0),
    ...peers.map((_, j) => CUE.peerThread + j * 1.3),
  ], [elders.length, peers, withPeers]);

  const playSfx = (url: string, volume: number) => {
    if (!soundOnRef.current) return;
    try {
      const a = new Audio(url);
      a.volume = volume;
      void a.play().catch(() => { /* 파일 없음 · 재생 불가 */ });
    } catch { /* noop */ }
  };

  const buildCues = () => {
    const cues: Array<{ t: number; fn: () => void }> = [];
    const add = (t: number, fn: () => void) => cues.push({ t, fn });
    const say = (id: string, ...lines: string[]) => () => setCaption({ id, lines });
    const hush = (id: string) => () => setCaption((c) => (c && c.id === id ? null : c));
    const predecessors = countWord(lineage.length);
    const nth = ordinalWord(ordinal);

    add(0, () => setPhase('lineage'));
    add(4, () => setCanSkip(true));
    add(CUE.prologueCaption, lineage.length > 0
      ? say('prologue', '이 세계의 그랜드마스터는', `지금까지 단 ${predecessors} 명뿐이었습니다.`)
      : say('prologue', '이 세계에는 아직', '그랜드마스터가 없었습니다.'));
    add(CUE.prologueCaptionOff, hush('prologue'));
    lineageTimes.forEach((t, i) => add(t, () => {
      setArrived(i + 1);
      playSfx(SFX_IMPACT_URL, i < elders.length ? SFX_IMPACT_VOLUME : SFX_IMPACT_VOLUME * 0.7);
    }));
    if (withPeers) {
      // 같은 해에 먼저 깨어난 별
      add(CUE.peerCaption, say('peers', `그리고 ${year}년,`, peers.length === 1
        ? '먼저 깨어난 별이 하나 있습니다.'
        : `먼저 깨어난 ${countWord(peers.length)} 별이 있습니다.`));
      add(CUE.peerCaptionOff, hush('peers'));
    }
    add(CUE.slotOpen, () => { setSlotOpen(true); setCaption({ id: 'slot', lines: ['그리고 오늘,', `${nth} 번째 자리가 깨어납니다.`] }); });
    add(CUE.slotCaptionOff, hush('slot'));
    add(CUE.trialsIntro, say('trials', '정점에 닿으려는 자는', '세 개의 시련을 넘어야 한다.'));
    add(CUE.trialsIntroOff, hush('trials'));
    CUE.trials.forEach((tr, i) => {
      add(tr.card, () => { setPhase('trials'); setTrialStep(i); });
      add(tr.launch, () => setLaunched(i + 1));
      add(tr.launch + COMET_FLIGHT_MS / 1000, () => { setCharge(i + 1); playSfx(SFX_PEARL_URL, SFX_PEARL_VOLUME); });
    });
    add(CUE.trialsOff, () => setTrialStep(-1));
    add(CUE.unityCaption, say('unity', '세 개의 시련이,', '하나의 빛으로 모였습니다.'));
    add(CUE.unityCaptionOff, hush('unity'));
    add(CUE.doorCaption, say('door', '그러나 정점의 문은', '홀로 열리지 않습니다.'));
    add(CUE.doorCaptionOff, hush('door'));
    if (lineage.length > 0) {
      add(CUE.valleyCaption, withPeers
        ? say('valley', '선대의 별들과 먼저 깨어난 별이', '그대를 바라봅니다.')
        : say('valley', '선대의 별들이', '그대를 바라봅니다.'));
      awakenTimes.forEach((t, i) => add(t, () => setAwakened(i + 1)));
      add(CUE.valleyCaptionOff, hush('valley'));
      add(CUE.inherit, () => setPhase('inherit'));
      threadTimes.forEach((t, i) => add(t, () => setThreads(i + 1)));
      add(CUE.inheritCaption, say('inherit', '선대의 빛이,', '그대에게로 이어집니다.'));
      if (withPeers) {
        add(CUE.greetCaption, say('greet', '먼저 깨어난 별이,', '그대를 맞이합니다.'));
        add(CUE.inheritCaptionOff, hush('greet'));
      } else {
        add(CUE.inheritCaptionOff, hush('inherit'));
      }
    }
    add(CUE.dawnCaption, say('dawn', '이제 —', `${nth} 번째 별이 깨어납니다.`));
    add(CUE.tremble, () => setTremble(true));
    add(CUE.flash, () => {
      setCaption(null);
      setTremble(false);
      setPhase('flash');
      setShake(true);
      setBurstKey((k) => k + 1);
    });
    add(CUE.flash + 0.64, () => setShake(false));
    add(CUE.crown, () => setPhase('crown'));
    add(CUE.inscription, () => setPhase('inscription'));
    add(CUE.finale, () => { setPhase('finale'); setCanSkip(false); at(3000, () => setCanSkipHymn(true)); });
    return cues.sort((a, b) => a.t - b.t).map((c) => ({ ...c, done: false }));
  };

  const runCues = () => {
    const tick = () => {
      const t = nowSec();
      for (const cue of cuesRef.current) {
        if (cue.done) continue;
        if (cue.t > t) break;
        cue.done = true;
        cue.fn();
      }
      if (cuesRef.current.some((c) => !c.done)) rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  };

  const begin = () => {
    clearTimers();
    const c = clockRef.current;
    c.mode = 'music';
    c.last = 0;
    c.lastAdvance = performance.now();
    c.wallStart = performance.now();
    c.wallOffset = 0;
    startSound(switchToWall);
    cuesRef.current = buildCues();
    runCues();
  };

  const skipToEnd = () => {
    dismissOnce(); // 건너뛰기 = 본 것으로 기록 → 다음부터 다시 뜨지 않는다
    // 피날레 직전까지의 상태를 한 번에 맞추고, 음악도 피날레 위치로 옮긴다
    cuesRef.current.forEach((cue) => { if (cue.t < CUE.finale) cue.done = true; });
    setCaption(null);
    setTremble(false);
    setShake(false);
    setTrialStep(-1);
    setArrived(lineage.length);
    setSlotOpen(true);
    setAwakened(lineage.length);
    setThreads(lineage.length);
    setLaunched(TRIALS.length);
    setCharge(3);
    setCanSkip(false);
    const clock = clockRef.current;
    const bgm = bgmRef.current;
    if (clock.mode === 'music' && bgm) {
      try { bgm.currentTime = CUE.finale; clock.last = CUE.finale; clock.lastAdvance = performance.now(); } catch { switchToWall(); }
    }
    if (clock.mode === 'wall') { clock.wallOffset = CUE.finale; clock.wallStart = performance.now(); }
  };

  // ---------------- 이름 공개 (GM_NAME_LAST_20261230) ----------------
  // 찬가의 마지막 줄이 끝나면 시작. 공개 음원의 재생 위치를 시계로 쓰고, 재생이 안 되면 일반 시계로 이어 간다.
  const beginReveal = (skipped = false) => {
    if (revealStarted.current) return;
    revealStarted.current = true;
    setCanSkipHymn(false);
    if (skipped) {
      voiceRef.current = null;
      voiceCache.current.forEach((a) => { try { a.pause(); } catch { /* noop */ } });
    }
    rampBgm(0, skipped ? 500 : 1800);
    setRevealing(true);

    const from = skipped ? REVEAL_SKIP_FROM_S : 0;
    const audio = revealAudioRef.current;
    const clock = { mode: 'wait' as 'wait' | 'audio' | 'wall', last: from, mark: performance.now() };
    const toWall = () => { clock.mode = 'wall'; clock.mark = performance.now() - (clock.last - from) * 1000; };
    if (audio) {
      try {
        audio.currentTime = from;
        audio.volume = 1;
        audio.muted = !soundOnRef.current;
        void audio.play()
          .then(() => { if (clock.mode === 'wait') { clock.mode = 'audio'; clock.mark = performance.now(); } else audio.pause(); })
          .catch(() => { if (clock.mode === 'wait') toWall(); });
      } catch { toWall(); }
    } else toWall();
    const now = () => {
      if (clock.mode === 'wall') return from + (performance.now() - clock.mark) / 1000;
      if (clock.mode === 'wait') {
        if (performance.now() - clock.mark > 1500) toWall();
        return clock.last;
      }
      const t = audio?.currentTime ?? clock.last;
      if (t > clock.last + 0.001) { clock.last = t; clock.mark = performance.now(); }
      else if (performance.now() - clock.mark > 2500) toWall();
      return clock.last;
    };

    const cues: Array<{ t: number; fn: () => void }> = [];
    REVEAL_HITS.forEach((hit, i) => {
      cues.push({ t: hit - REVEAL_DROP_S, fn: () => setDropped(i + 1) });
      cues.push({ t: hit, fn: () => { setSlam(i + 1); setBurstKey((k) => k + 1); at(800, () => setSlam((v) => (v === i + 1 ? 0 : v))); } });
    });
    cues.push({ t: REVEAL_BRAND_S, fn: () => setBrandShown(true) });
    cues.push({ t: REVEAL_SETTLE_S, fn: () => { setNamed(true); setRevealing(false); } });
    let next = 0;
    const tick = () => {
      const t = now();
      while (next < cues.length && cues[next].t <= t) { cues[next].fn(); next += 1; }
      if (next < cues.length) revealRaf.current = window.requestAnimationFrame(tick);
    };
    revealRaf.current = window.requestAnimationFrame(tick);
  };

  // 미리보기: ESC로 닫기
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onClose]);

  // 첫 '쾅'부터 이름이 내려앉을 때까지는 뒤 장면을 그리지 않는다 (구형 기기에서 끊기지 않게)
  const behind: CSSProperties | undefined = revealing && dropped > 0 ? { visibility: 'hidden' } : undefined;
  const showArc = phase === 'lineage' || phase === 'trials' || phase === 'inherit' || phase === 'finale';
  const slotTarget = { x: (newSlot.x / 100) * viewport.w, y: (newSlot.y / 100) * viewport.h };
  const trialSources: LightSource[] = TRIALS.map((tr, i) => ({
    x: (tr.from.x / 100) * viewport.w, y: (tr.from.y / 100) * viewport.h,
    rgb: tr.rgb, bend: -(i - 1) * 0.12, lift: 0.32, size: 1,
  }));
  const threadSources: LightSource[] = ordered.map((_, i) => {
    const pos = posOf(i);
    const isPeer = i >= elders.length;
    // 동시대 별의 빛은 '마중' — 가깝고 부드럽게, 새벽빛으로
    return { x: (pos.x / 100) * viewport.w, y: (pos.y / 100) * viewport.h, rgb: isPeer ? [...PEER_RGB] : [255, 214, 120], bend: isPeer ? 0.18 : 0, lift: isPeer ? -0.04 : -0.09, size: isPeer ? 0.7 : 0.55 };
  });
  const px = (p: { x: number; y: number }) => ({ x: (p.x / 100) * viewport.w, y: (p.y / 100) * viewport.h });
  const rootStyle = { '--bg-url': `url("${BG_URL}")` } as CSSProperties;

  return (
    <div
      className={`${styles.root} ${shake ? styles.shake : ''} ${slam === 0 ? '' : slam === REVEAL_HITS.length ? styles.slamHard : slam % 2 ? styles.slamA : styles.slamB} ${tremble ? styles.tremble : ''}`}
      style={rootStyle}
      role="dialog"
      aria-modal="true"
      aria-label={`${ordinalWord(ordinal)} 번째 그랜드마스터 전직 연출`}
    >
      <div className={`${styles.bg} ${phase !== 'gate' ? styles.bgOn : ''} ${phase === 'crown' || phase === 'finale' || (phase === 'trials' && charge >= 2) || (phase === 'inherit' && threads >= 3) ? styles.bgBright : ''}`} style={behind} />
      <EmberField burstKey={burstKey} reduced={reduced} intense={phase !== 'gate'} front={revealing} />
      <div className={styles.vignette} />

      {preview && (
        <div className={styles.previewBar}>
          <span>미리보기 · 학생 화면에는 나가지 않습니다</span>
          {onPerspectiveChange && (
            <>
              <button type="button" data-active={!isSelf} onClick={() => onPerspectiveChange('witness')}>다른 학생 화면</button>
              <button type="button" data-active={isSelf} onClick={() => onPerspectiveChange('self')}>주인공 화면</button>
            </>
          )}
          <button type="button" onClick={onReplay}>처음부터</button>
          <button type="button" onClick={onClose}>닫기</button>
        </div>
      )}

      {/* ---------------- 문 ---------------- */}
      <AnimatePresence>
        {phase === 'gate' && (
          <motion.div
            key="gate"
            className={styles.gate}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.06, transition: { duration: 0.9 } }}
            transition={{ duration: 1.2 }}
          >
            <div className={styles.gateRing} />
            <div className={styles.kicker}>B.R.A.N.D · 세계 공지</div>
            <div className={styles.gateTitle}>
              {selfHint ? <>당신을 기다리던<br />정점의 문이 열렸습니다</> : <>정점의 문이<br />열렸습니다</>}
            </div>
            <div className={styles.gateSub}>
              {selfHint ? '이 순간은 당신의 것입니다.' : '이 세계의 역사가 바뀌는 순간입니다. 지금, 함께 목격하십시오.'}
            </div>
            <button type="button" className={styles.gateButton} onClick={begin} autoFocus>
              {selfHint ? '문을 넘는다' : '목격하기'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 계보의 별자리 ---------------- */}
      <AnimatePresence>
        {showArc && (
          <motion.div
            key="arc"
            className={styles.arc}
            style={behind}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -40, transition: { duration: 0.5 } }}
            transition={{ duration: 0.8 }}
          >
            {/* 계보 제목 */}
            <motion.div
              className={styles.lineageTitle}
              initial={{ opacity: 0, letterSpacing: '1em' }}
              animate={{ opacity: 1, letterSpacing: '0.55em' }}
              transition={{ delay: phase === 'lineage' ? 0.4 : 0.2, duration: 1.4, ease: 'easeOut' }}
            >
              그랜드마스터의 계보
            </motion.div>

            {/* 별자리 빛줄기: 선대가 강림할 때마다 앞 사람과 빛줄기로 엮이고, 피날레에 새 그랜드마스터가 이어진다 */}
            <LineageBeams
              points={elders.map((_, i) => px(posOf(i)))}
              newPoint={withPeers ? px(posOf(elders.length)) : px(newSlot)}
              linked={Math.max(0, Math.min(arrived, elders.length) - 1)}
              newLinked={withPeers ? arrived > elders.length : phase === 'finale'}
              newInstant={withPeers}
              newRgb={withPeers ? PEER_RGB : undefined}
              instant={phase === 'finale'}
              reduced={reduced}
            />
            {/* GM_PEER_CONSTELLATION_20261222 — 올해의 별자리 (은빛·새벽빛) */}
            {withPeers && (
              <LineageBeams
                points={peers.map((_, j) => px(posOf(elders.length + j)))}
                newPoint={px(newSlot)}
                linked={Math.max(0, arrived - elders.length - 1)}
                newLinked={phase === 'finale'}
                closeLoop={completes && phase === 'finale'}
                rgb={PEER_RGB}
                newRgb={PEER_NEW_RGB}
                instant={phase === 'finale'}
                reduced={reduced}
              />
            )}
            {/* 올해 별자리의 아직 비어 있는 자리 — 희미한 빈 별자리 */}
            {withPeers && Array.from({ length: PEER_CONSTELLATION_SIZE - peers.length - 1 }, (_, k) => {
              const pos = peerPosition(peers.length + 1 + k, narrow);
              return (
                <motion.div
                  key={`socket-${k}`}
                  style={{ position: 'absolute', left: `${pos.x}%`, top: `${pos.y}%` }}
                  initial={phase === 'finale' ? false : { opacity: 0 }}
                  animate={{ opacity: arrived > elders.length || phase === 'finale' ? 1 : 0 }}
                  transition={{ duration: 1.6, delay: phase === 'finale' ? 0 : 0.6 + k * 0.3 }}
                  aria-hidden
                >
                  <div className={styles.peerSocket} />
                </motion.div>
              );
            })}
            {withPeers && (
              <motion.div
                className={`${styles.peerTitle} ${completes && phase === 'finale' ? styles.peerTitleComplete : ''}`}
                style={narrow
                  ? { left: '50%', top: '28%' } // 휴대폰: 올해 별자리 위쪽
                  : { left: `${PEER_SLOTS_WIDE.reduce((a, b) => a + b.x, 0) / PEER_SLOTS_WIDE.length}%`, top: `${Math.max(...PEER_SLOTS_WIDE.map((q) => q.y)) + 13}%` }}
                initial={phase === 'finale' ? false : { opacity: 0 }}
                animate={{ opacity: arrived > elders.length || phase === 'finale' ? 1 : 0 }}
                transition={{ duration: 1.4 }}
              >
                {completes && phase === 'finale' ? (
                  <motion.span initial={{ opacity: 0, letterSpacing: '0.9em' }} animate={{ opacity: 1, letterSpacing: '0.32em' }} transition={{ delay: PEER_COMPLETE_TITLE_S, duration: 2.2, ease: 'easeOut' }}>
                    {year} · {PEER_CONSTELLATION_NAME}
                  </motion.span>
                ) : (
                  <span>{year}</span>
                )}
              </motion.div>
            )}
            {/* 별자리 선 (움직임 줄이기 설정일 때의 대체 선 + 새 자리로 향하는 점선) */}
            <svg
              className={styles.constellation}
              width={viewport.w}
              height={viewport.h}
              viewBox={`0 0 ${viewport.w} ${viewport.h}`}
              aria-hidden
            >
              {reduced && ordered.slice(1).map((entry, k) => {
                if (k + 1 === elders.length && !withPeers) return null;
                const a = posOf(k);
                const b = posOf(k + 1);
                return (
                  <motion.line
                    key={`link-${entry.order}`}
                    className={styles.constellationLine}
                    x1={(a.x / 100) * viewport.w} y1={(a.y / 100) * viewport.h}
                    x2={(b.x / 100) * viewport.w} y2={(b.y / 100) * viewport.h}
                    initial={phase === 'finale' ? false : { pathLength: 0, opacity: 0 }}
                    animate={arrived >= k + 2 ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
                    transition={{ duration: 1.2, ease: 'easeOut' }}
                  />
                );
              })}
              {ordered.length > 0 && (() => {
                const a = posOf(ordered.length - 1);
                const line = {
                  x1: (a.x / 100) * viewport.w, y1: (a.y / 100) * viewport.h,
                  x2: (newSlot.x / 100) * viewport.w, y2: (newSlot.y / 100) * viewport.h,
                };
                if (phase === 'finale' && !reduced) return null; // 피날레의 새 연결은 빛줄기(캔버스)가 그린다
                return phase === 'finale' ? (
                  <motion.line
                    key="link-new"
                    className={styles.constellationNew}
                    {...line}
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ delay: 0.5, duration: 1.1, ease: 'easeInOut' }}
                  />
                ) : (
                  <motion.line
                    key="link-pending"
                    className={styles.constellationPending}
                    {...line}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: slotOpen ? 1 : 0 }}
                    transition={{ duration: 1.2 }}
                  />
                );
              })()}
            </svg>

            {/* 선대 그랜드마스터 — 각자 그 시대의 휘장으로 */}
            {ordered.map((entry, i) => {
              const pos = posOf(i);
              const here = arrived > i;
              const isPeer = i >= elders.length;
              return (
                <motion.div
                  key={`${entry.order}-${entry.name}`}
                  className={`${styles.legend} ${isPeer ? styles.legendPeer : ''} ${awakened > i ? styles.legendAwake : ''}`}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  initial={phase === 'finale' ? false : { opacity: 0, scale: 1.9, filter: 'blur(12px)' }}
                  animate={here ? { opacity: 1, scale: 1, filter: 'blur(0px)' } : { opacity: 0, scale: 1.9, filter: 'blur(12px)' }}
                  transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className={styles.legendHalo} style={{ animationDelay: `${-i * 0.8}s` }} />
                  {here && phase !== 'finale' && <div className={styles.legendArrival} />}
                  <img className={styles.legendEmblem} src={grandmasterIconForYear(entry.year ?? 2023)} alt="" draggable={false} />
                  <div className={styles.legendLabel}>
                    <div className={styles.legendName}>{entry.name}</div>
                    <div className={styles.legendMeta}>{romanNumeral(entry.order)}{entry.year ? ` · ${entry.year}` : ''}</div>
                  </div>
                </motion.div>
              );
            })}

            {/* 새 그랜드마스터의 자리 */}
            <div className={`${styles.legend} ${styles.legendNew} ${withPeers ? styles.legendNewPeer : ''}`} style={{ left: `${newSlot.x}%`, top: `${newSlot.y}%` }}>
              {phase === 'finale' ? (
                <motion.div
                  style={{ position: 'absolute', inset: 0 }}
                  initial={{ scale: 0.3, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 1.3, duration: 1, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className={styles.legendNewRays} />
                  <div className={styles.legendHalo} />
                  <div className={styles.legendArrival} style={{ animationDelay: '1.4s' }} />
                  <img className={styles.legendEmblem} src={emblemUrl} alt="" draggable={false} />
                  <div className={styles.legendLabel}>
                    <div className={styles.legendName}>{named ? name : '？'}</div>
                    <div className={styles.legendMeta}>{romanNumeral(ordinal)} · {year}</div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={slotOpen ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.4 }}
                  transition={{ duration: 1.4, ease: 'easeOut' }}
                  className={`${styles.slotLegend} ${charge >= 3 ? styles.slotCharge3 : charge === 2 ? styles.slotCharge2 : charge === 1 ? styles.slotCharge1 : ''}`}
                >
                  {charge < 3 ? '?' : ''}
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 자막 — 음악 큐에 맞춰 바뀐다 */}
      <AnimatePresence mode="wait">
        {caption && (
          <motion.div
            key={caption.id}
            className={`${styles.caption} ${caption.id === 'dawn' ? styles.captionDawn : ''}`}
            initial={{ opacity: 0, y: 22, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -12, filter: 'blur(6px)', transition: { duration: 1.1 } }}
            transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
          >
            {caption.lines.map((line, i) => (
              <motion.div key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 + i * 1.1, duration: 1.4 }}>
                {line}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 세 개의 시련 ---------------- */}
      {(phase === 'trials' || phase === 'inherit') && (
        <>
          {/* 하늘에서 내려오는 빛기둥 — 시련의 빛이 모일수록 굵고 밝아진다 */}
          <div
            className={styles.pillar}
            data-charge={charge}
            style={{ left: `${newSlot.x}%`, height: `calc(${newSlot.y}% + clamp(30px, 3.6vw, 76px))` }}
            aria-hidden
          />
          <TrialLightField launched={launched} viewport={viewport} target={slotTarget} reduced={reduced} sources={trialSources} />
        </>
      )}
      {/* 계승 — 선대의 빛이 하나씩 새 그랜드마스터의 자리로 이어진다 */}
      {phase === 'inherit' && (
        <TrialLightField launched={threads} viewport={viewport} target={slotTarget} reduced={reduced} sources={threadSources} flightMs={2400} />
      )}
      <AnimatePresence mode="wait">
        {trialStep >= 0 && (
          <motion.div
            key={`trial-${trialStep}`}
            className={styles.trialCard}
            initial={{ opacity: 0, scale: 0.92, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 1.04, filter: 'blur(6px)', transition: { duration: 0.28 } }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          >
            <div className={styles.trialNumeral} style={{ color: `rgb(${TRIALS[trialStep].rgb.join(',')})` }}>{TRIALS[trialStep].numeral}</div>
            <div className={styles.trialName}>{TRIALS[trialStep].name}</div>
            <div className={styles.trialEpithet}>{TRIALS[trialStep].epithet}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 섬광 ---------------- */}
      <AnimatePresence>
        {phase === 'flash' && (
          <motion.div
            key="flash"
            className={styles.flash}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 1] }}
            exit={{ opacity: 0, transition: { duration: 1.2 } }}
            transition={{ duration: 0.5, times: [0, 0.4, 1] }}
          />
        )}
      </AnimatePresence>

      {/* ---------------- 전직의 순간 ---------------- */}
      <AnimatePresence>
        {phase === 'crown' && (
          <motion.div
            key="crown"
            className={styles.crown}
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
          >
            <motion.div
              className={styles.crownTitle}
              initial={{ opacity: 0, y: -10, letterSpacing: '0.9em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.32em' }}
              transition={{ duration: 1.4, delay: 0.2, ease: 'easeOut' }}
            >
              {selfHint ? `당신이, ${ordinalWord(ordinal)} 번째 그랜드마스터입니다` : `${ordinalWord(ordinal)} 번째 그랜드마스터`}
            </motion.div>
            <motion.div
              className={styles.emblemWrap}
              initial={{ opacity: 0, scale: 1.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className={styles.emblemRays} />
              <img className={styles.emblem} src={emblemUrl} alt="그랜드마스터 휘장" draggable={false} />
            </motion.div>
            {/* GM_NAME_LAST_20261230 — 이름 자리에는 봉인만 하나씩 켜진다 (이름은 맨 마지막에) */}
            <div className={styles.sealRow} aria-label="봉인된 이름">
              {Array.from(name).map((_, i) => (
                <motion.span
                  key={i}
                  className={styles.sealWrap}
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: CROWN_NAME_START_S + i * CROWN_NAME_GAP_S, duration: 1.0, ease: 'easeOut' }}
                >
                  <span className={styles.seal} />
                </motion.span>
              ))}
            </div>
            <motion.div
              className={styles.sealNote}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: CROWN_NAME_START_S + Array.from(name).length * CROWN_NAME_GAP_S + 0.4, duration: 1.2 }}
            >
              그 이름은, 아직 봉인되어 있습니다.
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 세계에 새겨지는 업적 ---------------- */}
      <AnimatePresence>
        {phase === 'inscription' && (
          <motion.div
            key="inscription"
            className={styles.inscription}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
            transition={{ duration: 0.7 }}
          >
            <img className={styles.inscriptionEmblem} src={emblemUrl} alt="" draggable={false} />
            <div className={styles.kicker}>세계에 새겨지는 업적</div>
            <div className={styles.tablet}>
              {achievementName ? (
                <div className={styles.engraved} aria-label={`「${achievementName}」`}>
                  {/* 단어 단위로 줄바꿈 (괄호가 혼자 다음 줄로 떨어지지 않게) */}
                  {engraveWords(`「${achievementName}」`).map((word, wi) => (
                    <span key={`w-${wi}`}>
                      {wi > 0 && ' '}
                      <span className={styles.engravedWord}>
                        {word.chars.map(({ ch, index }) => (
                          <motion.span
                            key={`${ch}-${index}`}
                            className={ch === SEAL ? `${styles.engravedChar} ${styles.engravedSeal}` : styles.engravedChar}
                            initial={{ opacity: 0, scale: 1.6, filter: 'blur(6px)' }}
                            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                            transition={{ delay: 0.6 + index * 0.11, duration: 0.45, ease: 'easeOut' }}
                          >
                            {ch}
                          </motion.span>
                        ))}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className={`${styles.engraved} ${styles.placeholder}`}>「각인 업적 이름」</div>
              )}
              {condition && (
                <motion.div
                  className={styles.condition}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.2 + (achievementName?.length ?? 6) * 0.11, duration: 0.8 }}
                >
                  달성 조건 · {condition}
                </motion.div>
              )}
            </div>
            {quote && (
              <motion.div
                className={styles.quote}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 2.4 + (achievementName?.length ?? 6) * 0.11, duration: 1 }}
              >
                {quote}
              </motion.div>
            )}
            <motion.div
              className={styles.heir}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 4.0 + (achievementName?.length ?? 6) * 0.11, duration: 1 }}
            >
              이 업적을 달성하는 자, {named ? name : SEAL.repeat(Array.from(name).length)}의 이름을 잇는다.
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 피날레 ---------------- */}
      <AnimatePresence>
        {phase === 'finale' && (
          <motion.div
            key="finale"
            className={`${styles.finale} ${narrow ? styles.finaleCompact : ''}`}
            style={behind}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1 }}
          >
            <FinaleHymn wide={viewport.w >= 1260 && viewport.w / viewport.h >= 1.25} ordinalText={ordinalWord(ordinal)} audio={hymnAudio}
              set={hymnSet} startDelayS={completes ? HYMN_START_S + PEER_COMPLETE_HYMN_DELAY_S : HYMN_START_S} low={narrow}
              complete={named} onDone={() => beginReveal()} />
            <img className={styles.finaleEmblem} src={emblemUrl} alt="" draggable={false} />
            <div className={styles.finaleOrdinal}>{year} · {ordinalWord(ordinal)} 번째 그랜드마스터</div>
            {named ? (
              <motion.div className={styles.finaleName} initial={{ opacity: 0, scale: 1.5 }} animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}>{name}</motion.div>
            ) : (
              <div className={`${styles.finaleName} ${styles.finaleSeals}`} aria-label="봉인된 이름">
                {Array.from(name).map((_, i) => <span key={i} className={styles.sealWrap}><span className={styles.seal} /></span>)}
              </div>
            )}
            <div className={styles.finaleAch}>「{achievementName ?? '각인 업적 이름'}」</div>
            <div className={`${styles.finaleMessage} ${styles.afterName}`} data-on={named}>
              {isSelf
                ? <>당신의 이름은 이제 다음 세대가 이어 갈 이름입니다.<br />세계는 당신을 기억합니다.</>
                : completes
                  ? <>오늘 이 순간을 목격한 모두가 이 이름의 증인입니다.<br />네 개의 별이 모여, {year}년의 별자리가 완성되었습니다.</>
                  : <>오늘 이 순간을 목격한 모두가 이 이름의 증인입니다.<br />다음 별자리의 자리는, 아직 비어 있습니다.</>}
            </div>
            <div className={`${styles.actions} ${styles.afterName}`} data-on={named}>
              {onOpenRecords && (
                <button type="button" className={styles.actionPrimary} onClick={onOpenRecords}>영광의 전당에서 보기</button>
              )}
              <button type="button" className={styles.actionGhost} onClick={onClose}>닫기</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 이름 공개 — 쾅 · 쾅 · 쾅 (GM_NAME_LAST_20261230) ---------------- */}
      <AnimatePresence>
        {revealing && (
          <motion.div
            key="reveal"
            className={styles.reveal}
            style={{ ['--n' as string]: Math.max(3, Array.from(name).length) } as CSSProperties}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.8 } }}
            transition={{ duration: 1.4 }}
          >
            <div className={styles.revealRays} data-on={dropped >= REVEAL_HITS.length} />
            <motion.div className={styles.revealLead} initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.16em' }}
              transition={{ delay: 0.5, duration: 1.8, ease: 'easeOut' }}>
              {ordinalWord(ordinal)} 번째 별, 그 이름은
            </motion.div>
            <div className={styles.revealName} aria-live="assertive">
              {Array.from(name).map((ch, i) => {
                const hit = hitIndexOf(i, Array.from(name).length);
                const down = dropped > hit;
                return (
                  <span key={i} className={styles.revealCell}>
                    {!down && <span className={`${styles.seal} ${styles.revealSeal}`} />}
                    {down && (
                      <>
                        <span className={styles.slamRing} aria-hidden />
                        <span className={styles.slamDrop}>
                          <span className={styles.nameChar} data-ch={ch} style={{ ['--glow-delay' as string]: '1.2s' } as CSSProperties}>{ch}</span>
                        </span>
                      </>
                    )}
                  </span>
                );
              })}
            </div>
            <motion.div className={styles.revealBrand} initial={{ opacity: 0, y: 12 }} animate={{ opacity: brandShown ? 1 : 0, y: brandShown ? 0 : 12 }} transition={{ duration: 1.1 }}>
              {brandShown ? payload.brand_name ?? '\u00a0' : '\u00a0'}
            </motion.div>
            {slam > 0 && <div key={slam} className={`${styles.slamFlash} ${slam === REVEAL_HITS.length ? styles.slamFlashFinal : ''}`} />}
          </motion.div>
        )}
      </AnimatePresence>

      {phase !== 'gate' && (
        <button type="button" className={styles.soundToggle} onClick={toggleSound} aria-label={soundOn ? '소리 끄기' : '소리 켜기'}>
          {soundOn ? '🔊' : '🔇'}
        </button>
      )}

      {canSkip && phase !== 'finale' && (
        <button type="button" className={styles.skip} onClick={skipToEnd}>건너뛰기</button>
      )}
      {phase === 'finale' && canSkipHymn && (
        <button type="button" className={styles.skip} onClick={() => beginReveal(true)}>찬가 건너뛰기</button>
      )}
    </div>
  );
}

// =====================================================================
// 피날레 찬가
// =====================================================================
interface HymnAudio {
  /** 이 줄의 내레이션 주소 (없으면 null) */
  voiceUrl: (lineIndex: number) => string | null;
  /** 내레이션 재생 — 끝나거나 실패하면 resolve (소리 꺼짐이면 바로 resolve) */
  playVoice: (url: string) => Promise<void>;
}

/** 찬가 문장 속 '\n'은 화면에서만 줄바꿈 */
function withBreaks(text: string) {
  const parts = text.split('\n');
  return parts.map((part, i) => (i === 0 ? part : <span key={i}><br />{part}</span>));
}

/** 한 줄 — 아래에서 금빛 안개와 함께 천천히 떠오른다 */
function HymnLine({ text, shown, final = false, align }: { text: string; shown: boolean; final?: boolean; align: 'left' | 'right' | 'center' }) {
  return (
    <motion.div
      className={`${styles.hymnLine} ${final ? styles.hymnFinal : ''}`}
      style={{ textAlign: align, ['--sweep-delay' as string]: `${HYMN_RISE_S - 0.4}s` } as CSSProperties}
      initial={{ opacity: 0, y: 54, filter: 'blur(10px)', clipPath: 'inset(100% -10% -40% -10%)' }}
      animate={shown
        ? { opacity: 1, y: 0, filter: 'blur(0px)', clipPath: 'inset(-40% -10% -40% -10%)', transitionEnd: { clipPath: 'none', filter: 'none' } }
        : { opacity: 0, y: 54, filter: 'blur(10px)', clipPath: 'inset(100% -10% -40% -10%)' }}
      transition={{ duration: HYMN_RISE_S, ease: [0.22, 1, 0.36, 1] }}
    >
      {shown && (
        <motion.span
          className={styles.hymnSummon}
          aria-hidden
          initial={{ opacity: 0, y: '60%' }}
          animate={{ opacity: [0, 0.95, 0], y: ['60%', '0%', '-30%'] }}
          transition={{ duration: HYMN_RISE_S + 0.6, times: [0, 0.45, 1], ease: 'easeOut' }}
        />
      )}
      {shown && <span className={styles.hymnText}>{withBreaks(text)}</span>}
      {!shown && <span className={styles.hymnText} style={{ visibility: 'hidden' }}>{withBreaks(text)}</span>}
    </motion.div>
  );
}

/**
 * 찬가 진행: 한 줄이 떠오르기 시작하면 그 줄의 내레이션을 틀고,
 * 내레이션이 끝난 뒤(없으면 일정 간격 뒤) 다음 줄을 올린다 → 성우 속도와 항상 맞는다.
 */
function useHymnSequence(lines: string[], leftCount: number, audio: HymnAudio, startDelayS = HYMN_START_S, pacing?: HymnSet['pacing'], onDone?: () => void): number {
  const afterVoiceMs = pacing?.afterVoiceMs ?? HYMN_AFTER_VOICE_MS;
  const columnGapMs = pacing?.columnGapMs ?? HYMN_COLUMN_GAP_MS;
  const finalGapMs = pacing?.finalGapMs ?? HYMN_FINAL_GAP_MS;
  const [revealed, setRevealed] = useState(0);
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    const wait = (ms: number) => new Promise<void>((resolve) => { timers.push(window.setTimeout(resolve, ms)); });
    void (async () => {
      await wait(startDelayS * 1000);
      for (let i = 0; i < lines.length; i++) {
        if (cancelled) return;
        const isFinal = i === lines.length - 1;
        if (i === leftCount) await wait(columnGapMs); // 왼쪽 기둥 → 오른쪽 기둥 사이 숨 고르기
        if (isFinal) await wait(finalGapMs);
        if (cancelled) return;
        setRevealed(i + 1);
        const started = Date.now();
        const url = audioRef.current.voiceUrl(i);
        await wait(HYMN_VOICE_DELAY_MS); // 글자가 떠오르기 시작한 뒤 목소리
        if (url) await audioRef.current.playVoice(url);
        const elapsed = Date.now() - started;
        await wait(Math.max(HYMN_MIN_LINE_MS - elapsed, afterVoiceMs));
      }
      if (!cancelled) onDoneRef.current?.(); // 마지막 줄까지 끝남 → 이름 공개
    })();
    return () => { cancelled = true; timers.forEach((id) => window.clearTimeout(id)); };
    // 문장이 같으면 다시 시작하지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.join('\n'), leftCount]);
  return revealed;
}

function FinaleHymn({ wide, ordinalText, audio, set = HYMN_SETS.sage, startDelayS = HYMN_START_S, low = false, complete = false, onDone }: {
  wide: boolean; ordinalText: string; audio: HymnAudio; set?: HymnSet; startDelayS?: number;
  /** 휴대폰에서 올해 별자리가 있을 때: 찬가 띠를 별자리 아래로 */
  low?: boolean;
  /** GM_NAME_LAST_20261230 — 이름이 밝혀진 뒤에는 (찬가를 건너뛰었어도) 모든 줄을 보여 준다 */
  complete?: boolean;
  /** 마지막 줄까지 끝났을 때 */
  onDone?: () => void;
}) {
  const left = set.left;
  const right = set.right.map((l) => l.replace('{N}', ordinalText));
  const all = useMemo(() => [...left, ...right], [left.join('\n'), right.join('\n')]); // eslint-disable-line react-hooks/exhaustive-deps
  const sequence = useHymnSequence(all, left.length, audio, startDelayS, set.pacing, onDone);
  const revealed = complete ? all.length : sequence;

  if (wide) {
    const rightOpen = revealed > left.length;
    return (
      <>
        <div className={`${styles.hymnColumn} ${styles.hymnLeft}`} aria-label={left.join(' ')}>
          <motion.div className={styles.hymnRule} initial={{ scaleY: 0, opacity: 0 }}
            animate={revealed > 0 ? { scaleY: 1, opacity: 1 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: 2.2, ease: 'easeOut' }} />
          {left.map((line, i) => (
            <HymnLine key={`l-${i}`} text={line} align="right" shown={revealed > i} />
          ))}
        </div>
        <div className={`${styles.hymnColumn} ${styles.hymnRight}`} aria-label={right.join(' ')}>
          <motion.div className={styles.hymnRule} initial={{ scaleY: 0, opacity: 0 }}
            animate={rightOpen ? { scaleY: 1, opacity: 1 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: 2.2, ease: 'easeOut' }} />
          {right.map((line, i) => (
            <HymnLine key={`r-${i}`} text={line} align="left" shown={revealed > left.length + i} final={i === right.length - 1} />
          ))}
        </div>
      </>
    );
  }
  // 휴대폰: 가운데에서 한 줄씩 떠올랐다 사라지고, 마지막 줄은 남는다
  const index = revealed - 1;
  const last = index === all.length - 1;
  return (
    <div className={`${styles.hymnBand} ${low ? styles.hymnBandLow : ''}`} aria-live="polite">
      <AnimatePresence mode="wait">
        {index >= 0 && (
          <motion.div
            key={index}
            className={`${styles.hymnLine} ${last ? styles.hymnFinal : ''}`}
            style={{ textAlign: 'center', ['--sweep-delay' as string]: `${HYMN_RISE_S - 0.4}s` } as CSSProperties}
            initial={{ opacity: 0, y: 40, filter: 'blur(10px)', clipPath: 'inset(100% -10% -40% -10%)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)', clipPath: 'inset(-40% -10% -40% -10%)', transitionEnd: { clipPath: 'none', filter: 'none' } }}
            exit={{ opacity: 0, y: -14, filter: 'blur(8px)', transition: { duration: 0.7 } }}
            transition={{ duration: HYMN_RISE_S, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.span
              className={styles.hymnSummon}
              aria-hidden
              initial={{ opacity: 0, y: '60%' }}
              animate={{ opacity: [0, 0.95, 0], y: ['60%', '0%', '-30%'] }}
              transition={{ duration: HYMN_RISE_S + 0.6, times: [0, 0.45, 1], ease: 'easeOut' }}
            />
            <span className={styles.hymnText}>{withBreaks(all[index])}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// =====================================================================
// 세 개의 시련 — 빛의 혼(혜성)이 새 그랜드마스터의 자리로 날아든다
//  · 긴 꼬리 + 빛나는 머리 + 십자 섬광 + 흩날리는 빛가루
//  · 도착하면 충격파 고리와 빛 폭발, 지나온 길은 잠시 은은하게 남는다
// =====================================================================
const COMET_FLIGHT_MS = 1600; // 빛이 날아가는 시간 (PEARL 효과음은 도착 순간)

/** 빛의 출발점 — 화면 픽셀 좌표. bend: 곡선이 휘는 정도(화면 폭 비율), lift: 곡선 꼭짓점 높이(화면 높이 비율, 음수면 위로) */
interface LightSource { x: number; y: number; rgb: readonly number[]; bend: number; lift: number; size: number }

interface Spark {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; rgb: readonly number[];
}

function rgba(rgb: readonly number[], a: number, white = 0): string {
  const m = (c: number) => Math.round(c + (255 - c) * white);
  return `rgba(${m(rgb[0])},${m(rgb[1])},${m(rgb[2])},${Math.max(0, Math.min(1, a))})`;
}

function TrialLightField({ launched, viewport, target, reduced, sources, flightMs = COMET_FLIGHT_MS }: {
  launched: number;
  viewport: { w: number; h: number };
  target: { x: number; y: number };
  reduced: boolean;
  sources: LightSource[];
  flightMs?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const launchedRef = useRef(launched);
  launchedRef.current = launched;
  const geomRef = useRef({ viewport, target, sources, flightMs });
  geomRef.current = { viewport, target, sources, flightMs };

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const starts: number[] = [];
    const arrived: boolean[] = [];
    const rings: Array<{ t0: number; rgb: readonly number[]; size: number }> = [];
    const sparks: Spark[] = [];

    const curve = (i: number, t: number) => {
      const { viewport: v, target: tg, sources: srcs } = geomRef.current;
      const src = srcs[i];
      const sx = src ? src.x : tg.x;
      const sy = src ? src.y : tg.y;
      const cx = (sx + tg.x) / 2 + (src ? src.bend : 0) * v.w;
      const cy = Math.min(sy, tg.y) + (src ? src.lift : 0.3) * v.h;
      const u = 1 - t;
      return { x: u * u * sx + 2 * u * t * cx + t * t * tg.x, y: u * u * sy + 2 * u * t * cy + t * t * tg.y };
    };
    const ease = (e: number) => 0.3 * e + 0.7 * e * e; // 점점 빨라지며 꽂힌다
    const circle = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
      ctx.fill();
    };
    // 곡선의 일부(t0~t1)를 한 번의 획으로 그린다
    const strokeCurve = (i: number, t0: number, t1: number, width: number, style: string) => {
      if (t1 - t0 <= 0.001) return;
      const steps = Math.max(8, Math.ceil((t1 - t0) * 120));
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const p = curve(i, t0 + ((t1 - t0) * k) / steps);
        if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.stroke();
    };

    let raf = 0;
    const loop = (now: number) => {
      while (starts.length < launchedRef.current) { starts.push(now); arrived.push(false); }
      const baseScale = Math.max(0.6, Math.min(1.6, Math.min(w, h) / 760));
      const flight = geomRef.current.flightMs;
      const tg = geomRef.current.target;

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      starts.forEach((s, i) => {
        const src = geomRef.current.sources[i];
        if (!src) return;
        const rgb = src.rgb;
        const scale = baseScale * src.size;
        const el = (now - s) / flight;
        if (el < 1) {
          const t = ease(el);
          // 꼬리: 길이가 다른 빛줄기를 여러 겹 겹쳐 머리 쪽이 가장 굵고 밝게 (끊김 없는 연속 획)
          const L = 0.46;
          const K = 9;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let j = 0; j < K; j++) {
            const q = j / (K - 1); // 0 = 가장 긴 겹, 1 = 머리 바로 뒤 짧은 겹
            strokeCurve(i, Math.max(0, t - L * (1 - q * 0.85)), t, (4 + 46 * Math.pow(q, 1.6)) * scale, rgba(rgb, 0.075));
          }
          for (let j = 0; j < K; j++) {
            const q = j / (K - 1);
            strokeCurve(i, Math.max(0, t - L * 0.8 * (1 - q * 0.85)), t, (1 + 8 * Math.pow(q, 1.6)) * scale, rgba(rgb, 0.28, 0.7));
          }
          // 머리: 둥근 광휘 + 십자 섬광
          const p = curve(i, t);
          const R = 100 * scale;
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
          g.addColorStop(0, 'rgba(255,255,255,0.95)');
          g.addColorStop(0.12, rgba(rgb, 0.85, 0.6));
          g.addColorStop(0.4, rgba(rgb, 0.25));
          g.addColorStop(1, rgba(rgb, 0));
          ctx.fillStyle = g;
          circle(p.x, p.y, R);
          const flare = 110 * scale;
          const lg = ctx.createLinearGradient(p.x - flare, p.y, p.x + flare, p.y);
          lg.addColorStop(0, rgba(rgb, 0));
          lg.addColorStop(0.5, 'rgba(255,255,255,0.75)');
          lg.addColorStop(1, rgba(rgb, 0));
          ctx.fillStyle = lg;
          ctx.fillRect(p.x - flare, p.y - 1.2 * scale, flare * 2, 2.4 * scale);
          const vg = ctx.createLinearGradient(p.x, p.y - flare * 0.7, p.x, p.y + flare * 0.7);
          vg.addColorStop(0, rgba(rgb, 0));
          vg.addColorStop(0.5, 'rgba(255,255,255,0.6)');
          vg.addColorStop(1, rgba(rgb, 0));
          ctx.fillStyle = vg;
          ctx.fillRect(p.x - 1 * scale, p.y - flare * 0.7, 2 * scale, flare * 1.4);
          // 흩날리는 빛가루
          for (let n = 0; n < 2; n++) {
            sparks.push({
              x: p.x + (Math.random() - 0.5) * 12 * scale, y: p.y + (Math.random() - 0.5) * 12 * scale,
              vx: (Math.random() - 0.5) * 1.2, vy: (Math.random() - 0.5) * 1.2 - 0.2,
              life: 0, max: 35 + Math.random() * 45, size: (0.5 + Math.random() * 1.1) * scale, rgb,
            });
          }
        } else {
          if (!arrived[i]) {
            arrived[i] = true;
            rings.push({ t0: now, rgb, size: src.size });
            for (let n = 0; n < 70; n++) {
              const ang = Math.random() * Math.PI * 2;
              const sp = (1.5 + Math.random() * 7) * scale;
              sparks.push({
                x: tg.x, y: tg.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
                life: 0, max: 40 + Math.random() * 45, size: (0.6 + Math.random() * 1.3) * scale, rgb,
              });
            }
          }
          // 지나온 길의 잔광 (한 획으로 은은하게)
          const fade = Math.exp(-(now - s - flight) / 1500);
          if (fade > 0.03) {
            ctx.lineCap = 'round';
            strokeCurve(i, 0, 1, 16 * scale, rgba(rgb, 0.06 * fade));
            strokeCurve(i, 0.35, 1, 6 * scale, rgba(rgb, 0.12 * fade, 0.3));
            strokeCurve(i, 0.55, 1, 1.4 * scale, rgba(rgb, 0.5 * fade, 0.7));
          }
        }
      });

      // 도착 충격파
      for (let r = rings.length - 1; r >= 0; r--) {
        const age = (now - rings[r].t0) / 950;
        if (age >= 1) { rings.splice(r, 1); continue; }
        const scale = baseScale * rings[r].size;
        const rad = (18 + 240 * (1 - Math.pow(1 - age, 3))) * scale;
        ctx.lineWidth = 16 * scale;
        ctx.strokeStyle = rgba(rings[r].rgb, (1 - age) * 0.28);
        ctx.beginPath(); ctx.arc(tg.x, tg.y, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 2.4 * scale;
        ctx.strokeStyle = rgba(rings[r].rgb, (1 - age) * 0.95, 0.7);
        ctx.beginPath(); ctx.arc(tg.x, tg.y, rad, 0, Math.PI * 2); ctx.stroke();
        const core = ctx.createRadialGradient(tg.x, tg.y, 0, tg.x, tg.y, 120 * scale);
        core.addColorStop(0, `rgba(255,255,255,${(1 - age) * 0.9})`);
        core.addColorStop(0.3, rgba(rings[r].rgb, (1 - age) * 0.45, 0.4));
        core.addColorStop(1, rgba(rings[r].rgb, 0));
        ctx.fillStyle = core;
        circle(tg.x, tg.y, 120 * scale);
      }

      // 빛가루
      for (let n = sparks.length - 1; n >= 0; n--) {
        const sp = sparks[n];
        sp.life += 1;
        sp.x += sp.vx; sp.y += sp.vy;
        sp.vx *= 0.955; sp.vy = sp.vy * 0.955 - 0.01;
        const t = sp.life / sp.max;
        if (t >= 1) { sparks.splice(n, 1); continue; }
        const a = Math.sin(Math.PI * t) * (0.65 + 0.35 * Math.sin(sp.life * 0.6 + n));
        ctx.fillStyle = rgba(sp.rgb, a * 0.12);
        circle(sp.x, sp.y, sp.size * 2.4);
        ctx.fillStyle = rgba(sp.rgb, a, 0.75);
        circle(sp.x, sp.y, sp.size);
      }

      ctx.globalCompositeOperation = 'source-over';
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  if (reduced) return null;
  return <canvas ref={canvasRef} className={styles.particles} aria-hidden />;
}

// =====================================================================
// 계보의 빛줄기 — 선대 그랜드마스터들을 잇는 살아 있는 빛 (캔버스, 'lighter' 합성)
//  · 강림할 때마다 앞 사람에게서 빛이 뻗어 나와 이어지고(머리 광휘 + 빛가루), 닿는 순간 작은 섬광
//  · 이어진 빛줄기: 넓은 후광 → 은은한 빛 → 흰 심지, 그 둘레를 두 가닥의 빛실이 꼬이며 흐른다
//  · 줄기 위로 빛 방울이 천천히 흘러가고, 여섯 명이 모두 이어지면 빛의 물결이 계보 전체를 한 번 훑는다
//  · 피날레에서는 마지막 선대 → 새 그랜드마스터로 더 희고 밝은 빛줄기가 이어진다
// =====================================================================
const BEAM_GROW_MS = 1100; // 빛줄기가 다음 별까지 뻗어 가는 시간
const BEAM_DELAY_MS = 250; // 강림 직후 빛이 출발하기까지
const WEAVE_MS = 2600; // 모두 이어진 뒤 계보 전체를 훑는 빛의 물결
const BEAM_GOLD = [255, 210, 128] as const;
const BEAM_NEW = [255, 238, 200] as const;

function LineageBeams({
  points, newPoint, linked, newLinked, instant, reduced,
  rgb = BEAM_GOLD, newRgb = BEAM_NEW, newInstant = false, closeLoop = false,
}: {
  points: Array<{ x: number; y: number }>;
  newPoint: { x: number; y: number };
  linked: number; // 이어진 선대 연결 수 (강림한 사람 수 - 1)
  newLinked: boolean; // 새 그랜드마스터까지 이어졌는가 (피날레)
  instant: boolean; // 처음 그릴 때 이미 이어진 줄기는 뻗어 가는 과정 없이 바로 보인다
  reduced: boolean;
  /** GM_PEER_CONSTELLATION_20261222 — 줄기 빛깔 / 마지막 연결 빛깔 */
  rgb?: readonly number[];
  newRgb?: readonly number[];
  /** 마지막 연결이 피날레 전에 이미 있던 것이면(선대 → 올해 별자리 다리) 다시 그릴 때 바로 보인다 */
  newInstant?: boolean;
  /** 올해 별자리 완성: 마지막 연결 뒤 새 별 → 첫 별로 닫히며 별자리 전체가 빛난다 */
  closeLoop?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ points, newPoint, linked, newLinked, instant, closeLoop });
  propsRef.current = { points, newPoint, linked, newLinked, instant, closeLoop };
  const colorRef = useRef({ rgb, newRgb, newInstant });
  colorRef.current = { rgb, newRgb, newInstant };

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const instantAtMount = propsRef.current.instant;
    const starts: number[] = [];
    const landed: boolean[] = [];
    let newStart = -1;
    let newLanded = false;
    let weaveStart = -1;
    let closeStart = -1;
    let closeLanded = -1;
    const sparks: Spark[] = [];
    const circle = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
      ctx.fill();
    };
    const glow = (x: number, y: number, r: number, rgb: readonly number[], a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a)})`);
      g.addColorStop(0.18, rgba(rgb, a * 0.8, 0.5));
      g.addColorStop(0.5, rgba(rgb, a * 0.22));
      g.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = g;
      circle(x, y, r);
    };
    const burst = (x: number, y: number, rgb: readonly number[], n: number, scale: number) => {
      for (let k = 0; k < n; k++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = (0.8 + Math.random() * 3.6) * scale;
        sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: 35 + Math.random() * 40, size: (0.5 + Math.random() * 1.0) * scale, rgb });
      }
    };

    // 빛줄기 하나: a → b, grow(0~1)만큼 뻗어 있음
    const drawBeam = (
      a: { x: number; y: number }, b: { x: number; y: number }, grow: number,
      rgb: readonly number[], strength: number, seed: number, now: number, scale: number,
    ) => {
      const hx = a.x + (b.x - a.x) * grow;
      const hy = a.y + (b.y - a.y) * grow;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / len;
      const ny = (b.x - a.x) / len;
      const flick = 0.86 + 0.1 * Math.sin(now / 410 + seed * 1.7) + 0.04 * Math.sin(now / 97 + seed * 3.1);
      const s = strength * flick;
      const line = (width: number, style: string) => {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(hx, hy);
        ctx.lineWidth = width; ctx.strokeStyle = style; ctx.stroke();
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      line(30 * scale, rgba(rgb, 0.04 * s));
      line(13 * scale, rgba(rgb, 0.08 * s));
      line(5 * scale, rgba(rgb, 0.2 * s, 0.35));
      line(1.6 * scale, rgba(rgb, 0.85 * s, 0.85));
      // 꼬이며 흐르는 두 가닥의 빛실
      const steps = Math.max(16, Math.ceil((len * grow) / 10));
      for (let strand = 0; strand < 2; strand++) {
        ctx.beginPath();
        for (let k = 0; k <= steps; k++) {
          const u = (k / steps) * grow;
          const env = Math.sin(Math.PI * Math.min(1, u / Math.max(grow, 0.001)));
          const off = Math.sin(u * len / (46 * scale) * Math.PI * 2 - now / 520 + strand * Math.PI + seed) * 4.2 * scale * env;
          const px = a.x + (b.x - a.x) * u + nx * off;
          const py = a.y + (b.y - a.y) * u + ny * off;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.lineWidth = 1.1 * scale;
        ctx.strokeStyle = rgba(rgb, 0.42 * s, 0.6);
        ctx.stroke();
      }
      if (grow < 1) {
        // 뻗어 가는 빛의 머리
        glow(hx, hy, 58 * scale * strength, rgb, 0.9);
        const flare = 70 * scale;
        const lg = ctx.createLinearGradient(hx - flare, hy, hx + flare, hy);
        lg.addColorStop(0, rgba(rgb, 0)); lg.addColorStop(0.5, 'rgba(255,255,255,0.7)'); lg.addColorStop(1, rgba(rgb, 0));
        ctx.fillStyle = lg;
        ctx.fillRect(hx - flare, hy - 1 * scale, flare * 2, 2 * scale);
        if (Math.random() < 0.8) {
          sparks.push({ x: hx, y: hy, vx: (Math.random() - 0.5) * 1.1, vy: (Math.random() - 0.5) * 1.1 - 0.15, life: 0, max: 30 + Math.random() * 35, size: (0.5 + Math.random() * 0.9) * scale, rgb });
        }
      } else {
        // 줄기를 따라 천천히 흐르는 빛 방울
        for (let m = 0; m < 2; m++) {
          const ph = (now / 2900 + seed * 0.37 + m * 0.5) % 1;
          const px = a.x + (b.x - a.x) * ph;
          const py = a.y + (b.y - a.y) * ph;
          glow(px, py, 15 * scale * strength, rgb, 0.55 * Math.sin(Math.PI * ph) * strength);
        }
      }
    };

    let raf = 0;
    const loop = (now: number) => {
      const { points: pts, newPoint: np, linked: nLinked, newLinked: nNew, closeLoop: nClose } = propsRef.current;
      const { rgb: cRgb, newRgb: cNew, newInstant: cNewInstant } = colorRef.current;
      const maxLinks = Math.max(0, pts.length - 1);
      while (starts.length < Math.min(nLinked, maxLinks)) {
        starts.push(instantAtMount ? now - 1e6 : now + BEAM_DELAY_MS);
        landed.push(instantAtMount);
      }
      if (nNew && newStart < 0 && pts.length > 0) newStart = instantAtMount && cNewInstant ? now - 1e6 : now + 500;
      if (nClose && closeStart < 0 && newStart > 0) closeStart = newStart + 1700;
      if (weaveStart < 0 && maxLinks > 0 && starts.length === maxLinks) {
        weaveStart = instantAtMount ? -1e9 : starts[maxLinks - 1] + BEAM_GROW_MS + 350;
      }
      const scale = Math.max(0.6, Math.min(1.6, Math.min(w, h) / 760));

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      // 빛의 물결이 지나가는 위치 (계보 전체를 0~1로)
      const wave = weaveStart > 0 && now >= weaveStart && now < weaveStart + WEAVE_MS ? (now - weaveStart) / WEAVE_MS : -1;

      starts.forEach((st, k) => {
        const a = pts[k];
        const b = pts[k + 1];
        if (!a || !b) return;
        const el = (now - st) / BEAM_GROW_MS;
        if (el <= 0) return;
        const grow = el >= 1 ? 1 : 1 - Math.pow(1 - el, 3);
        if (el >= 1 && !landed[k]) {
          landed[k] = true;
          burst(b.x, b.y, cRgb, 26, scale);
        }
        // 물결이 이 줄기를 지날 때 잠시 더 밝게
        let boost = 1;
        if (wave >= 0 && maxLinks > 0) {
          const center = (k + 0.5) / maxLinks;
          boost += 0.9 * Math.exp(-Math.pow((wave * 1.15 - 0.075 - center) * maxLinks * 1.4, 2));
        }
        drawBeam(a, b, grow, cRgb, boost, k, now, scale);
      });
      if (wave >= 0 && maxLinks > 0) {
        const pos = Math.min(0.9999, Math.max(0, wave * 1.15 - 0.075)) * maxLinks;
        const k = Math.floor(pos);
        const a = pts[k];
        const b = pts[k + 1];
        if (a && b) {
          const f = pos - k;
          glow(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 46 * scale, cRgb, 0.8 * Math.sin(Math.PI * wave));
        }
      }
      if (newStart > 0 && pts.length > 0) {
        const el = (now - newStart) / 1100;
        if (el > 0) {
          const grow = el >= 1 ? 1 : 1 - Math.pow(1 - el, 3);
          const a = pts[pts.length - 1];
          if (el >= 1 && !newLanded) { newLanded = true; if (!(instantAtMount && cNewInstant)) burst(np.x, np.y, cNew, 48, scale); }
          drawBeam(a, np, grow, cNew, 1.35, 9, now, scale);
        }
      }
      // 별자리 완성: 새 별 → 첫 별로 닫히는 빛, 닿는 순간 모든 별이 함께 빛난다
      if (closeStart > 0 && pts.length > 0) {
        const el = (now - closeStart) / 1300;
        if (el > 0) {
          const grow = el >= 1 ? 1 : 1 - Math.pow(1 - el, 3);
          const first = pts[0];
          if (el >= 1 && closeLanded < 0) {
            closeLanded = now;
            [...pts, np].forEach((q) => burst(q.x, q.y, cNew, 40, scale));
          }
          drawBeam(np, first, grow, cNew, 1.35, 11, now, scale);
        }
        if (closeLanded > 0) {
          const since = (now - closeLanded) / 1000;
          const all = [...pts, np];
          // 별자리 안쪽을 은은하게 채우는 빛
          const cx = all.reduce((sum, q) => sum + q.x, 0) / all.length;
          const cy = all.reduce((sum, q) => sum + q.y, 0) / all.length;
          const radius = Math.max(...all.map((q) => Math.hypot(q.x - cx, q.y - cy))) * 1.25;
          const swell = Math.min(1, since / 1.2) * (0.75 + 0.25 * Math.sin(now / 900));
          glow(cx, cy, radius, cNew, 0.16 * swell);
          // 처음 한 번 퍼지는 빛의 고리
          if (since < 2.4) {
            ctx.beginPath();
            ctx.arc(cx, cy, radius * (0.3 + since * 0.55), 0, Math.PI * 2);
            ctx.lineWidth = 2.2 * scale;
            ctx.strokeStyle = rgba(cNew, 0.55 * (1 - since / 2.4));
            ctx.stroke();
          }
          all.forEach((q, n) => glow(q.x, q.y, 40 * scale, cNew, (0.45 + 0.2 * Math.sin(now / 700 + n)) * Math.min(1, since)));
        }
      }

      for (let n = sparks.length - 1; n >= 0; n--) {
        const sp = sparks[n];
        sp.life += 1;
        sp.x += sp.vx; sp.y += sp.vy;
        sp.vx *= 0.955; sp.vy = sp.vy * 0.955 - 0.008;
        const t = sp.life / sp.max;
        if (t >= 1) { sparks.splice(n, 1); continue; }
        const al = Math.sin(Math.PI * t) * (0.65 + 0.35 * Math.sin(sp.life * 0.6 + n));
        ctx.fillStyle = rgba(sp.rgb, al * 0.12);
        circle(sp.x, sp.y, sp.size * 2.4);
        ctx.fillStyle = rgba(sp.rgb, al, 0.75);
        circle(sp.x, sp.y, sp.size);
      }
      ctx.globalCompositeOperation = 'source-over';
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  if (reduced) return null;
  return <canvas ref={canvasRef} className={styles.particles} aria-hidden />;
}

// =====================================================================
// 금빛 불티 — 가벼운 캔버스 (구형 크롬북 고려: 입자 수 제한, DPR 최대 1.5)
// =====================================================================
interface Ember {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; hue: number; burst: boolean;
}

function EmberField({ burstKey, reduced, intense, front = false }: {
  burstKey: number; reduced: boolean; intense: boolean;
  /** GM_NAME_LAST_20261230 — 이름 공개 장면에서는 불티를 앞으로 */
  front?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pendingBurst = useRef(false);
  const intenseRef = useRef(intense);
  intenseRef.current = intense;

  useEffect(() => {
    if (burstKey > 0) pendingBurst.current = true;
  }, [burstKey]);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: Ember[] = [];
    const mote = (anywhere: boolean): Ember => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 8,
      vx: (Math.random() - 0.5) * 0.3,
      vy: -(0.25 + Math.random() * 0.7),
      life: 0,
      max: 360 + Math.random() * 420,
      size: 0.6 + Math.random() * 1.7,
      hue: Math.random() < 0.82 ? 43 : 255,
      burst: false,
    });
    for (let i = 0; i < 60; i++) embers.push(mote(true));

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(40, now - last) / 16.67;
      last = now;

      if (pendingBurst.current) {
        pendingBurst.current = false;
        const cx = w / 2;
        const cy = h * 0.42;
        for (let i = 0; i < 150; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 2 + Math.random() * 9;
          embers.push({
            x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: 0, max: 70 + Math.random() * 90, size: 1 + Math.random() * 2.4,
            hue: Math.random() < 0.85 ? 45 : 260, burst: true,
          });
        }
      }

      const target = intenseRef.current ? 90 : 45;
      let motes = 0;
      for (const e of embers) if (!e.burst) motes++;
      if (motes < target && Math.random() < 0.6) embers.push(mote(false));

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.life += dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.burst) { e.vx *= 0.955; e.vy = e.vy * 0.955 + 0.02 * dt; }
        else e.vx += (Math.random() - 0.5) * 0.02;
        const t = e.life / e.max;
        if (t >= 1 || e.y < -10) { embers.splice(i, 1); continue; }
        const alpha = Math.sin(Math.PI * t) * (e.burst ? 1 : 0.75);
        ctx.fillStyle = `hsla(${e.hue}, 95%, 72%, ${alpha * 0.16})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `hsla(${e.hue}, 100%, 88%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  if (reduced) return null;
  return <canvas ref={canvasRef} className={styles.particles} style={front ? { zIndex: 4 } : undefined} aria-hidden />;
}
