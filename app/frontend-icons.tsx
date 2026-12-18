export type NavIconName =
  | 'home'
  | 'community'
  | 'games'
  | 'map'
  | 'store'
  | 'notifications'
  | 'account'
  | 'studio'
  | 'blossom'
  | 'river'
  | 'bamboo'
  | 'mountain'
  | 'seal'
  | 'scroll'
  | 'eye'
  | 'eyeOff'
  | 'palette'
  | 'arrow';

const paths: Record<NavIconName, string> = {
  home: 'M3 10 12 3l9 7v10H5V10 M9 20v-7h6v7',
  community:
    'M16 21v-3a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v3 M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M17 4a3 3 0 0 1 0 6 M18 14a4 4 0 0 1 3 4v3',
  games:
    'M7 7h10a4 4 0 0 1 4 3l1 6a3 3 0 0 1-5 3l-3-3h-4l-3 3a3 3 0 0 1-5-3l1-6a4 4 0 0 1 4-3 M7 10v5 M4.5 12.5h5 M16 11h.1 M19 14h.1',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
  store: 'M4 8h16l1 13H3z M8 8V6a4 4 0 0 1 8 0v2',
  notifications: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 21h4',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2',
  studio: 'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  blossom:
    'M12 7.5a2.8 2.8 0 1 1 2.7 3.5 2.8 2.8 0 1 1-1.7 4.4 2.8 2.8 0 1 1-2 0 2.8 2.8 0 1 1-1.7-4.4A2.8 2.8 0 1 1 12 7.5 M12 12h.01',
  river:
    'M3 8c2.2-1.8 4.4-1.8 6.6 0s4.4 1.8 6.6 0c1.4-1.1 2.8-1.5 4.8-1 M3 13c2.2-1.8 4.4-1.8 6.6 0s4.4 1.8 6.6 0c1.4-1.1 2.8-1.5 4.8-1 M5 18c2-1.3 4-1.3 6 0s4 1.3 6 0c1-.7 2-1 3-.8',
  bamboo:
    'M12 3v18 M9.5 9h5 M9.5 15h5 M12 8c2.5-2.5 5-2.2 6.5-1.5-1.5 1.8-4 2.5-6.5 1.5 M12 13c-2.5-2.5-5-2.2-6.5-1.5 1.5 1.8 4 2.5 6.5 1.5',
  mountain: 'M3 19l6-10 4 6 3-4.5 5 8.5z M14 14l2-3',
  seal: 'M5 5h14v14H5z M9 9h6 M12 9v6 M9 15h6',
  scroll:
    'M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6 M6 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2 M11 9h5 M11 13h4',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  eyeOff:
    'M3 3l18 18 M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5 M9.4 5.2A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a16.7 16.7 0 0 1-3.3 4.3 M6.6 6.6A16.2 16.2 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 5.4-1.5',
  palette:
    'M12 3a9 9 0 1 0 0 18 2.2 2.2 0 0 0 2.1-2.8c-.3-1 .4-2 1.5-2H18a3 3 0 0 0 3-3A9.5 9.5 0 0 0 12 3 M8.5 10.5h.01 M11.5 7.5h.01 M15.5 9.5h.01 M8.5 14.5h.01',
  arrow: 'M4 12h16 M14 6l6 6-6 6',
};

export default function NavIcon({
  name,
  size = 24,
}: {
  name: NavIconName;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
