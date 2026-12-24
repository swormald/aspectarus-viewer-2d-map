import { geoGraticule10, geoMercator, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom as createZoom, zoomIdentity } from 'd3-zoom';
import { feature, mesh } from 'topojson-client';
import countries from 'world-atlas/countries-50m.json';
import { createDetails } from './details.js';

const format = 'aspectarus.geo-sites.v1';
const world = 1000; // width and height of the whole map before it is scaled
const maximumScale = 4096;
const start = { zoom: 0, lat: 30, lng: 0 };
const siteZoom = 0.7;
const flightDuration = 650;
const marks = ['World', 'Continent', 'Country', 'Region', 'City']; // the zoom, from one end to the other

const projection = geoMercator().scale(world / (2 * Math.PI)).translate([world / 2, world / 2]);
const draw = geoPath(projection);

// How far a view is zoomed in: 0 shows the whole width of the world and 1 is all the way in. Each step looks equally large.
const zoomOf = scale => Math.log(scale) / Math.log(maximumScale);
const scaleOf = zoom => maximumScale ** zoom;

export function mount(container, { data = [], selected, view = start, onSelect, onView }) {
  const root = document.createElement('section');
  root.className = 'map-viewer';
  root.setAttribute('aria-label', 'Interactive map');
  root.innerHTML = `
    <canvas></canvas>
    <div class="markers"></div>
    <footer>
      <a href="https://www.naturalearthdata.com/">Natural Earth</a>
      <span hidden>
        · <a href="https://openfreemap.org/">OpenFreeMap</a>
        · <a href="https://openmaptiles.org/">©&nbsp;OpenMapTiles</a>
        · Data from <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      </span>
    </footer>`;
  // The viewer runs in a sandboxed frame, so links have to open outside it.
  for (const link of root.querySelectorAll('a')) Object.assign(link, { target: '_blank', rel: 'noopener noreferrer' });
  container.replaceChildren(root);
  const canvas = root.querySelector('canvas');
  const markers = root.querySelector('.markers');
  const context = canvas.getContext('2d');
  const styles = getComputedStyle(root);
  const land = new Path2D(draw(feature(countries, countries.objects.land)));
  const outlines = new Path2D(draw(mesh(countries, countries.objects.countries)));
  const graticule = new Path2D(draw(geoGraticule10()));

  const target = select(root);
  let transform = zoomIdentity;
  let base = 1; // makes the world cover the page at scale 1
  let sites = [];
  let flightEnd = 0;
  const details = createDetails(visible => {
    root.querySelector('footer span').hidden = !visible;
    render();
  });

  function render() {
    const scale = transform.k * base;
    const density = devicePixelRatio;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(density * scale, 0, 0, density * scale, density * transform.x, density * transform.y);
    context.lineWidth = 0.75 / scale;
    context.fillStyle = styles.getPropertyValue('--fill');
    context.fill(land);
    context.strokeStyle = styles.getPropertyValue('--ink');
    context.stroke(outlines);

    const view = {
      left: transform.x, top: transform.y, size: world * scale, width: root.clientWidth, height: root.clientHeight, density,
    };
    const colors = {
      line: styles.getPropertyValue('--ink'), road: styles.getPropertyValue('--road'), land: styles.getPropertyValue('--fill'), font: styles.fontFamily,
    };
    details.draw(context, view, colors);
    // The grid goes behind the land.
    context.globalCompositeOperation = 'destination-over';
    context.setTransform(density * scale, 0, 0, density * scale, density * transform.x, density * transform.y);
    context.lineWidth = 0.75 / scale;
    context.strokeStyle = styles.getPropertyValue('--rule');
    context.stroke(graticule);
    context.globalCompositeOperation = 'source-over';
    details.drawPlaces(context, view, colors);
    for (const { marker, x, y } of sites) {
      marker.style.transform = `translate(${transform.x + x * scale}px, ${transform.y + y * scale}px)`;
    }
  }

  function report() {
    const scale = transform.k * base;
    const middle = [(root.clientWidth / 2 - transform.x) / scale, (root.clientHeight / 2 - transform.y) / scale];
    const [lng, lat] = projection.invert(middle);
    onView?.({ zoom: zoomOf(transform.k), marks, lat, lng });
  }

  const zoom = createZoom().scaleExtent([1, maximumScale]).on('zoom', event => {
    ({ transform } = event);
    render();
    report();
    const scale = transform.k * base;
    details.request({ left: transform.x, top: transform.y, size: world * scale, width: root.clientWidth, height: root.clientHeight });
  });

  function moveTo({ zoom: level, lat, lng }, duration = 0) {
    const k = scaleOf(level);
    const [x, y] = projection([lng, lat]);
    const next = zoomIdentity.translate(root.clientWidth / 2 - x * k * base, root.clientHeight / 2 - y * k * base).scale(k);
    // Keeps the edge of the world outside the page, as dragging does.
    const inside = zoom.constrain()(next, [[0, 0], [root.clientWidth, root.clientHeight]], zoom.translateExtent());
    target.interrupt();
    (duration ? target.transition().duration(duration) : target).call(zoom.transform, inside);
  }

  function mark() {
    for (const { id, marker } of sites) marker.setAttribute('aria-pressed', String(id === selected));
  }

  function showSites() {
    const records = data.filter(set => set.format === format).flatMap(set => set.records);
    sites = records.map(({ id, name, lat, lng }) => {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.tabIndex = -1;
      marker.title = name;
      marker.setAttribute('aria-label', name);
      marker.addEventListener('click', () => {
        go(id);
        onSelect?.(id);
      });
      const [x, y] = projection([lng, lat]);
      return { id, lat, lng, marker, x, y };
    });
    markers.replaceChildren(...sites.map(({ marker }) => marker));
    mark();
  }

  function go(id) {
    // A host sends the user's pick back through update(); don't restart that flight.
    if (id === selected && performance.now() < flightEnd) return;
    selected = id;
    mark();
    const site = sites.find(site => site.id === id);
    if (!site) return;
    const level = Math.max(siteZoom, zoomOf(transform.k));
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : flightDuration;
    flightEnd = performance.now() + duration;
    moveTo({ ...site, zoom: level }, duration);
  }

  // Fits the page and keeps the same place in the middle.
  function resize(place) {
    const { clientWidth: width, clientHeight: height } = root;
    if (!width || !height) return;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    base = Math.max(width, height) / world;
    zoom.extent([[0, 0], [width, height]]).translateExtent([[0, 0], [world * base, world * base]]);
    moveTo(place);
  }

  let latest = view;
  const reportView = onView;
  onView = next => {
    latest = next;
    reportView?.(next);
  };
  target.call(zoom).on('dblclick.zoom', null);
  showSites();
  resize(view);
  new ResizeObserver(() => resize(latest)).observe(root);

  return {
    update(changes) {
      if (changes.data) {
        ({ data } = changes);
        showSites();
        render();
      }
      if (changes.selected !== undefined) go(changes.selected);
      if (changes.view) moveTo(changes.view);
    },
  };
}
