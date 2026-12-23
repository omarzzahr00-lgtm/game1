// Map data shared by server, practice mode and renderer. Coordinates are metres, origin at centre.
// Obstacle: [type, x, z, width, depth]. Every obstacle is solid.
const lamps = (list) => list.map(([x, z]) => ['lamp', x, z, 0.5, 0.5]);

export const MAPS = {
  medina: {
    name: 'Moroccan Medina', size: 44, ground: 0xd9a86c, sky: 0xf6d7a7, wall: 0xb5603c,
    obstacles: [
      ['house', -14, -14, 9, 7], ['house', 0, -15, 8, 6], ['house', 14, -14, 9, 7],
      ['shop', -16, 0, 5, 8], ['shop', 16, 1, 5, 8],
      ['house', -13, 14, 10, 7], ['house', 1, 15, 8, 6], ['house', 14, 14, 8, 7],
      ['fountain', 0, 0, 4, 4],
      ['stall', -7, -5, 3, 1.6], ['stall', 7, 6, 3, 1.6], ['stall', 7, -6, 1.6, 3], ['stall', -7, 6, 1.6, 3],
      ...lamps([[-9, -9], [9, -9], [-9, 9], [9, 9]]),
    ],
  },
  agadir: {
    name: 'Agadir Neighborhood', size: 46, ground: 0xc9c3b6, sky: 0xaee0f5, wall: 0xf2efe6,
    obstacles: [
      ['villa', -13, -12, 10, 8], ['villa', 13, -12, 10, 8], ['villa', -13, 12, 10, 8],
      ['shop', 11, 11, 6, 5], ['shop', 18, 11, 4, 5],
      ['palm', -3, -8, 1, 1], ['palm', 3, -8, 1, 1], ['palm', -3, 8, 1, 1], ['palm', 3, 8, 1, 1],
      ['palm', -20, 0, 1, 1], ['palm', 20, 0, 1, 1],
      ['car', -9, 0, 4, 2], ['car', 9, -1, 2, 4],
      ['bench', 0, -17, 4, 1], ['bench', 0, 17, 4, 1],
      ...lamps([[-6, -3], [6, 3], [-6, 18], [6, -18]]),
    ],
  },
  school: {
    name: 'School Playground', size: 40, ground: 0xb8735a, sky: 0xbfe3ff, wall: 0xf3d9a4,
    obstacles: [
      ['school', 0, -15, 24, 6],
      ['slide', -11, -2, 2, 6], ['sandbox', 11, -2, 5, 5],
      ['tree', -14, 12, 1.4, 1.4], ['tree', 14, 12, 1.4, 1.4], ['tree', -5, 6, 1.4, 1.4], ['tree', 5, 6, 1.4, 1.4],
      ['goal', -17.5, 4, 1.4, 6], ['goal', 17.5, 4, 1.4, 6],
      ['bench', -6, 15, 4, 1], ['bench', 6, 15, 4, 1], ['bench', 0, -4, 5, 1],
    ],
  },
};
export const MAP_IDS = Object.keys(MAPS);
