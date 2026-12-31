// commentary.js - short lines for captions and (optionally) the device voice, driven by real match events.
const pick = (a, last) => { let i = Math.floor(Math.random() * a.length); if (a.length > 1 && a[i] === last) i = (i + 1) % a.length; return a[i]; };
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth'];

export class Commentary {
  constructor(m, say) { this.m = m; this.say = say; this.quiet = 0; this.last = ''; this.lateSaid = false; }
  line(list, pr) { if (this.quiet > 0 && pr < 2) return; const s = pick(list, this.last); this.last = s; this.quiet = pr > 1 ? 3.2 : 4.5; this.say(s, pr > 1); }
  tick(dt) {
    this.quiet -= dt; const m = this.m, d = m.teams[0].goals - m.teams[1].goals;
    if (!this.lateSaid && m.half === 2 && m.clock > 80 && m.phase === 'play' && this.quiet < 0) { this.lateSaid = true; const lead = d > 0 ? m.teams[0] : m.teams[1]; this.line(d === 0 ? ['Ten minutes left and nothing between them.', 'Into the last ten, and it is still level.'] : Math.abs(d) === 1 ? [`Ten to go. ${lead.data.name} have a single goal to protect.`] : [`Ten to go, and ${lead.data.name} are in control.`], 1); }
  }
  event(e) {
    const m = this.m, n = e.p?.name, t = e.p?.team?.data.name;
    switch (e.type) {
      case 'kick':
        if (e.shot) { if (e.kind === 'header') this.line([`${n}, header!`, `Up goes ${n}!`], 1); else if (e.dist > 24) this.line([`${n} tries one from distance!`, `${n} lets fly from ${Math.round(e.dist)} metres!`], 1); else if (e.kind === 'chip') this.line([`${n} goes for the chip!`], 1); else this.line([`${n} shoots!`, `Here's ${n}!`, `${n}, strike!`], 1); }
        else if (e.kind === 'cross') this.line([`${n} swings it in.`, `In it comes from ${n}.`], 0); break;
      case 'save': if (e.rel > 6) this.line(e.stretch > 0.55 ? [`What a save by ${n}!`, `${n} at full stretch!`, `Brilliant from ${n}!`] : [`Saved by ${n}.`, `${n} keeps it out.`, `Good stop, ${n}.`], 2); break;
      case 'post': this.line(['Off the woodwork!', 'It hits the frame of the goal!'], 2); break;
      case 'miss': this.line(e.near ? [`${n} is inches away!`, `Just past the post from ${n}.`] : e.xg > 0.25 ? [`${n} should have scored there.`, `That was the chance, and ${n} knows it.`] : [`Well off target from ${n}.`, `${n} can't keep it down.`, `No danger there. Goal kick.`], 1); break;
      case 'tackle': if (e.slide || Math.random() < 0.25) this.line([`Won cleanly by ${n}.`, `Lovely tackle, ${n}.`, `${n} takes it off ${e.victim?.name}.`], 0); break;
      case 'block': this.line([`Blocked by ${n}!`, `${n} gets a leg in the way.`], 0); break;
      case 'foul': if (e.pen) this.line([`Penalty! ${n} brought down ${e.victim.name}.`], 2); else if (e.card === 'yellow') this.line([`${n} goes into the book.`, `Yellow card for ${n}.`], 2); else if (e.card) this.line([`${n} is off! ${t} are down to ${e.p.team.active.length - 1}.`], 2); else this.line([`Foul by ${n}.`, `${n} catches ${e.victim.name}. Free kick.`], 1); break;
      case 'offside': this.line([`${n} went too early. Offside.`, `The flag is up against ${n}.`], 1); break;
      case 'dead': if (e.kind === 'corner') this.line([`Corner to ${e.team.data.name}.`], 1); break;
      case 'sub': this.line([`${e.on.name} replaces ${e.off.name} for ${e.team.data.name}.`], 1); break;
      case 'added': this.line([`${e.minutes} added ${e.minutes > 1 ? 'minutes' : 'minute'}.`], 1); break;
      case 'goal': {
        const T = e.team, d = T.goals - T.opp.goals, s = e.scorer?.name, c = e.scorer?.stats.goals || 0; if (e.own) { this.line([`An own goal by ${s}! ${T.data.name} will take it.`], 2); break; }
        const tail = d === 0 ? ' Level again!' : d === 1 && T.opp.goals > 0 && T.goals > 1 ? ` ${T.data.name} lead!` : d === 1 ? ' The first goal of the match!' : d > 2 ? ' This is turning into a rout.' : ''; const isFirst = T.goals + T.opp.goals === 1;
        this.line([`Goal! ${s} scores for ${T.data.name}!${c > 1 && c < 6 ? ` The ${ORD[c]} for ${s} today!` : isFirst ? ' The first goal of the match!' : tail.includes('first') ? '' : tail}`], 2); break;
      }
      case 'halftime': this.line([`Half time. ${m.teams[0].data.name} ${m.teams[0].goals}, ${m.teams[1].data.name} ${m.teams[1].goals}.`], 2); break;
      case 'fulltime': this.line([`Full time. ${m.teams[0].data.name} ${m.teams[0].goals}, ${m.teams[1].data.name} ${m.teams[1].goals}.`], 2); break;
    }
  }
}
