const line = { fill: "none", stroke: "currentColor", "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" } as const;

/** All icons are drawn for this app. */
const icons = {
  "on-this-day": <g {...line}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 2v5M16 2v5" /></g>,
  "deep-cut": <path {...line} d="M3 5h18M6 11h12M9 17h6M12 22v0" />,
  five: <g {...line} stroke-width="2"><rect x="1.500" y="7" width="6" height="10" rx="1" /><rect x="9" y="7" width="6" height="10" rx="3" /><rect x="16.500" y="7" width="6" height="10" rx="1" /></g>,
  solitaire: <path fill="currentColor" d="M12 2c5 6 9 8 9 12a4.500 4.500 0 0 1-7.500 3.300L15 22H9l1.500-4.700A4.500 4.500 0 0 1 3 14c0-4 4-6 9-12Z" />,
  back: <path {...line} d="M20 12H5M11 5l-7 7 7 7" />,
  erase: <path {...line} d="M8 5h12a1.500 1.500 0 0 1 1.500 1.500v11A1.500 1.500 0 0 1 20 19H8l-6-7 6-7ZM12 9.500l5 5M17 9.500l-5 5" />,
  check: <path {...line} stroke-width="3.500" d="M4 13l5 5L20 6" />,
  empty: <circle {...line} cx="12" cy="12" r="8" />,
  half: <g><circle {...line} cx="12" cy="12" r="8" /><path fill="currentColor" d="M12 4a8 8 0 0 0 0 16Z" /></g>,
  star: <path fill="currentColor" d="M12 2l3 6.700 7.200.800-5.400 4.900 1.500 7.100L12 17.900l-6.300 3.600 1.500-7.100L1.800 9.500 9 8.700Z" />,
};

export type IconName = keyof typeof icons;

export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">{icons[name]}</svg>
);
