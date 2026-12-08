import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const badPath="/ja/technology/smartphone/galaxy-s21-5g-sc51b-japan-carrier-compatibility/";
const badURL="https://solqvia.com"+badPath;
const badSpec="https://www.docomo.ne.jp/support/product/sc51b/spec.html";
const knownReport=JSON.parse(fs.readFileSync(path.join(root,"scripts/reports/phase181-8-2-structured-repair.json"),"utf8"));
const known=new Set([...knownReport.changes,...knownReport.additional_candidates].map(x=>x.page));
if(known.size!==130)throw Error("Known template cohort altered unexpectedly");
const listed=new Set([...fs.readFileSync(path.join(root,"sitemap.xml"),"utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1].trim()).pathname.replace(/^\//,"")+"index.html"));
const html=execFileSync("git",["ls-files","-z","--","*.html"],{cwd:root,encoding:"utf8",maxBuffer:16*1024*1024}).split("\0").filter(Boolean);
const issues=[],review=[],legitimateModelPages=[],knownChecked=new Set();
const attr=(tag,k)=>tag.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(v=>v!==undefined)||"";
const add=(list,page,kind,detail)=>list.push({page,kind,detail});
for(const p of html){
 const s=fs.readFileSync(path.join(root,p),"utf8"),isActual=/^(ja|en)\/technology\/smartphone\/galaxy-s21-5g-sc51b-japan-carrier-compatibility\/index\.html$/.test(p);
 const isKnown=known.has(p);if(isKnown)knownChecked.add(p);
 const own="https://solqvia.com/"+p.replace(/index\.html$/,"");
 const head=s.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0]||"";
 const tags=[...head.matchAll(/<(?:link|meta)\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi)].map(m=>m[0]);
 const noindex=tags.some(t=>/^<meta\b/i.test(t)&&["robots","googlebot"].includes(attr(t,"name").toLowerCase())&&/\b(?:noindex|none)\b/i.test(attr(t,"content")));
 const alts=tags.filter(t=>/^<link\b/i.test(t)&&attr(t,"rel").toLowerCase().split(/\s+/).includes("alternate")&&attr(t,"hreflang"));
 if(isKnown&&noindex&&alts.length)add(issues,p,"known_noindex_hreflang",alts.length);
 const nodes=[];
 for(const m of s.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)){
  if(attr(m[1],"type").toLowerCase()!=="application/ld+json")continue;
  try{const j=JSON.parse(m[2]);const visit=o=>{if(Array.isArray(o)){o.forEach(visit);return}if(!o||typeof o!=="object")return;if(o["@graph"])visit(o["@graph"]);if(o["@type"])nodes.push(o)};visit(j)}catch(e){if(isKnown)add(issues,p,"known_jsonld_parse",String(e));}
 }
 const v=x=>typeof x==="string"?x:x&&typeof x==="object"?(x["@id"]||x.url||null):null;
 for(const o of nodes){
  const types=Array.isArray(o["@type"])?o["@type"]:[o["@type"]];
  if(types.some(x=>["TechArticle","Article","BlogPosting","NewsArticle"].includes(x))){
   if(!isActual&&(v(o.mainEntityOfPage)===badURL||v(o.url)===badURL))add(issues,p,"copied_sc51b_article_identity",badURL);
   if(isKnown&&v(o.mainEntityOfPage)!==own)add(issues,p,"known_article_identity",v(o.mainEntityOfPage));
  }
  if(types.includes("BreadcrumbList")){
   const last=o.itemListElement?.at(-1),item=v(last?.item);
   if(!isActual&&item===badURL)add(issues,p,"copied_sc51b_breadcrumb",badURL);
   if(isKnown&&item!==own)add(issues,p,"known_breadcrumb_identity",item);
  }
 }
 if(!isActual){
  const wrongSelf=alts.some(t=>attr(t,"href")===badURL&&attr(t,"hreflang").toLowerCase()===p.split("/")[0]);
  if(wrongSelf)add(issues,p,"copied_sc51b_self_hreflang",badURL);
  if(s.includes(badSpec)){
   if(isKnown)add(issues,p,"known_wrong_model_source",badSpec);
   else add(review,p,"other_sc51b_model_source_needs_context",badSpec);
  }
  const genericSource='<li><a href="'+badURL+'" rel="nofollow noopener">solqvia.com</a></li>';
  const ownJa=s.match(/<dt>Japanese original<\/dt>\s*<dd>\s*<a\b[^>]*href="([^"]+)"/i)?.[1];
  if(s.includes(genericSource)&&ownJa&&ownJa!==badPath&&ownJa!==badURL){
   if(isKnown)add(issues,p,"known_wrong_companion_link",badURL);
   else add(review,p,"other_copied_companion_link_needs_context",badURL);
  }
 }else if(s.includes(badSpec))legitimateModelPages.push(p);
}
for(const p of known)if(!knownChecked.has(p))add(issues,p,"known_page_missing",null);
const sourceCommit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const report={schema_version:"1.0",source_commit:sourceCommit,scope:"All tracked HTML: precise inherited SC-51B identity/crumb/self-reference errors and known 130-page template cohort; other model-specific source references flagged for context review, not deleted automatically.",summary:{tracked_html:html.length,known_cohort:known.size,known_checked:knownChecked.size,hard_issues:issues.length,review_candidates:review.length,legitimate_sc51b_model_pages:legitimateModelPages.length,pass:issues.length===0},issues,review,legitimate_model_pages:legitimateModelPages};
const output=process.argv[2];if(output){fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(path.resolve(output),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify(report.summary,null,2));if(issues.length){console.error(JSON.stringify(issues,null,2));process.exitCode=1;}
