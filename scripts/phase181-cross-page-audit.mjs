import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

function runAudit({files,sitemap,origin,resolve,exists,sourceCommit,expected=802}){
  const issues=[],review=[],rows=[],docs=new Map(),titles=new Map(),descs=new Map(),paragraphs=new Map();
  const decode=x=>String(x??"").replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39|#160);/gi,m=>({"&amp;":"&","&quot;":"\"","&apos;":"'","&lt;":"<","&gt;":">","&nbsp;":" ","&#39;":"'","&#160;":" "}[m.toLowerCase()]||m));
  const clean=x=>decode(String(x??"").replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();
  const attr=(tag,k)=>decode(tag.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(v=>v!==undefined)||"");
  const tagList=(s,types)=>[...s.matchAll(new RegExp("<(?:"+types+")\\b(?:\"[^\"]*\"|'[^']*'|[^'\">])*?>","gi"))].map(m=>m[0]);
  const strip=s=>s.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
  const record=(arr,page,kind,detail)=>arr.push({page,kind,detail});
  const add=(map,k,p)=>{if(!k)return;if(!map.has(k))map.set(k,new Set());map.get(k).add(p)};
  const urlFor=p=>origin+"/"+p.replace(/(^|\/)index\.html$/,"$1");
  const pathFor=u=>{if(!u||u.origin!==origin)return null;let p;try{p=decodeURIComponent(u.pathname).replace(/^\/+/,"")}catch{return null}if(p.split("/").includes(".."))return null;const candidates=p.endsWith("/")||!p?[p+"index.html"]:[p,p+"/index.html"];return candidates.find(q=>files.has(q)||exists(q))||null};
  const toURL=(s,b)=>{try{return resolve(decode(s),b)}catch{return null}};
  const eqURL=(s,t,b)=>{const u=toURL(s,b),v=toURL(t,b);return !!u&&!!v&&u.origin===v.origin&&u.pathname===v.pathname&&u.search===v.search};
  const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>decode(m[1].trim()));
  const urlSet=new Set(urls);const listedPaths=new Set();const byPath=new Map();
  if(urls.length!==expected||urls.length!==urlSet.size)record(issues,"sitemap.xml","url_set",{expected,count:urls.length,unique:urlSet.size});
  for(const u of urls){const p=pathFor(toURL(u,origin));if(!p||!files.has(p))record(issues,u,"sitemap_missing_html",null);else{listedPaths.add(p);byPath.set(p,u)}}
  for(const [p,html] of files){
    const u=byPath.get(p)||urlFor(p),markup=strip(html),head=markup.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0]||"",tags=tagList(head,"link|meta");
    const canonical=tags.filter(t=>/^<link/i.test(t)&&attr(t,"rel").toLowerCase().split(/\s+/).includes("canonical")).map(t=>attr(t,"href"));
    const noindex=tags.some(t=>/^<meta/i.test(t)&&["robots","googlebot"].includes(attr(t,"name").toLowerCase())&&/\b(?:noindex|none)\b/i.test(attr(t,"content")));
    const redirect=tags.filter(t=>/^<meta/i.test(t)&&attr(t,"http-equiv").toLowerCase()==="refresh").map(t=>attr(t,"content"));
    const alternates=tags.filter(t=>/^<link/i.test(t)&&attr(t,"rel").toLowerCase().split(/\s+/).includes("alternate")&&attr(t,"hreflang")).map(t=>({lang:attr(t,"hreflang").toLowerCase(),href:attr(t,"href")}));
    const title=clean(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    const desc=tags.filter(t=>/^<meta/i.test(t)&&attr(t,"name").toLowerCase()==="description").map(t=>clean(attr(t,"content")));
    const lang=attr(tagList(markup,"html")[0]||"","lang").toLowerCase();
    const ids=tagList(markup,"[a-z][a-z0-9:-]*").map(t=>attr(t,"id")).filter(Boolean);
    const legacyAnchors=tagList(markup,"a").map(t=>attr(t,"name")).filter(Boolean);
    const self=canonical.length===1&&eqURL(canonical[0],u,u);
    docs.set(p,{p,u,markup,html,canonical,noindex,redirect,alternates,title,desc,lang,ids,anchorSet:new Set([...ids,...legacyAnchors]),self});
  }
  const nonlisted={meta_refresh:0,noindex:0,canonical_other:0,indexable_self_canonical:0,missing_or_ambiguous_canonical:0};
  const nonlistedRows=[];
  for(const d of docs.values()){
    if(!listedPaths.has(d.p)){
      const kind=d.redirect.length?"meta_refresh":d.noindex?"noindex":d.canonical.length===1&&!d.self?"canonical_other":d.self?"indexable_self_canonical":"missing_or_ambiguous_canonical";
      nonlisted[kind]++;nonlistedRows.push({page:d.p,classification:kind,canonical:d.canonical,redirect:d.redirect});
      if(kind==="indexable_self_canonical")record(review,d.p,"indexable_unlisted",d.canonical[0]);
    }
  }
  for(const p of listedPaths){
    const d=docs.get(p);if(!d)continue;const {u,markup,html,canonical,noindex,redirect,alternates,title,desc,lang,ids}=d;
    if(canonical.length!==1||canonical[0]!==u)record(issues,p,"canonical",canonical);
    if(noindex)record(issues,p,"sitemap_noindex",null);
    if(redirect.length)record(issues,p,"sitemap_meta_refresh",redirect);
    const expectedLang=u.includes(origin+"/ja/")?"ja":u.includes(origin+"/en/")?"en":null;
    if(expectedLang&&lang.split("-")[0]!==expectedLang)record(issues,p,"html_language",lang);
    if(!title)record(issues,p,"missing_title",null);else add(titles,title,p);
    if(desc.length!==1||!desc[0])record(review,p,"description_missing_or_multiple",desc);else add(descs,desc[0],p);
    const h1=[...markup.matchAll(/<h1\b[^>]*>/gi)].length;if(h1!==1)record(review,p,"h1_count",h1);
    const duplicateIds=[...new Set(ids.filter((x,i)=>ids.indexOf(x)!==i))];if(duplicateIds.length)record(issues,p,"duplicate_ids",duplicateIds);
    for(const a of alternates){
      const target=toURL(a.href,u),targetPath=pathFor(target),other=docs.get(targetPath);
      if(!other){record(issues,p,"hreflang_target_missing",a);continue}
      if(other.noindex||other.redirect.length||!other.self){record(issues,p,"hreflang_target_not_indexable_or_canonical",a);continue}
      if(a.lang!=="x-default"){
        if(other.lang.split("-")[0]!==a.lang.split("-")[0])record(issues,p,"hreflang_target_language",a);
        if(targetPath!==p&&expectedLang&&!other.alternates.some(x=>x.lang.split("-")[0]===expectedLang&&eqURL(x.href,u,other.u)))record(issues,p,"hreflang_nonreciprocal",a);
      }
      if(!listedPaths.has(targetPath))record(review,p,"hreflang_target_not_in_sitemap",a);
    }
    if(alternates.length&&expectedLang&&!alternates.some(a=>a.lang.split("-")[0]===expectedLang&&eqURL(a.href,u,u)))record(issues,p,"hreflang_missing_self",null);
    const languages=new Set();for(const a of alternates){if(languages.has(a.lang))record(issues,p,"hreflang_duplicate_language",a.lang);languages.add(a.lang)}
    const missing=new Set(),hashMissing=new Set();let internal=0;
    for(const tag of tagList(markup,"a")){
      const href=attr(tag,"href");if(!href||/^(mailto:|tel:|javascript:|data:)/i.test(href))continue;
      const target=toURL(href,u);if(!target||target.origin!==origin)continue;internal++;
      const tp=pathFor(target);if(!tp){missing.add(href);continue}
      if(target.hash&&target.hash!=="#"&&docs.has(tp)){let id;try{id=decodeURIComponent(target.hash.slice(1))}catch{id=target.hash.slice(1)}
        if(!docs.get(tp).anchorSet.has(id)&&!id.startsWith(":~:text="))hashMissing.add(href);
      }
    }
    if(missing.size)record(issues,p,"missing_internal_targets",[...missing]);
    if(hashMissing.size)record(review,p,"unresolved_static_fragments",[...hashMissing]);
    const structured=[];
    for(const m of html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)){
      if(attr(m[1],"type").toLowerCase()!=="application/ld+json")continue;
      try{const j=JSON.parse(m[2]);const visit=x=>{if(Array.isArray(x)){x.forEach(visit);return}if(!x||typeof x!=="object")return;if(x["@graph"])visit(x["@graph"]);if(x["@type"])structured.push(x)};visit(j)}catch(e){record(issues,p,"jsonld_parse",String(e))}
    }
    const linkValue=x=>typeof x==="string"?x:x&&typeof x==="object"?(x["@id"]||x.url||null):null;
    for(const o of structured){const types=Array.isArray(o["@type"])?o["@type"]:[o["@type"]];
      if(types.some(x=>["TechArticle","Article","BlogPosting","NewsArticle"].includes(x))){
        for(const k of ["mainEntityOfPage","url"]){const v=linkValue(o[k]);if(v&&!eqURL(v,u,u))record(issues,p,"jsonld_article_identity",{field:k,value:v})}
      }
      if(types.includes("BreadcrumbList")){const last=o.itemListElement?.at(-1),v=linkValue(last?.item);if(v&&!eqURL(v,u,u))record(review,p,"breadcrumb_last_target",v)}
    }
    const main=markup.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||markup;
    const body=main.replace(/<(nav|footer|header|aside)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
    for(const m of body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)){const para=clean(m[1]);if(para.length>=90)add(paragraphs,para,p)}
    if(/See the Japanese source record for the exact wording|Technical markers:/i.test(body))record(review,p,"english_placeholder",null);
    rows.push({page:p,internal_links:internal,alternates:alternates.length,title});
  }
  const duplicates=map=>[...map].filter(([,v])=>v.size>1).map(([text,v])=>({text,pages:[...v]}));
  const repeated=[...paragraphs].filter(([,v])=>v.size>=10).sort((a,b)=>b[1].size-a[1].size).map(([text,v])=>({text,pages:[...v],count:v.size}));
  const tally=a=>a.reduce((o,x)=>(o[x.kind]=(o[x.kind]||0)+1,o),{});
  return{schema_version:"1.0",source_commit:sourceCommit,checked_at:new Date().toISOString(),scope:"Static sitemap HTML and classification of other repository HTML. Does not establish live HTTP status, dynamic DOM, external link validity, indexing, translation quality, or technical factual correctness.",summary:{sitemap_urls:urls.length,unique_urls:urlSet.size,listed_html_checked:rows.length,all_html_classified:docs.size,nonlisted_html:nonlisted,hard_issue_count:issues.length,hard_issue_kinds:tally(issues),review_count:review.length,review_kinds:tally(review),duplicate_title_groups:duplicates(titles).length,duplicate_description_groups:duplicates(descs).length,repeated_paragraph_groups:repeated.length,pass:issues.length===0},issues,review,duplicate_titles:duplicates(titles),duplicate_descriptions:duplicates(descs),repeated_paragraphs:repeated,nonlisted_html:nonlistedRows,rows};
}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const files=new Map();
function walk(dir){for(const d of fs.readdirSync(dir,{withFileTypes:true})){if(d.name===".git"||d.name==="node_modules")continue;const full=path.join(dir,d.name);if(d.isDirectory())walk(full);else if(d.isFile()&&d.name.endsWith(".html"))files.set(path.relative(root,full).split(path.sep).join("/"),fs.readFileSync(full,"utf8"));}}
walk(root);
let sourceCommit=null;try{sourceCommit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim()}catch{}
const result=runAudit({files,sitemap:fs.readFileSync(path.join(root,"sitemap.xml"),"utf8"),origin:"https://solqvia.com",resolve:(s,b)=>new URL(s,b),exists:p=>{const f=path.resolve(root,p);return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()},sourceCommit});
const output=process.argv[2];if(output){fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(path.resolve(output),JSON.stringify(result,null,2)+"\n");}
console.log(JSON.stringify(result.summary,null,2));if(!result.summary.pass)process.exitCode=1;
