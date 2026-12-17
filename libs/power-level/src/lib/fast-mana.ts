/**
 * The Game Changers that Wizards lists as Permanent Fast Mana. Bracket 3
 * allows none of them and Bracket 4 up to three.
 *
 * Scryfall flags Game Changers but not their category, so this is the one list
 * kept in this repository. It is reviewed with the Game Changers list itself
 * (`libs/card-index/src/lib/refresh.ts` holds a refresh when that list moves).
 * Sol Ring is not on it: Wizards lets every deck play one.
 *
 * https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
 */
export const PERMANENT_FAST_MANA: ReadonlySet<string> = new Set([
  'Ancient Tomb',
  'Chrome Mox',
  "Gaea's Cradle",
  'Gemstone Caverns',
  'Grim Monolith',
  "Lion's Eye Diamond",
  'Mana Vault',
  "Mishra's Workshop",
  'Mox Amber',
  'Mox Diamond',
  'Mox Opal',
  "Serra's Sanctum",
]);
