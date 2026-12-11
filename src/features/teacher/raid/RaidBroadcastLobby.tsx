// RAID_BROADCAST_LOBBY_20261211
// 중계 화면 로비: 로비가 열려 있고 전투가 아직 시작되지 않았을 때 보스 대신 「모험가 집결」 화면을 보여 준다.
// 전투가 시작(ACTIVE)되면 이 화면은 사라지고 레이드 중계가 시작된다.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { raidAdminRpc, type TeacherRaidBroadcastLobbyMember } from '@/lib/rpc/raid_admin_rpc';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';

interface GuildGroup {
  key: string;
  name: string;
  logoUrl: string | null;
  members: TeacherRaidBroadcastLobbyMember[];
}

function groupByGuild(roster: TeacherRaidBroadcastLobbyMember[]): GuildGroup[] {
  const groups = new Map<string, GuildGroup>();
  for (const member of roster) {
    const key = member.guild_id == null ? 'none' : String(member.guild_id);
    const group = groups.get(key) ?? { key, name: member.guild_name ?? '길드 없음', logoUrl: member.guild_logo_url, members: [] };
    group.members.push(member);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function RaidBroadcastLobbyScreen({ raidId, title, audioReady = true }: { raidId: number; title: string; audioReady?: boolean }) {
  const lobbyQuery = useQuery({
    queryKey: ['teacher-raid-broadcast-lobby', raidId],
    queryFn: async () => {
      const result = await raidAdminRpc.getBroadcastLobby(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    refetchInterval: 3000,
  });
  const lobby = lobbyQuery.data;
  const groups = useMemo(() => groupByGuild(lobby?.roster ?? []), [lobby?.roster]);
  const presentCount = lobby?.roster.filter((member) => member.present).length ?? 0;
  const total = lobby?.roster.length ?? 0;
  const messages = (lobby?.messages ?? []).slice(-6);

  return (
    <div className="absolute inset-0 z-[45] overflow-hidden bg-[#03050d]">
      <style>{`
        @keyframes raidLobbyJoin { 0% { transform: scale(.85); opacity: .2; } 60% { transform: scale(1.06); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
        @keyframes raidLobbyDrift { 0%,100% { opacity: .35; } 50% { opacity: .7; } }
      `}</style>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(56,189,248,0.18),transparent_55%),radial-gradient(circle_at_50%_100%,rgba(244,63,94,0.16),transparent_60%)]" />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.5)_1px,transparent_1px)] [background-size:46px_46px]"
        style={{ animation: 'raidLobbyDrift 6s ease-in-out infinite' }}
      />

      <div className="relative flex h-full flex-col px-[4%] pb-28 pt-[3%]">
        <header className="text-center">
          <div className="text-sm font-black uppercase tracking-[0.45em] text-cyan-200">RAID LOBBY · 모험가 집결 중</div>
          <div className="mt-2 font-display text-5xl text-amber-50 drop-shadow-[0_0_26px_rgba(56,189,248,0.45)]">{title}</div>
          {!audioReady ? (
            <div className="mx-auto mt-3 w-fit animate-pulse rounded-card-md border-2 border-fuchsia-300/70 bg-fuchsia-950/80 px-6 py-2 text-lg font-black text-fuchsia-50">
              🔊 소리를 켜려면 이 화면을 한 번 클릭해 주세요
            </div>
          ) : null}
          <div className="mt-4 inline-flex items-baseline gap-3 rounded-full border border-cyan-200/40 bg-black/50 px-6 py-2">
            <span className="text-lg font-black text-cyan-100">입장한 모험가</span>
            <span className="font-mono text-4xl font-black text-white">{presentCount}</span>
            <span className="font-mono text-2xl font-black text-cyan-100">/ {total}</span>
          </div>
        </header>

        <div className="mt-6 min-h-0 flex-1">
          {lobbyQuery.isError ? (
            <div className="mt-10 text-center text-lg font-black text-red-200">로비 명단을 불러오지 못했습니다. 잠시 뒤 다시 시도합니다.</div>
          ) : (
            <div className="grid h-full gap-4" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(6, groups.length))}, minmax(0, 1fr))` }}>
              {groups.map((group) => {
                const here = group.members.filter((member) => member.present).length;
                return (
                  <section key={group.key} className="flex min-h-0 flex-col rounded-card-lg border border-white/15 bg-black/45 p-3 backdrop-blur">
                    <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                      {group.logoUrl ? <img src={group.logoUrl} alt="" className="h-9 w-9 rounded-full object-cover" draggable={false} /> : <div className="h-9 w-9 rounded-full bg-white/10" />}
                      <div className="min-w-0 flex-1 truncate text-lg font-black text-amber-50">{group.name}</div>
                      <div className="font-mono text-sm font-black text-cyan-100">{here}/{group.members.length}</div>
                    </div>
                    <div className="mt-2 flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                      {group.members.map((member) => (
                        <div
                          key={`${member.student_id}-${member.present ? 'in' : 'out'}`}
                          className={cn(
                            'flex items-center gap-3 rounded-card-md border px-2.5 py-2 transition',
                            member.present
                              ? 'border-cyan-200/60 bg-cyan-500/12 shadow-[0_0_18px_rgba(56,189,248,0.25)]'
                              : 'border-white/10 bg-white/[0.03] opacity-45',
                          )}
                          style={member.present ? { animation: 'raidLobbyJoin 520ms ease-out both' } : undefined}
                        >
                          <div className={cn('h-11 w-11 shrink-0 overflow-hidden rounded-full border-2', member.present ? 'border-cyan-200' : 'border-white/20')}>
                            {member.character_image_url ? (
                              <img src={member.character_image_url} alt="" className="h-full w-full object-cover object-top" draggable={false} />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-white/10 text-lg">🛡</div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-base font-black text-white">{member.brand_name || member.name}</div>
                            {member.brand_name ? <div className="truncate text-xs font-bold text-amber-100">{member.name}</div> : null}
                          </div>
                          <div className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black', member.present ? 'bg-cyan-300/25 text-cyan-50' : 'bg-white/10 text-amber-100')}>
                            {member.present ? '입장' : '대기'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <footer className="mt-4 flex items-end justify-between gap-6">
          <div className="min-w-0 flex-1 space-y-1">
            {messages.map((message) => (
              <div key={message.id} className="truncate text-base font-bold text-white">
                <span className="font-black text-cyan-200">{message.student_name}</span>
                <span className="mx-2 text-cyan-200">·</span>
                {message.message}
              </div>
            ))}
          </div>
          <div className="shrink-0 rounded-card-md border border-amber-200/40 bg-black/55 px-5 py-3 text-right">
            <div className="text-lg font-black text-amber-100">운영국이 전투를 시작하면 레이드 중계가 열립니다</div>
            <div className="mt-1 text-sm font-bold text-cyan-100">각자 화면에서 로비에 들어와 주세요</div>
          </div>
        </footer>
      </div>
    </div>
  );
}
