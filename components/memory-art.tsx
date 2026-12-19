const motifs: Record<string,[string,string,string]> = {
  梨:['Quả lê','#b28732','M24 14C14 14 17 22 10 30Q5 44 24 44T38 30C31 22 34 14 24 14ZM24 14Q23 7 28 4M25 11Q35 12 37 5Q28 3 25 11'],
  花:['Hoa lê','#c4697f','M24 13C10 -6 1 20 14 21C-8 24 10 45 18 33C13 52 39 46 30 33C45 45 51 17 34 21C48 8 23 -2 24 13ZM28 24A4 4 0 1 1 20 24A4 4 0 1 1 28 24'],
  月:['Trăng','#cc8b39','M37 34A18 18 0 0 1 18 6A19 19 0 1 0 37 34ZM34 8L36 15L42 17L36 19L34 25L32 19L26 17L32 15Z'],
  山:['Núi','#597e9b','M3 38L19 8L29 26L35 16L46 38ZM13 20L19 23L24 18M29 26L23 37'],
  川:['Sông','#398eaa','M3 17Q8 12 14 17T25 17T36 17T46 17M3 25Q8 20 14 25T25 25T36 25T46 25M3 33Q8 28 14 33T25 33T36 33T46 33'],
  竹:['Trúc','#558358','M17 43L25 6M16 33L22 34M19 20L25 21M21 27Q35 18 41 32Q28 33 21 27M23 16Q29 4 42 6Q36 16 23 16M20 28Q6 25 6 10Q19 14 20 28'],
  雲:['Mây','#8474ac','M14 36C0 36 0 19 12 19C11 3 35 3 35 19C48 17 48 36 34 36ZM12 19Q22 17 20 26Q17 30 14 26M35 19Q28 18 29 24'],
  星:['Sao','#cf7147','M24 4L30 17L45 19L34 29L37 44L24 36L11 44L14 29L3 19L18 17Z']
};
export function motifName(key:string){return motifs[key]?.[0] ?? key}
export function MemoryArt({face}:{face?:string}){
  const art=face && motifs[face];
  return <svg className="memory-art" width="36" height="36" aria-hidden="true" viewBox="0 0 48 48" fill="none" strokeLinecap="round" strokeLinejoin="round">
    {art ? <path d={art[2]} fill={art[1]} fillOpacity=".32" stroke={art[1]} strokeWidth="2.4"/> :
    <g stroke="currentColor" strokeWidth="1.6"><path d="M24 2L46 24L24 46L2 24Z"/>{[0,90,180,270].map(a=><path key={a} transform={`rotate(${a} 24 24)`} d="M24 24Q13 18 24 9Q35 18 24 24Z"/>)}</g>}
  </svg>
}
