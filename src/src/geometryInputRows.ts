export type GeometryInputRow={id:string;expression:string};
export type GeometryInputRows={equations:GeometryInputRow[];conditions:GeometryInputRow[]};
// This only routes input. Mathematical parsing and validation remain in the
// existing geometry engines, one expression at a time.
export const geometryInputKind=(text:string):keyof GeometryInputRows=>/[<>≤≥≠]|!=|&&|\|\||且|或|∧|∨/.test(text)?'conditions':'equations';
export function updateGeometryInput(rows:GeometryInputRows,id:string,expression:string):GeometryInputRows{
 const key=geometryInputKind(expression);
 return {equations:rows.equations.filter(row=>row.id!==id),conditions:rows.conditions.filter(row=>row.id!==id),
  [key]:[...rows[key].filter(row=>row.id!==id),{id,expression}]};
}
