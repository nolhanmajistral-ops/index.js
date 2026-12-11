/** Menu principal (barre latérale et menu mobile), dans l'ordre d'affichage. */
export const NAV_ITEMS = [
  { href: "/dashboard", label: "Aujourd'hui", icon: "LayoutDashboard" },
  { href: "/planning", label: "Planning", icon: "CalendarCheck" },
  { href: "/clients", label: "Clients", icon: "Users" },
  { href: "/revenue", label: "Argent", icon: "Wallet" },
  { href: "/contents", label: "Contenu", icon: "Clapperboard" },
  { href: "/ai", label: "Coach IA", icon: "Sparkles" },
  { href: "/settings", label: "Réglages", icon: "Settings" },
] as const;

/** Pages sorties du menu : toujours accessibles par leur adresse et par la recherche ⌘K. */
export const SECONDARY_PAGES = [
  { href: "/contents/ideas", label: "Idées de contenu", icon: "Clapperboard" },
  { href: "/contents/studio", label: "Studio IA", icon: "Wand2" },
  { href: "/contents/reseaux", label: "Réseaux (abonnés)", icon: "Radio" },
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
