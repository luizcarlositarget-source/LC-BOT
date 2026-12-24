const P: Record<string, string> = {
  chat: 'M4 5h16v11H8l-4 4z',
  users: 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19c0-3 3-5 6-5s6 2 6 5M14 14c3 0 8 1 8 5',
  contact: 'M5 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5zM11 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7 17c0-2 2-3 4-3s4 1 4 3',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  phone: 'M7 2h10v20H7zM11 18h2',
  layers: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .2-1.4-1.4.2-2-3-1-1 2h-1.6l-1-2-3 1 .2 2L6 7.2 4 7 3 10l2 1v1.6l-2 1 1 3 2-.2 1.4 1.4-.2 2 3 1 1-2h1.6l1 2 3-1-.2-2 1.4-1.4 2 .2 1-3-2-1z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  send: 'M3 20 21 12 3 4v6l12 2-12 2z',
  clip: 'M21 11 12 20a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8',
  note: 'M5 3h10l4 4v14H5zM9 12h6M9 16h4',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7h.01',
  back: 'M15 6l-6 6 6 6',
  check: 'M5 12l5 5L20 7',
  pause: 'M8 5v14M16 5v14',
  swap: 'M7 7h13l-4-4M17 17H4l4 4',
  undo: 'M4 9h11a5 5 0 0 1 0 10H8M8 5 4 9l4 4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6 6 18',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  mute: 'M6 16V11a6 6 0 0 1 9-5M18 11v5l2 2H8M10 21h4M3 3l18 18',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z',
  star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 3',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  robot: 'M5 9h14v10H5zM12 9V5M12 5h.01M9 13v2M15 13v2M2 13v3M22 13v3',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  brush: 'M20 3 10 13l2 2L22 5zM9 14c-3 0-3 3-6 6 5 1 9 0 9-3z',
  upload: 'M12 21V9M7 14l5-5 5 5M4 3h16',
};

export default function Icon({ name, size = 18 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name] || ''} />
    </svg>
  );
}
