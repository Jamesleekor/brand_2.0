import { useSearchParams } from 'react-router-dom';
import TeacherArcadeLegacyPage from './TeacherArcadeLegacyPage';
import TeacherTikatukaAdminPage from './TeacherTikatukaAdminPage';
import { BIGCATCH_CODE, type ArcadeAdminGameCode } from './arcadeAdminGames';

type ReactionPanel = 'overview' | 'verification' | 'history' | 'records' | 'audit';
type RakarukaPanel = 'overview' | 'official' | 'records' | 'progress';

const REACTION_PANELS: readonly ReactionPanel[] = ['overview', 'verification', 'history', 'records', 'audit'];
const GAME_CODES: Record<string, ArcadeAdminGameCode> = {
  focus: 'focus_reaction_01',
  pure: 'pure_reaction_02',
  starlink: 'starlink_04',
  cheongong: 'cheongong_05',
  bigcatch: BIGCATCH_CODE,
};
const RAKARUKA_PANELS: readonly RakarukaPanel[] = ['overview', 'official', 'records', 'progress'];

export default function TeacherArcadePage() {
  const [searchParams] = useSearchParams();
  const requestedGame = searchParams.get('game');
  const requestedPanel = searchParams.get('panel');

  if (requestedGame === 'rakaruka' || requestedGame === 'tikatuka') {
    const activePanel = RAKARUKA_PANELS.find((panel) => panel === requestedPanel) ?? 'overview';
    return <TeacherTikatukaAdminPage key="rakaruka" activePanel={activePanel} />;
  }

  if (requestedGame === 'periods') {
    return <TeacherArcadeLegacyPage key="periods" selectedGameCode="focus_reaction_01" activePanel="periods" />;
  }

  const gameKey = requestedGame && requestedGame in GAME_CODES ? requestedGame : 'focus';
  const activePanel = REACTION_PANELS.find((panel) => panel === requestedPanel) ?? 'overview';
  return (
    <TeacherArcadeLegacyPage
      key={gameKey}
      selectedGameCode={GAME_CODES[gameKey]}
      activePanel={activePanel}
    />
  );
}
