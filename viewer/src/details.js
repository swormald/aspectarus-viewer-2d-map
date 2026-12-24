// Coasts, lakes, borders, roads and place names from OpenFreeMap. They load in tiles when the map is zoomed in, and each
// tile replaces the coarser land below it.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const tileJsonUrl = 'https://tiles.openfreemap.org/planet/latest';
const tileSize = 512; // about how large a tile is on the page, in pixels
const firstLevel = 3; // where tiles begin
const roadLevel = 6; // where roads and place names begin
const lastLevel = 14;
const maximumPlaces = 24;
const placeDistance = 90; // pixels between two names
const roadClasses = { motorway: 0, trunk: 0, primary: 9, secondary: 11 }; // the level where each begins
const placeRanks = { city: 0, town: 1, village: 2, suburb: 2 };
const placeLevels = [0, 9, 12]; // the level where each rank begins

async function load(url, type) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response[type]();
}

function features(layer) {
  return Array.from({ length: layer?.length ?? 0 }, (_, index) => layer.feature(index));
}

function addLines(path, feature) {
  for (const line of feature.loadGeometry()) line.forEach(({ x, y }, index) => path[index ? 'lineTo' : 'moveTo'](x, y));
}

function readTile(buffer, { x, y, level }) {
  const { water, boundary, transportation, place } = new VectorTile(new PbfReader(buffer)).layers;
  const extent = (water ?? boundary ?? transportation ?? place)?.extent ?? 4096;
  const tile = { x, y, level, extent, water: new Path2D(), borders: new Path2D(), states: new Path2D(), roads: new Path2D(), smallRoads: new Path2D(), places: [] };
  for (const feature of features(water)) {
    if (feature.properties.class !== 'swimming_pool' && feature.properties.brunnel !== 'tunnel') addLines(tile.water, feature);
  }
  for (const feature of features(boundary)) {
    const lines = { 2: tile.borders, 4: tile.states }[feature.properties.admin_level];
    if (lines && !feature.properties.maritime) addLines(lines, feature);
  }
  if (level < roadLevel) return tile;
  for (const feature of features(transportation)) {
    const { class: kind } = feature.properties;
    if (feature.type === 2 && level >= roadClasses[kind]) addLines(kind === 'secondary' ? tile.smallRoads : tile.roads, feature);
  }
  for (const feature of features(place)) {
    const rank = placeRanks[feature.properties.class];
    const name = feature.properties['name:en'] || feature.properties.name;
    if (feature.type !== 1 || !name || !(level >= placeLevels[rank])) continue;
    const [[point]] = feature.loadGeometry();
    // Positions are fractions of the width of the world.
    tile.places.push({ name, rank, x: (x + point.x / extent) / 2 ** level, y: (y + point.y / extent) / 2 ** level });
  }
  return tile;
}

// onChange is called when new tiles can be drawn, with whether any are shown.
export function createDetails(onChange) {
  const cache = new Map();
  let template;
  let wanted = '';
  let shown = [];
  let timer;

  async function loadTile(tile) {
    template ??= load(tileJsonUrl, 'json').then(({ tiles }) => tiles[0]);
    template.catch(() => { template = undefined; });
    const url = (await template).replace('{z}', tile.level).replace('{x}', tile.x).replace('{y}', tile.y);
    return readTile(await load(url, 'arrayBuffer'), tile);
  }

  function tileFor(key, tile) {
    if (!cache.has(key)) {
      if (cache.size >= 96) cache.delete(cache.keys().next().value);
      const loading = loadTile(tile);
      cache.set(key, loading);
      loading.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  return {
    // Loads what a view needs. left and top are where the world starts on the page, and size is its width there.
    request({ left, top, size, width, height }) {
      const level = Math.min(lastLevel, Math.round(Math.log2(size / tileSize)));
      const tiles = new Map();
      if (level >= firstLevel) {
        const count = 2 ** level;
        const at = position => Math.max(0, Math.min(count - 1, Math.floor(position / size * count)));
        for (let y = at(-top); y <= at(height - top); y++) {
          for (let x = at(-left); x <= at(width - left); x++) tiles.set(`${level}/${x}/${y}`, { x, y, level });
        }
      }
      const key = [...tiles.keys()].join();
      if (key === wanted) return;
      wanted = key;
      clearTimeout(timer);
      if (!tiles.size) {
        shown = [];
        onChange(false);
        return;
      }
      // The tiles of the last view stay until the new ones are ready.
      timer = setTimeout(async () => {
        const results = await Promise.allSettled([...tiles].map(([name, tile]) => tileFor(name, tile)));
        if (key !== wanted) return;
        shown = results.flatMap(({ value }) => value ?? []);
        onChange(shown.length > 0);
      }, 200);
    },

    draw(context, { left, top, size, density }, colors) {
      for (const { x, y, level, extent, water, borders, states, roads, smallRoads } of shown) {
        const width = size / 2 ** level;
        const scale = width / extent;
        // Whole pixels, so there are no gaps between tiles.
        const [x1, y1, x2, y2] = [left + x * width, top + y * width, left + (x + 1) * width, top + (y + 1) * width]
          .map(position => Math.round(position * density));
        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.beginPath();
        context.rect(x1, y1, x2 - x1, y2 - y1);
        context.clip();
        context.fillStyle = colors.land;
        context.fillRect(x1, y1, x2 - x1, y2 - y1);
        // Each tile draws from its own corner, which stays exact however far the map is zoomed in.
        context.setTransform(density * scale, 0, 0, density * scale, density * (left + x * width), density * (top + y * width));
        // The sea is what the land leaves open.
        context.globalCompositeOperation = 'destination-out';
        context.fill(water);
        context.globalCompositeOperation = 'source-over';
        context.strokeStyle = colors.line;
        context.lineWidth = 0.75 / scale;
        context.stroke(water);
        context.stroke(borders);
        context.setLineDash([5 / scale, 3 / scale]);
        context.stroke(states);
        context.setLineDash([]);
        context.strokeStyle = colors.road;
        context.globalAlpha = Math.min(0.9, 0.35 + Math.max(0, level - 7) * 0.09);
        context.lineWidth = (level > 10 ? 1.75 : 1) / scale;
        context.stroke(roads);
        context.lineWidth = 0.75 / scale;
        context.stroke(smallRoads);
        context.restore();
      }
    },

    drawPlaces(context, { left, top, size, width, height, density }, colors) {
      context.setTransform(density, 0, 0, density, 0, 0);
      const middle = ({ x, y }) => Math.hypot(x - width / 2, y - height / 2);
      const places = shown.flatMap(tile => tile.places)
        .map(({ name, rank, x, y }) => ({ name, rank, x: left + x * size, y: top + y * size }))
        .filter(({ x, y }) => x > 0 && x < width && y > 0 && y < height)
        .sort((a, b) => a.rank - b.rank || middle(a) - middle(b));
      const drawn = [];
      context.textAlign = 'center';
      context.lineJoin = 'round';
      context.lineWidth = 3;
      context.strokeStyle = colors.land;
      context.fillStyle = colors.line;
      for (const place of places) {
        if (drawn.length === maximumPlaces) break;
        if (drawn.some(({ x, y }) => Math.hypot(x - place.x, y - place.y) < placeDistance)) continue;
        drawn.push(place);
        context.font = `600 ${place.rank ? 11 : 13}px ${colors.font}`;
        // Below the point, so a marker on a city doesn't hide its name.
        context.strokeText(place.name, place.x, place.y + 20);
        context.fillText(place.name, place.x, place.y + 20);
      }
    },
  };
}
