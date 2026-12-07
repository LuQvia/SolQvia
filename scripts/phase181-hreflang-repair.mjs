import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

function buildHreflangPlan({files,listed,affected,origin="https://solqvia.com"}){
 const attr=(tag,k)=>tag.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(v=>v!==undefined)||"";
 const tags=s=>[...s.matchAll(/<(?:link|meta)\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi)].map(m=>m[0]);
 const alt=t=>/^<link\b/i.test(t)&&attr(t,"rel").toLowerCase().split(/\s+/).includes("alternate")&&!!attr(t,"hreflang");
 const url=p=>origin+"/"+p.replace(/index\.html$/,"");
 const counterpart=p=>p.replace(/^(ja|en)\//,(_,l)=>l==="ja"?"en/":"ja/");
 const language=p=>p.split("/")[0];
 const get=p=>{
  const s=files.get(p);
  if(typeof s!=="string")throw Error("Missing HTML "+p);
  const head=s.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0];
  if(!head)throw Error("Missing head "+p);
  const ts=tags(head),alts=ts.filter(alt),canonical=ts.filter(t=>/^<link\b/i.test(t)&&attr(t,"rel").toLowerCase().split(/\s+/).includes("canonical"));
  const noindex=ts.some(t=>/^<meta\b/i.test(t)&&["robots","googlebot"].includes(attr(t,"name").toLowerCase())&&/\b(?:noindex|none)\b/i.test(attr(t,"content")));
  const redirect=ts.some(t=>/^<meta\b/i.test(t)&&attr(t,"http-equiv").toLowerCase()==="refresh");
  if(canonical.length!==1||attr(canonical[0],"href")!==url(p)||redirect)throw Error("Unexpected canonical/redirect "+p);
  const htmlLang=attr(s.match(/<html\b[^>]*>/i)?.[0]||"","lang").toLowerCase();
  if(htmlLang.split("-")[0]!==language(p))throw Error("Unexpected language "+p);
  if(alts.some(t=>!["ja","en","x-default"].includes(attr(t,"hreflang").toLowerCase())))throw Error("Unexpected language annotation "+p);
  return {p,s,head,alts,noindex,canonical:canonical[0]};
 };
 const semantic=d=>d.alts.map(t=>attr(t,"hreflang").toLowerCase()+"|"+attr(t,"href")).sort();
 const all=new Set(affected),seen=new Set(),edits=[],pairs=[],stats={single_indexable_pairs:0,both_indexable_pairs:0,listed_changed:0,unlisted_changed:0,removed_annotations:0,added_annotations:0};
 const set=(d,desired,reason)=>{
  const expected=desired.map(([l,u])=>l+"|"+u).sort();
  if(JSON.stringify(expected)===JSON.stringify(semantic(d)))return;
  const noAlt=d.head.replace(/<link\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi,t=>alt(t)?"":t);
  if(d.head.length-noAlt.length!==d.alts.reduce((n,t)=>n+t.length,0))throw Error("Tag replacement mismatch "+d.p);
  let next=noAlt;
  if(desired.length){
   const insert=desired.map(([l,u])=>`<link rel="alternate" hreflang="${l}" href="${u}"/>`).join("");
   if(next.split(d.canonical).length!==2)throw Error("Ambiguous canonical "+d.p);
   next=next.replace(d.canonical,()=>d.canonical+insert);
  }
  const content=d.s.replace(d.head,()=>next);
  const afterNoAlt=next.replace(/<link\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi,t=>alt(t)?"":t);
  if(afterNoAlt!==noAlt||content.replace(next,()=>d.head)!==d.s)throw Error("Non-hreflang content changed "+d.p);
  const after=tags(next).filter(alt).map(t=>attr(t,"hreflang").toLowerCase()+"|"+attr(t,"href")).sort();
  if(JSON.stringify(after)!==JSON.stringify(expected))throw Error("Post-edit annotation mismatch "+d.p);
  stats[listed.has(d.p)?"listed_changed":"unlisted_changed"]++;stats.removed_annotations+=d.alts.length;stats.added_annotations+=desired.length;
  edits.push({page:d.p,content,reason,before:d.alts.length,after:desired.length});
 };
 for(const p of [...all].sort()){
  if(!listed.has(p)||! /^(ja|en)\/.*index\.html$/.test(p))throw Error("Unexpected affected path "+p);
  const q=counterpart(p),key=[p,q].sort().join("|");if(seen.has(key))continue;seen.add(key);
  const a=get(p),b=get(q);
  if(a.noindex)throw Error("Listed source is noindex "+p);
  if(listed.has(q)){
   if(b.noindex)throw Error("Listed partner is noindex "+q);
   // Only restore a pair when existing explicit cross-language references in BOTH pages establish it.
   const points=(x,y)=>x.alts.some(t=>attr(t,"hreflang").toLowerCase()===language(y.p)&&attr(t,"href")===url(y.p));
   if(!points(a,b)||!points(b,a))throw Error("Pair needs semantic/manual review "+p);
   const ja=language(p)==="ja"?p:q,en=language(p)==="en"?p:q;
   const desired=[["ja",url(ja)],["en",url(en)],["x-default",url(en)]];
   stats.both_indexable_pairs++;set(a,desired,"restore verified reciprocal cluster");set(b,desired,"restore verified reciprocal cluster");
   pairs.push({ja,en,policy:"both_indexable_reciprocal"});
  }else{
   if(!b.noindex)throw Error("Unlisted partner not explicitly noindex "+q);
   if(!a.alts.some(t=>attr(t,"hreflang").toLowerCase()===language(q)&&attr(t,"href")===url(q))&&a.alts.length)throw Error("Unexpected existing counterpart "+p);
   stats.single_indexable_pairs++;set(a,[],"single indexable language: omit alternate cluster");set(b,[],"noindex companion: omit alternate cluster");
   pairs.push({indexable:p,noindex:q,policy:"single_indexable_no_cluster"});
  }
 }
 return {stats,pairs,edits};
}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const baseline=JSON.parse(fs.readFileSync(path.join(root,"scripts/reports/phase181-full-site-audit-v1.json"),"utf8"));
const targetIssues=baseline.issues.filter(x=>x.kind.startsWith("hreflang_"));
const affected=[...new Set(targetIssues.map(x=>x.page))];
if(targetIssues.length!==936||affected.length!==444)throw Error("Unexpected baseline scope");
const listed=new Set([...fs.readFileSync(path.join(root,"sitemap.xml"),"utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>{const u=new URL(m[1].trim());if(u.origin!=="https://solqvia.com")throw Error("Unexpected URL");return u.pathname.replace(/^\//,"")+"index.html"}));
if(listed.size!==802)throw Error("Unexpected sitemap size");
const targets=new Set(affected.flatMap(p=>[p,p.replace(/^(ja|en)\//,(_,l)=>l==="ja"?"en/":"ja/")]));
const files=new Map([...targets].map(p=>[p,fs.readFileSync(path.join(root,p),"utf8")]));
const plan=buildHreflangPlan({files,listed,affected});
if(plan.stats.single_indexable_pairs!==410||plan.stats.both_indexable_pairs!==24)throw Error("Unexpected pair scope "+JSON.stringify(plan.stats));
const write=process.argv.includes("--write");
if(write)for(const e of plan.edits){const p=path.join(root,e.page);const tmp=p+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,p)}
let sourceCommit=null;try{sourceCommit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim()}catch{}
const report={schema_version:"1.0",source_commit:sourceCommit,baseline_issue_count:targetIssues.length,affected_listed_pages:affected.length,write,stats:plan.stats,changed_pages:plan.edits.map(({content,...e})=>e),pairs:plan.pairs,policy:"Only existing exact reciprocal Japanese/English pairs with indexable canonical pages retain alternate clusters. Unlisted noindex companions remain noindex. No body, canonical, robots, or sitemap modifications."};
const output=process.argv.find(a=>a.startsWith("--report="))?.slice(9);if(output){fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(path.resolve(output),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({write,stats:plan.stats,changed_pages:plan.edits.length},null,2));
