// Nuage de mots : la taille de chaque mot dépend du nombre de fois où il a été écrit.
// Disposition simple (flex-wrap centré, aucune rotation, ordre stable), apparition progressive une seule fois, couleurs du thème.
// Tailles bornées (0,8 à 2,2 fois la taille de base) : le mot le plus rare reste lisible au fond de la salle
// et le plus fréquent ne déborde pas ; un mot long revient à la ligne plutôt que de sortir de l'écran.
const COULEURS = ['text-pTexte', 'text-pAccent']

export default function NuageDeMots({ mots }: { mots: { mot: string; nombre: number }[] }) {
  if (mots.length === 0) return <p className="text-center text-pAccent">Aucun mot cette fois.</p>
  const maximum = Math.max(...mots.map((m) => m.nombre))

  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-[1.5vw] gap-y-[1vh]">
      {mots.map((m, i) => (
        <li
          key={m.mot}
          className={`animation-apparition max-w-full text-center [overflow-wrap:anywhere] font-titre [font-weight:var(--graisse-titre)] leading-none ${COULEURS[i % COULEURS.length]}`}
          style={{
            fontSize: `${0.8 + 1.4 * (m.nombre / maximum)}em`, // de 0,8 à 2,2 fois la taille de base
            animationDelay: `${Math.min(i, 30) * 80}ms`,
          }}
          title={`${m.nombre} fois`}
        >
          {m.mot}
        </li>
      ))}
    </ul>
  )
}
