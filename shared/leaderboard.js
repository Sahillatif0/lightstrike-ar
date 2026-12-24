// Shared Room Leaderboard Ranking & Stat Helpers

/**
 * Ranks room players by:
 * 1. Score (descending) / Kills (descending)
 * 2. Headshots (descending)
 * 3. Deaths (ascending)
 * 4. Damage dealt (descending)
 */
export function rankPlayers(players) {
  if (!Array.isArray(players)) return [];
  return [...players]
    .map((p) => {
      const kills = Number(p.kills || 0);
      const deaths = Number(p.deaths || 0);
      const headshots = Number(p.headshots || 0);
      const damageDealt = Number(p.damageDealt || 0);
      const score = typeof p.score === 'number'
        ? p.score
        : kills * 100 + headshots * 25 + Math.round(damageDealt * 0.2);
      const kd = deaths === 0 ? kills.toFixed(1) : (kills / deaths).toFixed(2);
      return { ...p, kills, deaths, headshots, damageDealt, score, kd };
    })
    .sort((a, b) => {
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.headshots !== a.headshots) return b.headshots - a.headshots;
      if (a.deaths !== b.deaths) return a.deaths - b.deaths;
      if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
      return String(a.name || '').localeCompare(String(b.name || ''));
    })
    .map((p, idx) => ({ ...p, rank: idx + 1 }));
}
