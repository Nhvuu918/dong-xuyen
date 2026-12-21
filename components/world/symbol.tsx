const strokes = {
  gate:'M2 9q10-1 10-6 0 5 10 6l-2 2H4z M6 12v8m12-8v8M3 20h18M10 20v-5h4v5M12 2v2',
  tea:'M3 11h14v2a7 7 0 0 1-7 7 7 7 0 0 1-7-7zM17 12h2a3 3 0 0 1 0 6h-4M3 21h16M7 8c-3-3 3-3 0-6m5 6c-3-3 3-3 0-6',
  board:'M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18M8 9a1 1 0 1 1 2 0 1 1 0 1 1-2 0M14 15a1 1 0 1 1 2 0 1 1 0 1 1-2 0',
  brush:'M10 13 19 3q3-2 2 2l-8 11zM10 13q-4 0-5 5l-2 3q9 0 10-5M16 7l2 2',
  shop:'M3 10 6 4h12l3 6q-2 5-6 1-3 4-6 0-4 4-6-1zm2 3v7h14v-7m-9 7v-5h4v5',
  drum:'M4 10q0-3 8-3t8 3v7q0 3-8 3t-8-3zM4 10q0 3 8 3t8-3M6 2l5 7m7-7-5 7',
  house:'M2 12 12 3l10 9M5 10v10h14V10m-9 10v-6h4v6',
  cloud:'M7 18H6a4 4 0 1 1 0-8 6 6 0 0 1 12-1 4.5 4.5 0 0 1 0 9H10m-2-4h6a2 2 0 1 0-2-2',
  fit:'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  reset:'M4 11a8 8 0 1 1 2 7M4 5v6h6',
  plus:'M4 12h16M12 4v16', minus:'M4 12h16', close:'M5 5l14 14M19 5 5 19',
  sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  pin:'M12 22S4 14 4 10a8 8 0 0 1 16 0c0 4-8 12-8 12zM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  arrow:'M4 12h16m-6-6 6 6-6 6',
};
export function SymbolIcon({ name }: { name:keyof typeof strokes }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={strokes[name]}/></svg>;
}
