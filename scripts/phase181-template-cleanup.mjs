import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
import {repairPage} from "./lib/phase181-structured-repair-core.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const baseline=JSON.parse(fs.readFileSync(path.join(root,"scripts/reports/phase181-8-2-structured-repair.json"),"utf8"));
const entries=baseline.additional_candidates;
if(entries.length!==70||new Set(entries.map(x=>x.page)).size!==70||entries.filter(x=>x.listed).length!==1||entries.filter(x=>x.exact_wrong_identity).length!==34||entries.some(x=>!x.sc51b_model_source_present))throw Error("Unexpected candidate baseline");
const listed=new Set([...fs.readFileSync(path.join(root,"sitemap.xml"),"utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1].trim()).pathname.replace(/^\//,"")+"index.html"));
if(listed.size!==802)throw Error("Unexpected sitemap scope");
const paths=new Set(entries.map(x=>x.page));
for(const e of entries){if(!/^(ja|en)\/technology\/smartphone\/[^/]+\/index\.html$/.test(e.page)||!paths.has(e.page.replace(/^(ja|en)\//,(_,l)=>l==="ja"?"en/":"ja/"))||listed.has(e.page)!==e.listed)throw Error("Unexpected pair/sitemap "+e.page)}
const attr=(tag,k)=>tag.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(v=>v!==undefined)||"";
const tagRe=/<(?:link|meta)\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi;
const wrongSpec="https://www.docomo.ne.jp/support/product/sc51b/spec.html";
const wrongArticle="https://solqvia.com/ja/technology/smartphone/galaxy-s21-5g-sc51b-japan-carrier-compatibility/";
function apply(e,before){
 const p=e.page,head=before.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0];
 if(!head)throw Error("Missing head "+p);
 const tags=[...head.matchAll(tagRe)].map(m=>m[0]);
 const noindex=tags.some(t=>/^<meta\b/i.test(t)&&["robots","googlebot"].includes(attr(t,"name").toLowerCase())&&/\b(?:noindex|none)\b/i.test(attr(t,"content")));
 if(noindex===e.listed)throw Error("Index policy changed "+p);
 const a=repairPage(p,before);let content=a.content,removed=0;
 if(noindex){
   const h=content.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)[0];
   const next=h.replace(/<link\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi,t=>{
     if(!attr(t,"rel").toLowerCase().split(/\s+/).includes("alternate")||!attr(t,"hreflang"))return t;
     removed++;return "";
   });
   content=content.replace(h,()=>next);
 }
 if(content.includes(wrongSpec)||content.includes('"mainEntityOfPage":"'+wrongArticle+'"'))throw Error("Unresolved inherited model reference "+p);
 const finalHead=content.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)[0];
 const preserved=t=>[...t.matchAll(tagRe)].map(m=>m[0]).filter(t=>!(/^<link\b/i.test(t)&&attr(t,"rel").toLowerCase().split(/\s+/).includes("alternate")&&attr(t,"hreflang")));
 if(JSON.stringify(preserved(head))!==JSON.stringify(preserved(finalHead)))throw Error("Unrelated metadata changed "+p);
 if(!noindex){const alt=t=>[...t.matchAll(tagRe)].map(m=>m[0]).filter(t=>attr(t,"hreflang"));if(JSON.stringify(alt(head))!==JSON.stringify(alt(finalHead)))throw Error("Indexable hreflang changed "+p)}
 return {content,report:{...a.report,listed:e.listed,noindex,removed_noindex_hreflang:removed,changed:content!==before}};
}
const edits=entries.map(e=>{const before=fs.readFileSync(path.join(root,e.page),"utf8"),a=apply(e,before),b=apply(e,a.content);if(b.report.changed||b.content!==a.content)throw Error("Non-idempotent "+e.page);return a});
const keys=["article_identity","breadcrumb","wrong_citation_removed","companion_link_fixed","wrong_model_source_removed","removed_noindex_hreflang"];
const stats={checked_pages:edits.length,changed_pages:edits.filter(x=>x.report.changed).length,listed_changed:edits.filter(x=>x.report.changed&&x.report.listed).length,noindex_changed:edits.filter(x=>x.report.changed&&x.report.noindex).length};
for(const k of keys)stats[k]=edits.reduce((n,e)=>n+e.report[k],0);
const write=process.argv.includes("--write");
if(write){
 if(stats.changed_pages!==70||stats.listed_changed!==1||stats.noindex_changed!==69||stats.article_identity!==34||stats.breadcrumb!==34||stats.wrong_citation_removed!==35||stats.companion_link_fixed!==34||stats.wrong_model_source_removed!==35)throw Error("Unexpected verified template repair counts "+JSON.stringify(stats));
 for(const e of edits){const f=path.join(root,e.report.page),tmp=f+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,f)}
}
const sourceCommit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const report={schema_version:"1.0",source_commit:sourceCommit,write,stats,changes:edits.map(x=>x.report),idempotence:true,scope:"70 known additional template candidates. Only confirmed inherited SC-51B page identity, breadcrumb, specific product citation, generic English source links and alternate annotations on these noindex pages are changed. No new factual claims or updated official check dates."};
const out=process.argv.find(a=>a.startsWith("--report="))?.slice(9);if(out){fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(path.resolve(out),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({stats,idempotence:true},null,2));
