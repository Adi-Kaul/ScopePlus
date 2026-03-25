// Deterministically derives a subtle hue from the concept string
function conceptColor(concept) {
  let hash = 0
  for (let i = 0; i < concept.length; i++) {
    hash = concept.charCodeAt(i) + ((hash << 5) - hash)
  }
  const hue = Math.abs(hash) % 360
  return `hsl(${hue}, 60%, 70%)`
}

export default function ConceptBadge({ concept, className = "" }) {
  const color = conceptColor(concept)
  return (
    <span
      className={`inline-flex items-center text-sm px-3 py-1 rounded-full border font-medium ${className}`}
      style={{
        color,
        backgroundColor: `${color}18`,
        borderColor: `${color}30`,
      }}
    >
      {concept}
    </span>
  )
}
