const id = '1'.repeat(24), habitId = '2'.repeat(24);

function fixtures(long) {
  const identity = {
    _id: id, name: long ? 'Reader'.repeat(8) : 'A thoughtful reader',
    description: long ? 'a'.repeat(120) : 'Read a little each day.',
    stats: {votes: 15, habits: 1, consistency: 60}
  };
  const habit = {_id: habitId, identityId: id, name: long ? 'X'.repeat(50) : 'Read one page', isArchived: false};
  const summary = {totalVotes:15, votedToday:false, rollingConsistency:60, weeklyConsistency:50};
  return {
    '/auth/refresh': {accessToken:'fixture'},
    '/votes/days': {dates:Array.from({length:14},(_,i)=>'2026-04-'+(30-i)),data:[{...habit,started:'2026-04-10',votes:['2026-04-29'],cue:long?'Y'.repeat(100):'coffee'}]},
    ['/identity/'+id+'/journey']:{total:15,milestones:[{votes:1,date:'2026-04-15'}]},
    '/identity': {data:[identity]},
    ['/identity/'+id]: {data:identity},
    ['/identity/'+id+'/habits']: {data:[habit],stats:{[habitId]:summary}},
    '/buddy': {pairings:[]},
    ['/buddy/'+id]: {identityName:identity.name,habits:[{habitId,habitName:habit.name,...summary}]},
    ['/buddy/history/'+id]: {history:[]},
    ['/buddy/messages/'+id]: {messages:[]},
    ['/ai-suggestions/'+id]: {suggestions:[]},
    '/scorecard/today': {entries:[{_id:id,label:'positive',note:long?'W'.repeat(500):'Read a page'}],
      accountCreatedAt:new Date().toISOString()}
  };
}

module.exports = {fixtures,id};
