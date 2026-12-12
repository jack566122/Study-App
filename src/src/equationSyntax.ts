import {freeVariables,functionNames} from './expression';

// Route only a function/derivative evaluated at a fixed coordinate to the
// condition parser. Validation and conflicting-condition checks stay there.
export function isDifferentialCondition(source:string,independent='x'){
 const text=source.replace(/\s/g,'').replace(/[＝]/g,'=').replace(/[′’]/g,"'").replace(/″/g,"''").replace(/‴/g,"'''");
 const match=text.match(/^(\p{L}[\p{L}\p{N}_]*)(?:'+|\^\(\d+\))?\((.+)\)=([^=]+)$/u);
 if(!match||functionNames.includes(match[1]))return false;
 try{return !freeVariables(match[2],[]).includes(independent);}catch{return false;}
}

export function maskEquationNames(source:string,names:string[]){
 const aliases=new Map<string,string>();
 const ordered=[...new Set(names)].filter(n=>/^\p{L}[\p{L}\p{N}_]+$/u.test(n)).sort((a,b)=>b.length-a.length);
 for(const name of ordered){
  let code=0x3400+aliases.size;
  while(source.includes(String.fromCharCode(code))||aliases.has(String.fromCharCode(code)))code++;
  const token=String.fromCharCode(code);
  source=source.replace(new RegExp(`(?<![\\p{L}_])${name}(?![\\p{L}\\p{N}_])`,'gu'),token);
  aliases.set(token,name);
 }
 return {source,aliases};
}

export function equationParameterNames(equations:string[],variables:string[],manual:string[]){
 const found=new Set(manual);
 for(const equation of equations)for(const side of equation.split(/[=＝]/)){
  const {source,aliases}=maskEquationNames(side,[...variables,...manual]);
  try{for(const token of freeVariables(source,['i'])){const name=aliases.get(token)??token;if(!variables.includes(name))found.add(name);}}catch{/* Input can be incomplete while editing. */}
 }
 return [...found].filter(name=>!variables.includes(name)&&!['i','e','pi'].includes(name)).sort();
}
