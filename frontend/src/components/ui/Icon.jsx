const paths = {
 eye: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7m10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
 'eye-off': 'm3 3 18 18M10 5a12 12 0 0 1 12 7 17 17 0 0 1-4 5M6 6a18 18 0 0 0-4 6s3 7 10 7a13 13 0 0 0 5-1M10 10a3 3 0 0 0 4 4',
 key: 'M15 7a5 5 0 1 0-5 5L3 19v2h4l2-2v-2h2l3-3m1-7h.01',
 filter: 'M3 4h18l-7 8v7l-4 2V12z',
 layers: 'M4 5h16v14H4z M4 9h16 M8 13h4m-4 3h8',
 home: 'M4 4h6v9H4z M14 4h6v5h-6z M14 13h6v7h-6z M4 17h6v3H4z',
 wallet: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 9h18 M7 15h4m3 0h3',
 chart: 'M3 20h18 M6 16v-5 M12 16V5 M18 16V8',
 trend: 'M3 20h18 M5 14l5-5 4 3 5-7 M15 5h4v4',
 users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m8-7.87a4 4 0 0 1 0 7.75',
 file: 'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h5',
 category: 'M4 4h7v7H4z M14 4h6v7h-6z M4 14h7v6H4z M14 14h6v6h-6z',
 calculator: 'M5 2h14v20H5zm3 4h8M8 11h1m6 0h1m-8 4h1m6 0h1m-8 4h1m6 0h1',
 user: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2m8-12a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
 menu: 'M3 6h18M3 12h18M3 18h18', close: 'm6 6 12 12M6 18 18 6',
 sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8m0-6v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 moon: 'M21 13a9 9 0 0 1-10-10A9 9 0 1 0 21 13',
 logout: 'M9 3H3v18h6m5-14 5 5-5 5m-7-5h12',
 arrow: 'M4 12h16m-6-6 6 6-6 6', left: 'm15 6-6 6 6 6', right: 'm9 6 6 6-6 6',
 transactions: 'M4 7h15m-4-4 4 4-4 4 M20 17H5m4-4-4 4 4 4',
 download: 'M12 3v12m-4-4 4 4 4-4 M4 16v5h16v-5',
 plus: 'M12 5v14M5 12h14', check: 'm5 12 4 4L19 6', search: 'M21 21l-5-5M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
};
export default function Icon({ name = 'home', size = 20, className = '', ...props }) {
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false" {...props}><path d={paths[name] || paths.home} /></svg>;
}
