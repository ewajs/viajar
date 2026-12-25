/**
 * Fuel stations on the map: thousands, so the map draws them itself instead of being elements
 * like the trip's markers. They show from close enough for one to matter, and make way for each
 * other.
 */
import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import type { Station } from '../core/stations.ts';

const STATIONS = 'stations';
const FROM_ZOOM = 7.6;
/** Lucide's "fuel" (ISC), in a 24 px box. */
const PUMP =
  'M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16M2 21h13M3 9h11';

/** The pump, white on blue: it reads on both the light and the dark map. */
function pump(): ImageData {
  const size = 44;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d')!;
  pen.beginPath();
  pen.arc(size / 2, size / 2, size / 2 - 2, 0, 2 * Math.PI);
  pen.fillStyle = '#1f62a6';
  pen.fill();
  pen.lineWidth = 3;
  pen.strokeStyle = '#ffffff';
  pen.stroke();
  pen.translate(11, 11);
  pen.scale(0.92, 0.92);
  pen.lineWidth = 2.2;
  pen.lineCap = pen.lineJoin = 'round';
  pen.stroke(new Path2D(PUMP));
  return pen.getImageData(0, 0, size, size);
}

export class Stations {
  private readonly map: MapLibre;
  private all: readonly Station[] = [];

  constructor(map: MapLibre) {
    this.map = map;
    map.addImage(STATIONS, pump(), { pixelRatio: 2 });
    map.addSource(STATIONS, { type: 'geojson', data: this.collection() });
    map.addLayer({
      id: STATIONS,
      type: 'symbol',
      source: STATIONS,
      minzoom: FROM_ZOOM,
      layout: {
        'icon-image': STATIONS,
        'icon-size': ['interpolate', ['linear'], ['zoom'], FROM_ZOOM, 0.6, 11, 1],
        'icon-padding': 3,
      },
      paint: {
        'icon-opacity': ['interpolate', ['linear'], ['zoom'], FROM_ZOOM, 0, FROM_ZOOM + 0.4, 1],
      },
    });
  }

  set(stations: readonly Station[]): void {
    if (stations === this.all) return;
    this.all = stations;
    this.map.getSource<GeoJSONSource>(STATIONS)?.setData(this.collection());
  }

  /** The station drawn at a point of the screen, if any. */
  at(point: { x: number; y: number }): Station | undefined {
    const near = 8;
    const [found] = this.map.queryRenderedFeatures(
      [
        [point.x - near, point.y - near],
        [point.x + near, point.y + near],
      ],
      { layers: [STATIONS] },
    );
    return found && this.all[Number(found.id)];
  }

  private collection() {
    return {
      type: 'FeatureCollection' as const,
      features: this.all.map(({ pos: [lat, lng] }, id) => ({
        type: 'Feature' as const,
        id,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: [lng, lat] },
      })),
    };
  }
}
