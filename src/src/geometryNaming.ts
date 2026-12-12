type PointKind='point'|'moving'|'intersection';
// Reserve P/Q for moving points/intersections; stored names stay ASCII so
// formula references (X(A1), L(A1B1)) keep their existing parsing semantics.
const letters='ABCDEFGHIJKLMNORSTUVWXYZ';
export function nextGeometryPointName(used:Iterable<string>,kind:PointKind='point'){
 const names=new Set(used),alphabet=kind==='moving'?'P':kind==='intersection'?'Q':letters;
 for(let i=0;;i++){
  const suffix=Math.floor(i/alphabet.length),name=alphabet[i%alphabet.length]+(suffix?String(suffix):'');
  if(!names.has(name))return name;
 }
}
export function geometryNameLabel(name:string){return name.replace(/^([A-Z])(\d+)$/,(_,letter:string,digits:string)=>letter+[...digits].map(n=>'₀₁₂₃₄₅₆₇₈₉'[Number(n)]).join(''));}
