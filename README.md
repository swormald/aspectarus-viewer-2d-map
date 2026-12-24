# Flat map viewer

Shows sites as markers on a flat map of the world, in the Mercator projection. Clicking a marker selects the site and
flies to it. Close up, the map adds detailed
coasts and lakes, state and province lines, main roads and place names.

It is an [Aspectarus](https://github.com/swormald/aspectarus) viewer and accepts `aspectarus.geo-sites.v1`, the sites to
mark. It reports its view as `{ zoom, lat, lng }`, so a globe that does the same can take over at the same place.

## Files

- `viewer/src/`: source
- `viewer/viewer.js`: the built module, committed; don't edit it by hand
- `viewer/style.css`, `viewer/icon.svg`, `viewer/preview.jpg`
- `viewer/index.html`: demo with a few sample sites

## Develop

With Node 24, run `npm ci` and `npm run build`, then serve the repo (for example `python3 -m http.server`) and open
`/viewer/`. Commit `viewer/viewer.js` together with the source: CI rebuilds it and fails if it differs.

## Third-party data

- Countries: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- Coasts, lakes, borders, roads and place names, fetched when zoomed in: [OpenFreeMap](https://openfreemap.org/),
  © [OpenMapTiles](https://openmaptiles.org/), data from
  [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).

The countries come packaged in [world-atlas](https://github.com/topojson/world-atlas), under the ISC license:

> Copyright 2013-2019 Michael Bostock
>
> Permission to use, copy, modify, and/or distribute this software for any purpose
> with or without fee is hereby granted, provided that the above copyright notice
> and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
> REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
> FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
> INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
> OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
> TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
> THIS SOFTWARE.

## License

[GPL-3.0](LICENSE). A repo that copies this code must use the same license. Third-party material keeps its own license, as listed above.
