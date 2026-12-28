// Is there anything that holds your attention: a fight, something you eat, drink, cut or carve, the map, the menu under the ?, or a
// wall you read? Then nothing sneaks up on you.
export function busy(core) {
  const { state, shared } = core, ask = core.get('ask'), p = state.player;
  return Boolean(shared.foe || shared.taking || shared.doing || shared.raised || ask?.open || ask?.page || p.room || p.health <= 0 || p.veil > 0.2);
}
