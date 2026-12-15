export const colors = {
  bg: '#0B0E14',
  card: '#151A23',
  cardAlt: '#1C2330',
  border: '#262E3D',
  text: '#F2F4F8',
  muted: '#8A94A6',
  primary: '#9B5CFF',
  primaryDark: '#7A3EE0',
  accent: '#19D3A2',
  warn: '#F5B642',
  danger: '#FF5C6C',
  dangerBg: '#3A1720',
  warnBg: '#3A2E14',
  infoBg: '#1D2440',
};

export const radius = { sm: 8, md: 14, lg: 20 };
export const space = (n: number) => n * 4;

/** Liquid-glass look: translucent layers over a deep gradient with soft colour blobs. */
export const glass = {
  bgTop: '#0A0D18',
  bgBottom: '#140B26',
  fill: ['rgba(255,255,255,0.11)', 'rgba(255,255,255,0.03)'] as const,
  fillStrong: ['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.06)'] as const,
  border: 'rgba(255,255,255,0.14)',
  highlight: 'rgba(255,255,255,0.35)',
  liquid: ['#7A3EE0', '#9B5CFF', '#3BA7FF', '#19D3A2'] as const,
  blobA: 'rgba(155,92,255,0.35)',
  blobB: 'rgba(25,211,162,0.22)',
  blobC: 'rgba(59,167,255,0.20)',
};
