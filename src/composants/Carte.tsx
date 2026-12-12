import type { HTMLAttributes } from 'react'

export default function Carte({ className = '', ...reste }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-carte border border-trait bg-blanc p-6 ${className}`}
      {...reste}
    />
  )
}
