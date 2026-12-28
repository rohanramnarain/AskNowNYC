export function grade(row, result) {
  if (row.disposition === 'choice') {
    const expected = row.detail.split(' + ').sort((left, right) => Number(right.includes('/')) - Number(left.includes('/')));
    if (result.kind !== 'choose' || expected.length !== result.choices.length) return false;
    const remaining = [...result.choices];
    return expected.every(tool => {
      const index = remaining.findIndex(choice => choice === tool || (!tool.includes('/') && choice.split('/')[0] === tool));
      if (index === -1) return false;
      remaining.splice(index, 1);
      return true;
    });
  }
  if (row.task === 'unsupported') return result.kind === 'unmatched';
  return row.task === result.task;
}

export const uiTasks = new Map(Object.entries({
  'Compare bus speeds': 'mta.bus_performance', 'Check records': 'rabrc.accountability', 'Find bill history': 'council.bill_tracker',
  'Search laws': 'laws', 'Show districts': 'geography.districts', 'Search nearby': 'neighborhood.records',
  'Check permits': 'after_hours.permits', 'Check permit history': 'building_records.hpd/permits',
  'Check building records': 'building_records.hpd/hpd', 'Check housing': 'building_records.hpd/housing',
  'Check rent stabilization': 'building_records.hpd/rent-stabilization', 'Check contract timeline': 'building_records.hpd/contract-timeline',
  'Check stormwater map': 'stormwater.depth_bands', 'Find stations': 'mta.step_free_stations',
  'Check outdoor heat': 'heat.outdoor_exposure', 'Check BikeStat': 'bikestat.summonses', 'Find food sites': 'foodscape.nearby',
  'Map street trees': 'street_trees.nearby', 'Find playgrounds': 'playgrounds.nearby',
  'Check neighborhood data': 'neighborhood_data.lookup', 'Find privacy contacts': 'neighborhood_data.lookup',
  'Check 311 count': 'boardstat.monthly_requests', 'Check adopted budget': 'budget.community_board_adopted',
  'Find seating': 'dot.public_seating', 'Check parking': 'dot.alternate_parking', 'Find Council awards': 'council.schedule_c',
  'Find public hearings': 'dcas.public_hearings', 'Check pickup': 'dsny.trash_pickup', 'Find park projects': 'parks.capital_projects',
  'Find a public computer': 'oti.public_computers', 'Find rain gardens': 'dep.rain_gardens', 'Find Wi-Fi': 'linknyc.nearby',
  'Find restaurant grades': 'health.restaurant_grades', 'Find Open Streets': 'dot.open_streets',
  'Find traffic crashes': 'nypd.traffic_crashes', 'Find restrooms': 'operations.public_restrooms',
  'Choose a tool': 'choose', Continue: 'choose', 'Check question': 'neutral',
}));
