const paths = {
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-4M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m8 0a4 4 0 0 1 0 8',
  // An ID card: the persona is who the owner plays, distinct from the characters group icon.
  persona:'M3 5h18v14H3zM9 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4M5.5 17a3.5 3.5 0 0 1 7 0M15 10h3M15 14h3',
  // Stacked layers for presets and modules; a gear for settings, apart from the generation sliders.
  layers:'m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  gear:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
  folder:'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  home:'m3 10 9-7 9 7v10h-6v-6H9v6H3z',
  book:'M4 4h14a2 2 0 0 1 2 2v14H6a2 2 0 0 1 0-4h14M6 16V4',
  sliders:'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-7 2v4',
  details:'M4 4h16v16H4zM14 4v16',
  focus:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
  expand:'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  copy:'M8 8h12v13H8zM4 16H3V3h12v1',refresh:'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5',
  pin:'M9 3h6l-1 7 4 4H6l4-4zM12 14v7',
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  eyeOff:'M4 4l16 16M9.500 5.500Q18 3.500 22 12q-1 2-3 4M6 7.500Q3.500 9.500 2 12q5 9 13 6.500',
  plus:'M12 5v14M5 12h14', close:'M6 6l12 12M18 6 6 18', menu:'M3 6h18M3 12h18M3 18h18',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 3v-3a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z',
  translate:'M3 5h11M8.5 3v2M12 5q-2 7-9 10M5.500 9q2 4 6 5.500M12 21l4.500-11L21 21M13.700 17h5.600',
  prompt:'m7 5-6 7 6 7m10-14 6 7-6 7M14 4l-4 16', arrow:'M4 12h16m-6-6 6 6-6 6',
  left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',send:'M12 20V4m-7 7 7-7 7 7',
  stop:'M6 6h12v12H6z',listen:'M4 9.500h3.500L12 6v12l-4.500-3.500H4zM15.500 9.500q1.800 2.500 0 5M18 7q3.600 5 0 10',edit:'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
  branch:'M6 3v14m0-4c0-6 12 0 12-7M3 20h6v-4H3zM15 3h6v4h-6z',
  undo:'M3 10h11a6 6 0 0 1 0 12M9 4l-6 6 6 6',spark:'M12 2q1 9 10 10-9 1-10 10Q11 13 2 12 11 11 12 2Z',
  swap:'M3 8h17l-5-5M21 16H4l5 5', globe:'M2 12h20M12 2a10 10 0 1 0 .01 0M12 2c-6 5-6 15 0 20 6-5 6-15 0-20',
  anchor:'M12 6v15M4 13q0 6 8 8 8-2 8-8M8 9h8M12 2a2 2 0 1 0 .01 0'
}
export function Icon({name}:{name:keyof typeof paths}) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={name==='stop'?'currentColor':'none'} stroke="currentColor" strokeWidth={name==='more'?3.4:1.7} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
export function Brand(){
  return <svg aria-hidden="true" width="30" height="36" viewBox="0 0 30 36">
    <path fill="#f3d2a5" d="M15 0 28 12 15 35 2 12Z"/>
    <path fill="#b16c51" d="m2 12 13 23-4-21Z"/><path fill="#df9765" d="M11 14 15 0 2 12Z"/>
    <path fill="#884d48" d="M15 35 28 12l-9 2Z"/><path fill="#d28b5a" d="m11 14 4 21 4-21Z"/>
  </svg>
}
