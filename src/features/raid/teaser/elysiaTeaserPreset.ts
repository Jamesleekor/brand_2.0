// RAID_TEASER_20261207 — 스페셜 보스 「엘리제아」 예고 기본 내용
// 교사 「📜 예고」 탭에서 [엘리제아 예고 만들기]를 누르면 이 내용으로 만들어지고, 이후에는 화면에서 고칠 수 있다.
// 이미지는 brand-assets 저장소 Raid/Elisea/Teaser/ 폴더에 아래 이름으로 올리면 바로 연결된다.
import type { RaidTeaserConfig } from '@/lib/rpc/raid_teaser_rpc';

const ASSET = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/';
const TEASER = `${ASSET}Teaser/`;

export const ELYSIA_TEASER_KEY = 'ELYSIA';
export const ELYSIA_TEASER_TITLE = '스페셜 보스 엘리제아 예고';

export const ELYSIA_TEASER_PRESET: RaidTeaserConfig = {
  steps: [
    {
      no: 1,
      kind: 'AMBIENT',
      label: '장미의 징조',
      when: '화(12/8) 염라대왕 토벌 직후',
      note: '설명 없이 홈 화면에 장미 꽃잎이 흩날리고, 레이드관문에 닫힌 붉은 장미가 생깁니다. 학생이 물어봐도 대답하지 마세요.',
      gate_label: '닫힌 붉은 장미',
    },
    {
      no: 2,
      kind: 'CARD',
      label: '짐승이 아니다',
      when: '수(12/9)',
      note: '학생이 앱을 열면 예고 카드가 한 번 뜹니다. 레이드관문의 🌹 버튼으로 다시 볼 수 있어요.',
      revisitable: true,
      card: {
        kicker: '관측 기록 · 미확인',
        title: '이번에 찾아오는 것은, 짐승이 아니다.',
        body: '차원의 경계 너머, 달빛이 붉게 물들기 시작했다.\n누군가 아주 오랜 잠에서 깨어나고 있다.',
        image_url: `${TEASER}T2_moon_halo.webp`,
      },
    },
    {
      no: 3,
      kind: 'MAIL',
      label: '레이드 관리국 경보',
      when: '목(12/10)',
      note: '학급 학생 전원에게 레이드 관리국 명의 우편이 갑니다({name} = 학생 이름). 한 번만 보낼 수 있어요.',
      mail: {
        sender_name: 'B.R.A.N.D 레이드 관리국',
        title: '[긴급] 차원 경계 이상 징조 관측 보고',
        body: [
          '{name} 모험가님께.',
          '',
          '레이드 관리국입니다. 최근 차원 경계에서 이상 징조가 연이어 관측되고 있어 긴급히 알려 드립니다.',
          '',
          '■ 관측 내용',
          '1. 레이드 관문 주변에서 출처를 알 수 없는 붉은 장미 꽃잎이 발견되고 있습니다.',
          '2. 지난 토벌에서 귀왕 염라대왕이 사용한 「주문 각인」은, 분석 결과 그의 본래 힘이 아니었습니다. 누군가 자신의 힘을 나누어 준 흔적이 남아 있습니다.',
          '3. 같은 흔적이 다음 관문의 천광성수 아우렐칸에게서도 감지되고 있습니다.',
          '',
          '■ 관리국 판단',
          '염라대왕과 아우렐칸 위에, 그들에게 힘을 내려 준 「더 높은 존재」가 있는 것으로 보입니다. 정체는 아직 확인되지 않았습니다.',
          '',
          '■ 모험가 행동 지침',
          '· 아우렐칸 토벌전에서도 「주문 각인」이 나타날 수 있습니다. 각인 연습을 꼭 해 두세요.',
          '· 붉은 장미를 발견해도 손대지 마십시오.',
          '· 어디선가 낯선 목소리가 들려도, 대답하지 마십시오.',
          '',
          '— B.R.A.N.D 레이드 관리국',
        ].join('\n'),
      },
    },
    {
      no: 4,
      kind: 'MOMENT',
      label: '장미를 든 손',
      when: '아우렐칸 토벌 → 결과표 → 전리품 분배가 끝난 직후',
      note: '누르는 순간 중계 화면(이미지·목소리·자막)과 학생 화면(이미지·글)에 동시에 한 번 나옵니다. 다시 볼 수 없어요. 중계 화면이 열려 있고 「사운드 활성화」가 켜져 있는지 먼저 확인하세요.',
      moment: {
        kicker: '…어디선가 들려오는 목소리',
        image_url: `${TEASER}T4_rose_hand.webp`,
        voice_url: `${ASSET}Voice_Elisea/S17-혼잣말.mp3`,
        subtitle: '아우렐칸, 그 아이가… 쓰러졌다고요?\n어떤 아이들일까… 오랜만에… 흥미가 생기네요.',
        text: '아우렐칸, 그 아이가… 쓰러졌다고요?\n어떤 아이들일까…\n오랜만에… 흥미가 생기네요.',
      },
    },
    {
      no: 5,
      kind: 'MAIL',
      label: '엘리제아의 초대장',
      when: '금(12/11)',
      note: '엘리제아 명의 우편(초대장·편지·어둠 속 모습 이미지)이 전원에게 갑니다. 한 번만 보낼 수 있어요.',
      mail: {
        sender_name: '엘리제아',
        title: '장미 정원으로의 초대',
        body: [
          '{name} 님께.',
          '',
          `${TEASER}T5_invitation.webp`,
          '',
          `${TEASER}T5_letter.webp`,
          '',
          `${TEASER}T6_darkness.png`,
          '',
          '달이 가장 높이 뜨는 밤, 장미 정원에서 기다릴게요.',
        ].join('\n'),
      },
    },
    {
      no: 6,
      kind: 'CARD',
      label: '그녀의 이름',
      when: '금(12/11) Step5 바로 다음',
      note: '이름과 수식언을 공개하는 카드가 한 번 뜹니다. 레이드관문의 🌹 버튼으로 다시 볼 수 있어요.',
      revisitable: true,
      card: {
        kicker: '마침내 드러난 이름',
        title: '엘리제아',
        epithet: '매혹의 밤을 지배하는 자\n천 개의 마음을 꺾고 달빛을 무릎 꿇린 장미',
        body: '달이 가장 높이 뜨는 밤, 장미 정원의 문이 열린다.',
        image_url: `${TEASER}T6_darkness.png`,
      },
    },
    {
      no: 7,
      kind: 'GATE',
      label: '결전의 날',
      when: '월(12/14) 엘리제아 레이드 직전',
      note: '레이드관문의 닫힌 장미가 피어납니다. 엘리제아 전투가 모두 끝나면 아래 [예고 끝내기]로 꽃잎·장미를 거두세요.',
      gate_label: '장미 정원의 문이 열렸다',
    },
  ],
};
