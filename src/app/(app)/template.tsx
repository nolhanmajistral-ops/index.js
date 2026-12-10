/** Re-monté à chaque changement de page : la nouvelle page bascule en douceur (désactivé si « réduire les animations »). */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
