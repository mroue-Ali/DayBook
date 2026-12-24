// Line icons on a 24px grid, drawn with the current text colour.
const PATHS = {
  overview: 'M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1ZM15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z',
  more: 'M5 12h.01M12 12h.01M19 12h.01M6 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm7 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm7 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  briefcase: 'M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM3 11q9 5 18 0M12 12v3',
  up: 'M5 19 19 5M6 5h13v13',
  down: 'M19 5 5 19M18 19H5V6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15 15l6 6',
  cart: 'M2 4h3l3 12h10l3-9H6M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0ZM19 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  food: 'M3 3v6a3 3 0 0 0 6 0V3M6 3v18M19 21V3c-4 2-5 6-5 11h5',
  car: 'M4 10l2-5h12l2 5M3 17v-5l1-2h16l1 2v5H3ZM6 14h1m10 0h1M5 17v3m14-3v3',
  bank: 'M2 9 12 3l10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
  cash: 'M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM5 12h.1M19 12h.1',
  card: 'M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M7 15h3',
  receipt: 'M5 21V3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2ZM9 10h6m-6 4h4',
  pig: 'M5 10q1-4 8-4l4-3v4l2 3h2v5l-3 1-2 4h-3v-2H9v2H6l-1-4q-2-2 0-6ZM4 12q-3 0-2-3M15 11h.1M9 9h3',
  eye: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  hidden: 'M3 3l18 18M9 5.5Q17 3 22 12l-3 4m-3 2Q7 22 2 12l3-4m4 2q-2 6 5 5',
  today: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  money: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H17v3M3 7.5A2.5 2.5 0 0 0 5.5 10H20v9H5.5A2.5 2.5 0 0 1 3 16.5v-9ZM16 14.5h.01',
  loans: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
  todos: 'm4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6.5h8M12 12.5h8M12 18.5h8',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  savings: 'M7 7V5.5A1.5 1.5 0 0 1 8.5 4h7A1.5 1.5 0 0 1 17 5.5V7M5 7h14v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5V7ZM9.5 11h5',
  habits: 'M12 21v-8M12 13c0-4-3-7-8-7 0 4 3 7 8 7ZM12 16c0-3 2-6 7-6 0 3-2 6-7 6Z',
  diary: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM9 3v18M12 8h4M12 12h4',
  plan: 'M7 3v3M17 3v3M4 8h16M5 5h14v15H5zM8 12h3M13 12h3M8 16h3',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  left: 'm14.5 6-6 6 6 6',
  right: 'm9.5 6 6 6-6 6',
  freelance: 'M10 3h4M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 10.5V14l2 1.5',
  play: 'M8 5.5v13l10.5-6.5L8 5.5Z',
  stop: 'M7 7h10v10H7z',
  repeat: 'M4 11V9.5A2.5 2.5 0 0 1 6.5 7H19l-3-3M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5l3 3',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
