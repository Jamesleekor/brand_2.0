// PVP_LEAGUE_V2_20261227 — 규칙 탭. 숫자는 public/pvp/sim.js 의 전투 계산기와 같다
import { SQUAD_ELEMENT_LABELS } from '@/features/raid/squad/raidSquadModel';
import type { PvpElement } from './pvpModel';
import { ElementIcon } from './PvpSquadTab';

const El = ({ e }: { e: PvpElement }) => <span className="re"><ElementIcon e={e} />{SQUAD_ELEMENT_LABELS[e]}</span>;

export function RulesTab({ picks }: { picks: boolean }) {
  return (
    <div className="ru2">
      <section className="wide big">
        <div><b>5 대 5</b><span>편린 5명이 스스로 싸워요</span></div>
        <div><b>최대 2분</b><span>상대를 모두 쓰러뜨리면 승리</span></div>
        <div><b>내지 않으면 부전패</b><span>마감 전에 편성을 꼭 내요</span></div>
      </section>

      <section>
        <h2>누가 먼저 공격받나요?</h2>
        <div className="rowz"><span className="r1">앞줄 1 · 2 · 3</span><span className="r2z">가운데 줄 4 · 5 · 6</span><span className="r3">뒷줄 7 · 8 · 9</span></div>
        <ol>
          <li><b>앞줄부터</b> 공격받아요. 앞줄이 모두 쓰러지면 다음 줄 차례예요.</li>
          <li>같은 줄에서는 공격하는 편린과 <b>세로로 가까운 칸</b>을 먼저 노려요.</li>
          <li>거리도 같으면 <b>체력이 적은 쪽</b>을 노려요.</li>
        </ol>
      </section>

      <section>
        <h2>속성 상성</h2>
        <p className="cy"><El e="EARTH" /><i>→</i><El e="WATER" /><i>→</i><El e="FIRE" /><i>→</i><El e="WIND" /><i>→</i><El e="EARTH" /></p>
        <p className="cy"><El e="LIGHT" /><i>↔</i><El e="DARK" /></p>
        <ul>
          <li>화살표 방향으로 공격하면 피해가 <b>1.2배</b>예요.</li>
          <li>반대 방향으로 공격하면 피해가 <b>0.9배</b>예요.</li>
          <li>성과 암은 <b>서로에게 1.2배</b>예요.</li>
        </ul>
      </section>

      <section className="wide">
        <h2>역할</h2>
        <table>
          <thead><tr><th>역할</th><th>특징</th><th>공격</th><th>체력</th></tr></thead>
          <tbody>
            <tr><td><b>메인 딜러</b></td><td>가장 세게 때리지만 가장 약해요. 뒤쪽이 안전해요.</td><td>1.1배</td><td>0.85배</td></tr>
            <tr><td><b>서브 딜러</b></td><td>공격을 거들어요.</td><td>1배</td><td>0.95배</td></tr>
            <tr><td><b>버퍼</b></td><td>딜러와 함께 있으면 우리 팀 피해 <b>+8%</b></td><td>0.9배</td><td>1.05배</td></tr>
            <tr><td><b>디버퍼</b></td><td>딜러와 함께 있으면 상대가 주는 피해 <b>-10%</b></td><td>0.9배</td><td>1.1배</td></tr>
            <tr><td><b>수호자</b></td><td>앞줄에 서면 체력이 <b>1.3배</b>가 돼요.</td><td>0.6배</td><td>1.1배</td></tr>
          </tbody>
        </table>
        <p className="note">보너스를 주는 버퍼·디버퍼나 딜러가 모두 쓰러지면 보너스도 사라져요.</p>
      </section>

      <section>
        <h2>강화 겹치기</h2>
        <ul>
          <li><b>같은 강화</b>를 두 명에게서 받으면 <b>더 센 것 하나만</b> 적용돼요.</li>
          <li><b>다른 강화</b>는 함께 적용돼요.</li>
          <li>자기 자신만 강해지는 효과는 모두 더해 <b>+200%까지</b>예요.</li>
        </ul>
      </section>

      <section>
        <h2>치명타와 그로기</h2>
        <ul>
          <li>치명타는 피해가 <b>1.6배</b>예요.</li>
          <li>치명타를 <b>8번</b> 맞은 팀은 그로기에 빠져요.</li>
          <li>그로기에 빠지면 <b>2.5초</b> 동안 공격하지 못하고, 받는 피해가 <b>20%</b> 늘어요.</li>
        </ul>
      </section>

      <section>
        <h2>2분이 지나면</h2>
        <ol>
          <li><b>남은 편린</b>이 많은 쪽이 이겨요.</li>
          <li>수가 같으면 <b>남은 체력 비율</b>의 합이 큰 쪽이 이겨요.</li>
        </ol>
      </section>

      <section>
        <h2>편성과 출전</h2>
        <ul>
          <li><b>상대가 바뀔 때마다</b> 편성을 새로 내요. 우리 길드 경기가 끝나면 다음 상대를 보고 바꿀 수 있어요.</li>
          <li>편린 하나는 하루에, <b>한 상대와 싸우는 횟수만큼</b> 쓸 수 있어요. 한 번 나가면 1번, 두 번 나가면 2번, 세 번 나가면 3번이에요.</li>
          <li>쓸 수 있는 편린이 5명보다 적으면 <b>모자란 만큼만</b> 이미 쓴 편린을 다시 써요.</li>
          <li><b>똑같은 5명</b>으로는 하루에 한 번만 나갈 수 있어요.</li>
          <li>출전 순서와 편성은 <b>그 대결의 차례가 되면</b> 모두에게 공개돼요. 그때는 더 고칠 수 없어요.</li>
          <li>출전 순서는 길드원이 함께 정하고 <b>대표가 제출</b>해요. 내지 않으면 자동으로 정해져요.</li>
          <li>두 번 이상 나가려면 <b>편린 6명</b>이 필요해요.</li>
        </ul>
      </section>

      {picks && (
        <section>
          <h2>승부 예측</h2>
          <ul>
            <li>대결마다 <b>무료 예측권 1장</b>을 쓸 수 있어요.</li>
            <li>공개된 편성을 보고 <b>승리, 무승부, 패배</b>를 맞혀요. 첫 경기가 시작되면 마감돼요.</li>
            <li>맞히면 <b>무료 간식 교환권 1장</b>을 받아요. 빗나가면 예측권만 사라져요.</li>
            <li>우리 길드가 <b>지는 쪽</b>에는 걸 수 없어요.</li>
          </ul>
        </section>
      )}

      <section>
        <h2>부전패</h2>
        <ul>
          <li>편성을 내지 않은 사람의 경기는 <b>상대의 부전승</b>이에요.</li>
          <li>두 사람 모두 내지 않으면 <b>승자가 없어요</b>.</li>
        </ul>
      </section>

      <section>
        <h2>길드 순위</h2>
        <ul>
          <li>더 많은 경기를 이긴 길드가 그 대결의 승자예요.</li>
          <li>승리 <b>3점</b>, 무승부 <b>1점</b>, 패배 0점</li>
          <li>승점이 같으면 <b>이긴 경기 수 - 진 경기 수</b>로 정해요.</li>
        </ul>
      </section>
    </div>
  );
}
