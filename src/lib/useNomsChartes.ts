// Noms des chartes visibles par le formateur connecté (id → nom), pour les cartes de quiz. Vide tant que ce n'est pas chargé.
import { useEffect, useState } from 'react'
import { mesChartes } from './charte'

export function useNomsChartes(): Map<string, string> {
  const [noms, setNoms] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let actif = true
    mesChartes()
      .then((l) => actif && setNoms(new Map(l.map((c) => [c.id, c.nom]))))
      .catch(() => undefined) // le nom de charte est un petit plus : pas d'erreur affichée
    return () => {
      actif = false
    }
  }, [])
  return noms
}
