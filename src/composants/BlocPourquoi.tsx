import Mascotte from './Mascotte'

// Bloc « Pourquoi ? » du téléphone : carte lilas douce, à part de la correction (qui est en vert « réussite ») ;
// la mascotte fait un clin d'œil (REVOLia seulement).
// Rien ne s'affiche si l'explication est vide.
export default function BlocPourquoi({ texte }: { texte?: string | null }) {
  const contenu = texte?.trim()
  if (!contenu) return null
  return (
    <section className="entree-douce relative rounded-carte border-2 border-contourChoix bg-selectionDoux px-[18px] py-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="mb-1.5 text-[22px] leading-tight">Pourquoi ?</h2>
        <Mascotte etat="clin-oeil" taille={64} className="-mt-2 shrink-0" />
      </div>
      <p className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{contenu}</p>
    </section>
  )
}
