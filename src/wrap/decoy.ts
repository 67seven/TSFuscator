export const DECOY_ALPHA =
  'b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s,t,u,v,w,x,y,z';

export const STDLIB_DECOY = [
  '_G','_VERSION','arg','print','pairs','ipairs','type','tostring','tonumber',
  'select','unpack','require','string','table','math','io','os','coroutine',
  'debug','package','error','assert','pcall','xpcall','next','rawget','rawset',
  'rawequal','rawlen','setmetatable','getmetatable','collectgarbage',
  'loadstring','dofile','loadfile','setfenv','getfenv','module',
].join(',');

export type DecoyStyle = 'alpha' | 'stdlib' | 'none';

export function pickDecoy(style: DecoyStyle): string {
  if (style === 'none') return '';
  if (style === 'stdlib') return STDLIB_DECOY;
  return DECOY_ALPHA;
}
