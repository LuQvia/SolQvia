import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

function repairNavigation(p,original,fragments,duplicateSources){
 const attr=(tag,k)=>tag.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(v=>v!==undefined)||"";
 const clean=s=>String(s||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
 const markup=s=>s.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
 const tags=s=>[...markup(s).matchAll(/<[a-z][a-z0-9:-]*\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi)].map(m=>m[0]);
 const countId=(s,id)=>tags(s).filter(t=>attr(t,"id")===id).length;
 const localLinks=(s,id)=>[...markup(s).matchAll(/<a\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi)].filter(m=>attr(m[0],"href")==="#"+id);
 const sectionHeading=(s,id)=>{
  const matches=[...markup(s).matchAll(/<section\b[^>]*>\s*<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].filter(m=>attr(m[0].slice(0,m[0].indexOf(">")+1),"id")===id);
  return matches.length===1?clean(matches[0][1]):null;
 };
 const report={page:p,repairs:[],changed:false};
 let s=original;
 for(const frag of fragments){
  if(!["#main","#summary","#checks","#answer"].includes(frag))throw Error("Unexpected fragment "+p+" "+frag);
  const id=frag.slice(1);
  if(id==="main"){
   const links=localLinks(s,id);
   if(!links.length||links.some(m=>!attr(m[0],"class").split(/\s+/).includes("skip-link")))throw Error("Unexpected skip link "+p);
   const mainTags=tags(s).filter(t=>/^<main\b/i.test(t));
   if(mainTags.length!==1)throw Error("Ambiguous main "+p);
   const t=mainTags[0],existingId=attr(t,"id"),n=countId(s,id);
   if(existingId==="main"&&n===1)continue;
   if(existingId||n!==0||attr(t,"tabindex")||s.split(t).length!==2)throw Error("Unexpected main attributes "+p);
   s=s.replace(t,t.replace(/>$/,' id="main" tabindex="-1">'));
   report.repairs.push({kind:"skip_link_target",from:frag,to:frag,element:"main",focusable:true});
   if(countId(s,"main")!==1)throw Error("Main repair failed "+p);
   continue;
  }
  const choices=id==="summary"?[["overview",/^English technical guide:/]]:id==="checks"?[["order",/^Recommended troubleshooting order$/],["switch",/^Safe order when moving this phone to another carrier$/]]:[["quick",/^結論・早見表$/]];
  const valid=choices.filter(([target,pattern])=>countId(s,target)===1&&pattern.test(sectionHeading(s,target)||""));
  if(valid.length!==1)throw Error("No unique semantic destination "+p+" "+frag+" "+JSON.stringify(choices.map(([x])=>[x,sectionHeading(s,x)])));
  const [target]=valid[0],label=id==="summary"?"Summary / device record":id==="checks"?"Diagnostic order":"結論";
  const tocMatches=[...s.matchAll(/<details\b[^>]*>[\s\S]*?<\/details>/gi)].filter(m=>attr(m[0].slice(0,m[0].indexOf(">")+1),"class").split(/\s+/).includes("toc"));
  if(tocMatches.length!==1)throw Error("Ambiguous toc "+p);
  const toc=tocMatches[0][0],links=localLinks(s,id);
  const anchorRe=/<a\b(?:"[^"]*"|'[^']*'|[^'">])*?>([\s\S]*?)<\/a>/gi;
  const anchorTag=m=>m[0].slice(0,m[0].indexOf(">")+1);
  const candidates=[...toc.matchAll(anchorRe)].filter(m=>attr(anchorTag(m),"href")===frag&&clean(m[1])===label);
  if(!links.length){
   const resolved=[...toc.matchAll(anchorRe)].filter(m=>attr(anchorTag(m),"href")==="#"+target&&clean(m[1])===label);
   if(resolved.length!==1)throw Error("Cannot confirm already resolved "+p+" "+frag);
   continue;
  }
  if(countId(s,id)!==0||links.length!==1||candidates.length!==1)throw Error("Unexpected link scope "+p+" "+frag);
  const m=candidates[0],old=m[0],newAnchor=old.replace(/(\bhref\s*=\s*)(["'])(#[^"']+)\2/i,(_,a,q)=>a+q+"#"+target+q);
  if(old===newAnchor||toc.split(old).length!==2)throw Error("Anchor replacement failed "+p);
  s=s.replace(toc,()=>toc.replace(old,()=>newAnchor));
  if(localLinks(s,id).length!==0||countId(s,target)!==1)throw Error("Link repair failed "+p);
  report.repairs.push({kind:"toc_target",from:frag,to:"#"+target,label,heading:sectionHeading(s,target)});
 }
 if(duplicateSources){
  if(p!=="en/technology/smartphone/au-esim-after-activation-mms-au-mail-not-working/index.html")throw Error("Unexpected duplicate page "+p);
  const count=countId(s,"sources"),other=countId(s,"sources-additional");
  if(count===1&&other===1){
   if(sectionHeading(s,"sources")!=="Official sources"||sectionHeading(s,"sources-additional")!=="Primary and official sources")throw Error("Unexpected repaired source section "+p);
  }else{
   if(count!==2||other!==0)throw Error("Unexpected duplicate IDs "+p);
   const sec=[...s.matchAll(/<section\b[^>]*>\s*<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].filter(m=>attr(m[0].slice(0,m[0].indexOf(">")+1),"id")==="sources");
   if(sec.length!==2||clean(sec[0][1])!=="Official sources"||clean(sec[1][1])!=="Primary and official sources"||!localLinks(s,"sources").length)throw Error("Unconfirmed duplicate section meaning "+p);
   const m=sec[1],fixed=m[0].replace(/(\bid\s*=\s*)(["'])sources\2/i,(_,a,q)=>a+q+"sources-additional"+q);
   s=s.slice(0,m.index)+fixed+s.slice(m.index+m[0].length);
   if(countId(s,"sources")!==1||countId(s,"sources-additional")!==1)throw Error("Duplicate repair failed "+p);
   report.repairs.push({kind:"duplicate_id",from:"sources",to:"sources-additional",heading:"Primary and official sources",kept_original_target:"Official sources"});
  }
 }
 report.changed=s!==original;
 return {content:s,report};
}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const baseline=JSON.parse(fs.readFileSync(path.join(root,"scripts/reports/phase181-8-2-full-site-audit.json"),"utf8"));
const reviews=baseline.review.filter(x=>x.kind==="unresolved_static_fragments"),dups=baseline.issues.filter(x=>x.kind==="duplicate_ids");
if(reviews.length!==126||reviews.some(x=>x.detail.length!==1)||dups.length!==1||JSON.stringify(dups[0].detail)!=='["sources"]'||baseline.issues.length!==1)throw Error("Unexpected baseline");
const counts={};for(const r of reviews)for(const f of r.detail)counts[f]=(counts[f]||0)+1;
if(counts["#main"]!==4||counts["#summary"]!==38||counts["#checks"]!==39||counts["#answer"]!==45)throw Error("Unexpected fragment distribution");
const targets=new Map(reviews.map(r=>[r.page,{fragments:r.detail,duplicateSources:false}]));
if(targets.has(dups[0].page))targets.get(dups[0].page).duplicateSources=true;else targets.set(dups[0].page,{fragments:[],duplicateSources:true});
if(targets.size!==127)throw Error("Unexpected target scope");
const edits=[...targets].map(([p,t])=>{const before=fs.readFileSync(path.join(root,p),"utf8"),a=repairNavigation(p,before,t.fragments,t.duplicateSources);const b=repairNavigation(p,a.content,t.fragments,t.duplicateSources);if(b.content!==a.content||b.report.changed)throw Error("Non-idempotent repair "+p);return a;});
const changes=edits.map(x=>x.report),repairCounts={};for(const e of changes)for(const r of e.repairs){const k=r.kind==="toc_target"?r.from+" -> "+r.to:r.kind;repairCounts[k]=(repairCounts[k]||0)+1;}
const totalRepairs=changes.reduce((n,x)=>n+x.repairs.length,0),write=process.argv.includes("--write");
if(write){if(totalRepairs!==127||changes.filter(x=>x.changed).length!==127)throw Error("Unexpected changed scope "+totalRepairs);for(const e of edits.filter(x=>x.report.changed)){const f=path.join(root,e.report.page),tmp=f+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,f)}}
let sourceCommit=null;try{sourceCommit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim()}catch{}
const report={schema_version:"1.0",source_commit:sourceCommit,write,checked_pages:targets.size,changed_pages:changes.filter(x=>x.changed).length,total_repairs:totalRepairs,repair_counts:repairCounts,changes,idempotence:true,scope:"Static local TOC targets, accessibility skip links and the one duplicate sources ID. Existing content, external references, URL, robots, canonical and hreflang are preserved. Browser behavior not tested by this script."};
const out=process.argv.find(a=>a.startsWith("--report="))?.slice(9);if(out){fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(path.resolve(out),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({checked_pages:report.checked_pages,changed_pages:report.changed_pages,total_repairs:report.total_repairs,repair_counts:report.repair_counts,idempotence:report.idempotence},null,2));
