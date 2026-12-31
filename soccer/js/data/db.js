// db.js - the football database every screen and mode reads from: leagues, clubs and players.
// Real-world data (js/data/real) is loaded when present; the 24 original clubs are always there.
import { TEAMS } from './teams.js';
import { fold } from '../core/text.js';

class DB {
  constructor() {
    this.leagues = [{ id: 'original', name: 'Original clubs', country: 'Sunday Eleven', kind: 'original', clubs: TEAMS.map(t => t.id), note: 'Fictional clubs and players made for this game.' }];
    this.teams = new Map(TEAMS.map(t => [t.id, Object.assign(t, { league: 'original', country: '' })])); this.meta = null;
  }
  league(id) { return this.leagues.find(l => l.id === id); }
  leagueOf(clubId) { return this.league(this.team(clubId)?.league); }
  /** A match-ready club: name, kits, formation, squad. */
  team(id) { return this.teams.get(id) || null; }
  clubsOf(leagueId) { return (this.league(leagueId)?.clubs || []).map(id => this.team(id)).filter(Boolean); }
  searchClubs(q) { const s = fold(q.trim()); return [...this.teams.values()].filter(t => fold(t.name).includes(s)); }
}
export const db = new DB();
