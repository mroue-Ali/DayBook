import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * A small hand-picked icon set drawn from the Feather/Lucide 24x24 grid.
 *
 * Shipping the shapes directly beats pulling in an icon font: no font loading,
 * no flash of missing glyphs, identical rendering on web and native, and the
 * stroke weight stays under our control so everything looks like one family.
 */

type Shape =
  | { path: string }
  /** [cx, cy, r] */
  | { circle: [number, number, number] }
  /** [x, y, width, height, rx?] */
  | { rect: [number, number, number, number, number?] };

/** `<line>` and `<polyline>` collapse into path data so the renderer stays tiny. */
const line = (x1: number, y1: number, x2: number, y2: number): Shape => ({
  path: `M${x1} ${y1}L${x2} ${y2}`,
});
const poly = (points: number[], close = false): Shape => {
  let d = `M${points[0]} ${points[1]}`;
  for (let i = 2; i < points.length; i += 2) d += `L${points[i]} ${points[i + 1]}`;
  return { path: close ? `${d}Z` : d };
};

const ICONS = {
  home: [
    { path: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
    poly([9, 22, 9, 12, 15, 12, 15, 22]),
  ],
  list: [
    line(8, 6, 21, 6),
    line(8, 12, 21, 12),
    line(8, 18, 21, 18),
    line(3.5, 6, 3.51, 6),
    line(3.5, 12, 3.51, 12),
    line(3.5, 18, 3.51, 18),
  ],
  swap: [
    poly([17, 1, 21, 5, 17, 9]),
    { path: 'M3 11V9a4 4 0 0 1 4-4h14' },
    poly([7, 23, 3, 19, 7, 15]),
    { path: 'M21 13v2a4 4 0 0 1-4 4H3' },
  ],
  settings: [
    { circle: [12, 12, 3] },
    {
      path: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z',
    },
  ],

  plus: [line(12, 5, 12, 19), line(5, 12, 19, 12)],
  minus: [line(5, 12, 19, 12)],
  x: [line(18, 6, 6, 18), line(6, 6, 18, 18)],
  check: [poly([20, 6, 9, 17, 4, 12])],
  chevronRight: [poly([9, 18, 15, 12, 9, 6])],
  chevronLeft: [poly([15, 18, 9, 12, 15, 6])],
  chevronDown: [poly([6, 9, 12, 15, 18, 9])],
  arrowRight: [line(5, 12, 19, 12), poly([12, 5, 19, 12, 12, 19])],
  arrowUpRight: [line(7, 17, 17, 7), poly([7, 7, 17, 7, 17, 17])],
  arrowDownLeft: [line(17, 7, 7, 17), poly([17, 17, 7, 17, 7, 7])],

  trash: [
    poly([3, 6, 5, 6, 21, 6]),
    {
      path: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
    },
    line(10, 11, 10, 17),
    line(14, 11, 14, 17),
  ],
  calendar: [
    { rect: [3, 4, 18, 18, 2] },
    line(16, 2, 16, 6),
    line(8, 2, 8, 6),
    line(3, 10, 21, 10),
  ],
  clock: [{ circle: [12, 12, 10] }, poly([12, 6, 12, 12, 16, 14])],
  refresh: [
    poly([23, 4, 23, 10, 17, 10]),
    poly([1, 20, 1, 14, 7, 14]),
    { path: 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' },
  ],
  alert: [
    {
      path: 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
    },
    line(12, 9, 12, 13),
    line(12, 17, 12.01, 17),
  ],
  info: [{ circle: [12, 12, 10] }, line(12, 16, 12, 12), line(12, 8, 12.01, 8)],

  trendUp: [poly([23, 6, 13.5, 15.5, 8.5, 10.5, 1, 18]), poly([17, 6, 23, 6, 23, 12])],
  trendDown: [poly([23, 18, 13.5, 8.5, 8.5, 13.5, 1, 6]), poly([17, 18, 23, 18, 23, 12])],
  pie: [
    { path: 'M21.21 15.89A10 10 0 1 1 8 2.83' },
    { path: 'M22 12A10 10 0 0 0 12 2v10z' },
  ],
  bars: [line(18, 20, 18, 10), line(12, 20, 12, 4), line(6, 20, 6, 14)],

  wallet: [
    { path: 'M21 12V7H5a2 2 0 0 1 0-4h14v4' },
    { path: 'M3 5v14a2 2 0 0 0 2 2h16v-5' },
    { path: 'M18 12a2 2 0 0 0 0 4h4v-4Z' },
  ],
  bank: [
    line(3, 22, 21, 22),
    line(6, 18, 6, 11),
    line(10, 18, 10, 11),
    line(14, 18, 14, 11),
    line(18, 18, 18, 11),
    poly([12, 2, 20, 7, 4, 7], true),
  ],
  card: [{ rect: [1, 4, 22, 16, 2] }, line(1, 10, 23, 10)],
  cash: [line(12, 1, 12, 23), { path: 'M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' }],
  briefcase: [
    { rect: [2, 7, 20, 14, 2] },
    { path: 'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16' },
  ],

  users: [
    { path: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2' },
    { circle: [9, 7, 4] },
    { path: 'M23 21v-2a4 4 0 0 0-3-3.87' },
    { path: 'M16 3.13a4 4 0 0 1 0 7.75' },
  ],
  user: [
    { path: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' },
    { circle: [12, 7, 4] },
  ],
  logout: [
    { path: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' },
    poly([16, 17, 21, 12, 16, 7]),
    line(21, 12, 9, 12),
  ],
  copy: [
    { rect: [9, 9, 13, 13, 2] },
    { path: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' },
  ],
  share: [
    { circle: [18, 5, 3] },
    { circle: [6, 12, 3] },
    { circle: [18, 19, 3] },
    line(8.59, 13.51, 15.42, 17.49),
    line(15.41, 6.51, 8.59, 10.49),
  ],
  archive: [
    poly([21, 8, 21, 21, 3, 21, 3, 8]),
    { rect: [1, 3, 22, 5, 1] },
    line(10, 12, 14, 12),
  ],
  inbox: [
    poly([22, 12, 16, 12, 14, 15, 10, 15, 8, 12, 2, 12]),
    {
      path: 'M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
    },
  ],

  sun: [
    { circle: [12, 12, 5] },
    line(12, 1, 12, 3),
    line(12, 21, 12, 23),
    line(4.22, 4.22, 5.64, 5.64),
    line(18.36, 18.36, 19.78, 19.78),
    line(1, 12, 3, 12),
    line(21, 12, 23, 12),
    line(4.22, 19.78, 5.64, 18.36),
    line(18.36, 5.64, 19.78, 4.22),
  ],
  moon: [{ path: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' }],
  phone: [{ rect: [5, 2, 14, 20, 2] }, line(12, 18, 12.01, 18)],

  mail: [
    { path: 'M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z' },
    poly([22, 6, 12, 13, 2, 6]),
  ],
  lock: [{ rect: [3, 11, 18, 11, 2] }, { path: 'M7 11V7a5 5 0 0 1 10 0v4' }],
  eye: [{ path: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }, { circle: [12, 12, 3] }],
  eyeOff: [
    {
      path: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24',
    },
    line(1, 1, 23, 23),
  ],
  delete: [
    { path: 'M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z' },
    line(18, 9, 12, 15),
    line(12, 9, 18, 15),
  ],
  search: [{ circle: [11, 11, 8] }, line(21, 21, 16.65, 16.65)],
  tag: [
    { path: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z' },
    line(7, 7, 7.01, 7),
  ],
  edit: [{ path: 'M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z' }],
  sparkle: [poly([13, 2, 3, 14, 12, 14, 11, 22, 21, 10, 12, 10, 13, 2], true)],
  target: [{ circle: [12, 12, 10] }, { circle: [12, 12, 6] }, { circle: [12, 12, 2] }],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color,
  strokeWidth = 1.9,
  fill = 'none',
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
  /** Set to `color` for a solid variant, e.g. an active tab. */
  fill?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill}>
      {(ICONS[name] as Shape[]).map((shape, i) => {
        const common = {
          key: i,
          stroke: color,
          strokeWidth,
          strokeLinecap: 'round' as const,
          strokeLinejoin: 'round' as const,
          fill,
        };
        if ('circle' in shape) {
          const [cx, cy, r] = shape.circle;
          return <Circle {...common} cx={cx} cy={cy} r={r} />;
        }
        if ('rect' in shape) {
          const [x, y, w, h, rx] = shape.rect;
          return <Rect {...common} x={x} y={y} width={w} height={h} rx={rx ?? 0} />;
        }
        return <Path {...common} d={shape.path} />;
      })}
    </Svg>
  );
}
