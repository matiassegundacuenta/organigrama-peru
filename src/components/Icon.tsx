const paths = {
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  validator: 'M8 4H5v17h14V4h-3M8 2h8v4H8zM8 13l3 3 5-6',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3',
  minus: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8',
  people: 'M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M17 4q6 3 0 7m1 4q4 1 4 6',
  person: 'M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M17 7a2.5 2.5 0 1 1 4 2l-1.5 1v1m0 3v.2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  down: 'M6 9l6 6 6-6',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  tree: 'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4',
  shield: 'M12 2 3.5 5v6q0 7 8.5 11 8.5-4 8.5-11V5zM8.5 12l2.5 2.5 5-5',
  table: 'M3 4h18v16H3zM3 10h18M9 10v10m6-10v10',
  file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6',
  alert: 'M12 3 2 21h20zM12 10v4m0 3v.2',
  folder: 'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
}

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}

export function Spreadsheet() {
  return <svg width="122" height="94" viewBox="0 0 122 94" aria-hidden="true">
    <ellipse cx="61" cy="84" rx="46" ry="5" fill="#dbe9fb"/>
    <path d="M20 24h10m-5-5v10m76 28h10m-5-5v10M98 12v6m-3-3h6" stroke="#84b3fa" strokeWidth="2.5" strokeLinecap="round"/>
    <rect x="40" y="12" width="52" height="68" rx="7" fill="#bdd9ff" transform="rotate(12 66 46)"/>
    <path d="M39 6h32l17 17v52q0 7-7 7H39q-7 0-7-7V13q0-7 7-7Z" fill="white" stroke="#629cf1" strokeWidth="2"/>
    <path d="M71 6v12q0 5 5 5h12" fill="#dceaff" stroke="#629cf1" strokeWidth="2"/>
    <path d="M43 33h34v30H43zM43 43h34M43 53h34M60 33v30" stroke="#7da9ee" strokeWidth="2" fill="#ebf4ff"/>
    <rect x="19" y="38" width="35" height="35" rx="6" fill="#118457"/>
    <path d="m30 46 13 19m0-19L30 65" stroke="white" strokeWidth="4"/>
  </svg>
}
