import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

function repairPage(p,s,{origin="https://solqvia.com",wrong="/ja/technology/smartphone/galaxy-s21-5g-sc51b-japan-carrier-compatibility/",wrongSpec="https://www.docomo.ne.jp/support/product/sc51b/spec.html"}={}){
 const lang=p.split("/")[0],url=origin+"/"+p.replace(/index\.html$/,""),jaPath="/"+p.replace(/^en\//,"ja/").replace(/index\.html$/,""),bad=origin+wrong;
 const attr=(tag,k)=>tag.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(v=>v!==undefined)||"";
 const decode=s=>String(s||"").replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39|#160);/gi,m=>({"&amp;":"&","&quot;":"\"","&apos;":"'","&lt;":"<","&gt;":">","&nbsp;":" ","&#39;":"'","&#160;":" "}[m.toLowerCase()]||m));
 const clean=s=>decode(String(s||"").replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();
 const titleClean=s=>clean(s).replace(/\s*\|\s*SolQvia\.com\s*$/i,"");
 const head=s.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0];if(!head)throw Error("Missing head "+p);
 const tags=[...head.matchAll(/<(?:link|meta)\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi)].map(m=>m[0]);
 const pick=(type,k,v,val)=>{const a=tags.filter(t=>t.toLowerCase().startsWith("<"+type)&&attr(t,k).toLowerCase()===v);if(a.length!==1)throw Error("Missing or ambiguous "+v+" "+p);return decode(attr(a[0],val));};
 const canonical=pick("link","rel","canonical","href"),ogURL=pick("meta","property","og:url","content"),ogTitle=pick("meta","property","og:title","content"),ogDesc=pick("meta","property","og:description","content"),desc=pick("meta","name","description","content"),title=head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1],h1=s.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
 if(canonical!==url||ogURL!==url||!title||!h1||titleClean(title)!==titleClean(h1)||titleClean(ogTitle)!==titleClean(h1)||clean(ogDesc)!==clean(desc))throw Error("Visible page metadata mismatch "+p);
 const report={page:p,article_identity:0,breadcrumb:0,wrong_citation_removed:0,companion_link_fixed:0,wrong_model_source_removed:0,metadata_consistent:true};
 let articles=0,breadcrumbs=0;
 const nextHead=head.replace(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi,(all,tag,body)=>{
  if(attr(tag,"type").toLowerCase()!=="application/ld+json")return all;
  const j=JSON.parse(body),graph=j["@graph"]||[j];let changed=false;
  for(const o of graph){
   if(o["@type"]==="TechArticle"){
    articles++;
    if(titleClean(o.headline)!==titleClean(h1)||clean(o.description)!==clean(desc)||o.inLanguage!==lang)throw Error("Article content mismatch "+p);
    if(o.mainEntityOfPage!==url){if(lang!=="ja"||o.mainEntityOfPage!==bad)throw Error("Unknown article URL "+p);o.mainEntityOfPage=url;report.article_identity++;changed=true;}
    if(o.url&&o.url!==url)throw Error("Unexpected Article.url "+p);
    if(Array.isArray(o.citation)&&o.citation.includes(wrongSpec)){
     const old=o.citation.length;o.citation=o.citation.filter(x=>x!==wrongSpec);if(!o.citation.length)throw Error("Empty citation "+p);
     report.wrong_citation_removed+=old-o.citation.length;changed=true;
    }
   }else if(o["@type"]==="BreadcrumbList"){
    breadcrumbs++;const last=o.itemListElement?.at(-1);if(!last)throw Error("Missing breadcrumb "+p);
    if(last.item!==url||titleClean(last.name)!==titleClean(h1)){
     if(lang!=="ja"||last.item!==bad||!/Galaxy S21 5G SC-51B/.test(last.name))throw Error("Unexpected breadcrumb "+p);
     last.item=url;last.name=clean(h1);report.breadcrumb++;changed=true;
    }
   }
  }
  return changed?tag+JSON.stringify(j).replace(/</g,"\\u003c")+"</script>":all;
 });
 if(articles!==1||breadcrumbs!==1)throw Error("Unexpected graph count "+p);
 let content=s.replace(head,()=>nextHead);
 if(lang==="en"){
  const original=s.match(/<dt>Japanese original<\/dt>\s*<dd>\s*<a\b[^>]*href="([^"]+)"/i)?.[1];
  if(original!==jaPath&&original!==origin+jaPath)throw Error("Japanese companion not confirmed "+p);
  const section=content.match(/<section\b[^>]*id="sources"[^>]*>[\s\S]*?<\/section>/i)?.[0];
  if(!section)throw Error("Missing sources section "+p);
  const wrongLink=`<li><a href="${bad}" rel="nofollow noopener">solqvia.com</a></li>`;
  const wrongModel=`<li><a href="${wrongSpec}" rel="nofollow noopener">www.docomo.ne.jp</a></li>`;
  let next=section;
  if(next.includes(wrongLink)){
   if(next.split(wrongLink).length!==2)throw Error("Ambiguous companion reference "+p);
   next=next.replace(wrongLink,`<li><a href="${origin+jaPath}" rel="nofollow noopener">Japanese companion</a></li>`);
   report.companion_link_fixed++;
  }
  if(next.includes(wrongModel)){
   if(next.split(wrongModel).length!==2)throw Error("Ambiguous model source "+p);
   next=next.replace(wrongModel,"");report.wrong_model_source_removed++;
  }
  if(next.includes(bad)||next.includes(wrongSpec))throw Error("Unclassified wrong sources "+p);
  content=content.replace(section,()=>next);
 }
 // Restrict edits to JSON-LD and the explicitly identified source-list entries.
 const stripJSON=x=>x.replace(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi,(all,tag)=>attr(tag,"type").toLowerCase()==="application/ld+json"?tag+"</script>":all);
 const undo=x=>{if(lang!=="en")return x;return x.replace(`<li><a href="${origin+jaPath}" rel="nofollow noopener">Japanese companion</a></li>`,report.companion_link_fixed?`<li><a href="${bad}" rel="nofollow noopener">solqvia.com</a></li>`:`<li><a href="${origin+jaPath}" rel="nofollow noopener">Japanese companion</a></li>`);};
 let expected=stripJSON(s);if(lang==="en"&&report.wrong_model_source_removed)expected=expected.replace(`<li><a href="${wrongSpec}" rel="nofollow noopener">www.docomo.ne.jp</a></li>`,"");
 if(stripJSON(undo(content))!==expected)throw Error("Unexpected page mutation "+p);
 return {content,report};
}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const baseline=JSON.parse(fs.readFileSync(path.join(root,"scripts/reports/phase181-8-1-full-site-audit.json"),"utf8"));
const issues=baseline.issues.filter(x=>x.kind==="jsonld_article_identity");
const pages=[...new Set(issues.map(x=>x.page))].sort();
const wrong="https://solqvia.com/ja/technology/smartphone/galaxy-s21-5g-sc51b-japan-carrier-compatibility/";
const bread=baseline.review.filter(x=>x.kind==="breadcrumb_last_target");
if(issues.length!==30||pages.length!==30||issues.some(x=>x.detail.field!=="mainEntityOfPage"||x.detail.value!==wrong)||bread.length!==30||bread.some(x=>x.detail!==wrong||!pages.includes(x.page)))throw Error("Unexpected baseline");
const targets=pages.flatMap(p=>[p,p.replace(/^ja\//,"en/")]);
const originals=new Map(targets.map(p=>[p,fs.readFileSync(path.join(root,p),"utf8")]));
const edits=targets.map(p=>{const x=repairPage(p,originals.get(p));return {...x,page:p,changed:x.content!==originals.get(p)}});
const stats={checked_pages:edits.length,changed_pages:edits.filter(x=>x.changed).length,article_identity:0,breadcrumb:0,wrong_citation_removed:0,companion_link_fixed:0,wrong_model_source_removed:0};
for(const x of edits)for(const k of ["article_identity","breadcrumb","wrong_citation_removed","companion_link_fixed","wrong_model_source_removed"])stats[k]+=x.report[k];
const write=process.argv.includes("--write");
if(write){if(stats.article_identity!==30||stats.breadcrumb!==30)throw Error("Unexpected change counts "+JSON.stringify(stats));for(const e of edits.filter(x=>x.changed)){const p=path.join(root,e.page),tmp=p+".phase181-tmp";fs.writeFileSync(tmp,e.content,"utf8");fs.renameSync(tmp,p)}}
for(const e of edits)if(repairPage(e.page,e.content).content!==e.content)throw Error("Non-idempotent "+e.page);
// Inventory exact known template carry-over on other pages without silently rewriting them.
const listed=new Set(baseline.rows.map(x=>x.page));const checked=new Set(targets),other=[];
function walk(dir){for(const d of fs.readdirSync(dir,{withFileTypes:true})){if(d.name===".git"||d.name==="node_modules")continue;const full=path.join(dir,d.name);if(d.isDirectory()){walk(full);continue}if(!d.isFile()||!d.name.endsWith(".html"))continue;const p=path.relative(root,full).split(path.sep).join("/");if(checked.has(p)||/galaxy-s21-5g-sc51b-japan-carrier-compatibility\//.test(p))continue;const s=fs.readFileSync(full,"utf8");const knownWrongIdentity=s.includes('"mainEntityOfPage":"'+wrong+'"');const knownModelCitation=s.includes("https://www.docomo.ne.jp/support/product/sc51b/spec.html");if(knownWrongIdentity||knownModelCitation)other.push({page:p,listed:listed.has(p),exact_wrong_identity:knownWrongIdentity,sc51b_model_source_present:knownModelCitation});}}
walk(root);
let sourceCommit=null;try{sourceCommit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim()}catch{}
const report={schema_version:"1.0",source_commit:sourceCommit,write,stats,changes:edits.map(x=>({...x.report,changed:x.changed})),additional_candidates:other,scope:"Known 30 Japanese article identity and breadcrumb mismatches; exact corresponding English companion links; explicitly wrong SC-51B product source only. Other SC-51B links are candidates, not confirmed defects. No new device facts or source verification dates asserted."};
const out=process.argv.find(a=>a.startsWith("--report="))?.slice(9);if(out){fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(path.resolve(out),JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({stats,additional_candidates:other.length,idempotent:true},null,2));
