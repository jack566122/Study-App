export type ParameterValues=Record<string,number>;
// Public inverse names are unambiguous: asin(x) means parameter a times sin(x).
export const inverseFunctionNames:Record<string,string>={arcsin:'asin',arccos:'acos',arctan:'atan',arcsec:'asec',arccsc:'acsc',arccot:'acot',arcsinh:'asinh',arccosh:'acosh',arctanh:'atanh'};
export const functionNames=['sin','cos','tan','sec','csc','cot','sinh','cosh','tanh','sech','csch','coth',...Object.keys(inverseFunctionNames),'sqrt','cbrt','root','ln','log','log2','log10','exp','abs','sign','floor','ceil','round','trunc','min','max','atan2','hypot','pow','factorial'];
const longestFunctionNames=[...functionNames].sort((a,b)=>b.length-a.length);
const publicInverseNames=Object.fromEntries(Object.entries(inverseFunctionNames).map(([name,cas])=>[cas,name]));
export function restoreInverseFunctionNames(source:string){return source.replace(/\b(?:asinh|acosh|atanh|asin|acos|atan|asec|acsc|acot)(?=\()/g,name=>publicInverseNames[name]);}
export const isLetter=(text:string)=>/^\p{L}$/u.test(text);
export function normalizeExpression(source:string){let bar=false;return source.replace(/²/g,'^2').replace(/³/g,'^3').replace(/π/g,'pi').replace(/θ/g,'θ').replace(/[×·]/g,'*').replace(/÷/g,'/').replace(/[−–]/g,'-').replace(/[（]/g,'(').replace(/[）]/g,')').replace(/，/g,',').replace(/\s/g,'').replace(/^[yz]=/,'').replace(/\|/g,()=>{bar=!bar;return bar?'abs(':')';});}
export function expressionTokens(source:string,extraFunctions:readonly string[]=[],percent=false):string[]{
 const names=extraFunctions.length?[...functionNames,...extraFunctions]:functionNames;
 const longest=extraFunctions.length?[...names].sort((a,b)=>b.length-a.length):longestFunctionNames;
 const text=normalizeExpression(source),raw:string[]=text.match(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}*(?:log10|log2|atan2)(?=\()|\p{L}+|[(),!%+\-*/^]/gu)??[];
 if(!percent&&raw.includes('%'))throw Error('当前运算不支持百分号');
 if(raw.join('')!==text||raw.length>200||!raw.length)throw Error('输入不完整或不受支持；例如 sin(x)、x^2、b*x+c');
 const tokens:string[]=[];let offset=0;
 for(const token of raw){const next=text[offset+token.length];offset+=token.length;
  if(/^[\p{L}]/u.test(token)){
   const normalized=token.toLowerCase();
   if(names.includes(normalized)||normalized==='pi'){tokens.push(normalized);continue;}
   // A known trailing function can follow one or more single-letter parameters.
   // Longest match keeps arcsin and sinh whole; misspelled calls still fail below.
   const suffix=longest.find(name=>normalized.endsWith(name));
   if(suffix){const prefix=token.slice(0,-suffix.length);if(prefix&&/^\p{L}+$/u.test(prefix)&&!names.some(name=>prefix.toLowerCase().includes(name))){tokens.push(...(prefix.match(/pi|\p{L}/giu)??[]).map(t=>t.toLowerCase()==='pi'?'pi':t),suffix);continue;}}
   if(token.length>1&&next==='(')throw Error(`未知函数 ${token}，可输入 sin(x)、cos(x) 等`);
   if(token.length>1&&names.some(name=>normalized.startsWith(name)))throw Error('函数名称后请加括号，例如 sin(x)');
   tokens.push(...Array.from(token));
  }else tokens.push(token);
 }
 if(tokens.length>200)throw Error('表达式过长，请简化');if(tokens.some((t,i)=>/^\d|^\./.test(t)&&i>0&&/^\d|^\./.test(tokens[i-1])))throw Error('数字格式不正确');return tokens;
}
export function freeVariables(source:string,independent:string[]=['x']):string[]{return [...new Set(expressionTokens(source).filter(t=>isLetter(t)&&!['e',...independent].includes(t)))].sort();}
export function canonicalExpression(source:string,extraFunctions:readonly string[]=[]){const tokens=expressionTokens(source,extraFunctions);let result='',previous='';const end=(t:string)=>isLetter(t)||t==='pi'||t===')'||t==='!'||/^\d|^\./.test(t),start=(t:string)=>isLetter(t)||t==='pi'||t==='('||functionNames.includes(t)||extraFunctions.includes(t)||/^\d|^\./.test(t);for(const token of tokens){if(previous&&end(previous)&&start(token))result+='*';result+=token;previous=token;}return result;}
