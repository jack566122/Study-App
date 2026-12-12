/** Shared, lightweight line highlights for the scene and inventory icons.
 * All model surfaces are procedural SVG; no photographic texture resources.
 */
export function ModelMaterialDefinitions({id}: {id: string}) {
  return <defs>
    <linearGradient id={`${id}-soft-line`} x1="0" y1="1" x2="0" y2="0">
      <stop stopColor="#ffffff" stopOpacity=".35"/><stop offset=".5" stopColor="#ffffff" stopOpacity="0"/>
      <stop offset="1" stopColor="#24364d" stopOpacity=".12"/>
    </linearGradient>
  </defs>;
}
