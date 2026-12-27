/** Small allowlist for the shell and exported results. Terrain is loaded only on demand. */
const titles: Record<string, [string, string]> = {
  'field-rescue-v1': ['灯台島の救出', 'Lighthouse Island Rescue'],
  'field-defense-v1': ['雪門の防衛', 'Defend Snow Gate'],
  'field-withdraw-v1': ['環状包囲の突破', 'Break the Encirclement'],
  'quick-hill-v1': ['丘の争奪', 'Hill Rush'],
};

export function fieldTitle(map: { id: string; name: string } | undefined) {
  if (!map || !Object.hasOwn(titles, map.id)) return;
  if (titles[map.id]!.includes(map.name)) return map.name;
}
