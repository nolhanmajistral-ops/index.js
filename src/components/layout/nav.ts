/** Menu principal (barre latérale et menu mobile), dans l'ordre d'affichage. */
export const NAV_ITEMS = [
  { href: "/dashboard", label: "Aujourd'hui", icon: "LayoutDashboard" },
  { href: "/planning", label: "Planning", icon: "CalendarCheck" },
  { href: "/clients", label: "Clients", icon: "Users" },
  { href: "/revenue", label: "Argent", icon: "Wallet" },
  { href: "/contents", label: "Contenus", icon: "Clapperboard" },
  { href: "/social", label: "Réseaux", icon: "Radio" },
  { href: "/ai", label: "Coach IA", icon: "Sparkles" },
  { href: "/settings", label: "Réglages", icon: "Settings" },
] as const;

/** Pages sorties du menu : toujours accessibles par leur adresse et par la recherche ⌘K. */
export const SECONDARY_PAGES = [
  { href: "/studio", label: "Studio", icon: "Wand2" },
  { href: "/planity", label: "Planity", icon: "Upload" },
  { href: "/missions", label: "Missions", icon: "Target" },
  { href: "/analytics", label: "Analyse", icon: "LineChart" },
  { href: "/goals", label: "Objectifs", icon: "Flag" },
] as const;

export const MOBILE_SHORTCUTS = [
  { href: "/dashboard", label: "Aujourd'hui", icon: "LayoutDashboard" },
  { href: "/planning", label: "Planning", icon: "CalendarCheck" },
  { href: "/clients", label: "Clients", icon: "Users" },
  { href: "/contents/new", label: "Contenu", icon: "PlusSquare" },
  { href: "/ai", label: "Coach IA", icon: "Sparkles" },
] as const;
