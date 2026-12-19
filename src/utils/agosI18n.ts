export type AgosLang = 'en' | 'fil';

export interface PagasaAlert {
  level: 'normal' | 'yellow' | 'orange' | 'red';
  code: string;
  label: string;
  action: string;
  dotClass: string;
  badgeClass: string;
}

export function getPagasaAlert(
  rainfallMmHr: number,
  maxDepthM: number,
  lang: AgosLang
): PagasaAlert {
  if (rainfallMmHr >= 65 || maxDepthM >= 0.6) {
    return {
      level: 'red',
      code: lang === 'fil' ? 'BABALA · PULA' : 'RED WARNING',
      label: lang === 'fil' ? 'Malubhang Baha' : 'Severe Flooding',
      action:
        lang === 'fil'
          ? 'Agarang paglikas sa mabababang lugar.'
          : 'Immediate evacuation advised in low-lying sectors.',
      dotClass: 'bg-rose-500 animate-pulse',
      badgeClass: 'bg-rose-500/12 border-rose-500/30 text-rose-300',
    };
  }
  if (rainfallMmHr >= 30 || maxDepthM >= 0.3) {
    return {
      level: 'orange',
      code: lang === 'fil' ? 'BABALA · KAHEL' : 'ORANGE WARNING',
      label: lang === 'fil' ? 'Mataas na Panganib' : 'Flood Threat',
      action:
        lang === 'fil'
          ? 'Maghanda sa posibleng paglikas.'
          : 'Prepare evacuation routes and engage pumps.',
      dotClass: 'bg-orange-400 animate-pulse',
      badgeClass: 'bg-orange-500/12 border-orange-500/30 text-orange-300',
    };
  }
  if (rainfallMmHr >= 15 || maxDepthM >= 0.15) {
    return {
      level: 'yellow',
      code: lang === 'fil' ? 'ABISO · DILAW' : 'YELLOW ADVISORY',
      label: lang === 'fil' ? 'Bantay-Baha' : 'Flood Watch',
      action:
        lang === 'fil'
          ? 'Posibleng baha sa mabababang lugar.'
          : 'Monitor low-lying drainage corridors.',
      dotClass: 'bg-amber-400',
      badgeClass: 'bg-amber-500/12 border-amber-500/30 text-amber-200',
    };
  }
  return {
    level: 'normal',
    code: 'NORMAL',
    label: lang === 'fil' ? 'Maayos ang Daloy' : 'Nominal Flow',
    action:
      lang === 'fil'
        ? 'Normal ang kapasidad ng mga kanal.'
        : 'Drainage conveyance within normal limits.',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300',
  };
}

export const UI_COPY: Record<
  AgosLang,
  {
    openConsole: string;
    stormDrill: string;
    signIn: string;
    tagline: string;
    operationsGroup: string;
    managementGroup: string;
    nav: {
      dashboard: string;
      twin: string;
      evacuation: string;
      operations: string;
      analytics: string;
      system: string;
    };
    home: string;
    csv: string;
    print: string;
    installApp: string;
    peak: string;
    flooded: string;
    pumps: string;
    guestViewer: string;
    signInHint: string;
    signOutHint: string;
  }
> = {
  en: {
    openConsole: 'Open Console',
    stormDrill: 'Storm Drill',
    signIn: 'Sign in',
    tagline: 'Basin hydrology, evacuation routing, and field dispatch.',
    operationsGroup: 'Operations',
    managementGroup: 'Management',
    nav: {
      dashboard: 'Dashboard',
      twin: 'Digital Twin',
      evacuation: 'Evacuation',
      operations: 'Operations',
      analytics: 'Analytics',
      system: 'System',
    },
    home: 'Home',
    csv: 'CSV',
    print: 'Print',
    installApp: 'Install App',
    peak: 'Peak',
    flooded: 'Flooded',
    pumps: 'Pumps',
    guestViewer: 'Guest Viewer',
    signInHint: 'Sign in (Admin / Operator)',
    signOutHint: 'Sign out',
  },
  fil: {
    openConsole: 'Buksan ang Console',
    stormDrill: 'Bagyo Drill',
    signIn: 'Mag-sign in',
    tagline: 'Daloy ng tubig, ligtas na ruta ng paglikas, at field dispatch.',
    operationsGroup: 'Operasyon',
    managementGroup: 'Pamamahala',
    nav: {
      dashboard: 'Buod',
      twin: 'Digital Twin',
      evacuation: 'Paglikas',
      operations: 'Dispatch',
      analytics: 'Ulat',
      system: 'Sistema',
    },
    home: 'Simula',
    csv: 'CSV',
    print: 'I-print',
    installApp: 'I-install App',
    peak: 'Pinakamataas',
    flooded: 'Baha',
    pumps: 'Mga Pump',
    guestViewer: 'Bisita',
    signInHint: 'Mag-sign in (Admin / Operator)',
    signOutHint: 'Mag-sign out',
  },
};
