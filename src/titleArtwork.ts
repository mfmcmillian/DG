/** Approved Ember & Iron title assets. Versioned URLs keep existing clients stable. */
export const EMBER_TITLE = true
const BASE = 'https://antrom-profile-assets.vercel.app/title-ember-v1/'
export const TITLE_ART = {
  hall: BASE + 'hall.png', logo: BASE + 'logo.png',
  gold: BASE + 'gold-button.png', iron: BASE + 'iron-button.png', panel: BASE + 'panel.png'
}
// Crop transparent padding in UVs, preserving the original generated artwork.
export function titleTexture(kind: keyof typeof TITLE_ART) {
  const bounds = {
    hall: [0, 0, 1672, 941, 1672, 941],
    logo: [14, 1, 1887, 825, 1902, 827],
    gold: [10, 117, 2163, 592, 2172, 724],
    iron: [31, 172, 2142, 538, 2172, 724],
    panel: [36, 15, 2021, 738, 2057, 765]
  }[kind]
  const [x0, y0, x1, y1, w, h] = bounds
  return { textureMode: 'stretch' as const, texture: { src: TITLE_ART[kind] },
    uvs: [x0/w, 1-y1/h, x0/w, 1-y0/h, x1/w, 1-y0/h, x1/w, 1-y1/h] }
}
